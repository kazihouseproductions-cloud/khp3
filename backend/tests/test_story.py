from uuid import UUID, uuid4

import pytest
from test_access import admin_login, member
from test_groups import settings
from test_projects import create, plan

from khp.core import COOKIE, Problem
from khp.live import authorize
from khp.sheet_live import Change, Join, exchange


async def artist(studio):
    admin = await admin_login(studio)
    creator, p = await member(studio, admin, "creator")
    peer, q = await member(studio, admin, "peer")
    item = await create(admin, await plan(admin, "Shoot", person_ids=[p, q]))
    for person in [p, q]:
        await settings(
            admin,
            item["project_id"],
            target="participant",
            person_id=person,
            grants=[{"tab": "flow/story", "level": "edit", "create_module": True, "export": True}],
        )
    group = await creator.send_cmd(
        "spaces/" + item["space_id"] + "/document-groups",
        {"kind": "flow", "slots": ["story"], "title": "Board"},
        201,
    )
    return admin, creator, peer, item, group["documents"][0]


async def room_for(studio, user, doc):
    engine = studio[0].state.engine
    token = user.cookies[COOKIE]
    auth = await authorize(engine, token, None)
    args = engine, token, auth[1]
    room, _ = await exchange(
        *args, None, Join(type="join", v=1, document=UUID(doc["id"]), generation=1, sequence=0)
    )

    async def send(operation, id, change_id=None, *, base_sequence=0, **fields):
        msg = Change.model_validate(
            {
                "type": "change",
                "v": 1,
                "room": room.id,
                "generation": 1,
                "changeId": change_id or uuid4(),
                "baseSequence": base_sequence,
                "edit": {"operation": operation, "id": id, **fields},
            }
        )
        _, out = await exchange(*args, room, msg)
        return out

    return send


async def checkpoint(user, path, sequence):
    return (await user.send_cmd(path + "/revisions", {"generation": 1, "sequence": sequence}, 201))[
        "id"
    ]


async def test_story_selection_and_reorder(studio):
    a, b, c, item, doc = await artist(studio)
    path = "documents/" + doc["id"]
    assert doc["engine"] == "SceneFlow" and doc["slot"] == "story"
    assert not await b.read("documents?kind=sheet")
    assert len(await b.read("documents?kind=story")) == 1
    left, right = await room_for(studio, b, doc), await room_for(studio, c, doc)
    shot, p1, p2, cid = map(str, [uuid4(), uuid4(), uuid4(), uuid4()])
    append = await left("shot.append", shot, cid, panel=p1, scene="3", description="Arrival")
    assert (
        append[0]
        == (await left("shot.append", shot, cid, panel=p1, scene="3", description="Arrival"))[0]
    )
    with pytest.raises(Problem):
        await left("panel.append", p1, shot=shot)
    await left("panel.append", p2, shot=shot, frames=10)
    edits = await right("panel.caption", p2, value="Walk")
    assert [e["sequence"] for e in edits if e["type"] == "applied"] == [1, 2, 3]
    first = await checkpoint(b, path, 3)
    sources = path + "/sources"
    old = await c.read(sources + "?revision_id=" + first)
    assert [(e["id"], e["first_frame"], e["end_frame"]) for e in old] == [
        (shot, 0, 34),
        (p1, 0, 24),
        (p2, 24, 34),
    ]
    assert (
        await b.read(sources + "?revision_id=" + first + "&parent_id=" + shot + "&search=Walk")
    ) == [old[2]]
    choose = {
        "revision_id": first,
        "source_id": p2,
        "kind": "range",
        "loop": True,
        "fps": 24,
        "first_frame": 26,
        "end_frame": 33,
    }
    for invalid in [
        {"fps": 25},
        {"first_frame": 23},
        {"end_frame": 35},
        {"kind": "frame"},
        {"kind": "whole"},
    ]:
        await b.send_cmd(path + "/selections", {**choose, **invalid}, 422)
    rid = str(uuid4())
    pin = await b.send_cmd(path + "/selections", choose, 201, rid)
    assert pin == await b.send_cmd(path + "/selections", choose, 201, rid)
    url = "selections/" + pin["id"]
    assert pin == await a.read(url)
    await left("panel.move", p2, after=None, before=p1, previous=p1)
    assert (await c.read(url))["pending_changes"]
    with pytest.raises(Problem):
        await right("panel.move", p2, after=None, before=p1, previous=p1)
    await right("panel.caption", p2, value="Run")
    assert (await b.read(path + "/history"))[0]["prior"]["value"]["value"] == "Walk"
    second = await checkpoint(c, path, 5)
    updated = await b.read(url)
    assert updated["original"] == old[2]
    assert updated["current"]["label"] == "Run"
    assert updated["current_range"] == {"first_frame": 2, "end_frame": 9, "fps": 24}
    assert updated["current"] == await b.read(sources + "/" + p2 + "?revision_id=" + second)
    await right("panel.retime", p2, previous=10, frames=5)
    with pytest.raises(Problem):
        await left("panel.retime", p2, previous=10, frames=2)
    await checkpoint(c, path, 6)
    assert (await b.read(url))["current_range"] is None
    copied = await b.send_cmd(
        path + "/copies", {"space_id": item["space_id"], "revision_id": first, "title": "Copy"}, 201
    )
    copy = "documents/" + copied["id"] + "/sources"
    assert not {s["id"] for s in await b.read(copy + "?revision_id=" + copied["checkpoint_id"])} & {
        shot,
        p1,
        p2,
    }
    await b.read(copy + "/" + p2 + "?revision_id=" + first, 404)
    await settings(a, item["project_id"], target="switch", tool="flow", enabled=False)
    await b.read(url, 404)
    await b.read(sources + "?revision_id=" + first, 404)
    await b.read("receipts/" + rid, 404)
    with pytest.raises(Problem):
        await left("panel.camera", p1, value="Wide")


async def test_story_format_and_parent(studio):
    a, b, c, item, doc = await artist(studio)
    body = {"title": "Second", "kind": "story"}
    personal = await b.send_cmd(
        "spaces/" + (await b.read("bootstrap"))["general_space_id"] + "/documents", body, 201
    )
    assert (
        personal["project_id"] is None
        and personal["owner_id"] == (await b.read("session"))["person_id"]
    )
    await c.read("documents/" + personal["id"], 404)
    await a.read("documents/" + personal["id"], 404)
    root = "spaces/" + item["space_id"]
    await a.send_cmd(root + "/documents", body, 403)
    await b.send_cmd(root + "/documents", {**body, "group_id": doc["group_id"]}, 409)
    new = await b.send_cmd(root + "/documents", body, 201)
    assert new["group_id"] is None and new["id"] != doc["id"]
    send = await room_for(studio, c, new)
    with pytest.raises(Problem):
        await send("row.append", uuid4())
    await send("shot.append", uuid4(), panel=uuid4(), scene="1")
    assert not await c.read(
        "documents/" + new["id"] + "/sources?revision_id=" + new["checkpoint_id"]
    )
