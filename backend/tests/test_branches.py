from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import DB

TRASH = "admin/recycled-projects"


async def propose(a, item, kind, status=200, **opts):
    return await a.send_cmd(
        "project-reviews",
        {"project_id": item["id"], "base_version": item["version"], "kind": kind, **opts},
        status,
    )


async def test_archive_trash_recovery(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    root = await create(a, await plan(a, "Series"))
    root_id = root["project_id"]
    node = "projects/" + root_id
    await confirm(
        a,
        await review(
            a, kind="project.rules", project_id=root_id, person_id=p, scope="branch", effect="allow"
        ),
    )
    child = await create(a, await plan(a, "Shot", root_id))
    sub = "projects/" + child["project_id"]
    task = await a.send_cmd(
        "spaces/" + child["space_id"] + "/tasks", {"title": "Draw", "owner_id": p}, 201
    )
    path = "tasks/" + task["id"]
    original = await b.read(path)
    await b.read(TRASH, 403)
    await propose(b, await b.read(node), "archive", 403)
    await create(a, await propose(a, await a.read(node), "archive"))
    assert not await b.read("projects")
    assert len(await b.read("projects?scope=archived")) == 2
    assert (await b.read(sub))["archived"]
    assert original == await b.read(path)
    await create(a, await propose(a, await a.read(node), "unarchive"))
    active = await a.read(node)
    await propose(a, active, "recycle", 422, confirm_name="Typo")
    await propose(b, active, "recycle", 403, confirm_name="Series")
    recycle = await propose(a, active, "recycle", confirm_name="Series")
    rid = str(uuid4())
    first = await create(a, recycle, rid=rid)
    assert first == await create(a, recycle, rid=rid)
    assert (await a.read("receipts/" + rid))["project_id"] == root_id
    for client in [a, b]:
        await client.read(node, 404)
        await client.read(sub, 404)
        await client.read(path, 404)
        assert not await client.read("projects?scope=all")
    assert next(m for m in await a.read("members") if m["id"] == p)["ongoing"] == 0
    [trash] = await a.read(TRASH)
    await create(a, await plan(a, "Series"))
    await propose(a, trash, "restore", 409, name="SERIES", parent_id=None)
    await create(a, await propose(a, trash, "restore", name="Recovered", parent_id=None))
    assert (await b.read(sub))["path"] == "Recovered / Shot"
    assert original == await b.read(path)
    assert not await a.read(TRASH)
    async with studio[2].begin() as conn:
        assert len(await DB(conn).all("SELECT 1 FROM space.project_transitions")) == 4


async def test_reparent_rechecks_current_assignments(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    original = await create(a, await plan(a, "Main"))
    dest = await create(a, await plan(a, "Next"))
    old, new = original["project_id"], dest["project_id"]
    await confirm(
        a,
        await review(
            a, kind="project.rules", project_id=old, person_id=p, scope="branch", effect="allow"
        ),
    )
    child = await create(a, await plan(a, "Sequence", old))
    room = await a.read("projects/" + child["project_id"])
    await propose(
        a, await a.read("projects/" + old), "move", 409, name="Loop", parent_id=room["id"]
    )
    pending = await propose(a, room, "move", name="Scene", parent_id=new)
    await a.send_cmd("spaces/" + room["space_id"] + "/tasks", {"title": "Open", "owner_id": p}, 201)
    await create(a, pending, 409)
    await propose(a, room, "move", 409, name="Scene", parent_id=new)
    await confirm(
        a,
        await review(
            a, kind="project.rules", project_id=new, person_id=p, scope="branch", effect="allow"
        ),
    )
    await create(a, await propose(a, room, "move", name="Scene", parent_id=new))
    assert (await b.read("projects/" + room["id"]))["path"] == "Next / Scene"
