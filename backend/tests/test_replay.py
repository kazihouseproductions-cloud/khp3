import asyncio
from uuid import UUID

from test_access import admin_login, member
from test_auth import SECRET, Browser
from test_projects import create, plan

from khp.core import DB


def changes(cursor):
    return "changes?streams=messages,alerts&cursor=" + cursor


async def test_isolation_replay_and_expiry(studio):
    admin = await admin_login(studio)
    writer, _ = await member(studio, admin, "designer")
    reader, person = await member(studio, admin, "artist")
    other = Browser(studio[0])
    await other.login(SECRET, "artist")
    room = await writer.send_cmd("conversations/direct", {"recipient_id": person})
    start = (await reader.read("bootstrap"))["event_cursor"]
    hidden = (await admin.read("bootstrap"))["event_cursor"]
    await reader.read("changes?streams=tasks&cursor=" + start, 422)
    await reader.read("changes?streams=messages,alerts&cursor=" + start + "&admin=1", 422)
    await other.read(changes(start), 410)
    await admin.read(changes(start), 410)
    post = await writer.send_cmd(
        "conversations/" + room["id"] + "/messages",
        {"text": "A private contact sheet", "audience": room["audience"]},
        201,
    )
    first, repeat = await asyncio.gather(reader.read(changes(start)), reader.read(changes(start)))
    assert first["events"] == repeat["events"] and not first["more"]
    assert len(first["events"]) == 1 and first["events"][0]["kind"] == "message.created"
    assert set(first["events"][0]) == {"id", "kind"}
    assert not (await admin.read(changes(hidden)))["events"]
    assert not (await reader.read(changes(first["event_cursor"])))["events"]
    await writer.send_cmd(
        "messages/" + post["id"], {"text": "Approved", "base_version": "1"}, method="PATCH"
    )
    assert [r["kind"] for r in (await reader.read(changes(start)))["events"]] == [
        "message.created",
        "message.changed",
    ]
    async with studio[2].begin() as conn:
        await DB(conn).run(
            "UPDATE ops.live_cursors SET issued_at=now()-interval '2 hours' WHERE id=:id",
            id=UUID(start),
        )
    assert (await reader.read(changes(start), 410))["code"] == "cursor_expired"
    await create(admin, await plan(admin, "New policy"))
    assert (await reader.read(changes(first["event_cursor"]), 409))["code"] == "policy_changed"
    await other.aclose()


async def test_paginated_invalidations_and_retention(studio):
    admin = await admin_login(studio)
    boot = await admin.read("bootstrap")
    initial = boot["event_cursor"]
    async with studio[2].begin() as conn:
        db = DB(conn)
        await db.run(
            """WITH head AS (UPDATE org.workspaces SET event_no=event_no+102 RETURNING id,event_no)
            INSERT INTO ops.outbox(workspace_id,sequence,actor,kind)
            SELECT id,event_no-102+n,:p,'notification.changed' FROM head,generate_series(1,102) n""",
            p=UUID(boot["viewer"]["id"]),
        )
    await create(admin, await plan(admin, "Own update"))
    first = await admin.read(changes(initial))
    assert first["more"] and len(first["events"]) == 100
    second = await admin.read(changes(first["event_cursor"]))
    assert not second["more"] and len(second["events"]) == 2
    assert len({e["id"] for e in first["events"] + second["events"]}) == 102
    async with studio[2].begin() as conn:
        await DB(conn).run(
            "DELETE FROM ops.outbox WHERE id=:id", id=UUID(second["events"][0]["id"])
        )
    await admin.read(changes(first["event_cursor"]), 410)
    assert not (await admin.read(changes(second["event_cursor"])))["events"]
