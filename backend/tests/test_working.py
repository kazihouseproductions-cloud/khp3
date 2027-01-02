import os
import time
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_bindings import upload
from test_projects import create, plan

from khp.config import database_url
from khp.core import DB, Problem
from khp.observe import identity, scan, snapshot
from khp.worker import process_one, reclaim


def write(path, data):
    path.write_bytes(data)
    instant = time.time() - 60
    os.utime(path, (instant, instant))


def test_path_replaced(tmp_path):
    path = tmp_path / "sample"
    write(path, b"first")
    marker = identity(path.lstat())
    write(path, b"different")
    with pytest.raises(Problem):
        snapshot(path, marker, [(uuid4(), 5)], tmp_path)


async def test_review(studio, tmp_path):
    a = await admin_login(studio)
    b, p = await member(studio, a, "operator", "admin")
    c, _ = await member(studio, a, "artist")
    project = await create(a, await plan(a, "Rushes"))
    space = project["space_id"]

    async def grant(value):
        await confirm(
            a,
            await review(
                a, kind="entry.grants", project_id=project["project_id"], person_id=p, upload=value
            ),
        )

    folder = uuid4()
    async with studio[2].begin() as conn:
        await DB(conn).run(
            """INSERT INTO media.working_folders(id,workspace_id,project_id,space_id,enabled)
        SELECT :id,workspace_id,project_id,id,true FROM space.spaces WHERE id=:s""",
            id=folder,
            s=space,
        )
    root = tmp_path / folder.hex
    root.mkdir()
    source = root / "Example.mov"
    write(source, b"one")
    write(root / "~temp.tmp", b"x")
    worker = create_async_engine(database_url("WORKER"))
    config = studio[0].state.settings
    try:
        assert await scan(worker, config, folder, tmp_path) == 1
        assert not await scan(worker, config, folder, tmp_path)
        path = f"admin/working-folders/{folder}/changes"
        await a.read(path, 404)
        await b.read(path, 404)
        await c.read(path, 403)
        await grant(True)
        [change] = await b.read(path)
        assert change["name"] == "Example.mov" and str(root) not in str(change)
        target = f"admin/working-changes/{change['id']}/resolution"
        body = {
            "base_version": change["version"],
            "sha256": change["sha256"],
            "current_head": None,
            "decision": "publish",
            "reason": "Confirmed origin",
        }
        await b.send_cmd(target, {**body, "sha256": "0" * 64}, 409)
        published = await upload(studio, b, space, "Example.mov", b"original")
        await b.send_cmd(target, body, 409)
        [change] = await b.read(path)
        body.update(current_head=change["current_head"])
        assert change["current_head"] == published["version_id"]
        await b.send_cmd(target, {**body, "decision": "separate", "new_name": "../other"}, 422)
        await grant(False)
        await b.send_cmd(target, body, 404)
        await grant(True)
        rid = str(uuid4())
        receipt = await b.send_cmd(target, body, 200, rid)
        assert await b.send_cmd(target, body, 200, rid) == receipt
        await b.send_cmd(target, body, 409)
        assert not await b.read(path)
        scanned = []
        assert await process_one(worker, config, lambda path: scanned.append(path.read_bytes()))
        assert scanned == [b"one"]
        result = await b.read("uploads/" + receipt["upload_id"])
        assert result["state"] == "published" and result["file_id"] == published["file_id"]
        assert result["version_id"] != published["version_id"]
        write(source, b"two again")
        assert await scan(worker, config, folder, tmp_path) == 1
        [change] = await b.read(path)
        target = f"admin/working-changes/{change['id']}/resolution"
        body.update(
            current_head=change["current_head"],
            sha256=change["sha256"],
            decision="separate",
            new_name="Alternate.mov",
        )
        receipt = await b.send_cmd(target, body)
        await grant(False)
        await process_one(worker, config, lambda _: pytest.fail("revoked"))
        await grant(True)
        assert (await b.read("uploads/" + receipt["upload_id"]))["failure"] == "access_changed"
        write(source, b"third")
        assert await scan(worker, config, folder, tmp_path) == 1
        [change] = await b.read(path)
        target = f"admin/working-changes/{change['id']}/resolution"
        await b.send_cmd(
            target, {**body, "sha256": change["sha256"], "decision": "keep", "new_name": None}
        )
        assert await reclaim(worker, config) > 0
        assert source.read_bytes() == b"third"
        assert not list((config.storage / "parts").iterdir())
        with pytest.raises(Problem):
            await scan(worker, config, folder, tmp_path / "unavailable")
    finally:
        await worker.dispose()
