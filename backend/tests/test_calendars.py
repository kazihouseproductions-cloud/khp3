from datetime import timedelta
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_planning import RANGE, fixture
from test_projects import create, plan

from khp.core import business_date

WINDOW = "calendar?start=2026-12-28&end=2027-01-04"
CALENDAR = {"label": "Production", "color": "#3794ad"}


async def test_personal_calendar_and_reminders(studio):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "artist")
    space = (await b.read("bootstrap"))["general_space_id"]
    path = "spaces/" + space + "/calendars"
    await a.send_cmd(path, CALENDAR, 404)
    c = await b.send_cmd(path, CALENDAR, 201)
    assert c["scope"] == "general" and c["can_edit"]
    await a.read("calendars?space_id=" + space, 404)
    events = "calendars/" + c["id"] + "/markers"
    body = {
        "title": "Lighting",
        "day": "2026-12-28",
        "wall_time": "00:30",
        "zone": "Asia/Dhaka",
        "reminder_minutes": 15,
    }
    await a.send_cmd(events, body, 404)
    for bad in [
        {"zone": "Invalid/Nowhere"},
        {"day": "2026-03-08", "zone": "America/New_York", "wall_time": "02:30"},
        {"day": "2026-11-01", "zone": "America/New_York", "wall_time": "01:30"},
        {"wall_time": "25:00"},
    ]:
        await b.send_cmd(events, {**body, **bad}, 422)
    rid = str(uuid4())
    marker = await b.send_cmd(events, body, 201, rid=rid)
    assert await b.send_cmd(events, body, 201, rid=rid) == marker
    assert not await b.read(WINDOW + "&timezone=UTC")
    [event] = await b.read(WINDOW)
    assert event["marker"] == marker and event["time"] == "00:30"
    assert await b.read(WINDOW + "&reminders_only=true") == [event]
    assert event["calendar_label"] and not await a.read(
        WINDOW + "&scope=visible&reminders_only=true"
    )
    [event] = await b.read("calendar?start=2026-12-27&end=2026-12-28&timezone=UTC")
    assert event["time"] == "18:30"
    assert not await a.read(WINDOW + "&scope=visible")
    assert [entry["id"] for entry in await b.read("me/markers")] == [marker["id"]]
    assert not await a.read("me/markers")
    row = "markers/" + marker["id"]
    remind = row + "/reminder"
    dismiss = {"action": "dismiss", "occurrence_id": marker["occurrence_id"]}
    await a.send_cmd(remind, dismiss, 404, method="PUT")
    assert (await b.send_cmd(remind, dismiss, method="PUT"))["dismissed"]
    assert (await b.read(WINDOW + "&reminders_only=true"))[0]["marker"]["dismissed"]
    edit = {**body, "base_version": "1", "title": "Painting"}
    assert (await b.send_cmd(row, edit, method="PATCH"))["dismissed"]
    await b.send_cmd(row, edit, 409, method="PATCH")
    changed = await b.send_cmd(
        row, {**edit, "base_version": "2", "day": "2027-01-04"}, method="PATCH"
    )
    assert not changed["dismissed"] and changed["occurrence_id"] != marker["occurrence_id"]
    await b.send_cmd(remind, dismiss, 409, method="PUT")
    assert not await b.read(WINDOW)
    remove = str(uuid4())
    for _ in range(2):
        await b.send_cmd(row, method="DELETE", headers={"X-Base-Version": "3"}, rid=remove)
    assert not await b.read("calendar?start=2027-01-04&end=2027-01-05")
    await b.send_cmd(remind, dismiss, 404, method="PUT")


