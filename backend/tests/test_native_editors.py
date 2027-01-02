"""Native Studio uses existing rooms, RLS, exact tab grants and immutable checkpoints."""

import json
from uuid import UUID, uuid4

import pytest
from pydantic import ValidationError
from test_access import admin_login, member
from test_story import artist, checkpoint
from test_studio import share

from khp.core import COOKIE, Problem
from khp.live import authorize
from khp.sheet_live import Change, Join, exchange
from khp.writing import WritingEdit


async def channel(studio, user, card):
    engine = studio[0].state.engine
    token = user.cookies[COOKIE]
    auth = await authorize(engine, token, None)
    args = engine, token, auth[1]
    room, _ = await exchange(
        *args, None, Join(type="join", v=1, document=UUID(card["id"]), generation=1, sequence=0)
    )

    async def send(base, edit, change=None):
        msg = Change.model_validate_json(
            json.dumps(
                {
                    "type": "change",
                    "v": 1,
                    "room": str(room.id),
                    "generation": 1,
                    "changeId": str(change or uuid4()),
                    "baseSequence": base,
                    "edit": edit,
                }
            )
        )
        return (await exchange(*args, room, msg))[1]

    return send


async def test_writing_history_and_permissions(studio):
    owner = await admin_login(studio)
    peer, person = await member(studio, owner, "coauthor")
    space = (await owner.read("bootstrap"))["general_space_id"]
    for kind, value in [
        (
            "script",
            {
                "kind": "block",
                "type": "Dialogue",
                "text": "River",
                "runs": [
                    {"insert": "River", "attributes": {"italic": True, "highlight": "#ccaa33"}}
                ],
            },
        ),
        (
            "word",
            {
                "kind": "paragraph",
                "runs": [{"insert": "River", "attributes": {"bold": True}}],
                "align": "center",
            },
        ),
        ("slides", {"kind": "slide", "title": "River", "body": "Boat"}),
    ]:
        doc = await owner.send_cmd(
            "spaces/" + space + "/documents", {"kind": kind, "title": "Native " + kind}, 201
        )
        path = "documents/" + doc["id"]
        await peer.read(path, 404)
        snap = path + "/checkpoints/" + doc["checkpoint_id"]
        old = (await owner.read(snap))["content"]["entries"][0]
        await share(owner, doc["id"], person, "edit")
        local = await channel(studio, owner, doc)
        remote = await channel(studio, peer, doc)
        row = {**value, "id": old["id"]}
        body = {
            "operation": "writer.splice",
            "before": None,
            "after": None,
            "remove": [old["id"]],
            "entries": [row],
        }
        rid = uuid4()
        first = await local(0, body, rid)
        assert first[0] == (await local(0, body, rid))[0]
        with pytest.raises(Problem):
            await remote(0, body)
        with pytest.raises(Problem):
            await remote(1, {**body, "entries": [row, row]})
        with pytest.raises(Problem):
            await remote(1, {**body, "remove": []})
        next_row = {**row, "id": str(uuid4())}
        changes = await remote(1, {**body, "after": row["id"], "entries": [next_row], "remove": []})
        assert [x["sequence"] for x in changes if x["type"] == "applied"] == [1, 2]
        revision = await checkpoint(owner, path, 2)
        assert (await owner.read(snap))["content"]["entries"] == [old]
        data = (await peer.read(path + "/checkpoints/" + revision))["content"]
        assert data["format"] == kind + "/1"
        if kind == "script":
            assert data["entries"][0]["runs"] == value["runs"]
            with pytest.raises(ValidationError):
                WritingEdit.model_validate_json(
                    json.dumps({**body, "entries": [{**row, "text": "Wrong"}]})
                )
        assert [r["id"] for r in data["entries"]] == [row["id"], next_row["id"]]
        assert len(await peer.read(path + "/history")) == 2
        await share(owner, doc["id"], person, "view")
        with pytest.raises(Problem):
            await remote(2, body)
        assert (await peer.read(path))["sequence"] == 2


