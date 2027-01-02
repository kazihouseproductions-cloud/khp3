from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan


async def test_scoped_navigation(studio):
    a = await admin_login(studio)
    b, person = await member(studio, a, "artist")
    private = (await b.read("bootstrap"))["general_space_id"]
    own = await b.send_cmd(
        "spaces/" + private + "/tasks", {"title": "Scene draft", "owner_id": person}, 201
    )
    parent = (await create(a, await plan(a, "Unlisted")))["project_id"]
    project = await create(a, await plan(a, "Scene", parent, person_ids=[person]))
    path = project["project_id"]
    shared = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "Scene setup", "owner_id": None}, 201
    )
    target = {"kind": "project", "id": path}
    assert await b.send_cmd("links/resolve", {**target, "id": parent}) is None
    await b.send_cmd("links/resolve", {"kind": "url", "id": "https://invalid.example"}, 422)
    assert (await b.send_cmd("links/resolve", target))["breadcrumb"] == "Scene"
    assert (await b.read("home"))["open_assignments"] == 1
    assert not (await a.read("home"))["assignments"]
    await b.send_cmd("me/recents", target)
    await b.send_cmd("me/recents", target)
    await b.send_cmd("me/recents", {"kind": "task", "id": shared["id"]})
    await a.send_cmd("me/recents", {"kind": "task", "id": own["id"]}, 404)
    assert not await a.read("me/recents")
    assert len(await b.read("me/recents")) == 2
    assert len(await a.send_cmd("search", {"text": "Scene"})) == 2
    rows = await b.send_cmd("search", {"text": "Scene"})
    assert len(rows) == 3 and "Unlisted" not in str(rows)
    await b.send_cmd("search", {"text": "Scene", "project_id": parent}, 404)
    await b.send_cmd("search", {"text": "Scene", "kinds": ["staff"]}, 422)
    response = await b.post(
        "search", json={"text": "Scene", "limit": 1}, headers={"X-Request-ID": str(uuid4())}
    )
    cursor = response.json()["meta"]["next_cursor"]
    assert cursor
    settings = await b.read("me/preferences?surface=home")
    fields = {
        "surface": "home",
        "base_version": settings["version"],
        "settings": {**settings["settings"], "show_recents": False},
    }
    rid = str(uuid4())
    for _ in range(2):
        assert (await b.send_cmd("me/preferences", fields, rid=rid, method="PATCH"))[
            "version"
        ] == "2"
    await b.send_cmd("me/preferences", fields, 409, method="PATCH")
    sheet = {
        "project": path,
        "person": person,
        "scope": "Open",
        "sort": "Task",
        "phase": "To do",
        "reverse": True,
    }
    choice = {
        **fields,
        "base_version": "2",
        "settings": {
            **fields["settings"],
            "sheetColumns": ["Stage", "Deadline"],
            "sheetFilters": sheet,
        },
    }
    for invalid in (
        {"sheetColumns": ["Deadline", "Deadline"]},
        {"sheetColumns": ["Unknown"]},
        {"sheetFilters": {**sheet, "sort": "other"}},
    ):
        await b.send_cmd(
            "me/preferences",
            {**choice, "settings": {**choice["settings"], **invalid}},
            422,
            method="PATCH",
        )
    await b.send_cmd(
        "me/preferences",
        {
            **choice,
            "settings": {**choice["settings"], "sheetFilters": {**sheet, "project": parent}},
        },
        404,
        method="PATCH",
    )
    changed = await b.send_cmd("me/preferences", choice, method="PATCH")
    assert changed["settings"]["sheetColumns"] == ["Stage", "Deadline"]
    assert (await b.read("me/preferences?surface=home"))["settings"]["sheetFilters"] == sheet
    assert (await a.read("me/preferences?surface=home"))["settings"]["sheetFilters"] is None
    assert not (await b.read("home"))["recents"]
    assert (await a.read("me/preferences?surface=home"))["settings"]["show_recents"]
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            project_id=path,
            person_id=person,
            scope="node",
            effect="exclude",
        ),
    )
    assert await b.send_cmd("links/resolve", target) is None
    assert not await b.read("me/recents")
    assert (await b.read("me/preferences?surface=home"))["settings"]["sheetFilters"] is None
    assert [r["id"] for r in await b.send_cmd("search", {"text": "Scene"})] == [own["id"]]
    await b.send_cmd("search", {"text": "Scene", "cursor": cursor}, 410)
    details = {"base_version": "1", "display_name": "New Artist", "introduction": "Synthetic"}
    await b.send_cmd("me", {**details, "role": "admin"}, 422, method="PATCH")
    assert (await b.send_cmd("me", details, method="PATCH"))["display_name"] == "New Artist"
    await b.send_cmd("me", details, 409, method="PATCH")
    assert (await b.read("me"))["introduction"] == "Synthetic"
    await b.read("admin/audit", 403)
    rows = await a.read("admin/audit?subject=" + person + "&start=2020-01-01&end=2060-01-01")
    assert rows and all(
        "reason" not in r and r["action"] not in ("editProfile", "createTask", "recordRecent")
        for r in rows
    )
    await a.read("admin/audit?start=2028-01-01&end=2027-01-01", 422)