async def test_managed_calendars_and_projections(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    project = await create(a, await plan(a, "Sequence", person_ids=[p]))
    path = "spaces/" + project["space_id"]
    await b.send_cmd(path + "/calendars", CALENDAR, 403)
    c = await a.send_cmd(path + "/calendars", CALENDAR, 201)
    marker = await a.send_cmd(
        "calendars/" + c["id"] + "/markers",
        {"day": "2026-12-29", "title": "Review", "reminder_minutes": 10},
        201,
    )
    assert not await b.read(WINDOW)
    [row] = await b.read(WINDOW + "&scope=visible")
    assert row["edit_rule"] == "read"
    await b.send_cmd(
        "markers/" + marker["id"],
        {"base_version": "1", "day": "2026-12-28", "title": "Changed"},
        403,
        method="PATCH",
    )
    rid = str(uuid4())
    await b.send_cmd(
        "markers/" + marker["id"] + "/reminder",
        {"action": "dismiss", "occurrence_id": marker["occurrence_id"]},
        method="PUT",
        rid=rid,
    )
    assert not (await a.read(WINDOW + "&scope=visible"))[0]["marker"]["dismissed"]
    await a.send_cmd(
        "calendars/" + c["id"], {"base_version": "1", "archived": True}, method="PATCH"
    )
    assert not await b.read(WINDOW + "&scope=visible")
    assert not await b.read("calendars")
    await a.send_cmd(
        "calendars/" + c["id"], {"base_version": "1", "archived": False}, 409, method="PATCH"
    )
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=p,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    await b.read("receipts/" + rid, 404)
    await b.read(WINDOW + "&space_id=" + project["space_id"], 404)


async def test_due_changes_and_shifts(studio):
    a, lead, b, _, p, (team, _) = await fixture(studio)
    project = await create(a, await plan(a, "Sequence", person_ids=[p]))
    first = business_date() + timedelta(days=2)
    due = first + timedelta(days=10)
    task = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks",
        {"owner_id": p, "title": "Layout", "start_date": str(first), "due_date": str(due)},
        201,
    )
    window = f"calendar?start={first + timedelta(days=1)}&end={due}"
    [bar] = await b.read(window)
    assert bar["id"] == task["id"] and bar["start"] == str(first) and bar["end"] == str(due)
    await b.send_cmd(
        "markers/" + task["id"], method="DELETE", headers={"X-Base-Version": "1"}, status=404
    )
    moved = await a.send_cmd(
        "tasks/" + task["id"] + "/schedule",
        {
            "base_version": "1",
            "start_date": str(first),
            "due_date": str(due),
            "proposed_due": str(due - timedelta(days=1)),
        },
    )
    assert (await b.read(window))[0]["end"] == moved["due_date"]
    path = "divisions/" + team + "/shift-plans/2026-12-28"
    view = await lead.read(RANGE + "&division_id=" + team)
    row = {"person_id": p, "day": "2026-12-29", "kind": "work", "start": "09:15", "end": "17:45"}
    body = {
        "state": "draft",
        "base_version": "1",
        "policy_version": view["policy_version"],
        "rows": [row],
    }
    await lead.send_cmd(path, body, method="PUT")
    assert not any(e["kind"] == "shift" for e in await b.read(WINDOW))
    await lead.send_cmd(path, {**body, "state": "published", "base_version": "2"}, method="PUT")
    [event] = [e for e in await b.read(WINDOW + "&timezone=UTC") if e["kind"] == "shift"]
    assert event["time"] == "03:15" and event["until"] == "11:45"
    assert not any(e["kind"] == "shift" for e in await a.read(WINDOW + "&scope=visible"))


async def test_personal_marker_tracks_project_without_publishing(studio):
    admin = await admin_login(studio)
    b, p = await member(studio, admin, "artist")
    project = await create(admin, await plan(admin, "Shot list", person_ids=[p]))
    space = (await b.read("bootstrap"))["general_space_id"]
    url = "spaces/" + space + "/markers"
    target = {"label": "Personal", "project_space_id": project["space_id"]}
    body = {"title": "Timing", "day": "2026-12-28", "reminder_minutes": 0, "destination": target}
    await b.send_cmd(url, {**body, "zone": "Unknown"}, 422)
    assert not await b.read("calendars")
    await admin.send_cmd(url, body, 404)
    await b.send_cmd("spaces/" + project["space_id"] + "/markers", body, 404)
    await b.send_cmd(url, {**body, "destination": {**target, "project_space_id": space}}, 404)
    rid = str(uuid4())
    marker = await b.send_cmd(url, body, 201, rid=rid)
    again = await b.send_cmd(url, body, 201, rid=rid)
    assert marker == again
    assert not await admin.read(WINDOW + "&scope=visible")
    [event] = await b.read(WINDOW)
    assert (
        event["calendar_label"] == "Personal"
        and event["marker"]["project_space_id"] == project["space_id"]
    )
    path = "markers/" + marker["id"]
    await b.send_cmd(
        path + "/reminder",
        {"action": "dismiss", "occurrence_id": marker["occurrence_id"]},
        method="PUT",
    )
    update = {**body, "base_version": "1", "destination": {"label": "Reviews"}}
    await admin.send_cmd(path, update, 404, method="PATCH")
    saved = await b.send_cmd(path, update, method="PATCH")
    assert saved["id"] == marker["id"] and saved["calendar_id"] != marker["calendar_id"]
    assert saved["dismissed"] and saved["project_space_id"] is None
    await b.send_cmd(path, {**update, "destination": {"label": "Aborted"}}, 409, method="PATCH")
    assert len(await b.read("calendars")) == 2
    await b.send_cmd(
        path,
        {**body, "base_version": "2", "destination": {**target, "label": "PERSONAL"}},
        method="PATCH",
    )
    assert len(await b.read("calendars")) == 2
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            person_id=p,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    assert not await b.read(WINDOW + "&scope=visible")
    await b.send_cmd(path, {**body, "base_version": "3"}, 404, method="PATCH")
    await b.send_cmd(url, body, 404)
