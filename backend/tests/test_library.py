from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_media import enqueue, part
from test_projects import create, plan

from khp.config import database_url
from khp.worker import process_one


async def test_library_scope_and_checked_references(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    f, freelancer = await member(studio, a, "external", role="freelancer")
    source = await create(a, await plan(a, "Source", person_ids=[p]))
    target = await create(a, await plan(a, "Target", person_ids=[p, freelancer]))
    own = (await b.read("bootstrap"))["general_space_id"]
    note = {"kind": "note", "label": "Mood", "detail": "Sketch"}
    private = await b.send_cmd("spaces/" + own + "/library-items", note, 201)
    await a.read("library?space_id=" + own, 404)
    await f.read("library?space_id=" + (await f.read("bootstrap"))["general_space_id"], 404)
    for project in [source, target]:
        await confirm(
            a,
            await review(
                a, kind="entry.grants", person_id=p, project_id=project["project_id"], upload=True
            ),
        )
    path = "spaces/" + source["space_id"] + "/library-items"
    for value in [
        "javascript:alert(1)",
        "https://bad:password@example.org",
        "https://exa\tmple.org",
        "ftp://example.org",
    ]:
        await b.send_cmd(path, {"kind": "url", "label": "Test", "url": value}, 422)
    item = await b.send_cmd(
        path, {"kind": "url", "label": "Example", "url": "https://example.org"}, 201
    )
    assert item["url"] == "https://example.org/"
    links = "spaces/" + target["space_id"] + "/resource-links"
    linked = {"item_id": item["id"], "item_version": "1", "usage": "reference"}
    await a.send_cmd(links, {**linked, "item_id": private["id"]}, 403)
    await f.send_cmd(links, linked, 403)
    await b.send_cmd(links, {**linked, "item_version": "2"}, 409)
    rid = str(uuid4())
    result = await b.send_cmd(links, linked, 201, rid=rid)
    assert result == await b.send_cmd(links, linked, 201, rid=rid)
    await b.send_cmd(links, linked, 409)
    listing = "library?space_id=" + target["space_id"]
    assert not await f.read(listing)
    edit = "library-items/" + item["id"]
    body = {"base_version": "1", "label": "Revised", "detail": "Review this"}
    await b.send_cmd(edit, body, method="PATCH")
    await b.send_cmd(edit, body, 409, method="PATCH")
    [view] = await b.read(listing + "&search=revised")
    assert view["version"] == "2" and view["linked_version"] == "1"
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=p,
            project_id=source["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    assert not await b.read(listing)
    await b.read("receipts/" + rid, 404)
    await b.send_cmd(edit, body, 404, method="PATCH")


async def test_collections_and_exact_votes(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    hidden, _ = await member(studio, a, "hidden")
    project = await create(a, await plan(a, "Project", person_ids=[p]))
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=p, project_id=project["project_id"], upload=True
        ),
    )
    space = project["space_id"]
    worker = create_async_engine(database_url("WORKER"))

    async def upload(destination, **extra):
        job = await b.send_cmd(
            "uploads",
            {"purpose": "file", "name": "Poster", "space_id": destination, "length": 4, **extra},
            201,
        )
        await part(b, job["id"], 0, b"ABCD")
        await enqueue(b, job["id"])
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
        row = await b.read("uploads/" + job["id"])
        return {"file_id": row["file_id"], "version_id": row["version_id"]}

    try:
        private = await upload((await b.read("bootstrap"))["general_space_id"])
        first = await upload(space)
        second = await upload(space, file_id=first["file_id"], expected_head=first["version_id"])
    finally:
        await worker.dispose()
    base = "spaces/" + space + "/"
    body = {"kind": "file", "label": "Poster", "file": first}
    await b.send_cmd(base + "library-items", {**body, "cover": private}, 404)
    item = await b.send_cmd(base + "library-items", {**body, "cover": second}, 201)
    path = base + "collections"
    choice = {
        "kind": "comparison",
        "title": "References",
        "items": [first, second, {"item_id": item["id"]}],
    }
    await b.send_cmd(path, {**choice, "items": [first, first]}, 422)
    saved = await b.send_cmd(path, choice, 201)
    assert saved["items"] == choice["items"]
    assert [item] == await a.read("library?space_id=" + space + "&collection_id=" + saved["id"])
    edit = "collections/" + saved["id"]
    change = {"title": "Updated", "items": [second, first], "base_version": "1", "removed": []}
    await b.send_cmd(edit, change, 409, method="PUT")
    change["removed"] = [{"item_id": item["id"]}]
    await b.send_cmd(edit, {**change, "items": [second, first, private]}, 404, method="PUT")
    assert [saved] == await a.read(path)
    assert (await b.send_cmd(edit, change, method="PUT"))["items"] == [second, first]
    await b.send_cmd(edit, change, 409, method="PUT")
    await hidden.read(path, 404)
    versions = "files/" + first["file_id"] + "/versions/"
    vote = versions + first["version_id"] + "/vote"
    for actor, total in [(b, 1), (b, 1), (a, 2)]:
        current = await actor.send_cmd(vote, {"choice": "vote"}, method="PUT")
        assert current["voted"] and current["votes"] == total
    assert (await b.read(versions + second["version_id"]))["votes"] == 0
    await hidden.send_cmd(vote, {"choice": "vote"}, 404, method="PUT")
    current = await a.send_cmd(vote, {"choice": None}, method="PUT")
    assert not current["voted"] and current["votes"] == 1
    assert (await b.read(versions + first["version_id"]))["voted"]