async def test_shot_metadata_and_remove(studio):
    _, owner, peer, _, card = await artist(studio)
    send = await channel(studio, owner, card)
    shot, one, two = [str(uuid4()) for _ in range(3)]
    await send(0, {"operation": "shot.append", "id": shot, "panel": one, "scene": "3"})
    await send(1, {"operation": "panel.append", "id": two, "shot": shot})
    change = {
        "operation": "shot.direction",
        "id": shot,
        "scene": "4",
        "direction": {
            "location": "River",
            "action": "Walk",
            "tags": ["Dawn"],
            "follow71": True,
            "passages": [{"id": str(uuid4()), "start": 0, "end": 4, "text": "Walk"}],
        },
    }
    with pytest.raises(Problem):
        await send(1, change)
    await send(2, change)
    path = "documents/" + card["id"]
    settings = {
        "operation": "story.settings",
        "id": card["id"],
        "fps": 30,
        "width": 1920,
        "timeMode": "Seconds",
    }
    with pytest.raises(Problem):
        await send(3, {**settings, "id": str(uuid4())})
    await send(3, settings)
    await send(
        4,
        {
            "operation": "panel.motion",
            "id": one,
            "motion": {"cameraB": {"zoom": 2.5, "x": 16}, "speed": 1.5},
        },
    )
    first = await checkpoint(owner, path, 5)
    await send(5, {"operation": "panel.remove", "id": two})
    with pytest.raises(Problem):
        await send(6, {"operation": "panel.remove", "id": one})
    await send(6, {"operation": "shot.remove", "id": shot})
    second = await checkpoint(owner, path, 7)
    older = (await peer.read(path + "/checkpoints/" + first))["content"]["shots"][0]
    assert len(older["panels"]) == 2 and older["scene"] == "4"
    assert older["direction"]["action"] == "Walk"
    assert older["direction"]["passages"][0]["text"] == "Walk" and older["direction"]["follow71"]
    assert older["panels"][0]["frames"] == 30
    assert older["panels"][0]["motion"]["cameraB"]["zoom"] == 2.5
    assert (await peer.read(path + "/checkpoints/" + first))["content"]["timeMode"] == "Seconds"
    assert not (await peer.read(path + "/checkpoints/" + second))["content"]["shots"]


async def test_script_excerpt_and_clear(studio):
    _, owner, peer, _, card = await artist(studio)
    send = await channel(studio, owner, card)
    path = "documents/" + card["id"]
    line = {"id": str(uuid4()), "type": "Action", "text": "The boat arrives."}
    script = {"name": "River.fountain", "rows": [line]}
    source = {"operation": "story.script", "id": card["id"], "script": script}
    with pytest.raises(Problem):
        await send(0, {**source, "script": {**script, "rows": [line, line]}})
    await send(0, source)
    first = await checkpoint(owner, path, 1)
    with pytest.raises(Problem):
        await send(0, {**source, "script": None})
    await send(1, {**source, "script": None})
    second = await checkpoint(owner, path, 2)
    assert (await peer.read(path + "/checkpoints/" + first))["content"]["script"] == script
    assert (await peer.read(path + "/checkpoints/" + second))["content"]["script"] is None


def test_rich_text_rejects_unrecognized_marks():
    with pytest.raises(ValidationError):
        WritingEdit.model_validate(
            {
                "after": None,
                "before": None,
                "remove": [],
                "entries": [
                    {
                        "kind": "paragraph",
                        "id": uuid4(),
                        "runs": [{"insert": "x", "attributes": {"script": "url"}}],
                    }
                ],
            }
        )


