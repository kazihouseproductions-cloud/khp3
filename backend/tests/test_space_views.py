from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import DB


async def test_layout_hidden_overrides_and_lost_access(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    room = await create(a, await plan(a, "Main", person_ids=[p]))
    src = await create(a, await plan(a, "Restricted", person_ids=[p]))
    url = "spaces/" + room["space_id"] + "/layout"
    link = {
        "id": str(uuid4()),
        "kind": "directory",
        "source_id": src["space_id"],
        "width": "full",
        "folded": True,
    }
    hidden = {"id": str(uuid4()), "kind": "people", "source_id": room["space_id"]}
    body = {"base_version": "1", "shared_version": "1", "audience": "shared", "panels": [link]}
    await b.send_cmd(url, body, 403, method="PUT")
    await a.send_cmd(url, {**body, "panels": [link, link]}, 422, method="PUT")
    await a.send_cmd(url, body, method="PUT")
    initial = await b.read(url)
    assert initial["inherited"] and initial["panels"][0]["source_name"] == "Restricted"
    personal = {**body, "audience": "personal", "panels": [hidden]}
    await b.send_cmd(url, personal, 409, method="PUT")
    personal["shared_version"] = "2"
    rid = str(uuid4())
    saved = await b.send_cmd(url, personal, rid=rid, method="PUT")
    assert saved == await b.send_cmd(url, personal, rid=rid, method="PUT")
    assert (await b.read(url))["panels"][0]["kind"] == "people"
    assert (await a.read(url))["panels"][0]["kind"] == "directory"
    await a.send_cmd(
        url,
        {**body, "base_version": "2", "shared_version": "2", "hidden": ["people"]},
        method="PUT",
    )
    assert not (await b.read(url))["panels"]
    personal.update(base_version="2", shared_version="3")
    await b.send_cmd(url, personal, 403, method="PUT")
    await b.send_cmd(url, {**personal, "panels": None}, method="PUT")
    assert (await b.read(url))["inherited"]
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            project_id=src["project_id"],
            person_id=p,
            scope="node",
            effect="exclude",
        ),
    )
    after = await b.read(url)
    assert after["panels"][0]["source_id"] is None and "Restricted" not in str(after)
    assert src["space_id"] not in str(after)
    await b.send_cmd(url, {**personal, "base_version": "3", "panels": [link]}, 404, method="PUT")
    await a.read("spaces/" + (await b.read("bootstrap"))["general_space_id"] + "/layout", 404)


async def test_chart_is_planning_only(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    _, q = await member(studio, a, "lead", "supervisor")
    room = await create(a, await plan(a, "Studio", person_ids=[p, q]))
    url = "spaces/" + room["space_id"] + "/org-chart"
    chart = await a.read(url)
    one = {"person_id": p, "x": 45, "y": 36, "role": "Planner", "links": [q]}
    two = {"person_id": q, "x": 345, "y": 120}
    body = {
        "nodes": [one, two],
        "base_version": chart["version"],
        "policy_version": chart["policy_version"],
    }
    await b.send_cmd(url, body, 403, method="PUT")
    await a.send_cmd(url, {**body, "nodes": [one]}, 422, method="PUT")
    await a.send_cmd(
        url, {**body, "nodes": [one, {**two, "person_id": str(uuid4())}]}, 404, method="PUT"
    )
    await a.send_cmd(url, body, method="PUT")
    await a.send_cmd(url, body, 409, method="PUT")
    assert (await b.read(url))["nodes"][0] == one
    async with studio[2].begin() as conn:
        assert not await DB(conn).all("SELECT 1 FROM org.reporting_lines")
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            project_id=room["project_id"],
            person_id=q,
            scope="node",
            effect="exclude",
        ),
    )
    assert (await b.read(url))["nodes"] == [{**one, "links": []}]


async def test_vacant_positions_and_multiple_roles(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    _, q = await member(studio, a, "planner")
    room = await create(a, await plan(a, "Studio", person_ids=[p, q]))
    url = "spaces/" + room["space_id"] + "/org-chart"
    chart = await a.read(url)
    vacancy, assigned, second = [str(uuid4()) for _ in range(3)]
    unnamed = {
        "position_id": vacancy,
        "person_id": None,
        "x": 0,
        "y": 50,
        "role": "Open",
        "links": [assigned],
    }
    first = {
        "position_id": assigned,
        "person_id": q,
        "title": "Lead",
        "role": "Pencils",
        "x": 212,
        "y": 50,
        "links": [],
    }
    extra = {**first, "position_id": second, "role": "Layout", "x": 424}
    change = {
        "policy_version": chart["policy_version"],
        "base_version": chart["version"],
        "nodes": [unnamed, first, extra],
    }
    await a.send_cmd(url, change, 422, method="PUT")
    unnamed["title"] = "Background artist"
    await a.send_cmd(url, {**change, "nodes": [unnamed, first, first]}, 422, method="PUT")
    await a.send_cmd(
        url, {**change, "nodes": [{**unnamed, "links": [q]}, first]}, 422, method="PUT"
    )
    await b.send_cmd(url, change, 403, method="PUT")
    await a.send_cmd(url, change, method="PUT")
    assert (await b.read(url))["nodes"] == [unnamed, first, extra]
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            project_id=room["project_id"],
            person_id=q,
            scope="node",
            effect="exclude",
        ),
    )
    assert (await b.read(url))["nodes"] == [{**unnamed, "links": []}]
    after = await a.read(url)
    await a.send_cmd(
        url,
        {"nodes": [], "policy_version": after["policy_version"], "base_version": after["version"]},
        method="PUT",
    )
    assert (await b.read(url))["nodes"] == []
    async with studio[2].begin() as conn:
        assert not await DB(conn).all("SELECT 1 FROM org.reporting_lines")
