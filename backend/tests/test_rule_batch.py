from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan


async def test_access_editor_batches_check_final_audience(studio):
    admin = await admin_login(studio)
    artist, p = await member(studio, admin, "animator")
    other, q = await member(studio, admin, "producer")
    await confirm(
        admin,
        await review(
            admin,
            kind="team.edit",
            name="Timing",
            team_id=None,
            team_kind="group",
            roster=[{"person_id": p, "position": "member"}],
        ),
    )
    team = (await admin.read("divisions"))[0]["id"]
    one = await create(admin, await plan(admin, "Main", person_ids=[p]))
    two = await create(admin, await plan(admin, "Extra"))
    project = one["project_id"]
    await admin.send_cmd(
        "spaces/" + one["space_id"] + "/tasks", {"title": "Open work", "owner_id": p}, 201
    )
    base = (await admin.read("admin/organization"))["version"]
    remove = {"project_id": project, "person_id": p, "effect": "inherit", "scope": "node"}
    add = {"project_id": project, "team_id": team, "effect": "allow", "scope": "branch"}
    extra = {"project_id": two["project_id"], "person_id": q, "effect": "allow", "scope": "node"}
    draft = {"kind": "project.rule_set", "base_version": base}
    await admin.send_cmd("access-reviews", {**draft, "rules": [remove, extra]}, 409)
    await admin.send_cmd("access-reviews", {**draft, "rules": [add, add]}, 422)
    await admin.send_cmd(
        "access-reviews", {**draft, "rules": [extra, {**add, "team_id": str(uuid4())}]}, 404
    )
    await other.read("projects/" + two["project_id"], 404)
    await artist.send_cmd("access-reviews", {**draft, "rules": [remove, add]}, 403)
    proposal = await admin.send_cmd("access-reviews", {**draft, "rules": [remove, add, extra]})
    assert any("Gain" in line and "Extra" in line for line in proposal["effects"])
    assert not any("Lose" in line for line in proposal["effects"])
    rid = str(uuid4())
    saved = await confirm(admin, proposal, rid)
    assert saved == await confirm(admin, proposal, rid)
    await other.read("projects/" + two["project_id"])
    await other.read("projects/" + project, 404)
    await artist.read("projects/" + project)
    await artist.read("projects/" + two["project_id"], 404)
    await admin.send_cmd("access-reviews", {**draft, "rules": [add, extra]}, 409)
