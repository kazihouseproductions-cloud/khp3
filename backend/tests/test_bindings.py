from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import confirm, review
from test_groups import settings
from test_image_sequences import picture
from test_media import enqueue, part
from test_story import artist, checkpoint, room_for

from khp.config import database_url
from khp.worker import process_one


async def upload(studio, b, space, name, content, **attributes):
    worker = create_async_engine(database_url("WORKER"))
    try:
        job = await b.send_cmd(
            "uploads",
            {
                "purpose": "file",
                "space_id": space,
                "name": name,
                "length": len(content),
                **attributes,
            },
            201,
        )
        await part(b, job["id"], 0, content)
        await enqueue(b, job["id"])
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
        state = await b.read("uploads/" + job["id"])
        return {"file_id": state["file_id"], "version_id": state["version_id"]}
    finally:
        await worker.dispose()


async def test_verified_image_is_one_live_change(studio):
    a, b, c, project, doc = await artist(studio)
    p = (await b.read("session"))["person_id"]
    document = "documents/" + doc["id"]
    shot, panel = str(uuid4()), str(uuid4())
    edit = await room_for(studio, b, doc)
    await edit("shot.append", shot, scene="A", panel=panel)
    head = await checkpoint(b, document, 1)
    private = await upload(
        studio, b, (await b.read("bootstrap"))["general_space_id"], "Private", picture()
    )
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=p, project_id=project["project_id"], upload=True
        ),
    )
    pin = await upload(studio, b, project["space_id"], "Art", picture())
    bad = await upload(studio, b, project["space_id"], "Bad.png", b"invalid image")
    path = document + "/media-bindings"
    body = {
        **pin,
        "revision_id": head,
        "generation": 1,
        "sequence": 1,
        "slot": "panel_image",
        "source_id": panel,
        "change_id": str(uuid4()),
    }
    await b.send_cmd(path, body, 403)
    await settings(
        a,
        project["project_id"],
        target="participant",
        person_id=p,
        grants=[{"tab": "flow/story", "level": "edit", "upload": True}],
    )
    assert (await b.read(document))["can_bind"]
    await b.send_cmd(path, {**body, **private}, 404)
    await b.send_cmd(path, {**body, **bad}, 422)
    await b.send_cmd(path, {**body, "source_id": shot}, 422)
    await b.send_cmd(path, {**body, "sequence": 0}, 409)
    layer = {
        "id": str(uuid4()),
        "name": "Foreground",
        "image": pin,
        "scale": 1,
        "opacity": 0.75,
        "rotation": 0,
        "x": 0,
        "y": 2,
    }
    for unavailable in [private, bad]:
        await b.send_cmd(
            path,
            {**body, "artwork": {"width": 1280, "layers": [{**layer, "image": unavailable}]}},
            404,
        )
    body["artwork"] = {"width": 1280, "layers": [layer]}
    rid = str(uuid4())
    result = await b.send_cmd(path, body, 201, rid)
    assert result["sequence"] == 2
    assert result == await b.send_cmd(path, body, 201, rid)
    assert result == await b.send_cmd(path, body, 201)
    await b.send_cmd(path, {**body, "sequence": 2}, 409)
    peer = await room_for(studio, c, doc)
    await peer("panel.caption", panel, value="Front")
    assert len(await c.read(document + "/history")) == 3
    listing = document + "/media?revision_id="
    assert not await c.read(listing + head)
    saved = await checkpoint(c, document, 3)
    restored = (await c.read(document + "/checkpoints/" + saved))["content"]
    plane = restored["shots"][0]["panels"][0]["image"]["artwork"]["layers"][0]
    assert plane["image"] == pin and plane["opacity"] == 0.75
    [binding] = await c.read(listing + saved)
    places = "files/{file_id}/versions/{version_id}/placements".format(**pin)
    [where] = await c.read(places)
    assert where["source_id"] == panel and where["parent_id"] == shot
    assert where["revision_id"] == saved and where["document_id"] == doc["id"]
    await c.read("files/{file_id}/versions/{version_id}/placements".format(**private), 404)
    assert binding["version_id"] == pin["version_id"]
    assert binding["source_id"] == panel and binding["still"]["alpha"]
    another = await upload(studio, b, project["space_id"], "Other", picture())
    changed = {**body, "sequence": 3, "revision_id": saved, "change_id": str(uuid4()), **another}
    await b.send_cmd(path, changed, 201)
    updates = await edit("panel.caption", panel, value="Corner")
    assert [
        r["sequence"] for r in updates if r["type"] == "applied" and r["operation"] == "panel.image"
    ] == [2, 4]
    newer = await checkpoint(b, document, 5)
    assert (await c.read(listing + newer))[0]["version_id"] == another["version_id"]
    assert await c.read(places) == []
    assert (await c.read(listing + saved))[0]["version_id"] == pin["version_id"]
    for seq, slot in enumerate(("panel_rough", "panel_color"), 5):
        request = {
            **body,
            "sequence": seq,
            "slot": slot,
            "revision_id": newer,
            "change_id": str(uuid4()),
        }
        await b.send_cmd(path, {**request, **private}, 404)
        assert (await b.send_cmd(path, request, 201))["sequence"] == seq + 1
    painted = await checkpoint(b, document, 7)
    assert len(await c.read(places)) == 1
    full = (await c.read(document + "/checkpoints/" + painted))["content"]["shots"][0]["panels"][0]
    assert [full[key]["sequence"] for key in ("image", "rough", "colorStudy")] == [4, 6, 7]
    assert full["image"]["version_id"] == another["version_id"]
    assert {r["slot"] for r in await c.read(listing + painted)} == {
        "panel_image",
        "panel_rough",
        "panel_color",
    }
    assert len(await c.read(listing + newer)) == 1
    assert len(await c.read(listing + painted + "&slot=panel_image")) == 1
    await settings(a, project["project_id"], target="switch", tool="flow", enabled=False)
    await a.read(listing + newer, 404)
    await b.read("receipts/" + rid, 404)


