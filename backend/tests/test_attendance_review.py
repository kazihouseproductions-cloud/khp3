from datetime import datetime, time, timedelta
from uuid import uuid4

from test_access import admin_login, confirm, member
from test_attendance import command
from test_auth import SECRET
from test_cases import act, route, send
from test_readers import inbox as inbox  # noqa: PLC0414 - expose this fixture to pytest
from test_readers import packet, punch, scan, sync

from khp.core import DB, DHAKA, business_date

REVIEWS = "admin/attendance/reviews"
EVIDENCE = "admin/attendance/review"


async def accept(admin, preview, status=200, rid=None, password=SECRET):
    return await admin.send_cmd(
        REVIEWS + "/" + preview["review_id"] + "/confirm",
        {"base_version": preview["base_version"], "current_password": password},
        status,
        rid,
    )


async def change(admin, **body):
    review = await admin.send_cmd(REVIEWS, {"reason": "Synthetic reconciliation", **body})
    assert review["requires_password"]
    rid = str(uuid4())
    receipt = await accept(admin, review, rid=rid)
    assert receipt == await accept(admin, review, rid=rid)
    return receipt


async def test_correction_and_reversal(studio):
    a = await admin_login(studio)
    lead, s = await member(studio, a, "operations", "supervisor")
    worker, p = await member(studio, a, "artist")
    await confirm(a, await route(a, s))
    day = business_date() - timedelta(days=1)
    case = await send(worker, "Attendance correction", "Operations", date=day.isoformat())
    start = datetime.combine(day, time(9), DHAKA)
    # Place the synthetic WFH interval earlier on the same studio day as the approved request.
    async with studio[2].begin() as conn:
        db = DB(conn)
        saved = await db.one(
            """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at,ended_at)
           SELECT id,:p,'WFH',:s,:e FROM org.workspaces RETURNING id""",
            p=p,
            s=start,
            e=start + timedelta(seconds=10),
        )
    shift_id = str(saved["id"])
    body = {
        "base_version": "1",
        "reason": "Approved time correction",
        "kind": "adjustment",
        "shift_id": shift_id,
        "case_id": case.split("/")[1],
        "start": start.isoformat()[:19],
        "end": (start + timedelta(seconds=20)).isoformat()[:19],
    }
    await lead.send_cmd(REVIEWS, body, 403)
    await a.send_cmd(REVIEWS, body, 409)
    await act(lead, case, 1, "approve")
    await a.read(case, 404)
    before = (await worker.read("me/attendance"))["history"]
    assert before[0]["version"] == "1"
    await a.send_cmd(REVIEWS, {**body, "reconciliation": "other"}, 422)
    review = await a.send_cmd(REVIEWS, body)
    assert "Personal details" not in str(review)
    stale = await a.send_cmd(REVIEWS, body)
    await accept(a, review, 403, password="invalid")
    rid = str(uuid4())
    receipt = await accept(a, review, rid=rid)
    await accept(a, stale, 409)
    assert receipt == await accept(a, review, rid=rid)
    await worker.read("receipts/" + rid, 404)
    assert (await worker.read("me/attendance"))["history"][0]["adjustment_id"] is None
    [saved] = await a.read("attendance/shifts?person_id=" + p)
    assert saved["version"] == "2" and saved["adjustment_id"] == receipt["attendance_change_id"]
    await change(
        a,
        kind="reversal",
        shift_id=shift_id,
        adjustment_id=receipt["attendance_change_id"],
        base_version="2",
    )
    restored = (await worker.read("me/attendance"))["history"][0]
    assert (await a.read("attendance/shifts?person_id=" + p))[0]["adjustment_id"] is None
    assert restored["ended_at"] == before[0]["ended_at"] and restored["version"] == "3"
    await a.send_cmd(REVIEWS, {**body, "base_version": "3"}, 409)


