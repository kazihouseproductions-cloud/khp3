import asyncio
import io
from dataclasses import replace
from uuid import uuid4

import pytest
from PIL import Image, PngImagePlugin
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_bindings import upload
from test_groups import settings
from test_image_sequences import picture
from test_projects import create, plan
from test_story import checkpoint, room_for

from khp.config import database_url
from khp.core import DB, Problem
from khp.image_worker import claim, process_image
from khp.worker import reclaim

BOX = {"x": 20, "y": 20, "width": 256, "height": 256}


async def setup_mood(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "illustrator")
    c, q = await member(studio, a, "editor")
    item = await create(a, await plan(a, "Rain", person_ids=[p, q]))
    for who in (p, q):
        await settings(
            a,
            item["project_id"],
            target="participant",
            person_id=who,
            grants=[{"tab": "writer/mood", "level": "edit", "create_module": True, "upload": True}],
        )
    group = await b.send_cmd(
        "spaces/" + item["space_id"] + "/document-groups",
        {"title": "Art", "kind": "writer", "slots": ["mood"]},
        201,
    )
    [doc] = group["documents"]
    assert doc["kind"] == "mood"
    return a, b, c, item, doc


async def allow(a, b, item, value=True):
    p = (await b.read("session"))["person_id"]
    await confirm(
        a,
        await review(
            a, kind="entry.grants", project_id=item["project_id"], person_id=p, upload=value
        ),
    )


def sample():
    image = Image.new("RGB", (512, 512), (11, 22, 33))
    out = io.BytesIO()
    meta = PngImagePlugin.PngInfo()
    meta.add_text("Comment", "hidden test label")
    image.save(out, "PNG", pnginfo=meta)
    return out.getvalue()


async def test_board_request(studio, measured_host):
    a, b, c, item, doc = await setup_mood(studio)
    note, second, node = map(str, [uuid4(), uuid4(), uuid4()])
    url = f"ai/boards/{doc['id']}/nodes/{node}/generations"
    path = "documents/" + doc["id"]
    left, right = await room_for(studio, b, doc), await room_for(studio, c, doc)
    await left("mood.text", note, rectangle=BOX, text="Rain")
    await right("mood.text", second, rectangle=BOX, text="Morning")
    await left("mood.generator", node, rectangle=BOX)
    for bad in [[node], [note, note]]:
        with pytest.raises(Problem):
            await left("mood.connect", node, revision=3, sources=bad)
    await left("mood.connect", node, revision=3, sources=[second, note])
    body = {
        "generation": 1,
        "sequence": 4,
        "prior": None,
        "inputs": [
            {"id": node, "revision": 4},
            {"id": second, "revision": 2},
            {"id": note, "revision": 1},
        ],
    }
    await b.send_cmd(url, body, 403)
    await allow(a, b, item)
    await allow(a, c, item)
    await b.send_cmd(url, body, 503)
    app = studio[0]
    config = replace(app.state.settings, text_image_profile="1" * 64)
    app.state.settings = config
    await b.send_cmd(url, {**body, "prompt": "ignored"}, 422)
    await b.send_cmd(url, {**body, "sequence": 0}, 409)
    await b.send_cmd(url, {**body, "inputs": list(reversed(body["inputs"]))}, 409)
    rid = str(uuid4())
    first, peer = await asyncio.gather(b.send_cmd(url, body, 202, rid), c.send_cmd(url, body, 202))
    assert first == peer == await b.send_cmd(url, body, 202, rid)
    assert first["state"] == "queued"
    worker = create_async_engine(database_url("WORKER"))

    async def result(req, data):
        assert req.instruction == "Morning\nRain" and req.mode == "text" and not data
        await right("mood.move", node, rectangle={**BOX, "x": 90})
        return sample()

    try:
        assert await process_image(worker, config, result)
        assert not await process_image(worker, config, result)
        job = await c.read("ai/generations/" + first["id"])
        assert job["state"] == "ready", job
        output = job["output"]
        content = f"files/{output['file_id']}/versions/{output['version_id']}/content"
        raw = await b.get(content)
        assert raw.status_code == 200 and b"hidden test label" not in raw.content
        assert Image.open(io.BytesIO(raw.content)).getpixel((0, 0)) == (11, 22, 33)
        rev = await checkpoint(c, path, 6)
        snap = await c.read(path + "/checkpoints/" + rev)
        last = snap["content"]["nodes"][-1]
        assert last["output"] == output and last["rectangle"]["x"] == 90
        assert (await b.read(path + "/history"))[0]["operation"] == "mood.result"
        body.update(sequence=6, prior=output["version_id"])
        retry = await b.send_cmd(url, body, 202)

        async def stale(req, data):
            await right("mood.text", note, text="Evening")
            return sample()

        assert await process_image(worker, config, stale)
        assert (await b.read("ai/generations/" + retry["id"]))["state"] == "stale"
        assert await reclaim(worker, config) == 1
        body["inputs"][-1]["revision"] = 7
        body["sequence"] = 7
        revoked = await b.send_cmd(url, body, 202)
        await allow(a, b, item, False)
        assert await process_image(worker, config, lambda *_: pytest.fail("revoked"))
        assert (await c.read("ai/generations/" + revoked["id"]))["state"] == "stale"
        await settings(
            a,
            item["project_id"],
            target="participant",
            person_id=(await b.read("session"))["person_id"],
            grants=[{"tab": "writer/mood", "level": "off"}],
        )
        await b.read("ai/generations/" + first["id"], 404)
        assert (await b.get(content)).status_code == 404
        assert (await c.get(content)).status_code == 200
    finally:
        await worker.dispose()


