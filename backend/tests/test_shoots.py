from uuid import uuid4

import pytest
from pydantic import ValidationError
from test_calendars import CALENDAR, WINDOW
from test_groups import settings
from test_story import artist, checkpoint, room_for

from khp.core import Problem
from khp.story import PanelCall


async def test_shoot_review_conflict_move_and_cancel(studio):
    a, b, c, item, doc = await artist(studio)
    shot, panel = str(uuid4()), str(uuid4())
    path = "documents/" + doc["id"]
    send = await room_for(studio, b, doc)
    await send("shot.append", shot, panel=panel, scene="1", description="Crowd")
    r = await checkpoint(b, path, 1)
    assert (await a.read(path))["can_schedule"] and not (await b.read(path))["can_schedule"]
    calls = path + "/shoot-calls"
    slot = calls + "/" + shot
    extra = calls + "/" + panel

    def request(target, version=None, **changes):
        return {
            "intent": "preview",
            "document_id": doc["id"],
            "source_id": target,
            "call_version": version,
            "base_version": doc["version"],
            "revision_id": r,
            "day": "2026-12-29",
            "wall_time": "09:30",
            "zone": "Asia/Dhaka",
            "minutes": 30,
            "shoot_order": 3,
            **changes,
        }

    def confirm(review):
        return {
            "intent": "confirm",
            "review_id": review["review_id"],
            "base_version": doc["version"],
        }

    await b.send_cmd(slot, request(shot), 403, method="PUT")
    await a.send_cmd(slot, request(shot, wall_time="23:45"), 422, method="PUT")
    other = await a.send_cmd(extra, request(panel), method="PUT")
    review = await a.send_cmd(slot, request(shot), method="PUT")
    assert not await c.read(calls)
    await a.send_cmd(extra, confirm(review), 409, method="PUT")
    rid = str(uuid4())
    receipt = await a.send_cmd(slot, confirm(review), rid=rid, method="PUT")
    assert receipt == await a.send_cmd(slot, confirm(review), rid=rid, method="PUT")
    await a.send_cmd(extra, confirm(other), 409, method="PUT")
    updated = await a.send_cmd(extra, request(panel), method="PUT")
    assert any("Overlap" in e for e in updated["effects"])
    [event] = await c.read(WINDOW + "&scope=visible&timezone=UTC")
    assert event["time"] == "03:30" and event["until"] == "04:00" and event["edit_rule"] == "read"
    assert event["id"] == receipt["marker_id"]
    assert not await c.read(WINDOW)
    await a.send_cmd(
        "markers/" + event["id"], None, 404, method="DELETE", headers={"X-Base-Version": "1"}
    )
    await a.send_cmd(slot, request(shot), 409, method="PUT")
    moved = await a.send_cmd(
        slot, request(shot, "1", day="2026-12-30", shoot_order=1), method="PUT"
    )
    await a.send_cmd(slot, confirm(moved), method="PUT")
    [next_event] = await c.read(WINDOW + "&space_id=" + item["space_id"])
    assert next_event["id"] == event["id"] and next_event["start"] == "2026-12-30"
    assert not await b.read(calls + "?day=2026-12-29")
    [active] = await b.read(calls + "?subject=" + shot)
    assert active["shoot_order"] == 1 and active["version"] == "2"
    await a.send_cmd(slot, None, 409, method="DELETE", headers={"X-Base-Version": "1"})
    delete = str(uuid4())
    for _ in range(2):
        await a.send_cmd(slot, method="DELETE", headers={"X-Base-Version": "2"}, rid=delete)
    assert not await a.read(calls) and not await b.read(WINDOW + "&scope=visible")
    [removed] = await a.read(calls + "?include_cancelled=true")
    assert removed["cancelled"]
    revive = await a.send_cmd(slot, request(shot, "3"), method="PUT")
    assert (await a.send_cmd(slot, confirm(revive), method="PUT"))["marker_id"] == event["id"]
    stale = await a.send_cmd(slot, request(shot, "4"), method="PUT")
    await send("panel.caption", panel, value="Changed")
    await a.send_cmd(slot, confirm(stale), 409, method="PUT")
    await settings(a, item["project_id"], target="switch", tool="flow", enabled=False)
    await a.read(calls, 404)
    assert not await c.read(WINDOW + "&scope=visible")
    await a.read("receipts/" + rid, 404)