async def test_story_sound_uses_scoped_files_and_shot_ids(studio, monkeypatch):
    import pytest

    from khp.core import Problem
    from khp.probe import Sound
    from khp.story import Story

    a, b, c, project, doc = await artist(studio)
    actor = (await b.read("session"))["person_id"]
    space = project["space_id"]
    document = "documents/" + doc["id"]
    metadata = Sound(container="wav", codec="pcm_s16le", samples=72000)
    monkeypatch.setattr(
        "khp.worker.inspect_sound", lambda path: metadata if path.read_bytes() == b"sound" else None
    )
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=actor, project_id=project["project_id"], upload=True
        ),
    )
    file = await upload(studio, b, space, "Sample.wav", b"sound", media_type="audio/wav")
    private = await upload(
        studio,
        b,
        (await b.read("bootstrap"))["general_space_id"],
        "Private.wav",
        b"sound",
        media_type="audio/wav",
    )
    shot, panel = str(uuid4()), str(uuid4())
    send = await room_for(studio, b, doc)
    await send("shot.append", shot, panel=panel, scene="A")
    track = {
        **file,
        "id": str(uuid4()),
        "anchor": shot,
        "name": "Wrong",
        "sound": metadata.model_dump(),
        "gain": 0.65,
        "pin": 1024,
        "offset": 240,
    }

    async def mix(sequence, *tracks):
        await send("story.mix", doc["id"], base_sequence=sequence, sounds=list(tracks))

    with pytest.raises(Problem):
        await mix(1, track)
    await settings(
        a,
        project["project_id"],
        target="participant",
        person_id=actor,
        grants=[{"tab": "flow/story", "level": "edit", "upload": True}],
    )
    send = await room_for(studio, b, doc)
    for change in [
        private,
        {"anchor": panel},
        {"offset": 72000},
        {"sound": {**metadata.model_dump(), "samples": 1}},
    ]:
        with pytest.raises(Problem):
            await mix(1, {**track, **change})
    with pytest.raises(Problem):
        await mix(1, track, track)
    await mix(1, track)
    with pytest.raises(Problem):
        await mix(1)
    await send(
        "shot.direction", shot, base_sequence=2, scene="A", direction={"masterPanelId": panel}
    )
    rev = await checkpoint(b, document, 3)
    content = (await c.read(document + "/revisions/" + rev))["content"]
    assert content["sounds"] == [{**track, "name": "Sample.wav", "muted": False}]
    copied = Story.model_validate(content).copy_with_new_ids()
    assert copied.shots[0].direction.masterPanelId == copied.shots[0].panels[0].id
    assert copied.sounds[0].anchor == copied.shots[0].id and str(copied.sounds[0].anchor) != shot
    assert str(copied.sounds[0].version_id) == file["version_id"]
    await mix(3, {**track, "muted": True})
    await send("shot.remove", shot, base_sequence=4)
    assert not (await b.read(document + "/content"))["content"]["sounds"]


