"""Opt-in local capacity checks. Never run against a configured service or real data."""

import asyncio
import os
import shutil
from dataclasses import replace
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_media import enqueue, part

from khp.config import database_url
from khp.uploads import MAX_FILE, PART
from khp.worker import process_one, reclaim

pytestmark = pytest.mark.skipif(
    os.getenv("KHP_CAPACITY_TEST") != "1",
    reason="opt in to 4 GB of temporary storage with KHP_CAPACITY_TEST",
)


async def test_full_size(studio, tmp_path):
    app, _, _ = studio
    assert shutil.disk_usage(tmp_path).free > 2 * MAX_FILE + 5_000_000_000
    b = await admin_login(studio)
    space = (await b.read("bootstrap"))["general_space_id"]
    worker = create_async_engine(database_url("WORKER"))
    with TemporaryDirectory(dir=tmp_path) as root:
        config = replace(app.state.settings, storage=Path(root))
        app.state.settings = config
        try:
            block = bytes(range(256)) * (PART // 256)
            checksum = sha256()
            for start in range(0, MAX_FILE, PART):
                checksum.update(block[: MAX_FILE - start])
            u = await b.send_cmd(
                "uploads",
                {
                    "name": "Synthetic.bin",
                    "purpose": "file",
                    "space_id": space,
                    "length": MAX_FILE,
                    "sha256": checksum.hexdigest(),
                },
                201,
            )
            uid = u["id"]
            for offset in range(0, MAX_FILE, PART):
                if offset == PART * 50:
                    # End a PATCH during the request body. A subsequent HEAD must not
                    # include any bytes from this writer, even though it flushed a block.
                    async def interrupt():
                        yield block[:8192]
                        raise ConnectionResetError()

                    disconnected = False
                    try:
                        await part(b, uid, offset, interrupt())
                    except* ConnectionResetError:
                        # The ASGI transport may surface the reset inside an AnyIO task group.
                        disconnected = True
                    assert disconnected
                    res = await b.head(
                        "uploads/" + uid + "/content", headers={"Tus-Resumable": "1.0.0"}
                    )
                    assert res.status_code == 200 and int(res.headers["upload-offset"]) == offset
                await part(b, uid, offset, block[: MAX_FILE - offset])
            await enqueue(b, uid)

            def scan_stub(path):
                assert path.stat().st_size == MAX_FILE

            await process_one(worker, config, scan_stub)
            result = await b.read("uploads/" + uid)
            assert result["state"] == "published"
            path = f"files/{result['file_id']}/versions/{result['version_id']}/content"
            header = await b.head(path)
            assert int(header.headers["content-length"]) == MAX_FILE
            received = sha256()
            for offset in range(0, MAX_FILE, PART):
                res = await b.get(
                    path,
                    headers={
                        "Range": f"bytes={offset}-{offset + PART - 1}",
                        "If-Range": header.headers["etag"],
                    },
                )
                assert res.status_code == 206
                received.update(res.content)
            assert received.digest() == checksum.digest()
            while await reclaim(worker, config):
                pass
            assert not list((Path(root) / "parts").iterdir())
        finally:
            await worker.dispose()


async def test_ten_transfers(studio):
    app, _, _ = studio
    admin = await admin_login(studio)
    people = [admin]
    for i in range(9):
        b, _ = await member(studio, admin, "synthetic." + str(i))
        people.append(b)

    async def send(b, index):
        space = (await b.read("bootstrap"))["general_space_id"]
        piece = bytes([index]) * 1048576
        data = await b.send_cmd(
            "uploads",
            {"purpose": "file", "name": "Same.bin", "space_id": space, "length": len(piece) * 2},
            201,
        )
        uid = data["id"]
        for offset in (0, len(piece)):
            await part(b, uid, offset, piece)
        await enqueue(b, uid)
        return uid

    uploads = await asyncio.gather(*(send(b, i) for i, b in enumerate(people)))
    worker = create_async_engine(database_url("WORKER"))
    try:
        for _ in people:
            assert await process_one(worker, app.state.settings, lambda path: None)
        await reclaim(worker, app.state.settings)

        async def read(b, i):
            result = await b.read("uploads/" + uploads[i])
            path = f"files/{result['file_id']}/versions/{result['version_id']}/content"
            response = await b.get(path)
            assert response.content == bytes([i]) * (2 * 1048576)
            await people[(i + 1) % 10].read(path, 404)

        await asyncio.gather(*(read(b, i) for i, b in enumerate(people)))
    finally:
        await worker.dispose()
