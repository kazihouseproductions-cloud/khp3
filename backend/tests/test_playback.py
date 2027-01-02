"""Exercise demand, fencing, streaming and RLS. The codec is tested in its Linux worker."""

from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_groups import settings
from test_story import checkpoint, room_for
from test_takes import stack

from khp import compute
from khp.config import database_url
from khp.core import DB
from khp.preview_worker import claim_section, process_preview
from khp.worker import reclaim


async def setup_cut(studio, monkeypatch):
    a, b, item, doc, head = await stack(studio, monkeypatch)
    document = "documents/" + doc["id"]
    cut = (await b.read(document + "/revisions/" + head))["content"]
    body = {"sequence_id": cut["id"], "revision_id": head, "h264": True}
    return a, b, item, doc, body, document + "/playback-plans", cut


def fake_render(recipe, files, path):
    assert set(files) == {layer.version_id for layer in recipe.layers}
    assert [files[layer.version_id].read_bytes() for layer in recipe.layers] == (
        [b"lower", b"upper"] if recipe.first == 0 else [b"lower"]
    )
    data = bytes(range(128))
    path.write_bytes(data)
    return len(data)


async def test_request_preparation_and_content(studio, monkeypatch, measured_host):
    a, b, item, doc, body, url, cut = await setup_cut(studio, monkeypatch)
    await b.send_cmd(url, {**body, "quality": "original"}, 422)
    await b.send_cmd(url, {**body, "playhead": 120}, 422)
    await b.send_cmd(url, {**body, "sequence_id": str(uuid4())}, 409)
    rid = str(uuid4())
    plan = await b.send_cmd(url, body, 201, rid)
    assert plan == await b.send_cmd(url, body, 201, rid)
    assert plan["frames"] == 120
    path = "playback-plans/" + plan["id"]
    manifest = path + "/manifest"
    await a.read(manifest, 404)
    front, back = await b.read(manifest)
    assert front["state"] == "waiting" and len(front["layers"]) == 2
    assert front["renderer"] == back["renderer"] == "combined-720-aac-v1"
    assert back["layers"][0]["source_first"] == 96 and back["end"] == 120
    assert [back] == await b.read(manifest + "?first=96&end=120")
    protected = path + "/sections/" + front["id"] + "/content"
    await a.read(protected, 404)
    await b.read(protected, 503)
    prepare = {
        "revision_id": body["revision_id"],
        "sequence_id": cut["id"],
        "profile": plan["profile"],
    }
    await b.send_cmd(path + "/preparations", {**prepare, "revision_id": str(uuid4())}, 409)
    request = str(uuid4())
    started = await b.send_cmd(path + "/preparations", prepare, 202, request)
    assert started == await b.send_cmd(path + "/preparations", prepare, 202, request)
    assert started["gaps"] == [0, 96]
    queue = "preparations/" + started["id"]
    await a.send_cmd(queue, status=404, method="DELETE")
    other = await a.send_cmd(url, body, 201)
    other_path = "playback-plans/" + other["id"]
    another = await a.send_cmd(other_path + "/preparations", prepare, 202)
    assert (await b.send_cmd(queue, method="DELETE"))["state"] == "canceled"
    worker = create_async_engine(database_url("WORKER"))
    config = studio[0].state.settings
    monkeypatch.setattr("khp.preview_worker.render", fake_render)
    try:
        async with worker.begin() as conn:
            db = DB(conn)
            with pytest.raises(compute.Busy):
                await compute.acquire(db, "embedding")
            crashed = await claim_section(db)
            assert crashed
            await db.run("UPDATE media.preview_sections SET due=now() WHERE id=:k", k=crashed["id"])
        assert await process_preview(worker, config)
        assert (await a.read("preparations/" + another["id"]))["ready_frames"] == 96
        assert await process_preview(worker, config)
        assert not await process_preview(worker, config)
        assert (await b.read(queue))["state"] == "canceled"
        assert (await a.read("preparations/" + another["id"]))["state"] == "ready"
        assert (await b.read(manifest))[0]["state"] == "ready"
        resp = await b.head(protected)
        assert (
            resp.status_code == 200
            and resp.content == b""
            and resp.headers["content-length"] == "128"
        )
        resp = await b.get(
            protected, headers={"Range": "bytes=2-5", "If-Range": resp.headers["etag"]}
        )
        assert resp.status_code == 206 and resp.content == bytes(range(2, 6))
        assert (await b.get(protected, headers={"Range": "bytes=128-"})).status_code == 416
        assert (
            await b.get(protected, headers={"Range": "bytes=2-5", "If-Range": '"other"'})
        ).status_code == 200
        await b.read(path + "/sections/" + str(uuid4()) + "/content", 404)
        send = await room_for(studio, b, doc)
        await send("clip.visible", cut["clips"][1]["id"], version=6, visible=False)
        new = await checkpoint(b, "documents/" + doc["id"], 7)
        recut = await b.send_cmd(url, {**body, "revision_id": new}, 201)
        first, last = await b.read("playback-plans/" + recut["id"] + "/manifest")
        assert first["id"] != front["id"] and last["id"] == back["id"] and last["state"] == "ready"
        assert (await b.get(protected)).status_code == 200
        await settings(a, item["project_id"], target="switch", tool="flow", enabled=False)
        for route in [protected, queue, manifest, "receipts/" + rid]:
            await b.read(route, 404)
        assert not await process_preview(worker, config)
        await reclaim(worker, config)
        async with worker.begin() as conn:
            assert (await DB(conn).one("SELECT count(*) n FROM media.preview_sections"))["n"] == 0
    finally:
        await worker.dispose()


