from uuid import UUID, uuid4

import pytest
from test_access import admin_login, confirm, member, review
from test_projects import create, plan
from test_studio import share

from khp.core import COOKIE, Problem
from khp.live import authorize
from khp.sheet_live import Join, exchange


async def settings(a, project, **fields):
    return await confirm(
        a, await review(a, project_id=project, kind="tools.configure", setting=fields)
    )


async def grant(a, project, person, level="edit", create_module=True):
    return await settings(
        a,
        project,
        target="participant",
        person_id=person,
        grants=[
            {
                "tab": "writer/sheets",
                "level": level,
                "create_module": create_module,
                "export": level == "edit",
            }
        ],
    )


async def test_group_slots_and_live_switch(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "outside")
    item = await create(a, await plan(a, "Film", person_ids=[p]))
    project = item["project_id"]
    root = "spaces/" + item["space_id"]
    url = root + "/document-groups"
    body = {"title": "Plan", "kind": "writer", "slots": ["sheets"]}
    await c.read(url, 404)
    await a.send_cmd(url, body, 403)
    await grant(a, project, p, create_module=False)
    await b.send_cmd(url, body, 403)
    await grant(a, project, p)
    rid = str(uuid4())
    group = await b.send_cmd(url, body, 201, rid)
    assert group == await b.send_cmd(url, body, 201, rid)
    second = await b.send_cmd(url, body, 201)
    assert group["id"] != second["id"]
    assert len(await a.read(url)) == 2
    assert len(await b.read(root + "/entries?kind=group")) == 2
    group_url = "document-groups/" + group["id"]
    await c.read(group_url, 404)
    await b.read(group_url + "?tab=flow%2Fview", 404)
    [sheet] = group["documents"]
    doc = "documents/" + sheet["id"]
    assert not sheet["can_share"] and sheet["can_edit"]
    await share(b, sheet["id"], q, "edit", True)
    assert (await a.read(doc))["can_edit"] is False
    await b.send_cmd(
        root + "/documents", {"title": "Duplicate", "kind": "sheet", "group_id": group["id"]}, 409
    )
    assert not await c.read("documents")
    original = doc + "/checkpoints/" + sheet["checkpoint_id"]
    await c.read(original, 404)
    assert len(await a.read("documents?group_id=" + group["id"])) == 1
    assert not await a.read("documents?standalone=true")
    patch = {"base_version": group["version"], "title": "Renamed"}
    await a.send_cmd(group_url, patch, 403, method="PATCH")
    renamed = await b.send_cmd(group_url, patch, method="PATCH")
    assert renamed["title"] == "Renamed"
    assert any(r["name"] == "Renamed" for r in await b.read(root + "/entries"))
    await b.send_cmd(group_url, patch, 409, method="PATCH")
    engine = studio[0].state.engine
    token = b.cookies[COOKIE]
    actor = await authorize(engine, token, None)
    join = Join(type="join", v=1, document=UUID(sheet["id"]), generation=1, sequence=0)
    room, messages = await exchange(engine, token, actor[1], None, join)
    assert messages[-1]["edit"]
    await settings(a, project, target="switch", tool="writer", enabled=False)
    with pytest.raises(Problem):
        await exchange(engine, token, actor[1], room, None)
    for client in [a, b]:
        assert not await client.read(url)
        assert not await client.read(root + "/entries")
        assert not await client.read("documents")
        for denied in (doc, group_url, original, doc + "/history"):
            await client.read(denied, 404)
    await b.read("receipts/" + rid, 404)
    await settings(a, project, target="switch", tool="writer", enabled=True)
    assert (await a.read(group_url))["documents"][0]["id"] == sheet["id"]
    assert (await b.read("receipts/" + rid))["group_id"] == group["id"]
    await grant(a, project, p, "view", False)
    assert not (await b.read(doc))["can_edit"]
    await b.send_cmd(doc, {"base_version": "1", "title": "Overwrite"}, 404, method="PATCH")
    await confirm(
        a,
        await review(
            a, kind="project.rules", project_id=project, person_id=p, scope="node", effect="exclude"
        ),
    )
    await b.read(doc, 404)
    await b.read(original, 404)
    await b.read(group_url, 404)


async def test_standalone_creation_and_copy(studio):
    a = await admin_login(studio)
    p = (await a.read("session"))["person_id"]
    item = await create(a, await plan(a, "Work"))
    root = "spaces/" + item["space_id"]
    await grant(a, item["project_id"], p)
    sheet = await a.send_cmd(root + "/documents", {"kind": "sheet", "title": "Work"}, 201)
    doc = "documents/" + sheet["id"]
    body = {"revision_id": sheet["checkpoint_id"], "title": "Copy", "space_id": item["space_id"]}
    await a.send_cmd(
        doc + "/copies", {**body, "space_id": (await a.read("bootstrap"))["general_space_id"]}, 403
    )
    restored = await a.send_cmd(doc + "/copies", body, 201)
    assert restored["id"] != sheet["id"]
    assert len(await a.read(root + "/entries")) == 2
    assert len(await a.read("documents?standalone=true")) == 2
    assert not await a.read("documents?shared_with_me=true")


