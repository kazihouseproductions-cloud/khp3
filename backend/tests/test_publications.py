from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_groups import settings
from test_projects import create, plan
from test_studio import make_sheet


async def test_explicit_publication_and_withdrawal(studio):
    admin = await admin_login(studio)
    author, p = await member(studio, admin, "writer")
    peer, q = await member(studio, admin, "second")
    node = await create(admin, await plan(admin, "Film", person_ids=[p, q]))
    project = node["project_id"]

    async def authorize(user):
        await settings(
            admin,
            project,
            target="participant",
            person_id=user,
            grants=[
                {"tab": "writer/sheets", "level": "edit", "share": True, "create_module": True}
            ],
        )

    await authorize(p)
    sheet = await author.send_cmd(
        "spaces/" + node["space_id"] + "/documents", {"title": "Outline", "kind": "sheet"}, 201
    )
    path = "documents/" + sheet["id"]
    publish = path + "/publications"
    releases = path + "/revisions?published_only=true"

    async def proposal(actor):
        doc = await actor.read(path)
        return {
            "kind": "project",
            "policy_version": doc["policy_version"],
            "sequence": doc["sequence"],
            "revision_id": doc["checkpoint_id"],
            "replaces": doc["publication_id"],
            "audience": [r["id"] for r in doc["publish_to"]],
        }

    before = await proposal(author)
    await peer.send_cmd(publish, before, 403)
    await authorize(q)
    await author.send_cmd(publish, before, 409)
    body = await proposal(author)
    await author.send_cmd(publish, {**body, "audience": [p]}, 409)
    assert not await author.read(releases)
    rid = str(uuid4())
    first = await author.send_cmd(publish, body, 201, rid)
    assert first == await author.send_cmd(publish, body, 201, rid)
    [release] = await peer.read(releases)
    assert release["publication_id"] == first["publication_id"]
    revision = await author.send_cmd(path + "/revisions", {"generation": 1, "sequence": 0}, 201)
    assert (await peer.read(releases))[0]["id"] == body["revision_id"]
    assert (await peer.read(path))["publish_to"] is None
    await author.send_cmd(publish, body, 409)
    update = await proposal(author)
    await peer.send_cmd(publish, update, 403)
    second = await author.send_cmd(publish, update, 201)
    assert (await peer.read(path + "/revisions/" + revision["id"]))["publication_id"] == second[
        "publication_id"
    ]
    assert (await peer.read(path + "/revisions/" + body["revision_id"]))["publication_id"] is None

    def withdraw(receipt):
        return "publications/" + receipt["publication_id"] + "/withdraw"

    reason = {"revision_id": revision["id"], "reason": "Correction needed"}
    await author.send_cmd(withdraw(first), {**reason, "revision_id": body["revision_id"]}, 409)
    await peer.send_cmd(withdraw(second), reason, 403)
    rid = str(uuid4())
    removed = await admin.send_cmd(withdraw(second), reason, rid=rid)
    assert removed == await admin.send_cmd(withdraw(second), reason, rid=rid)
    assert not await author.read(releases)
    assert len(await peer.read(path + "/revisions")) == 2
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            project_id=project,
            person_id=p,
            scope="node",
            effect="exclude",
        ),
    )
    await author.read("receipts/" + first["request_id"], 404)
    private = await make_sheet(peer)
    await peer.send_cmd("documents/" + private["id"] + "/publications", body, 403)