async def test_reference_and_lease(studio, measured_host, monkeypatch):
    a, b, _c, item, doc = await setup_mood(studio)
    await allow(a, b, item)
    note, image, node = map(str, [uuid4(), uuid4(), uuid4()])
    url = f"ai/boards/{doc['id']}/nodes/{node}/generations"
    pin = await upload(studio, b, item["space_id"], "ref.png", picture())
    private = await upload(
        studio, b, (await b.read("bootstrap"))["general_space_id"], "ref.png", picture()
    )
    left = await room_for(studio, b, doc)
    with pytest.raises(Problem):
        await left("mood.image", image, rectangle=BOX, image=private)
    await left("mood.image", image, rectangle=BOX, image=pin)
    await left("mood.text", note, rectangle=BOX, text="Morning")
    await left("mood.generator", node, rectangle=BOX)
    await left("mood.connect", node, revision=3, sources=[image, note])
    body = {
        "generation": 1,
        "sequence": 4,
        "prior": None,
        "inputs": [
            {"id": node, "revision": 4},
            {"id": image, "revision": 1},
            {"id": note, "revision": 2},
        ],
    }
    app = studio[0]
    app.state.settings = replace(app.state.settings, text_image_profile="1" * 64)
    await b.send_cmd(url, body, 503)
    config = replace(app.state.settings, reference_image_profile="2" * 64)
    app.state.settings = config
    first = await b.send_cmd(url, body, 202)
    worker = create_async_engine(database_url("WORKER"))
    try:
        with monkeypatch.context() as env:
            env.setenv("KHP_INFERENCE_FLOOR_MIB", "4000")
            assert not await process_image(worker, config, lambda *_: pytest.fail("below reserve"))
        assert (await b.read("ai/generations/" + first["id"]))["state"] == "queued"
        async with worker.begin() as conn:
            initial = await claim(DB(conn))
            assert initial["attempts"] == 1
            await DB(conn).run("UPDATE ai.image_jobs SET due=now()-interval '1 minute'")

        async def result(req, data):
            assert req.seed == initial["seed"] and req.mode == "reference"
            assert Image.open(io.BytesIO(data)).size == (512, 512)
            return sample()

        assert await process_image(worker, config, result)
        status = await b.read("ai/generations/" + first["id"])
        assert status["state"] == "ready"
        body.update(prior=status["output"]["version_id"], sequence=5)
        another = await b.send_cmd(url, body, 202)

        async def invalid(req, data):
            return b"invalid"

        assert await process_image(worker, config, invalid)
        assert (await b.read("ai/generations/" + another["id"]))["state"] == "failed"
        assert (await b.read("documents/" + doc["id"]))["sequence"] == 5
    finally:
        await worker.dispose()