async def test_writer_materials_import_copy_and_history(studio):
    owner = await admin_login(studio)
    peer, person = await member(studio, owner, "reviewer")
    session = await owner.read("session")
    actor = session["person_id"]
    space = (await owner.read("bootstrap"))["general_space_id"]
    endpoint = "spaces/" + space + "/documents"
    old, ref, plan, scene = [str(uuid4()) for _ in range(4)]
    source = {
        "format": "script/1",
        "entries": [
            {
                "id": old,
                "kind": "block",
                "type": "Scene Heading",
                "text": "EXT. RIVER - DAY",
                "info": {
                    "sceneNumber": "7A",
                    "sceneColors": "#cbabab",
                    "sceneTitles": "The ferry",
                    "bookmarks": "Find this again",
                    "synopses": "Departure",
                    "notes": [
                        {
                            "id": str(uuid4()),
                            "author": "Writer",
                            "body": "Check timing",
                            "createdAt": "2027-01-01",
                            "resolved": False,
                        }
                    ],
                    "cuts": [
                        {
                            "key": str(uuid4()),
                            "id": actor,
                            "name": "Writer",
                            "color": "#aabbcc",
                            "at": 1,
                            "time": 12,
                            "body": "a",
                        }
                    ],
                },
            }
        ],
        "materials": {"layout": {"kind": "layout", "sceneNumberLocked": True}},
    }
    body = {"title": "Imported", "kind": "script", "screenplay": source}
    await owner.send_cmd(endpoint, {**body, "kind": "word"}, 422)
    await owner.send_cmd(
        endpoint,
        {
            **body,
            "screenplay": {
                **source,
                "materials": {
                    actor: {
                        "kind": "revision",
                        "name": "Impersonated",
                        "on": True,
                        "color": "#112233",
                    }
                },
            },
        },
        422,
    )
    doc = await owner.send_cmd(endpoint, body, 201)
    path = "documents/" + doc["id"]
    snap = path + "/revisions/" + doc["checkpoint_id"]
    initial = (await owner.read(snap))["content"]
    block = initial["entries"][0]
    assert block["id"] != old and block["info"]["sceneNumber"] == "7A"
    assert block["info"]["notes"][0]["body"] == "Check timing"
    await peer.read(snap, 404)
    await share(owner, doc["id"], person, "edit")
    send = await channel(studio, owner, doc)
    other = await channel(studio, peer, doc)

    def material(key, value):
        return {"operation": "writer.material", "key": key, "material": value}

    profile = material(
        actor, {"kind": "revision", "name": "Writer", "on": True, "color": "#aabbcc"}
    )
    with pytest.raises(Problem):
        await other(0, profile)
    await send(0, profile)
    memo = material(
        ref,
        {
            "kind": "reference",
            "title": "Memo",
            "rank": 1024,
            "body": [
                {
                    "runs": [{"insert": "Night", "attributes": {"bold": True}}],
                    "list": {"kind": "bullet", "depth": 1},
                }
            ],
        },
    )
    await send(1, memo)
    with pytest.raises(Problem):
        await other(1, material(ref, None))
    outline = material(
        plan,
        {
            "kind": "treatment",
            "title": "Act I",
            "overview": "The bank",
            "rank": 1024,
            "scenes": [
                {
                    "id": scene,
                    "title": "Launch",
                    "rank": 1024,
                    "synopsis": "The crossing",
                    "color": "#33aa22",
                }
            ],
        },
    )
    await other(2, outline)
    saved = await checkpoint(owner, path, 3)
    result = (await peer.read(path + "/revisions/" + saved))["content"]
    assert result["materials"][ref]["body"][0]["list"]["depth"] == 1
    assert result["materials"][plan]["scenes"][0]["title"] == "Launch"
    assert (await owner.read(snap))["content"] == initial
    copy = await owner.send_cmd(
        path + "/copies", {"space_id": space, "revision_id": saved, "title": "New draft"}, 201
    )
    duplicate = (
        await owner.read("documents/" + copy["id"] + "/revisions/" + copy["checkpoint_id"])
    )["content"]
    assert duplicate["entries"][0]["id"] != block["id"]
    assert actor not in duplicate["materials"] and ref in duplicate["materials"]
    await send(3, material(ref, None))
    current = await checkpoint(owner, path, 4)
    assert ref not in (await owner.read(path + "/revisions/" + current))["content"]["materials"]
    assert (await owner.read(path + "/history"))[0]["prior"]["value"]["material"]["title"] == "Memo"

    grid, deck, link = (str(uuid4()) for _ in range(3))
    table = {
        "kind": "sheet",
        "rank": 1,
        "title": "Costs",
        "rows": 5,
        "headings": ["Units", "Amount"],
        "order": [1, 0],
        "cells": {"1/0": "32", "1/1": "=A2*2"},
    }
    with pytest.raises(ValidationError):
        await send(4, material(grid, {**table, "cells": {"0/2": "outside"}}))
    await send(4, material(grid, table))
    await other(
        5,
        material(
            deck,
            {
                "kind": "slides",
                "rank": 2,
                "title": "Look",
                "slides": [{"title": "Morning", "body": "Over the water"}],
            },
        ),
    )
    url = {"kind": "link", "rank": 3, "title": "Research", "url": "https://example.invalid/sources"}
    for invalid_url in ("javascript:bad", "https://user:pass@example.invalid"):
        with pytest.raises(ValidationError):
            await send(6, material(link, {**url, "url": invalid_url}))
    await send(6, material(link, url))
    latest = await checkpoint(owner, path, 7)
    resources = (await peer.read(path + "/revisions/" + latest))["content"]["materials"]
    assert resources[grid] == table and resources[link] == url
    assert resources[deck]["slides"][0]["body"] == "Over the water"


