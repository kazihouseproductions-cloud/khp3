import asyncio
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan


def card(kind="note", title="Note", **kw):
    return {"kind": kind, "id": str(uuid4()), "title": title, "x": 10, "y": 20, **kw}


async def test_private_board_graph(studio):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "artist")
    path = "me/boards"
    rid = str(uuid4())
    new = {"title": "Ideas", "folder": "Concepts"}
    board = await b.send_cmd(path, new, 201, rid=rid)
    assert await b.send_cmd(path, new, 201, rid=rid) == board
    assert not await a.read(path)
    assert len(await b.read(path + "?folder=Concepts&search=ideas")) == 1
    url = path + "/" + board["id"]
    await a.read(url, 404)
    await a.read("receipts/" + rid, 404)
    folder = card("folder", "Plans")
    sub = card("folder", "Children", parent_id=folder["id"])
    note = card(parent_id=sub["id"])

    async def send(version, action, status=200, rid=None, **kw):
        return await b.send_cmd(
            url,
            {"base_version": str(version), "change": {"action": action, **kw}},
            status,
            rid=rid,
            method="PATCH",
        )

    rid = str(uuid4())
    pair = await asyncio.gather(*[send(1, "add", rid=rid, card=folder) for _ in range(2)])
    assert pair[0] == pair[1] and len(pair[0]["cards"]) == 1
    await send(1, "add", 409, card=sub)
    await send(2, "add", card=sub)
    await send(3, "edit", 422, card={**folder, "parent_id": sub["id"]})
    await send(3, "add", card=note)
    await send(4, "add", 422, card=card("date"))
    other = await b.send_cmd(path, new, 201)
    separate = card()
    await b.send_cmd(
        path + "/" + other["id"],
        {"base_version": "1", "change": {"action": "add", "card": separate}},
        method="PATCH",
    )
    await send(4, "connect", 422, a=note["id"], b=separate["id"])
    result = await send(4, "connect", a=folder["id"], b=note["id"])
    assert len(result["edges"]) == 1
    await send(5, "connect", 409, a=note["id"], b=folder["id"])
    result = await send(5, "remove", card_id=sub["id"])
    assert next(r for r in result["cards"] if r["id"] == note["id"])["parent_id"] == folder["id"]
    result = await send(6, "remove", card_id=folder["id"])
    assert not result["edges"] and result["cards"][0]["parent_id"] is None
    result = await send(7, "rename", title="New", folder="Archived")
    assert await b.read(url) == result and result["folder"] == "Archived"


async def test_card_follows_current_task_authority(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    project = await create(a, await plan(a, "Chapter", person_ids=[p]))
    item = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "Layout", "owner_id": None}, 201
    )
    board = await b.send_cmd("me/boards", {"title": "Private"}, 201)
    url = "me/boards/" + board["id"]
    ref = card("task", "My alias", source_id=item["id"])
    data = {"base_version": "1", "change": {"action": "add", "card": ref}}
    result = await b.send_cmd(url, data, method="PATCH")
    assert result["cards"][0]["source_title"] == "Layout"
    assert (await a.read("tasks/" + item["id"]))["version"] == "1"
    await a.send_cmd(
        "tasks/" + item["id"],
        {"base_version": "1", "changes": {"title": "Revised", "progress_override": 65}},
        method="PATCH",
    )
    [current] = (await b.read(url))["cards"]
    assert (
        current["title"] == "My alias"
        and current["source_title"] == "Revised"
        and current["progress"] == 65
    )
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=p,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    hidden = await b.read(url)
    assert (
        "Revised" not in str(hidden)
        and item["id"] not in str(hidden)
        and hidden["cards"][0]["progress"] is None
    )
    await b.send_cmd(
        url, {"base_version": "2", "change": {"action": "edit", "card": ref}}, 404, method="PATCH"
    )


