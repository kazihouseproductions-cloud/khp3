from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_feedback import setup
from test_groups import settings
from test_image_sequences import picture
from test_media import enqueue, part

from khp.config import database_url
from khp.worker import process_one


async def test_feedback_art_and_voice(studio, monkeypatch):
    viewer, artist, item, path, draft, publish = await setup(studio, monkeypatch)
    worker = create_async_engine(database_url("WORKER"))
    base = {
        "space_id": item["space_id"],
        "purpose": "feedback",
        "feedback_document_id": path.split("/")[1],
        "name": "Markup.png",
        "media_type": "image/png",
        "length": len(picture()),
    }
    await viewer.send_cmd("uploads", base, 403)
    await artist.send_cmd("uploads", {**base, "feedback_document_id": None}, 422)
    await artist.send_cmd("uploads", {**base, "media_type": "text/html"}, 422)
    await artist.send_cmd("uploads", {**base, "feedback_document_id": str(uuid4())}, 404)

    async def inspect(data, kind="image/png"):
        upload = await artist.send_cmd(
            "uploads", {**base, "length": len(data), "media_type": kind}, 201
        )
        await part(artist, upload["id"], 0, data)
        await enqueue(artist, upload["id"])

        def scan(file):
            assert file.read_bytes() == data

        assert await process_one(worker, studio[0].state.settings, scan)
        return await artist.read("uploads/" + upload["id"])

    try:
        assert (await inspect(b"not a picture"))["state"] == "failed"
        img = await inspect(picture())
        assert img["state"] == "published" and not img["attached"]
        assert (await inspect(b"bad", "audio/webm"))["state"] == "failed"
        monkeypatch.setattr(
            "khp.worker.inspect_voice", lambda file: file.read_bytes() == b"voice fixture"
        )
        voice = await inspect(b"voice fixture", "audio/webm")
    finally:
        await worker.dispose()

    def pin(row):
        return {k: row[k] for k in ("file_id", "version_id")}

    content = "files/" + img["file_id"] + "/versions/" + img["version_id"] + "/content"
    assert not any(
        r["name"] == "Markup.png"
        for r in await artist.read("resources?space_id=" + item["space_id"])
    )
    assert (await artist.get(content)).content == picture()
    assert (await viewer.get(content)).status_code == 404
    art = {
        "kind": "drawing",
        "image": pin(img),
        "captionless": True,
        "strokes": [
            {
                "id": "line",
                "points": [[0, 0], [1, 0.5]],
                "shape": "line",
                "color": "#0088ff",
                "width": 0.005,
            }
        ],
        "tags": [{"label": "Hold", "x": 0.34, "y": 0.16, "sourcePixelsPerUnit": 640}],
    }
    url = path + "/feedback"
    for bad in [{"strokes": [{"id": "x", "points": [[-0.1, 0]]}]}, {"image": None}]:
        await artist.send_cmd(url, {**draft, "markup": {**art, **bad}}, 422)
    await artist.send_cmd(url, {**draft, "markup": {**art, "image": pin(voice)}}, 404)
    rid = str(uuid4())
    command = {**draft, "markup": art}
    note = await artist.send_cmd(url, command, 201, rid)
    assert note == await artist.send_cmd(url, command, 201, rid)
    assert note["markup"]["tags"][0]["label"] == "Hold"
    assert (await artist.read("uploads/" + img["file_id"]))["attached"]
    assert not await viewer.read(url)
    assert (await viewer.get(content)).status_code == 404
    await artist.send_cmd(url, command, 409)
    target = "feedback/" + note["id"]
    await artist.send_cmd(target + "/publish", {**publish, "intent": "note", "assignee": None})
    assert (await viewer.get(content)).content == picture()
    [shown] = await viewer.read(url)
    assert shown["markup"]["strokes"][0]["points"] == art["strokes"][0]["points"]
    edit = {"base_version": "2", "body": "Timing", "category": "correction"}
    current = await artist.send_cmd(target, edit, method="PATCH")
    assert current["markup"] == shown["markup"]
    await artist.send_cmd(
        target,
        {**edit, "base_version": "3", "markup": {"kind": "voice", "audio": pin(voice)}},
        method="PATCH",
    )
    assert (await viewer.get(content)).status_code == 404
    voice_path = "files/" + voice["file_id"] + "/versions/" + voice["version_id"] + "/content"
    assert (await viewer.get(voice_path)).content == b"voice fixture"
    await settings(
        viewer,
        item["project_id"],
        target="participant",
        person_id=(await viewer.read("session"))["person_id"],
        grants=[{"tab": "flow/edit", "level": "view"}],
    )
    assert (await viewer.get(voice_path)).status_code == 404
    assert (await artist.get(voice_path)).content == b"voice fixture"


async def test_board_thread_image_private_until_attached(studio):
    import pytest
    from test_bindings import upload
    from test_mood import BOX, allow, setup_mood
    from test_native_editors import channel

    from khp.core import Problem

    admin, owner, peer, project, board = await setup_mood(studio)
    await allow(admin, owner, project)
    author = (await owner.read("bootstrap"))["viewer"]
    notes = await channel(studio, owner, board)
    card = str(uuid4())
    await notes(0, {"operation": "mood.text", "id": card, "text": "Window", "rectangle": BOX})
    pin = await upload(
        studio,
        owner,
        project["space_id"],
        "Lighting.png",
        picture(),
        purpose="feedback",
        feedback_document_id=board["id"],
        media_type="image/png",
    )
    url = "files/" + pin["file_id"] + "/versions/" + pin["version_id"] + "/content"
    assert (await owner.get(url)).content == picture()
    assert (await peer.get(url)).status_code == 404
    image = {**pin, "id": str(uuid4()), "name": "Light", "added": 1234}
    post = {
        "id": str(uuid4()),
        "author": author["display_name"],
        "authorId": author["id"],
        "body": "Try this frame",
        "images": [image],
        "resolved": False,
        "createdAt": "2027-01-02T02:00:00Z",
    }

    def layout(thread):
        return {
            "operation": "mood.layout",
            "id": board["id"],
            "layout": {"cards": {card: {"discussion": [thread]}}, "links": []},
        }

    with pytest.raises(Problem):
        await notes(1, layout({**post, "images": [{**image, "version_id": str(uuid4())}]}))
    await allow(admin, owner, project, False)
    with pytest.raises(Problem):
        await notes(1, layout(post))
    await allow(admin, owner, project)
    await notes(1, layout(post))
    assert (await peer.get(url)).content == picture()
    assert (await owner.read("uploads/" + pin["file_id"]))["attached"]
    assert not any(
        r["name"] == "Lighting.png"
        for r in await owner.read("resources?space_id=" + project["space_id"])
    )
    other = await channel(studio, peer, board)
    with pytest.raises(Problem):
        await other(2, layout({**post, "body": "Replaced text"}))
    await other(2, layout({**post, "resolved": True}))
    await settings(
        admin,
        project["project_id"],
        target="participant",
        person_id=(await peer.read("session"))["person_id"],
        grants=[{"tab": "writer/mood", "level": "off"}],
    )
    assert (await peer.get(url)).status_code == 404
