import asyncio
from datetime import datetime, time, timedelta

import pytest
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_attendance_review import EVIDENCE, change
from test_readers import inbox as inbox  # noqa: PLC0414 - expose this fixture to pytest
from test_readers import packet, punch, scan, sync

from khp.config import database_url
from khp.core import DB, DHAKA, business_date
from khp.restore import quarantine
from khp.worker import post_punch


@pytest.fixture
async def worker_db():
    engine = create_async_engine(database_url("WORKER"))
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture
async def mapped(studio, inbox):
    admin = await admin_login(studio)
    employee, person = await member(studio, admin, "artist")
    client, (source, _), _ = inbox
    day = business_date() - timedelta(days=3)
    start = datetime.combine(day, time(23), DHAKA)
    pair = [
        punch("099", instant=start - timedelta(hours=i)).model_copy(update={"state": state})
        for i, state in [(8, 0), (7, 1)]
    ]
    run = scan(source, 2)
    await sync(client, source, packet(run, *pair))
    await sync(client, source, packet(run, marker="complete", ordinal=1))
    selection = {"reader_id": str(source.reader_id)}
    out_row, in_row = await admin.send_cmd(EVIDENCE, selection)
    interval = {**selection, "start": str(day), "end": str(day + timedelta(days=6))}
    await change(
        admin,
        kind="direction",
        in_event=in_row["id"],
        out_event=out_row["id"],
        witness_id=person,
        base_version="1",
        **interval,
    )
    await change(admin, kind="mapping", pin="001", person_id=person, base_version="2", **interval)
    # Simulate a commissioning that took place before the punches in this test.
    async with studio[2].begin() as conn:
        for table in ("reader_policies", "reader_assignments"):
            await DB(conn).run(
                f"UPDATE attendance.{table} SET recorded_at=:t", t=start - timedelta(hours=5)
            )

    async def observe(*observations, complete=True):
        rows = [
            punch(
                "001",
                instant=start + timedelta(minutes=minute),
                verification=method[0] if method else 1,
            ).model_copy(update={"state": state})
            for minute, state, *method in observations
        ]
        run = scan(source, len(rows))
        await sync(client, source, packet(run, *rows))
        marker = packet(run, marker="complete", ordinal=1)
        if complete:
            await sync(client, source, marker)
        return marker

    return admin, employee, person, start, observe


async def test_complete_only_ordered_once(studio, inbox, mapped, worker_db):
    admin, employee, _, start, observe = mapped
    client, (source, _), listener = inbox
    for engine, statement in [
        (listener.state.engine, "SELECT attendance.post_punch()"),
        (worker_db, "SELECT * FROM attendance.punch_events"),
    ]:
        with pytest.raises(ProgrammingError):
            async with engine.begin() as conn:
                await DB(conn).run(statement)
    marker = await observe((180, 1), (0, 0), complete=False)
    assert not await post_punch(worker_db)
    await sync(client, source, marker)
    await sync(client, source, marker)
    async with worker_db.connect() as conn:
        assert (await DB(conn).one("SELECT attendance.post_punch() ok"))["ok"]
        await conn.rollback()
    assert (await employee.read("me/attendance"))["history"] == []
    await asyncio.gather(post_punch(worker_db), post_punch(worker_db))
    while await post_punch(worker_db):
        pass
    [shift] = (await employee.read("me/attendance"))["history"]
    assert shift["mode"] == "Studio" and shift["work_date"] == str(start.date())
    assert datetime.fromisoformat(shift["ended_at"]) == start + timedelta(hours=3)
    await observe((180, 1), (0, 0), (-20, 0), (205, 1))
    assert await post_punch(worker_db)
    assert await post_punch(worker_db)
    assert not await post_punch(worker_db)
    rows = await admin.send_cmd(EVIDENCE, {"reader_id": str(source.reader_id), "pin": "001"})
    assert [r["automatic"] for r in rows] == [False, True, True, False]
    async with studio[2].begin() as conn:
        db = DB(conn)
        assert (
            len(
                await db.all(
                    "SELECT 1 FROM ops.audit_log WHERE action='attendance.automatic' AND actor IS NULL"
                )
            )
            == 2
        )
        assert (
            len(
                await db.all(
                    "SELECT 1 FROM ops.outbox WHERE actor IS NULL AND kind='attendance.changed'"
                )
            )
            == 2
        )
    await change(
        admin,
        kind="punch",
        event_id=rows[1]["id"],
        reader_id=str(source.reader_id),
        base_version="2",
        previous=rows[1]["decision_id"],
        action="reverse",
    )
    assert (await employee.read("me/attendance"))["current"]["mode"] == "Studio"


async def test_ambiguous_and_restored_events(studio, mapped, worker_db):
    _, employee, _, _, observe = mapped
    await observe((-400, 0), (-90, 0), (-90, 1), (-60, 0), (-60, 0, 2), (0, 4))
    for _ in range(3):
        assert await post_punch(worker_db)
    assert not await post_punch(worker_db)
    assert not (await employee.read("me/attendance"))["history"]
    await observe((5, 0), (6, 0), (30, 1))
    for _ in range(3):
        assert await post_punch(worker_db)
    assert (await employee.read("me/attendance"))["current"]["mode"] == "Studio"
    await observe((50, 1))
    async with studio[2].begin() as conn:
        db = DB(conn)
        assert len(await db.all("SELECT 1 FROM attendance.posting_queue")) == 1
        await quarantine(db)
        assert len(await db.all("SELECT 1 FROM attendance.punch_events")) == 11
        assert len(await db.all("SELECT 1 FROM attendance.punch_decisions")) == 1
    assert not await post_punch(worker_db)


async def test_device_cannot_close_wfh(studio, mapped, worker_db):
    _, employee, person, start, observe = mapped
    async with studio[2].begin() as conn:
        await DB(conn).run(
            """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at)
        SELECT id,:p,'WFH',:s FROM org.workspaces""",
            p=person,
            s=start,
        )
    await observe((1, 0), (10, 1))
    assert await post_punch(worker_db)
    assert await post_punch(worker_db)
    assert not await post_punch(worker_db)
    assert (await employee.read("me/attendance"))["current"]["mode"] == "WFH"