async def test_inspector_has_distinct_preview_sections(studio, monkeypatch, measured_host):
    _, owner, _, doc, body, url, cut = await setup_cut(studio, monkeypatch)
    old = await owner.send_cmd(url, body, 201)
    original = "playback-plans/" + old["id"] + "/manifest"
    before = await owner.read(original)
    low = cut["clips"][0]
    send = await room_for(studio, owner, doc)
    await send(
        "clip.details",
        low["id"],
        version=low["version"],
        label=low["label"],
        details={"length": 120, "spec": {"scale": 115, "rotation": 15, "fadeOut": 2}},
    )
    head = await checkpoint(owner, "documents/" + doc["id"], 7)
    plan = await owner.send_cmd(url, {**body, "revision_id": head}, 201)
    after = await owner.read("playback-plans/" + plan["id"] + "/manifest")
    assert {s["id"] for s in before}.isdisjoint({s["id"] for s in after})
    for part in after:
        adjustment = part["layers"][0]["adjustment"]
        assert adjustment["spec"]["scale"] == 115 and adjustment["spec"]["rotation"] == 15
        assert adjustment["offset"] == part["first"] and adjustment["length"] == 120
    assert all(not s["layers"][0].get("adjustment") for s in await owner.read(original))


async def test_alternate_sound_and_mute(studio, monkeypatch, measured_host):
    from khp.core import Problem

    _, owner, _, doc, body, url, cut = await setup_cut(studio, monkeypatch)
    path = "documents/" + doc["id"]
    low, high = cut["clips"]
    take = low["takes"][0]
    send = await room_for(studio, owner, doc)
    with pytest.raises(Problem):
        await send("clip.audio", high["id"], version=6, audio={"take_id": take["id"]})
    attached = await owner.send_cmd(
        path + "/clips/" + high["id"] + "/takes",
        {
            "file_id": take["file_id"],
            "version_id": take["version_id"],
            "clip_version": 6,
            "generation": 1,
            "change_id": str(uuid4()),
            "first": 0,
            "end": 96,
            "alpha": "opaque",
        },
        201,
    )
    alternate = {"take_id": attached["take_id"], "gain": 0.45}
    with pytest.raises(Problem):
        await send("clip.audio", high["id"], version=7, audio={**alternate, "muted": True})
    change = str(uuid4())
    for _ in range(2):
        await send("clip.audio", high["id"], version=7, audio=alternate, change_id=change)
    await send("clip.audio", low["id"], version=3, audio={"muted": True})
    head = await checkpoint(owner, path, 9)
    plan = await owner.send_cmd(url, {**body, "revision_id": head}, 201)
    start, end = await owner.read("playback-plans/" + plan["id"] + "/manifest")
    first, second = start["layers"]
    assert first["gain"] == 0 and second["gain"] == 0.45
    assert second["alternate"]["version_id"] == take["version_id"]
    assert second["take_id"] == high["active"]
    assert start["renderer"] == "combined-720-aac-v1"
    assert end["renderer"] == "combined-720-v1"
    await send("clip.audio", high["id"], version=8, audio={})
    next_head = await checkpoint(owner, path, 10)
    saved = await owner.read(path + "/revisions/" + next_head)
    assert saved["content"]["clips"][1]["audio"] == {"take_id": None, "muted": False, "gain": 1}


async def test_linked_layers_and_trailing_blank(studio, monkeypatch, measured_host):
    from khp.core import Problem

    _, owner, _, doc, body, url, cut = await setup_cut(studio, monkeypatch)
    path = "documents/" + doc["id"]
    low, high = cut["clips"]
    send = await room_for(studio, owner, doc)
    with pytest.raises(Problem):
        await send("clip.layout", high["id"], version=6, layout={"parent_id": high["id"]})
    await send("clip.layout", high["id"], version=6, layout={"parent_id": low["id"]})
    blank = str(uuid4())
    await send("clip.append", blank, label="End black", track=0, start=120)
    await send("clip.details", blank, version=8, label="End black", details={"length": 96})
    await send("clip.layout", blank, version=9, layout={"spacer": True})
    with pytest.raises(Problem):
        await send("clip.move", blank, version=10, track=0, start=119)
    revision = await checkpoint(owner, path, 10)
    plan = await owner.send_cmd(url, {**body, "revision_id": revision}, 201)
    assert plan["frames"] == 216
    windows = await owner.read("playback-plans/" + plan["id"] + "/manifest")
    assert windows[-1]["layers"] == []
    assert windows[-1]["renderer"] == "combined-720-v1"
    saved = (await owner.read(path + "/revisions/" + revision))["content"]["clips"]
    assert saved[1]["layout"]["parent_id"] == low["id"]
    assert saved[2]["layout"]["spacer"]


