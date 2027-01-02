import asyncio
import os
import secrets
import shutil
import subprocess
from uuid import UUID, uuid4

import psycopg
import pytest
from psycopg import sql
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login
from test_auth import SECRET, Browser
from test_collector import configured, simulated_rows
from test_media import enqueue, part
from test_projects import create, plan
from test_studio import make_sheet

from khp import archive
from khp.app import create_app
from khp.config import Settings, database_url
from khp.core import COOKIE, DB
from khp.ingest import record
from khp.live import authorize
from khp.operator import recover
from khp.reader_spool import Spool
from khp.reader_wire import Packet
from khp.restore import quarantine
from khp.sheet_live import Cell, Change, Join, exchange
from khp.worker import process_one


async def test_quarantined_restore(studio, database, tmp_path):
    original = await admin_login(studio)
    panel = (await original.read("ai/capabilities"))["panel_id"]
    preview = await original.send_cmd(
        "ai/proposals", {"action": "save", "panel_id": panel, "setting": "first", "value": "owner"}
    )
    await original.send_cmd(
        "ai/proposals/" + preview["id"] + "/confirm", {"panel_id": panel, "base_version": None}
    )
    assert len(await original.read("ai/preferences")) == 1
    project = await create(original, await plan(original, "Preserved"))
    await original.send_cmd(
        "spaces/" + project["space_id"] + "/tasks",
        {"title": "Preserved task", "owner_id": None},
        201,
    )
    async with studio[2].begin() as conn:
        await DB(conn).run(
            """INSERT INTO ai.task_points(workspace_id,generation,project_id,source,revision,state)
            SELECT workspace_id,:g,project_id,source,revision,'active' FROM ai.current_titles()""",
            g=uuid4(),
        )
    sheet = await make_sheet(original, "Continuity")
    doc = "documents/" + sheet["id"]
    base = await original.read(doc + "/checkpoints/" + sheet["checkpoint_id"])
    token = original.cookies[COOKIE]
    active = studio[0].state.engine
    identity = await authorize(active, token, None)
    room, _ = await exchange(
        active,
        token,
        identity[1],
        None,
        Join(type="join", v=1, document=UUID(sheet["id"]), generation=1, sequence=0),
    )
    field = Cell(
        operation="cell.set",
        row=UUID(base["content"]["rows"][0]),
        column=UUID(base["content"]["columns"][0]),
        value="Camera one",
    )
    first = Change(
        type="change", v=1, room=room.id, generation=1, baseSequence=0, changeId=uuid4(), edit=field
    )
    await exchange(active, token, identity[1], room, first)
    pinned = await original.send_cmd(doc + "/revisions", {"generation": 1, "sequence": 1}, 201)
    await exchange(
        active,
        token,
        identity[1],
        room,
        first.model_copy(
            update={
                "changeId": uuid4(),
                "baseSequence": 1,
                "edit": field.model_copy(update={"value": "Camera two"}),
            }
        ),
    )
    await plan(original, "Pending")
    ticket = await original.send_cmd(
        "live-tickets", {"connection_id": "e1443c27-cd46-4b0b-9fc9-dad3f06d25d7"}
    )
    assert ticket["ticket"]
    restored = "restore_" + secrets.token_hex(8)
    env = {
        **os.environ,
        "PGUSER": database.username,
        "PGPASSWORD": database.password,
        "PGHOST": database.host,
        "PGPORT": str(database.port),
    }
    settings = studio[0].state.settings
    device = configured()
    async with studio[2].begin() as conn:
        await DB(conn).run(
            """INSERT INTO attendance.readers(workspace_id,id,office,serial,enabled)
          SELECT id,:id,:o,:s,true FROM org.workspaces""",
            id=device.reader_id,
            o=device.office,
            s=device.serial,
        )
    job = await original.send_cmd(f"admin/readers/{device.reader_id}/sync-requests")
    spooldir = settings.storage / "reader-spool"
    spooldir.mkdir(parents=True)
    source_spool = Spool(spooldir, device)
    source_spool.capture(UUID(job["id"]), lambda _: simulated_rows(1))
    space = (await original.read("bootstrap"))["general_space_id"]
    upload = {"space_id": space, "name": "Preserved.bin", "purpose": "file", "length": 6}
    transfer = await original.send_cmd("uploads", upload, 201)
    await part(original, transfer["id"], 0, b"object")
    await enqueue(original, transfer["id"])
    worker = create_async_engine(database_url("WORKER"))
    try:
        assert await process_one(worker, settings, lambda path: None)
        private_upload = await original.send_cmd(
            "uploads", {**upload, "purpose": "receipt", "space_id": project["space_id"]}, 201
        )
        await part(original, private_upload["id"], 0, b"ticket")
        await enqueue(original, private_upload["id"])
        assert await process_one(worker, settings, lambda path: None)
    finally:
        await worker.dispose()
    evidence = await original.read("uploads/" + private_upload["id"])
    claim = await original.send_cmd(
        "projects/" + project["project_id"] + "/claims",
        {
            "kind": "item",
            "day": "2025-01-01",
            "item": "Synthetic ticket",
            "quantity": "1",
            "unit_price": "21.55",
            "receipt_versions": [evidence["version_id"]],
        },
        201,
    )
    saved = await original.read("uploads/" + transfer["id"])
    pending = await original.send_cmd("uploads", {**upload, "name": "In progress.bin"}, 201)
    await part(original, pending["id"], 0, b"part")
    # Snapshot a later in-flight preview only after both scanner jobs finish.
    async with studio[2].begin() as conn:
        await DB(conn).run("""UPDATE ops.compute_slot SET epoch=4,kind='preview',
            pulse=clock_timestamp(),until_at=now()+interval '40 minutes'""")
        await DB(
            conn
        ).run("""INSERT INTO ops.backup_runs(workspace_id,snapshot_at,schema_version,manifest_sha256)
           SELECT id,now()-interval '16 minutes','previous',decode(repeat('ff',32),'hex') FROM org.workspaces""")
    assert (await original.read("admin/status"))["backup"] == "stale"
    with pytest.raises(ValueError, match="Reader spool inventory"):
        await asyncio.to_thread(
            archive.create,
            database_url("MIGRATION"),
            tmp_path / "incomplete",
            tmp_path / "failed-copy",
        )
    assert (await original.read("admin/status"))["backup"] == "stale"
    generation = tmp_path / "generation"
    await asyncio.to_thread(archive.create, database_url("MIGRATION"), settings.storage, generation)
    status = await original.read("admin/status")
    manifest = generation / "manifest.json"
    assert status["backup"] == "recent" and status["last_snapshot"]
    assert archive.checksum(manifest) not in str(status)
    async with studio[2].begin() as conn:
        assert await DB(conn).optional(
            """SELECT id FROM ops.backup_runs
            WHERE snapshot_at<=recorded_at AND manifest_sha256=decode(:hash,'hex')""",
            hash=archive.checksum(manifest),
        )
    dump = generation / "database.dump"
    for area in ["parts", "objects", "reader-spool"]:
        shutil.copytree(generation / area, tmp_path / "restored" / area)
    with psycopg.connect(database.render_as_string(hide_password=False), autocommit=True) as db:
        db.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(restored)))
    await asyncio.to_thread(
        subprocess.run,
        ["pg_restore", "--exit-on-error", "--single-transaction", "-d", restored, str(dump)],
        check=True,
        env=env,
    )
    engine = create_async_engine(database.set(database=restored, drivername="postgresql+psycopg"))
    storage = tmp_path / "restored"
    app = create_app(Settings(database_url().set(database=restored), storage=storage))
    try:
        await asyncio.to_thread(archive.verify, engine.url, storage, generation)
        spool = Spool(storage / "reader-spool", device)
        with spool.session() as queue:
            queue.execute("UPDATE queued SET digest='invalid'")
        with pytest.raises(ValueError, match="spool mismatch"):
            await asyncio.to_thread(archive.verify, engine.url, storage, generation)
        shutil.copyfile(generation / "reader-spool" / spool.path.name, spool.path)
        obj = next((storage / "objects").iterdir())
        obj.write_bytes(b"alter!")
        with pytest.raises(ValueError, match="integrity"):
            await asyncio.to_thread(archive.verify, engine.url, storage, generation)
        shutil.copyfile(generation / "objects" / obj.name, obj)
        await asyncio.to_thread(archive.verify, engine.url, storage, generation)
        async with engine.begin() as conn:
            db = DB(conn)
            assert await db.all("SELECT source FROM ai.task_points")
            assert len(await db.all("SELECT id FROM ops.backup_runs WHERE retired_at IS NULL")) == 1
            await quarantine(db)
            assert not await db.all("SELECT id FROM ops.backup_runs WHERE retired_at IS NULL")
            assert not await db.all("SELECT source FROM ai.task_points")
            assert await db.optional(
                "SELECT epoch FROM ops.compute_slot WHERE epoch=5 AND kind IS NULL"
            )
            assert not await db.all("SELECT id FROM attendance.readers WHERE enabled")
            assert not await db.all(
                "SELECT id FROM attendance.sync_requests WHERE frozen_at IS NULL"
            )
            assert not await db.all("SELECT * FROM auth.live_tickets")
            assert not await db.all("SELECT * FROM ops.live_cursors")
            assert not await db.all("SELECT * FROM ops.command_reviews WHERE consumed_at IS NULL")
            account = (await db.one("SELECT id FROM auth.accounts"))["id"]
        client = Browser(app)
        client.cookies.set(COOKIE, original.cookies[COOKIE], domain="portal.synology.me")
        await client.read("bootstrap", 401)
        await client.login(SECRET, status=401)
        async with engine.begin() as conn:
            new = await recover(DB(conn), account, "Synthetic verified recovery")
        await client.login(new)
        await client.read("projects", 403)
        await client.replace(SECRET + " restored")
        assert not await client.read("ai/preferences")
        detail = await client.read("claims/" + claim["claim_id"])
        attachment = detail["receipts"][0]
        assert attachment["version_id"] == evidence["version_id"]
        assert (
            await client.get(
                f"files/{attachment['file_id']}/versions/{attachment['version_id']}/content"
            )
        ).content == b"ticket"
        assert not await client.read("resources?space_id=" + project["space_id"])
        async with engine.begin() as conn:
            await DB(conn).run(
                "UPDATE attendance.readers SET enabled=true WHERE id=:id", id=device.reader_id
            )
        private = create_async_engine(database_url("INGEST").set(database=restored))
        try:
            for _ in range(2):
                with spool.session() as queue:
                    packet = Packet.model_validate_json(
                        queue.execute("SELECT packet FROM queued ORDER BY seq LIMIT 1").fetchone()[
                            0
                        ]
                    )
                async with private.begin() as conn:
                    receipt = await record(DB(conn), packet)
                assert spool.deliver(lambda _, ack=receipt: ack)
        finally:
            await private.dispose()
        health = (await client.read("attendance/readers"))[0]
        assert health["unresolved"] == 1 and health["last_state"] == "complete"
        assert not await client.read("attendance/shifts")
        assert (await client.read("projects/" + project["project_id"]))["name"] == "Preserved"
        state = await client.read(doc)
        assert state["sequence"] == 2 and state["checkpoint_id"] == pinned["id"]
        snapshot = await client.read(doc + "/checkpoints/" + state["checkpoint_id"])
        assert next(iter(snapshot["content"]["values"].values()))["value"] == "Camera one"
        restored_token = client.cookies[COOKIE]
        session = await authorize(app.state.engine, restored_token, None)
        _, replay = await exchange(
            app.state.engine,
            restored_token,
            session[1],
            None,
            Join(type="resume", v=1, document=UUID(sheet["id"]), generation=1, sequence=1),
        )
        assert replay[0]["type"] == "applied" and replay[0]["value"] == "Camera two"
        assert (
            await client.get(f"files/{saved['file_id']}/versions/{saved['version_id']}/content")
        ).content == b"object"
        assert (await client.read("uploads/" + pending["id"]))["offset"] == 4
        await part(client, pending["id"], 4, b"ed")
        # The source of the backup must still work with its original session.
        await original.read("bootstrap")
    finally:
        await engine.dispose()
        await app.state.engine.dispose()
