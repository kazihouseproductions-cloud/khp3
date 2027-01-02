import asyncio
import json
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_locations import membership

from khp.core import DB

RANGE = "planned-shifts?start=2026-12-28&end=2027-01-03"


async def fixture(studio):
    a = await admin_login(studio)
    for label in ("Paint", "Sound"):
        await confirm(a, await review(a, kind="team.save", name=label, team_kind="group"))
    teams = [d["id"] for d in await a.read("divisions")]
    b, p = await member(studio, a, "crewlead")
    c, q = await member(studio, a, "artist")
    for t in teams:
        await membership(a, t, p, "lead")
        await membership(a, t, q, "member")
    return a, b, c, p, q, teams


async def test_review_schedule(studio):
    admin, lead, member, _p, q, (t, other) = await fixture(studio)
    path = "divisions/" + t + "/shift-plans/2026-12-28"
    team = RANGE + "&division_id=" + t + "&state=working"
    await admin.read(team, 404)
    await member.read(team, 404)
    await member.read(RANGE + "&state=draft", 403)
    view = await lead.read(team)
    row = {"person_id": q, "day": "2026-12-29", "kind": "work", "start": "09:15", "end": "17:45"}
    plan = {
        "state": "draft",
        "base_version": view["weeks"][0]["version"],
        "policy_version": view["policy_version"],
        "rows": [row],
    }
    await member.send_cmd(path, plan, 404, method="PUT")
    await lead.send_cmd(path, {**plan, "rows": [row, row]}, 422, method="PUT")
    for change in [{"end": "08:00"}, {"kind": "absence"}, {"day": "2027-01-04"}]:
        await lead.send_cmd(path, {**plan, "rows": [{**row, **change}]}, 422, method="PUT")
    await lead.send_cmd(
        path, {**plan, "rows": [{**row, "person_id": str(uuid4())}]}, 409, method="PUT"
    )
    rid = str(uuid4())
    one, two = await asyncio.gather(
        *[lead.send_cmd(path, plan, rid=rid, method="PUT") for _ in range(2)]
    )
    assert one == two and one["version"] == "2"
    assert not (await member.read(RANGE))["rows"]
    assert (await lead.read(team))["rows"][0]["start"] == "09:15"
    await lead.send_cmd(path, plan, 409, method="PUT")
    published = {**plan, "state": "published", "base_version": "2"}
    await lead.send_cmd(path, published, method="PUT")
    assert (await member.read(RANGE))["rows"][0]["end"] == "17:45"
    assert not (await lead.read(RANGE))["rows"]
    other_path = path.replace(t, other)
    blocked = await lead.send_cmd(other_path, {**published, "base_version": "1"}, 409, method="PUT")
    assert blocked["code"] == "shift_overlap"
    await lead.send_cmd(
        other_path,
        {**published, "base_version": "1", "rows": [{**row, "start": "17:45", "end": "19:00"}]},
        method="PUT",
    )
    absent = {
        **plan,
        "base_version": "3",
        "rows": [{"person_id": q, "day": row["day"], "kind": "absence"}],
    }
    await lead.send_cmd(path, absent, method="PUT")
    assert len((await member.read(RANGE))["rows"]) == 2
    await lead.send_cmd(
        path, {**absent, "base_version": "4", "state": "published"}, 409, method="PUT"
    )
    assert (await lead.read(team))["weeks"][0]["version"] == "4"
    await lead.send_cmd(other_path, {**published, "rows": []}, method="PUT")
    await lead.send_cmd(path, {**absent, "base_version": "4", "state": "published"}, method="PUT")
    assert (await member.read(RANGE))["rows"][0]["kind"] == "absence"
    changes = f"divisions/{t}/members/{q}/shift-changes"
    await member.read(changes, 404)
    await admin.read(changes, 404)
    recent = await lead.read(changes)
    assert [item["state"] for item in recent] == ["published", "draft", "published", "draft"]
    assert recent[0]["value"]["kind"] == "absence" and recent[-1]["value"]["start"] == "09:15"
    assert all(item["value"]["person_id"] == q and item["author"] == _p for item in recent)
    assert (await lead.read(changes.replace(t, other)))[0]["value"] is None
    assert not await lead.read(changes.replace(q, _p))
    await membership(admin, t, q, "none")
    await lead.read(changes, 404)
    assert not (await member.read(RANGE))["rows"]
    async with studio[2].begin() as conn:
        db = DB(conn)
        assert (await db.one("SELECT count(*) n FROM staff.shift_history"))["n"] == 6
        assert not await db.all("SELECT * FROM attendance.shifts")


async def test_note_boundaries(studio):
    admin, lead, member, p, q, (t, other) = await fixture(studio)
    path = f"divisions/{t}/members/{q}/notes"
    await member.read(path, 404)
    await admin.read(path, 404)
    await lead.read("attendance/summaries/" + q)
    rid = str(uuid4())
    note = {"day": "2026-12-31", "text": "Private team planning"}
    await admin.send_cmd(path, note, 404)
    saved = await lead.send_cmd(path, note, 201, rid)
    assert saved == await lead.send_cmd(path, note, 201, rid)
    assert not await lead.read(path.replace(t, other))
    assert not await lead.read(path + "?start=2027-01-01")
    assert (await lead.read(path))[0]["author"] == p
    assert note["text"] not in json.dumps(await member.read("members"))
    async with studio[2].begin() as conn:
        db = DB(conn)
        for table in ["ops.outbox", "ops.audit_log", "ops.command_receipts"]:
            assert note["text"] not in str(await db.all("SELECT * FROM " + table))
    await membership(admin, t, p, "member")
    await lead.read(path, 404)
    await lead.read("receipts/" + rid, 404)
    await lead.send_cmd(path, note, 404, rid)
    await membership(admin, other, p, "member")
    await lead.read("attendance/summaries/" + q, 404)
