from io import BytesIO
from uuid import uuid4

from PIL import Image
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_media import enqueue, part

from khp.config import database_url
from khp.stills import inspect_still
from khp.worker import process_one


def picture(mode="RGBA", width=4, codec="PNG"):
    buf = BytesIO()
    Image.new(mode, (width, 4)).save(buf, codec)
    return buf.getvalue()


def test_still_bounds(tmp_path):
    src = tmp_path / "data"
    src.write_bytes(picture())
    assert inspect_still(src).alpha
    src.write_bytes(picture("RGB", codec="JPEG"))
    assert inspect_still(src).format == "JPEG"
    for data in (picture()[:-16], picture(width=8193), picture("P"), b"not an image"):
        src.write_bytes(data)
        assert inspect_still(src) is None


async def test_sequences(studio):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "staff")
    space = (await b.read("bootstrap"))["general_space_id"]
    worker = create_async_engine(database_url("WORKER"))

    async def send(name, frame, data, **kwargs):
        job = await b.send_cmd(
            "uploads",
            {"purpose": "file", "space_id": space, "name": name, "length": len(data), **kwargs},
            201,
        )
        await part(b, job["id"], 0, data)
        await enqueue(b, job["id"])
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
        state = await b.read("uploads/" + job["id"])
        return {"file_id": state["file_id"], "version_id": state["version_id"], "frame": frame}

    try:
        first = await send("Walk_09.png", 9, picture())
        last = await send("Walk_011.png", 11, picture())
        wrong = await send("Walk_12.png", 12, picture("RGB"))
        bad = await send("Walk_10.png", 10, b"not an image")
        assert (await b.read("files/" + bad["file_id"]))["still"] is None
        assert (await b.read("files/" + first["file_id"] + "/versions/" + first["version_id"]))[
            "still"
        ]["alpha"]
        path = "spaces/" + space + "/image-sequences"
        body = {
            "label": "Walk",
            "fps_n": 24,
            "fps_d": 1,
            "color_policy": "srgb",
            "gap_policy": "reject",
            "frames": [last, first],
        }
        await a.send_cmd(path, body, 404)
        for invalid in [
            [first, first],
            [first, wrong],
            [first, bad],
            [first, {**last, "frame": 10}],
        ]:
            await b.send_cmd(path, {**body, "frames": invalid}, 422)
        res = await b.post(path, headers={"X-Request-ID": str(uuid4())}, json=body)
        assert res.status_code == 422 and res.json()["missing_frames"] == [10]
        rid = str(uuid4())
        hold = {**body, "gap_policy": "hold"}
        sequence = await b.send_cmd(path, hold, 201, rid)
        assert [f["name"] for f in sequence["frames"]] == [
            "Walk_09.png",
            "Walk_09.png",
            "Walk_011.png",
        ]
        blank = await b.send_cmd(path, {**body, "gap_policy": "blank"}, 201)
        assert blank["frames"][1]["file_id"] is None
        middle = await send(
            "Walk_10.png", 10, picture(), file_id=bad["file_id"], expected_head=bad["version_id"]
        )
        amended = {**body, "frames": [first, middle, last], "previous": sequence["id"]}
        revision = await b.send_cmd(path, amended, 201)
        await b.send_cmd(path, amended, 409)
        assert revision["frames"][1]["decision"] == "original"
        assert sequence == await b.send_cmd(path, hold, 201, rid)
        assert (await b.read("receipts/" + rid))["image_sequence_id"] == sequence["id"]
        assert len(await b.read("resources?kind=image_sequence&space_id=" + space)) == 3
        await a.read("resources?kind=image_sequence&space_id=" + space, 404)
    finally:
        await worker.dispose()
