import asyncio
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_auth import SECRET

from khp.core import DB


async def plan(a, name, parent=None, **options):
    locations = await a.read("projects?purpose=create")
    location = next(loc for loc in locations if loc["id"] == parent)
    return await a.send_cmd(
        "project-reviews",
        dict(
            kind="create",
            name=name,
            parent_id=parent,
            base_version=location["base_version"],
            **options,
        ),
    )


async def create(a, plan, status=201, rid=None):
    return await a.send_cmd(
        "project-reviews/" + plan["review_id"] + "/confirm",
        {
            "base_version": plan["base_version"],
            **({"current_password": SECRET} if plan["requires_password"] else {}),
        },
        status,
        rid,
    )


async def test_project_access_and_drift(studio):
    a = await admin_login(studio)
    assert (await a.read("bootstrap"))["viewer"]["admin"]
    await confirm(a, await review(a, kind="team.save", team_kind="department", name="Paint"))
    dept = (await a.read("divisions?purpose=project_create"))[0]["id"]
    sup, s = await member(studio, a, "supervisor", "supervisor")
    b, p = await member(studio, a, "artist", department=dept, supervisor=s)
    c, other = await member(studio, a, "unrelated", "freelancer")
    assert not await b.read("projects?purpose=create")
    await b.read("members?purpose=project_create", 403)
    assert len(await b.read("members?limit=2")) == 2
    await a.send_cmd(
        "project-reviews",
        {
            "kind": "create",
            "name": "Wrong",
            "base_version": "1",
            "parent_id": None,
            "person_ids": [p, p],
        },
        422,
    )
    root = await plan(a, "Film", description=" First project ", department_ids=[dept])
    stale = await plan(a, "Old plan")
    rid = str(uuid4())
    result, again = await asyncio.gather(create(a, root, rid=rid), create(a, root, rid=rid))
    assert (
        result == again and (await a.read("receipts/" + rid))["project_id"] == result["project_id"]
    )
    await b.read("receipts/" + rid, 404)
    await create(a, stale, 409)
    node = result["project_id"]
    path = "projects/" + node
    project = await b.read(path)
    assert project["description"] == "First project"
    assert [p["label"] for p in project["phases"]] == ["To do", "In progress", "Completed"]
    await sup.read(path)
    await c.read(path, 404)
    assert not await c.read("projects")
    await sup.read("members?purpose=project_create&parent_id=" + node, 403)
    await sup.send_cmd(
        "project-reviews",
        {
            "kind": "create",
            "base_version": "1",
            "name": "Not allowed",
            "parent_id": node,
            "person_ids": [p],
        },
        403,
    )
    child = await create(a, await plan(a, "Episode", node, person_ids=[other]))
    assert (await c.read("projects/" + child["project_id"]))["path"] == "Episode"
    await b.read("projects/" + child["project_id"], 404)
    await c.read(path, 404)
    revoke = await review(
        a, kind="project.rules", project_id=node, person_id=p, scope="node", effect="exclude"
    )
    await confirm(a, revoke)
    await b.read(path, 404)
    await sup.read(path, 404)
    await a.send_cmd(
        "project-reviews",
        {"kind": "create", "name": " film ", "parent_id": None, "base_version": "2"},
        409,
    )
    old = await plan(a, "Expired")
    async with studio[2].begin() as conn:
        db = DB(conn)
        await db.run("UPDATE ops.command_reviews SET expires_at=now()-interval '1 minute'")
        assert (await db.one("SELECT count(*) n FROM space.projects"))["n"] == 2
        assert (await db.one("SELECT count(*) n FROM space.phases"))["n"] == 6
    await create(a, old, 410)
    await a.read("projects?purpose=unknown", 422)
    actor = (await a.read("session"))["person_id"]
    await a.send_cmd(
        "access-reviews",
        {
            "kind": "entry.grants",
            "person_id": actor,
            "upload": True,
            "project_id": node,
            "base_version": (await a.read("admin/organization"))["version"],
        },
        403,
    )


async def test_series(studio):
    a = await admin_login(studio)
    node = (await create(a, await plan(a, "Pilot")))["project_id"]
    edit = {"project_id": node, "base_version": "1", "kind": "edit", "structure": "Series"}
    await create(a, await a.send_cmd("project-reviews", edit))
    assert (await a.read("projects/" + node))["can_generate_series"]
    batch = {
        "kind": "generate_series",
        "project_id": node,
        "base_version": "2",
        "seasons": 2,
        "episodes_per_season": 10,
    }
    await a.send_cmd("project-reviews", {**batch, "seasons": 25}, 422)
    await create(a, await a.send_cmd("project-reviews", batch))
    season = await a.read("projects?parent_id=" + node)
    assert len(season) == 2 and all(s["structure"] == "Season" for s in season)
    for child in season:
        episodes = await a.read("projects?parent_id=" + child["id"])
        assert len(episodes) == 10 and all(e["structure"] == "Episode" for e in episodes)
    await a.send_cmd("project-reviews", {**batch, "base_version": "3"}, 409)
    assert len(await a.read("projects")) == 23