async def test_nested_board_tools(studio):
    from test_mood import BOX, setup_mood

    _, owner, peer, _, card = await setup_mood(studio)
    send, remote = await channel(studio, owner, card), await channel(studio, peer, card)
    folder, frame, listing, shortcut, a, b, generator = (str(uuid4()) for _ in range(7))
    for i, (kind, key) in enumerate(
        zip(
            ["folder", "frame", "list", "shortcut"], [folder, frame, listing, shortcut], strict=True
        )
    ):
        await send(
            i,
            {
                "operation": "mood.card",
                "id": key,
                "card": kind,
                "text": kind,
                "rectangle": {**BOX, "height": 82, "width": 112},
            },
        )
    await send(4, {"operation": "mood.text", "id": a, "text": "Cabin", "rectangle": BOX})
    await send(5, {"operation": "mood.text", "id": b, "text": "River", "rectangle": BOX})
    await send(6, {"operation": "mood.generator", "id": generator, "rectangle": BOX})
    cards = {
        frame: {"folder": folder},
        a: {"frame": frame, "folder": folder},
        b: {"folder": folder},
        shortcut: {"shortcutOf": folder},
        listing: {"listOutput": "stickers", "listArrangement": {"direction": "grid", "columns": 4}},
    }
    cards[folder] = {"released": [{"id": b, "home": {"folder": folder, "x": 42, "y": 93}}]}
    layout = {
        "cards": cards,
        "links": [{"source": a, "target": b}],
        "references": {
            "targets": {"studio": "set"},
            "filters": {"studio": ["direct", "artwork"]},
            "photos": [],
        },
    }
    edit = {"operation": "mood.layout", "id": card["id"], "layout": layout}
    await send(7, edit)
    with pytest.raises(Problem):
        await remote(7, {**edit, "layout": {"cards": {}, "links": []}})
    for bad in [
        {**layout, "cards": {**cards, folder: {"released": [{"id": folder}]}}},
        {**layout, "cards": {**cards, folder: {"released": [{"id": str(uuid4())}]}}},
        {**layout, "cards": {**cards, shortcut: {"folder": folder, "shortcutOf": folder}}},
        {**layout, "cards": {**cards, folder: {"folder": listing}, listing: {"folder": folder}}},
        {**layout, "links": [{"source": a, "target": generator}]},
        {**layout, "links": [{"source": a, "target": b}, {"source": b, "target": a}]},
        {**layout, "cards": {**cards, a: {"frame": frame}}},
    ]:
        with pytest.raises(Problem):
            await remote(8, {**edit, "layout": bad})
    with pytest.raises(Problem):
        await remote(8, {"operation": "mood.remove", "id": a, "revision": 5})
    with pytest.raises(Problem):
        await remote(
            8, {"operation": "mood.connect", "id": generator, "sources": [folder], "revision": 7}
        )
    await remote(8, {"operation": "mood.text", "id": folder, "text": "Location"})
    path = "documents/" + card["id"]
    rev = await checkpoint(owner, path, 9)
    saved = (await peer.read(path + "/checkpoints/" + rev))["content"]
    assert saved["layout"]["cards"][a]["folder"] == folder
    assert saved["layout"]["cards"][folder]["released"] == cards[folder]["released"]
    assert saved["layout"]["references"] == layout["references"]
    assert saved["layout"]["links"] == layout["links"]
    assert saved["nodes"][0]["text"] == "Location"
    await send(9, {**edit, "layout": {"cards": {}, "links": []}})
    await send(10, {"operation": "mood.remove", "id": a, "revision": 5})


