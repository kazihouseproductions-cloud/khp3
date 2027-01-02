import asyncio
from datetime import date, timedelta
from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError
from test_access import admin_login, member
from test_auth import SECRET

from khp.core import DB, business_date


async def command(b):
    state = await b.read("me/attendance")
    return {
        "action": state["action"],
        "current_id": state["current"]["id"] if state["current"] else None,
        "base_version": state["version"],
        "work_date": state["work_date"],
    }


async def test_personal_clock(studio):
    admin = await admin_login(studio)
    lead, s = await member(studio, admin, "leader", "supervisor")
    b, p = await member(studio, admin, "artist", supervisor=s)
    remote, _ = await member(studio, admin, "exempt", mode="Remote")
    target = "me/attendance/wfh"
    summary = "attendance/summaries/" + p
    await remote.read(summary, 404)
    for viewer, allowed in [(lead, True), (b, True), (admin, True), (remote, False)]:
        item = next(m for m in await viewer.read("members") if m["id"] == p)
        assert item["can_view_attendance"] is allowed
    assert not any(
        m["can_view_attendance"] for m in await admin.read("members?purpose=project_create")
    )
    await lead.read("attendance/shifts", 403)
    assert (await lead.read(summary))["finished"] == 0
    assert (await remote.read("me/attendance"))["action"] is None
    await remote.send_cmd(target, {**await command(remote), "action": "IN"}, 403)
    start = await command(b)
    assert start["action"] == "IN"
    await b.send_cmd(target, {**start, "person_id": s}, 422)
    await b.send_cmd(target, {**start, "mode": "Studio"}, 422)
    await b.send_cmd(target, {**start, "work_date": "2020-01-01"}, 409)
    rid = str(uuid4())
    one, two = await asyncio.gather(*[b.send_cmd(target, start, rid=rid) for _ in range(2)])
    assert one == two and one["mode"] == "WFH" and not one["ended_at"]
    await b.send_cmd(target, start, 409)
    await b.send_cmd("session/logout")
    await b.login(SECRET, "artist")
    out = await command(b)
    assert out["current_id"] == one["id"] and out["action"] == "OUT"
    await b.send_cmd(target, {**out, "current_id": str(uuid4())}, 409)
    attempts = await asyncio.gather(
        *[b.post(target, json=out, headers={"X-Request-ID": str(uuid4())}) for _ in range(2)]
    )
    assert sorted(r.status_code for r in attempts) == [200, 409]
    history = (await b.read("me/attendance"))["history"]
    assert len(history) == 1 and history[0]["ended_at"]
    assert (await lead.read(summary))["finished"] == 1

    async def status(user):
        rows = await user.read("members?include_staff=summary")
        return next(m["staff"] for m in rows if m["id"] == p)

    assert await status(remote) is None
    completed = await status(lead)
    assert (
        completed["state"] == "Checked out" and completed["days"] == 1 and completed["minutes"] >= 0
    )
    assert "started_at" not in completed and "ended_at" not in completed
    assert not any(m["staff"] for m in await lead.read("members"))
    assert (await admin.read("attendance/shifts?person_id=" + p)) == history
    assert (await admin.read("attendance/shifts?mode=Studio")) == []
    async with studio[2].begin() as conn:
        db = DB(conn)
        assert (await db.one("SELECT count(*) n FROM attendance.app_events"))["n"] == 2
        assert (await db.one("SELECT count(*) n FROM attendance.shift_events"))["n"] == 2


async def test_exclusive_modes_and_dates(studio):
    admin = await admin_login(studio)
    b, p = await member(studio, admin, "home", mode="WFH")
    day = business_date()
    assert (await command(b))["action"] == "IN"
    async with studio[2].begin() as conn:
        db = DB(conn)
        w = (await db.one("SELECT id FROM org.workspaces"))["id"]
        for delta in [29, 30]:
            await db.run(
                """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at,ended_at)
              VALUES(:w,:p,'Studio',(CAST(:day AS date)+time '23:00') AT TIME ZONE 'Asia/Dhaka',
                (CAST(:day AS date)+1+time '02:00') AT TIME ZONE 'Asia/Dhaka')""",
                w=w,
                p=p,
                day=day - timedelta(days=delta),
            )
        await db.run(
            """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at)
                       VALUES(:w,:p,'Studio',now()-interval '5 seconds')""",
            w=w,
            p=p,
        )
    with pytest.raises(IntegrityError):
        async with studio[2].begin() as conn:
            await DB(conn).run(
                """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at)
                       VALUES(:w,:p,'WFH',now())""",
                w=w,
                p=p,
            )
    summary = await b.read("attendance/summaries/" + p)
    assert summary["finished"] == 1 and summary["current_mode"] == "Studio"
    blocked = await command(b)
    assert blocked["action"] is None
    for direction in ["IN", "OUT"]:
        await b.send_cmd("me/attendance/wfh", {**blocked, "action": direction}, 409)
    state = await b.read("me/attendance")
    assert len(state["history"]) == 2 and state["current"]["mode"] == "Studio"
    recent = state["history"][-1]
    assert date.fromisoformat(recent["work_date"]) == day - timedelta(days=29)
    await b.read("me/attendance?start=2019-01-01&end=2023-01-01", 422)