async def test_cut_layers_remap_without_rebinding(studio, monkeypatch, measured_host):
    from khp.core import Problem

    _, owner, _, doc, body, url, cut = await setup_cut(studio, monkeypatch)
    path = "documents/" + doc["id"]
    send = await room_for(studio, owner, doc)
    old = cut["clips"][1]
    layers = [
        {"id": "parent", "name": "Picture", "muted": True},
        {"id": str(uuid4()), "name": "Empty"},
        {"id": "track-1", "name": "Ink", "visible": False, "locked": True},
    ]

    async def change(base, version, values):
        await send("cut.layers", cut["id"], base_sequence=base, version=version, layers=values)

    with pytest.raises(Problem):
        await change(0, 0, layers)
    with pytest.raises(Problem):
        await change(6, 0, layers[:2])
    await change(6, 0, layers)
    head = await checkpoint(owner, path, 7)
    result = (await owner.read(path + "/revisions/" + head))["content"]
    assert result["layers_version"] == 7 and result["layers"][2]["locked"]
    top = result["clips"][1]
    assert top["track"] == 2 and top["active"] == old["active"] and top["version"] == 7
    plan = await owner.send_cmd(url, {**body, "revision_id": head}, 201)
    windows = await owner.read("playback-plans/" + plan["id"] + "/manifest")
    assert all(
        len(section["layers"]) == 1 and section["renderer"] == "combined-720-v1"
        for section in windows
    )
    with pytest.raises(Problem):
        await change(7, 0, layers)
    with pytest.raises(Problem):
        await change(7, 7, [layers[0], layers[2], layers[2]])
    await change(7, 7, [layers[0], layers[2]])
    head = await checkpoint(owner, path, 8)
    restored = (await owner.read(path + "/revisions/" + head))["content"]
    assert restored["clips"][1]["track"] == 1


async def test_independent_sound_mix(studio, monkeypatch, measured_host):
    from test_bindings import upload

    from khp.core import Problem
    from khp.probe import Sound

    _, owner, project, doc, body, url, cut = await setup_cut(studio, monkeypatch)
    metadata = Sound(container="wav", codec="pcm_s16le", samples=240000)
    monkeypatch.setattr(
        "khp.worker.inspect_sound", lambda path: metadata if path.read_bytes() == b"tone" else None
    )
    file = await upload(
        studio, owner, project["space_id"], "Test.wav", b"tone", media_type="audio/wav"
    )
    path = "documents/" + doc["id"]
    original = await owner.read("files/" + file["file_id"] + "/versions/" + file["version_id"])
    assert original["sound"] == metadata.model_dump()
    send = await room_for(studio, owner, doc)
    track = {
        **file,
        "id": str(uuid4()),
        "anchor": cut["clips"][0]["id"],
        "pin": 24000,
        "offset": 12000,
        "name": "Wrong.wav",
        "gain": 0.25,
        "muted": False,
        "sound": metadata.model_dump(),
    }

    async def mix(sequence, version, *tracks):
        await send(
            "cut.mix", cut["id"], base_sequence=sequence, version=version, sounds=list(tracks)
        )

    with pytest.raises(Problem):
        await mix(6, 0, {**track, "sound": {**track["sound"], "samples": 1}})
    with pytest.raises(Problem):
        await mix(6, 0, {**track, "anchor": cut["clips"][1]["id"]})
    await mix(6, 0, track)
    head = await checkpoint(owner, path, 7)
    result = (await owner.read(path + "/revisions/" + head))["content"]
    assert result["sounds"][0]["name"] == "Test.wav"
    plan = await owner.send_cmd(url, {**body, "revision_id": head}, 201)
    first, last = await owner.read("playback-plans/" + plan["id"] + "/manifest")
    start, tail = first["sounds"][0], last["sounds"][0]
    assert start["gain"] == 0.25 and start["start"] == 12000
    assert tail["source"] == 180000 and tail["end"] == 48000
    await mix(7, 7, {**track, "muted": True})
    muted = await checkpoint(owner, path, 8)
    plan = await owner.send_cmd(url, {**body, "revision_id": muted}, 201)
    assert all(
        not section.get("sounds")
        for section in await owner.read("playback-plans/" + plan["id"] + "/manifest")
    )
    with pytest.raises(Problem):
        await mix(8, 7)
    await mix(8, 8)
    empty = await checkpoint(owner, path, 9)
    assert not (await owner.read(path + "/revisions/" + empty))["content"]["sounds"]
