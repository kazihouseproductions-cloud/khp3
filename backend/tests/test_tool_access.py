from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan


def tab(matrix, key):
    return next(t for t in matrix["tabs"] if t["tab"] == key)


async def test_exact_tabs_and_position_retirement(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    lead, s = await member(studio, a, "lead", "supervisor")
    c, q = await member(studio, a, "outside")
    project = (await create(a, await plan(a, "Demo", person_ids=[p, s])))["project_id"]
    endpoint = "projects/" + project + "/tools"
    await c.read(endpoint, 404)
    await b.read(endpoint + "?person_id=" + s, 403)
    await lead.read(endpoint + "?person_id=" + q, 404)
    for client in [a, b, lead]:
        state = await client.read(endpoint)
        assert all(r["level"] == "view" and not r["upload"] for r in state["tabs"])
    first = {
        "project_id": project,
        "kind": "position.save",
        "name": "Artist",
        "preset": "Custom",
        "person_ids": [p],
        "grants": [
            {"tab": "flow/upload", "level": "edit", "upload": True},
            {"tab": "writer/mood", "level": "edit", "create_module": True},
        ],
    }

    async def preview(client, proposal, status=200):
        policy = (await client.read(endpoint))["policy_version"]
        return await client.send_cmd("access-reviews", {**proposal, "base_version": policy}, status)

    await preview(b, first, 403)
    await preview(a, {**first, "preset": "Writer"}, 422)
    await preview(a, {**first, "person_ids": [q]}, 404)
    await preview(a, {**first, "grants": [{"tab": "flow/other", "level": "edit"}]}, 422)
    await preview(
        a, {**first, "grants": [{"tab": "writer/mood", "level": "view", "upload": True}]}, 422
    )
    save = await preview(lead, first)
    stale = await preview(a, first)
    rid = str(uuid4())
    receipt = await confirm(lead, save, rid)
    assert await confirm(lead, save, rid) == receipt
    assert (await lead.read("receipts/" + rid))["project_id"] == project
    await b.read("receipts/" + rid, 404)
    await confirm(a, stale, status=409)
    second = {
        **first,
        "name": "Critic",
        "grants": [
            {"tab": "flow/review", "level": "view", "comment": True},
            {"tab": "flow/upload", "level": "off"},
        ],
    }
    await confirm(a, await preview(a, second))
    matrix = await b.read(endpoint)
    assert not matrix["positions"] and not matrix["direct"]
    assert tab(matrix, "flow/upload")["upload"]
    assert tab(matrix, "flow/review")["level"] == "view" and tab(matrix, "flow/review")["comment"]
    assert tab(matrix, "flow/edit")["level"] == "off"
    assert not tab(matrix, "writer/mood")["upload"]
    assert (await a.read("projects/" + project + "/access?person_id=" + p))[0]["tabs"] == matrix[
        "tabs"
    ]
    manager = await lead.read(endpoint + "?person_id=" + p)
    for position in manager["positions"]:
        await confirm(
            lead,
            await preview(
                lead,
                {"kind": "position.retire", "project_id": project, "position_id": position["id"]},
            ),
        )
    assert all(t["level"] == "view" for t in (await b.read(endpoint))["tabs"])
    await confirm(
        a,
        await review(
            a, kind="project.rules", project_id=project, person_id=s, scope="node", effect="exclude"
        ),
    )
    await lead.read("receipts/" + rid, 404)
    await lead.read(endpoint, 404)


async def test_disabled_switch_preserves_direct_settings(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    project = (await create(a, await plan(a, "Demo", person_ids=[p])))["project_id"]
    url = "projects/" + project + "/tools"

    async def configure(**fields):
        await confirm(
            a, await review(a, kind="tools.configure", project_id=project, setting=fields)
        )

    await configure(
        target="participant",
        person_id=p,
        grants=[{"tab": "writer/write", "level": "edit", "export": True}],
    )
    assert tab(await b.read(url), "flow/edit")["level"] == "off"
    await configure(target="switch", tool="writer", enabled=False)
    assert tab(await b.read(url), "writer/write")["reason"] == "disabled"
    assert tab(await a.read(url), "writer/write")["level"] == "off"
    await configure(target="switch", tool="writer", enabled=True)
    assert tab(await b.read(url), "writer/write")["export"]
    assert not tab(await b.read(url), "writer/write")["upload"]
    await configure(target="participant", person_id=p, grants=[])
    assert tab(await b.read(url), "writer/write")["reason"] == "default"


async def test_original_people_teams_and_additive_tab_grants(studio):
    from test_locations import membership

    a = await admin_login(studio)
    b, p = await member(studio, a, "pencil")
    c, q = await member(studio, a, "lead", "supervisor")
    _, outside = await member(studio, a, "outside")
    film = await create(a, await plan(a, "Film", person_ids=[p, q]))
    room = film["space_id"]
    project = film["project_id"]
    path = "spaces/" + room
    tools = "projects/" + project + "/tools"
    seat = {
        "person_id": p,
        "title": "Art",
        "preset": "Storyboard artist",
        "writer": "View",
        "flow": "Edit",
    }
    detail = {"name": "Ink", "seats": [seat, {"person_id": q}], "lead": q}

    async def propose(user, fields, status=200, space=room):
        return await user.send_cmd(
            "access-reviews",
            {
                "kind": "space.team",
                "space_id": space,
                "base_version": (await user.read("spaces/" + space))["policy_version"],
                **fields,
            },
            status,
        )

    await propose(b, {"details": detail}, 403)
    await propose(a, {"details": {**detail, "seats": [seat, seat]}}, 422)
    await propose(c, {"details": {**detail, "seats": [{"person_id": outside}]}}, 404)
    change = await propose(c, {"details": detail})
    stale = await propose(a, {"details": detail})
    rid = str(uuid4())
    saved = await confirm(c, change, rid)
    assert saved == await confirm(c, change, rid)
    await confirm(a, stale, status=409)
    await propose(a, {"details": detail}, 409)
    [crew] = (await b.read(path))["teams"]
    assert crew["name"] == "Ink" and crew["seats"][0]["title"] == "Art"
    info = await a.read("projects/" + project)
    preview = await a.send_cmd(
        "project-reviews",
        {
            "kind": "edit",
            "project_id": project,
            "structure": info["structure"],
            "base_version": info["version"],
            "metadata": {
                "production": "Film",
                "description": "",
                "labels": ["Art", "Paint"],
                "runtime": None,
            },
        },
    )
    await create(a, preview)
    directory = await b.read("projects?purpose=directory")
    assert directory[0]["teams"] == [crew] and directory[0]["labels"] == ["Art", "Paint"]
    task_data = {
        "title": "Draw walk cycle",
        "owner_id": p,
        "crew_id": crew["id"],
        "production_department": "Art",
    }
    await a.send_cmd(path + "/tasks", {**task_data, "crew_id": str(uuid4())}, 409)
    await a.send_cmd(path + "/tasks", {**task_data, "production_department": "Missing"}, 422)
    task = await a.send_cmd(path + "/tasks", task_data, 201)
    task_path = "tasks/" + task["id"]
    assert task["crew_id"] == crew["id"] and task["production_department"] == "Art"
    edit = {"base_version": task["version"], "crew_id": None, "production_department": "Paint"}
    revised = await a.send_cmd(task_path, edit, method="PATCH")
    assert revised["crew_id"] is None and revised["production_department"] == "Paint"
    await a.send_cmd(task_path, edit, 409, method="PATCH")
    await a.send_cmd(
        task_path, {"base_version": revised["version"], "crew_id": crew["id"]}, method="PATCH"
    )
    level = await b.read(tools)
    assert tab(level, "flow/story")["level"] == "edit"
    assert (
        tab(level, "flow/edit")["level"] == "off" and tab(level, "writer/write")["level"] == "view"
    )
    assert not tab(level, "flow/story")["upload"]
    assert all(r["level"] == "edit" for r in (await c.read(tools))["tabs"])
    assert not (await a.read(tools))["positions"]
    direct = await review(
        a,
        kind="tools.configure",
        project_id=project,
        setting={
            "target": "participant",
            "person_id": p,
            "grants": [{"tab": "flow/edit", "level": "edit", "upload": True}],
        },
    )
    await confirm(a, direct)
    changed = {
        **detail,
        "name": "Finishing",
        "seats": [{**seat, "preset": "Custom", "tabs": ["flow/review"]}],
        "lead": None,
    }
    item = {"team_id": crew["id"]}
    await confirm(a, await propose(a, {**item, "details": changed}))
    updated = await b.read(tools)
    assert tab(updated, "flow/review")["level"] == "edit"
    assert tab(updated, "flow/edit")["upload"] and tab(updated, "flow/story")["level"] == "off"
    await confirm(a, await propose(a, item))
    assert not (await b.read(path))["teams"]
    assert (await b.read(task_path))["crew_id"] is None
    assert (await b.read(task_path))["owner_id"] == p
    assert tab(await b.read(tools), "flow/review")["level"] == "off"
    assert tab(await b.read(tools), "flow/edit")["upload"]
    await confirm(a, await review(a, kind="team.save", team_kind="group", name="Department"))
    team = (await a.read("divisions"))[0]["id"]
    await membership(a, team, q, "lead")
    await membership(a, team, p, "member")
    location = "divisions/" + team
    space = (await c.read(location))["id"]
    await confirm(c, await propose(c, {"details": detail}, space=space))
    assert (await b.read(location))["teams"][0]["lead"] == q
    assert tab(await b.read(tools), "flow/story")["level"] == "off"
    await membership(a, team, p, "none")
    assert len((await c.read(location))["teams"][0]["seats"]) == 1