async def test_folder_creation_and_rollback(studio):
    a = await admin_login(studio)
    artist, p = await member(studio, a, "artist")
    me = (await a.read("session"))["person_id"]
    project = await create(a, await plan(a, "Sequence", person_ids=[p]))
    await grant(a, project["project_id"], me)
    await grant(a, project["project_id"], p)
    space = project["space_id"]
    base = "spaces/" + space
    entries = base + "/entries"
    root = await a.send_cmd(entries, {"name": "Production", "kind": "folder"}, 201)
    folder = await a.send_cmd(
        entries, {"name": "Layouts", "kind": "folder", "parent_id": root["directory_id"]}, 201
    )
    parent = folder["directory_id"]
    docs = base + "/documents"
    groups = base + "/document-groups"
    single = {"parent_id": parent, "kind": "sheet", "title": "Timing"}
    group = {"parent_id": parent, "kind": "writer", "title": "Layouts", "slots": ["sheets"]}
    await artist.send_cmd(docs, single, 403)
    await artist.send_cmd(groups, group, 403)
    await a.send_cmd(docs, {**single, "parent_id": str(uuid4())}, 404)
    await a.send_cmd(groups, {**group, "parent_id": str(uuid4())}, 404)
    assert not await a.read("documents?space_id=" + space)
    assert not await a.read(groups)
    rid = str(uuid4())
    saved = await a.send_cmd(docs, single, 201, rid)
    assert saved == await a.send_cmd(docs, single, 201, rid)
    made = await a.send_cmd(groups, group, 201)
    children = await artist.read(entries + "?parent_id=" + parent)
    assert {child["target_id"] for child in children} == {saved["id"], made["id"]}
    assert all(
        [p["name"] for p in child["path"]] == ["Production", "Layouts"] for child in children
    )
    await a.send_cmd(docs, {**single, "group_id": made["id"]}, 422)
    await a.send_cmd(docs, {**single, "parent_id": children[0]["id"]}, 404)
    assert len(await a.read("documents?space_id=" + space)) == 2


async def test_private_project_link_keeps_the_general_audience(studio):
    from test_studio import make_sheet

    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    other, q = await member(studio, a, "guest")
    project = await create(a, await plan(a, "Layouts", person_ids=[p]))
    target = project["project_id"]
    doc = await make_sheet(b)
    path = "documents/" + doc["id"]
    tag = path + "/project"
    body = {"base_version": doc["version"], "project_id": target}
    await b.send_cmd(tag, body, 403, method="PUT")
    await grant(a, target, p)
    assert (await b.read(path))["placement_project_ids"] == [target]
    rid = str(uuid4())
    saved = await b.send_cmd(tag, body, method="PUT", rid=rid)
    assert saved == await b.send_cmd(tag, body, method="PUT", rid=rid)
    assert saved["linked_project_id"] == target and saved["project_id"] is None
    assert saved["space_id"] == doc["space_id"] and saved["checkpoint_id"] == doc["checkpoint_id"]
    assert (await b.read("documents"))[0]["linked_project_id"] == target
    await b.send_cmd(tag, body, 409, method="PUT")
    await a.read(path, 404)
    assert not await a.read("documents?space_id=" + project["space_id"])
    await share(b, doc["id"], q, "edit")
    peer = await other.read(path)
    assert peer["can_edit"] and peer["linked_project_id"] is None
    await other.send_cmd(
        tag, {"base_version": peer["version"], "project_id": None}, 403, method="PUT"
    )
    await grant(a, target, p, "off", False)
    current = await b.read(path)
    assert current["linked_project_id"] is None
    unlinked = await b.send_cmd(
        tag, {"base_version": current["version"], "project_id": None}, method="PUT"
    )
    assert (
        unlinked["linked_project_id"] is None and unlinked["checkpoint_id"] == doc["checkpoint_id"]
    )
    await grant(a, target, p)
    assert (await b.read(path))["linked_project_id"] is None
    assert (await other.read(path))["can_edit"]


async def test_personal_creative_groups(studio):
    administrator = await admin_login(studio)
    owner, _ = await member(studio, administrator, "screenwriter")
    viewer, person = await member(studio, administrator, "observer")
    root = "spaces/" + (await owner.read("bootstrap"))["general_space_id"]
    path = root + "/document-groups"
    await administrator.read(path, 404)
    for family, slots in [
        ("writer", ["write", "mood", "sheets", "word", "slides"]),
        ("flow", ["story", "edit"]),
    ]:
        body = {"title": "Independent", "kind": family, "slots": slots}
        rid = str(uuid4())
        await viewer.send_cmd(path, body, 404)
        group = await owner.send_cmd(path, body, 201, rid)
        assert group == await owner.send_cmd(path, body, 201, rid)
        assert group["project_id"] is None and group["can_edit"]
        assert {d["slot"] for d in group["documents"]} == set(slots)
        dupe = await owner.send_cmd(path, body, 201)
        assert group["id"] != dupe["id"]
        key = group["id"]
        link = "document-groups/" + key
        await viewer.read(link, 404)
        await administrator.read(link, 404)
        for doc in group["documents"]:
            assert doc["can_edit"] and doc["can_share"]
            endpoint = "documents/" + doc["id"]
            await viewer.read(endpoint, 404)
            snapshot = await owner.read(endpoint + "/checkpoints/" + doc["checkpoint_id"])
            assert snapshot["content"]["format"].split("/")[0] == doc["kind"]
            await owner.send_cmd(
                endpoint + "/revisions", {"generation": 1, "sequence": 0, "label": "Private"}, 201
            )
        chosen = next(doc for doc in group["documents"] if doc["slot"] == slots[0])
        await share(owner, chosen["id"], person, "view")
        visible = await viewer.read("documents?group_id=" + key)
        assert [d["id"] for d in visible] == [chosen["id"]]
        assert not visible[0]["can_edit"]
        await viewer.read(link, 404)
        await share(owner, chosen["id"], person, "edit")
        await viewer.send_cmd(
            "documents/" + chosen["id"] + "/revisions",
            {"generation": 1, "sequence": 0, "label": "Shared"},
            201,
        )
        await share(owner, chosen["id"], person, "remove")
        await viewer.read("documents/" + chosen["id"], 404)
        assert not await viewer.read("documents?group_id=" + key)
    assert len(await owner.read(path)) == 4