async def test_panel_booking_is_independent_until_reviewed(studio):
    a, b, c, item, doc = await artist(studio)
    shot, panel = str(uuid4()), str(uuid4())
    path = "documents/" + doc["id"]
    send = await room_for(studio, b, doc)
    await send("shot.append", shot, panel=panel, scene="1")
    booking = {"shootDay": "2026-12-29", "shootStart": 480, "shootMinutes": 45}
    for extra in [{"shootDay": "2026-02-30"}, {"shootStart": 1430}, {"shootMinutes": 0}]:
        with pytest.raises(ValidationError):
            PanelCall.model_validate({**booking, **extra})
    with pytest.raises(Problem):
        await send("panel.call", panel, call45=booking)
    await send("panel.call", panel, base_sequence=1, call45=booking)
    direction = {
        "masterPanelId": panel,
        "shootDay": "2026-12-28",
        "shootStart": 600,
        "shootMinutes": 90,
    }
    with pytest.raises(Problem):
        await send(
            "shot.direction",
            shot,
            base_sequence=2,
            scene="1",
            direction={**direction, "masterPanelId": str(uuid4())},
        )
    await send("shot.direction", shot, base_sequence=2, scene="1", direction=direction)
    revision = await checkpoint(b, path, 3)
    [saved] = (await c.read(path + "/content"))["content"]["shots"]
    assert saved["panels"][0]["call45"] == booking
    assert saved["direction"]["shootStart"] == 600 and saved["direction"]["masterPanelId"] == panel
    assert not await c.read(WINDOW + "&scope=visible")
    calendars = "spaces/" + item["space_id"] + "/calendars"
    calendar = await a.send_cmd(calendars, CALENDAR, 201)
    second = await a.send_cmd(calendars, {**CALENDAR, "label": "Rehearsal"}, 201)
    personal = await a.send_cmd(
        "spaces/" + (await a.read("bootstrap"))["general_space_id"] + "/calendars", CALENDAR, 201
    )
    url = path + "/shoot-calls/" + panel
    proposal = {
        "intent": "preview",
        "base_version": doc["version"],
        "document_id": doc["id"],
        "source_id": panel,
        "revision_id": revision,
        "call_version": None,
        "day": booking["shootDay"],
        "wall_time": "08:00",
        "zone": "Asia/Dhaka",
        "minutes": 45,
        "shoot_order": 1,
        "calendar_id": calendar["id"],
    }
    await a.send_cmd(url, {**proposal, "calendar_id": personal["id"]}, 404, method="PUT")
    review = await a.send_cmd(url, proposal, method="PUT")
    assert any("Production" in e for e in review["effects"])
    assert not await c.read(WINDOW + "&scope=visible")
    await a.send_cmd(
        url,
        {"intent": "confirm", "base_version": doc["version"], "review_id": review["review_id"]},
        method="PUT",
    )
    [event] = await c.read(WINDOW + "&calendar_id=" + calendar["id"])
    assert (event["calendar_label"], event["color"], event["source_id"], event["until"]) == (
        "Production",
        CALENDAR["color"],
        panel,
        "08:45",
    )
    assert event["parent_id"] == shot
    assert not await c.read(WINDOW + "&scope=visible&calendar_id=" + second["id"])
    await send("panel.call", panel, base_sequence=3, call45=None)
    assert not (await c.read(path + "/content"))["content"]["shots"][0]["panels"][0]["call45"]
    assert (await c.read(WINDOW + "&scope=visible"))[0]["id"] == event["id"]
    await a.send_cmd(
        "calendars/" + calendar["id"], {"base_version": "1", "archived": True}, method="PATCH"
    )
    assert not await c.read(WINDOW + "&scope=visible")
    await a.send_cmd(
        url,
        {**proposal, "call_version": "1", "revision_id": await checkpoint(b, path, 4)},
        404,
        method="PUT",
    )