async def test_reversible_board_and_folder_history(studio):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "artist")
    path = "me/boards"
    board = await b.send_cmd(path, {"title": "Storyboard"}, 201)
    url = path + "/" + board["id"]

    async def change(version, action, status=200, rid=None, **kw):
        return await b.send_cmd(
            url,
            {"base_version": str(version), "change": {"action": action, **kw}},
            status,
            rid=rid,
            method="PATCH",
        )

    await change(1, "redo", 409)
    folder, note = card("folder", "Frames"), card("note", "Night")
    note["parent_id"] = folder["id"]
    await change(1, "add", card=folder)
    await change(2, "add", card=note)
    graph = await change(3, "connect", a=folder["id"], b=note["id"])
    empty = await change(4, "remove", card_id=folder["id"])
    assert not empty["edges"] and empty["cards"][0]["parent_id"] is None
    restored = await change(5, "undo")
    assert restored["edges"] == graph["edges"] and restored["cards"] == graph["cards"]
    assert restored["undo_label"] == "card connection" and restored["redo_label"] == "card edit"
    await change(6, "undo")
    assert not (await b.read(url))["edges"]
    assert (await change(7, "redo"))["edges"] == graph["edges"]
    assert not (await change(8, "redo"))["edges"]
    await change(9, "undo")
    rid = str(uuid4())
    removed = await change(10, "archive", rid=rid)
    assert removed == await change(10, "archive", rid=rid)
    assert removed["removed"] and removed["cards"] == [] and removed["edges"] == []
    assert not await b.read(path)
    assert (await b.read(path + "?include_removed=true"))[0]["undo_label"] == "board removal"
    assert not await a.read(path + "?include_removed=true")
    await b.read(url, 404)
    await a.send_cmd(
        url, {"base_version": "11", "change": {"action": "restore"}}, 404, method="PATCH"
    )
    await change(11, "rename", 404, title="Invalid")
    await change(10, "undo", 409)
    restored = await change(11, "undo")
    assert restored["cards"] == graph["cards"] and restored["edges"] == graph["edges"]
    assert (await change(12, "redo"))["removed"]
    await change(13, "restore")
    assert (await change(14, "rename", title="Updated"))["redo_label"] is None
    await change(15, "redo", 409)
    assert (await change(15, "undo"))["title"] == "Storyboard"
    assert (await change(16, "edit", card={**note, "x": 123}))["undo_label"] == "card move"
    assert (await change(17, "undo"))["cards"] == graph["cards"]


async def test_reviewed_board_restore(studio):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "designer")
    folder = card("folder", "Folder")
    note = card(title="Stone", parent_id=folder["id"])
    other = card(title="River")
    edge = {"a": note["id"], "b": other["id"]}
    path = "me/boards"
    batch = {"title": "Layout", "cards": [note, folder, other], "edges": [edge]}
    for change in [
        {"edges": [edge, {"a": edge["b"], "b": edge["a"]}]},
        {"cards": [{**folder, "parent_id": folder["id"]}]},
        {"cards": [note]},
    ]:
        await b.send_cmd(path, {**batch, **change}, 422)
    await b.send_cmd(path, {**batch, "cards": [card("project", source_id=str(uuid4()))]}, 404)
    assert not await b.read(path)
    request = str(uuid4())
    saved = await b.send_cmd(path, batch, 201, request)
    assert len(saved["cards"]) == 3 and len(saved["edges"]) == 1
    assert (await b.send_cmd(path, batch, 201, request))["id"] == saved["id"]
    assert not await a.read(path)
    url = path + "/" + saved["id"]
    await a.read(url, 404)
    assert (
        await b.send_cmd(url, {"base_version": "1", "change": {"action": "undo"}}, method="PATCH")
    )["removed"]
    again = await b.send_cmd(
        url, {"base_version": "2", "change": {"action": "redo"}}, method="PATCH"
    )
    assert not again["removed"] and len(again["cards"]) == 3 and again["edges"] == saved["edges"]