async def test_panel_review_and_scene_map(studio):
    import pytest

    from khp.core import Problem

    a, b, c, project, doc = await artist(studio)
    person = (await b.read("session"))["person_id"]
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=person, project_id=project["project_id"], upload=True
        ),
    )
    await settings(
        a,
        project["project_id"],
        target="participant",
        person_id=person,
        grants=[{"tab": "flow/story", "level": "edit", "upload": True}],
    )
    media = await upload(studio, b, project["space_id"], "Panel.png", picture())
    private = await upload(
        studio, b, (await b.read("bootstrap"))["general_space_id"], "Private.png", picture()
    )
    shot, panel, key = map(str, (uuid4(), uuid4(), uuid4()))
    left = await room_for(studio, b, doc)
    right = await room_for(studio, c, doc)
    path = "documents/" + doc["id"]
    await left("shot.append", shot, panel=panel, scene="1")
    note = {"id": key, "text": "Check framing", "frame": 4}
    for invalid in [
        {**note, "by": "Owner"},
        {**note, "author_id": person},
        {"id": key, "image": private},
    ]:
        with pytest.raises(Problem):
            await left("panel.feedback", panel, note=invalid)
    with pytest.raises(Problem):
        await right("panel.feedback", panel, note={"id": key, "image": media})
    change = str(uuid4())
    await left("panel.feedback", panel, change, note=note)
    await left("panel.feedback", panel, change, note=note)
    with pytest.raises(Problem):
        await right("panel.feedback", panel, note=note)
    await left("panel.feedback", panel, note={"id": str(uuid4()), "image": media})
    await right("panel.resolve", panel, review_id=key, previous=False, done=True)
    with pytest.raises(Problem):
        await left("panel.resolve", panel, review_id=key, previous=False, done=True)
    choices = {"number/1": {"map50": "scene51/number/1"}}

    async def plan(pin, **extra):
        await left(
            "story.maps",
            doc["id"],
            base_sequence=4,
            scenePlans51={"scene51/number/1": {"address50": "Jetty", "map": pin}},
            defaultMaps51=choices,
            **extra,
        )

    with pytest.raises(Problem):
        await plan(private)
    with pytest.raises(Problem):
        await plan(media, bible39=doc["id"])
    await plan(media)
    rev = await checkpoint(b, path, 5)
    content = (await c.read(path + "/revisions/" + rev))["content"]
    assert content["scenePlans51"]["scene51/number/1"]["map"] == media
    assert content["defaultMaps51"]["number/1"]["map50"] == "scene51/number/1"
    notes = content["shots"][0]["panels"][0]["review59"]
    assert len(notes) == 2 and notes[0]["author_id"] == person and notes[0]["date"] > 0
    assert notes[0]["done"] and notes[0]["frame"] == 4 and notes[1]["image"] == media