async def test_script_thread_authors_ranges_and_replies(studio):
    owner = await admin_login(studio)
    peer, person = await member(studio, owner, "reviewwriter")
    bootstrap = await owner.read("bootstrap")
    author = bootstrap["viewer"]
    doc = await owner.send_cmd(
        "spaces/" + bootstrap["general_space_id"] + "/documents",
        {"kind": "script", "title": "Screenplay notes"},
        201,
    )
    path = "documents/" + doc["id"]
    [first] = (await owner.read(path + "/checkpoints/" + doc["checkpoint_id"]))["content"][
        "entries"
    ]
    await share(owner, doc["id"], person, "edit")
    send = await channel(studio, owner, doc)
    reply = await channel(studio, peer, doc)
    note = {
        "id": str(uuid4()),
        "authorId": author["id"],
        "author": author["display_name"],
        "body": "Try dawn",
        "refs": [{"kind": "passage", "id": first["id"]}],
        "tags": [{"token": "#studio", "id": "studio"}],
        "resolved": False,
        "createdAt": "2027-01-01T05:00:00Z",
        "quote": "STUDIO",
        "ranges": [{"blockId": first["id"], "start": 5, "end": 11}],
    }

    def change(value):
        return {
            "operation": "writer.splice",
            "after": None,
            "before": None,
            "remove": [first["id"]],
            "entries": [{**first, "text": "INT. STUDIO - DAY", "info": {"notes": [value]}}],
        }

    with pytest.raises(Problem):
        await reply(0, change(note))
    await send(0, change(note))
    response = {
        "id": str(uuid4()),
        "authorId": person,
        "author": "Reviewwriter",
        "body": "Checking the light",
        "createdAt": "2027-01-01T06:30:00Z",
    }
    with pytest.raises(Problem):
        await reply(1, change({**note, "body": "Altered"}))
    with pytest.raises(Problem):
        await reply(1, change({**note, "replies": [{**response, "author": "Someone else"}]}))
    with pytest.raises(Problem):
        await reply(1, change({**note, "refs": []}))
    await reply(1, change({**note, "replies": [response]}))
    with pytest.raises(Problem):
        await send(2, change(note))
    await send(2, change({**note, "resolved": True, "replies": [response]}))
    key = await checkpoint(owner, path, 3)
    row = (await peer.read(path + "/checkpoints/" + key))["content"]["entries"][0]
    [actual] = row["info"]["notes"]
    assert actual["resolved"] and actual["quote"] == "STUDIO" and actual["ranges"] == note["ranges"]
    assert actual["replies"][0]["authorId"] == person
    assert actual["replies"][0]["body"] == "Checking the light"
    assert actual["refs"] == note["refs"] and actual["tags"] == note["tags"]
    cid = str(uuid4())
    entry = {
        "id": cid,
        "sourceId": str(uuid4()),
        "kind": "document",
        "title": "Scout",
        "field": "body",
        "start": 4,
        "end": 8,
        "quote": "dawn",
        "owners": ["STUDIO"],
    }

    def clip_edit(item):
        return {
            "operation": "writer.material",
            "key": "catalog/documentReferenceClips",
            "material": {
                "kind": "catalog",
                "name": "documentReferenceClips",
                "values": {cid: item},
            },
        }

    for bad in [
        {"end": 3},
        {"id": str(uuid4())},
        {"owners": ["STUDIO", "STUDIO"]},
        {"region": {"x": 0, "y": 0, "width": 2, "height": 1}},
    ]:
        with pytest.raises(ValidationError):
            await send(3, clip_edit({**entry, **bad}))
    await send(3, clip_edit(entry))
    rev = await checkpoint(owner, path, 4)
    content = (await peer.read(path + "/checkpoints/" + rev))["content"]
    clip = content["materials"]["catalog/documentReferenceClips"]["values"][cid]
    assert all(clip[k] == v for k, v in entry.items())


async def test_embedded_board_crew_and_tabs(studio):
    from test_mood import BOX

    owner = await admin_login(studio)
    space = (await owner.read("bootstrap"))["general_space_id"]
    doc = await owner.send_cmd(
        "spaces/" + space + "/documents", {"kind": "script", "title": "Crew rehearsal"}, 201
    )
    send = await channel(studio, owner, doc)
    tab, member_id, card = (str(uuid4()) for _ in range(3))
    person = {"name": "Crew entry", "position": "Gaffer", "department": "Lighting"}
    layout = {
        "cards": {
            card: {
                "person": {"kind": "Crew", "id": member_id, "name": person["name"]},
                "surface": "desk/" + tab,
            }
        },
        "links": [],
        "tabs": {tab: {"name": "Setup"}},
        "crew": {member_id: person},
    }
    board = {
        "layout": layout,
        "nodes": [
            {"id": card, "text": "Crew entry", "kind": "text", "revision": 1, "rectangle": BOX}
        ],
    }
    edit = {
        "operation": "writer.material",
        "key": "layout",
        "material": {"kind": "layout", "board": board},
    }
    await send(0, edit)
    path = "documents/" + doc["id"]
    snapshot = await owner.read(path + "/content")
    assert snapshot["sequence"] == 1
    key = await checkpoint(owner, path, 1)
    frozen = await owner.read(path + "/checkpoints/" + key)
    assert snapshot["content"] == frozen["content"]
    stranger, _ = await member(studio, owner, "otherwriter")
    await stranger.read(path + "/content", 404)
    saved = snapshot["content"]["materials"]["layout"]["board"]["layout"]
    assert saved["cards"][card]["person"]["id"] == member_id
    assert saved["tabs"][tab]["name"] == "Setup"
    assert saved["crew"][member_id]["position"] == "Gaffer"
    person["picture"] = {"file_id": str(uuid4()), "version_id": str(uuid4())}
    with pytest.raises(Problem):
        await send(1, edit)
    del person["picture"]
    layout["tabs"] = {}
    with pytest.raises(Problem):
        await send(1, edit)
    assert (await owner.read(path))["sequence"] == 1