async def test_witness_assignment_and_overnight_reversals(studio, inbox):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    witness, w = await member(studio, a, "witness")
    client, (source, other), _ = inbox
    reader = str(source.reader_id)
    day = business_date() - timedelta(days=2)
    first = datetime.combine(day, time(23), DHAKA)
    end = first + timedelta(hours=3)

    async def upload(pin):
        run = scan(source, 2)
        rows = [punch(pin, instant=first).model_copy(update={"state": 0}), punch(pin, instant=end)]
        await sync(client, source, packet(run, *rows))
        await sync(client, source, packet(run, marker="complete", ordinal=1))
        return await a.send_cmd(EVIDENCE, {"reader_id": reader, "pin": pin})

    out_event, in_event = await upload("0099")
    scope = {"reader_id": reader, "start": str(day), "end": str(day + timedelta(days=8))}
    body = {
        **scope,
        "kind": "mapping",
        "pin": "001",
        "person_id": p,
        "base_version": "1",
        "reason": "Team register",
    }
    await witness.send_cmd(REVIEWS, body, 403)
    await a.send_cmd(REVIEWS, {**body, "pin": 1}, 422)
    await change(a, **body)
    await a.send_cmd(REVIEWS, {**body, "base_version": "2"}, 409)
    await change(a, kind="hold", pin="1", base_version="2", **scope)
    await change(a, **{**body, "reader_id": str(other.reader_id)})
    direction = {
        **scope,
        "kind": "direction",
        "base_version": "3",
        "witness_id": w,
        "in_event": in_event["id"],
        "out_event": out_event["id"],
    }
    await a.send_cmd(REVIEWS, {**direction, "reason": "Check", "out_event": in_event["id"]}, 422)
    await change(a, **direction)
    assert all(
        row["direction"] is None
        for row in await a.send_cmd(EVIDENCE, {"reader_id": reader, "pin": "0099"})
    )
    rejected, held = await upload("1")
    out_row, in_row = await upload("001")
    assert held["assignment_id"] and not held["person_id"]
    assert (
        in_row["person_id"] == p and in_row["direction"] == "IN" and out_row["direction"] == "OUT"
    )

    def decision(event, action="confirm", previous=None):
        return {
            "kind": "punch",
            "event_id": event["id"],
            "action": action,
            "reader_id": reader,
            "base_version": "2" if previous else "1",
            "previous": previous,
            "reason": "Review fixture",
        }

    await a.send_cmd(REVIEWS, decision(held), 409)
    exclusion = await change(a, **decision(rejected, "exclude"))
    await change(a, **decision(rejected, "reverse", exclusion["attendance_change_id"]))
    await a.send_cmd(REVIEWS, decision(out_row), 409)
    start = await change(a, **decision(in_row))
    await a.send_cmd(REVIEWS, decision(in_row), 409)
    assert (await b.read("me/attendance"))["action"] is None
    finish = await change(a, **decision(out_row))
    assert start["shift_id"] == finish["shift_id"]
    [shift] = (await b.read("me/attendance"))["history"]
    assert shift["work_date"] == str(day) and shift["mode"] == "Studio"
    assert shift["office"] is None
    [origin] = await a.read("attendance/shifts?person_id=" + p)
    assert origin["office"] in ("Mayapur", "Ogopogo")
    for office in ("Mayapur", "Ogopogo"):
        assert await a.read("attendance/shifts?office=" + office) == (
            [origin] if origin["office"] == office else []
        )
    assert datetime.fromisoformat(shift["ended_at"]) - datetime.fromisoformat(
        shift["started_at"]
    ) == timedelta(hours=3)
    await a.send_cmd(REVIEWS, decision(in_row, "reverse", start["attendance_change_id"]), 409)
    adjusted = await change(
        a,
        kind="adjustment",
        base_version=shift["version"],
        shift_id=start["shift_id"],
        start=first.isoformat()[:19],
        end=(end - timedelta(minutes=5)).isoformat()[:19],
        reconciliation="Timesheet",
    )
    await a.send_cmd(REVIEWS, decision(out_row, "reverse", finish["attendance_change_id"]), 409)
    await change(
        a,
        kind="reversal",
        base_version="3",
        shift_id=start["shift_id"],
        adjustment_id=adjusted["attendance_change_id"],
    )
    await change(a, **decision(out_row, "reverse", finish["attendance_change_id"]))
    await change(a, **decision(in_row, "reverse", start["attendance_change_id"]))
    assert not (await b.read("me/attendance"))["history"]
    await b.send_cmd("me/attendance/wfh", await command(b))
    await a.send_cmd(
        REVIEWS,
        {
            **decision(out_row),
            "base_version": "3",
            "previous": (await a.send_cmd(EVIDENCE, {"pin": "001", "reader_id": reader}))[0][
                "decision_id"
            ],
        },
        409,
    )
    assert (await b.read("me/attendance"))["current"]["mode"] == "WFH"
    async with studio[2].begin() as conn:
        assert (await DB(conn).one("SELECT count(*) n FROM attendance.punch_events"))["n"] == 6


async def test_replace_reader_assignment(studio, inbox):
    admin = await admin_login(studio)
    worker, person = await member(studio, admin, "artist")
    _, (source, _), _ = inbox
    path = "admin/attendance/reader-records"
    await worker.read(path, 403)
    day = business_date()
    scope = {
        "reader_id": str(source.reader_id),
        "pin": "001",
        "start": str(day),
        "end": "9999-12-31",
        "base_version": "1",
        "kind": "hold",
        "reason": "Waiting for verification",
    }
    await change(admin, **scope)
    first = (await admin.read(path))["assignments"][0]
    assert first["pin"] == "001" and not first["person_id"]
    body = {**scope, "base_version": "2", "kind": "mapping", "person_id": person}
    await admin.send_cmd(REVIEWS, body, 409)
    body["assignment_id"] = first["id"]
    await admin.send_cmd(REVIEWS, {**body, "pin": "1"}, 404)
    await change(admin, **body)
    await admin.send_cmd(REVIEWS, body, 409)
    await admin.send_cmd(REVIEWS, {**body, "base_version": "3"}, 404)
    records = await admin.read(path)
    assert len(records["assignments"]) == 1 and records["assignments"][0]["person_id"] == person
    assert [h["action"] for h in records["history"]] == ["Edit assignment", "Hold PIN"]
    assert records["history"][1]["stop"] == "9999-12-31"