async def test_board_work_links_obey_current_visibility(studio):
    admin, member, peer, project, doc = await setup_mood(studio)
    hidden = await create(admin, await plan(admin, "Other project"))

    async def create_task(item):
        return await admin.send_cmd(
            "spaces/" + item["space_id"] + "/tasks",
            {"title": "Live task title", "owner_id": None},
            201,
        )

    local = await create_task(project)
    other = await create_task(hidden)
    send = await room_for(studio, member, doc)
    node, group = str(uuid4()), str(uuid4())
    await send("mood.text", node, rectangle=BOX, text="Task")
    await send("mood.text", group, rectangle=BOX, text="Task list")

    def layout(key):
        return {
            "cards": {
                node: {"work": {"kind": "Task", "id": key}},
                group: {
                    "work": {
                        "kind": "Task list",
                        "id": "@studio",
                        "simple": True,
                        "view": "All tasks",
                    }
                },
            },
            "links": [],
        }

    with pytest.raises(Problem) as denied:
        await send("mood.layout", doc["id"], base_sequence=2, layout=layout(other["id"]))
    assert denied.value.status == 404
    await send("mood.layout", doc["id"], base_sequence=2, layout=layout(local["id"]))
    path = "documents/" + doc["id"]
    head = await checkpoint(member, path, 3)
    board = (await peer.read(path + "/revisions/" + head))["content"]
    assert board["layout"]["cards"][node]["work"] == {"kind": "Task", "id": local["id"]}
    assert board["layout"]["cards"][group]["work"]["simple"] is True
    assert local["title"] not in str(board)


async def test_labelled_slot_and_photo_details(studio):
    admin, owner, peer, project, doc = await setup_mood(studio)
    await allow(admin, owner, project)
    pin = await upload(studio, owner, project["space_id"], "ref.png", picture())
    slot, note = str(uuid4()), str(uuid4())
    send = await room_for(studio, owner, doc)
    await send("mood.card", slot, rectangle=BOX, card="slot", text="Close up")
    await send("mood.text", note, rectangle=BOX, text="Follow light")
    await allow(admin, owner, project, False)
    with pytest.raises(Problem) as denied:
        await send("mood.image", slot, image=pin)
    assert denied.value.status == 403
    await allow(admin, owner, project)
    await send("mood.image", slot, image=pin)
    crop = {
        "turn": 1,
        "originalWidth": 12,
        "originalHeight": 12,
        "x": 0.1,
        "y": 0.0,
        "width": 0.8,
        "height": 1,
    }
    photo = {
        "name": "River",
        "title": "Sunrise",
        "stage": "Concept",
        "added": 45,
        "caption": "Keep the still",
        "crop": crop,
        "style": {"align": "left", "size": 14, "italic": False, "bold": True},
    }
    layout = {
        "cards": {
            slot: {"slotLabelled": True, "photo": photo},
            note: {"fill": "#CC5533", "typography": {"fontFamily": "Georgia", "fontWeight": 700}},
        },
        "links": [],
    }
    await send("mood.layout", doc["id"], base_sequence=3, layout=layout)
    path = "documents/" + doc["id"]
    head = await checkpoint(owner, path, 4)
    content = (await peer.read(path + "/revisions/" + head))["content"]
    assert content["nodes"][0]["kind"] == "image" and content["nodes"][0]["text"] == "Close up"
    assert content["nodes"][0]["image"] == pin
    assert content["layout"]["cards"][slot]["photo"] == photo
    assert content["layout"]["cards"][note]["typography"]["fontWeight"] == 700
