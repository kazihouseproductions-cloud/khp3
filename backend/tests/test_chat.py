import asyncio
import json
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import DB


async def test_direct_and_shared(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "remote", "freelancer")
    one, two = await asyncio.gather(
        b.send_cmd("conversations/direct", {"recipient_id": q}),
        c.send_cmd("conversations/direct", {"recipient_id": p}),
    )
    assert one["id"] == two["id"] and len(await b.read("conversations")) == 1
    root = "conversations/" + one["id"]
    assert not await a.read("conversations")
    await a.read(root, 404)
    url = root + "/messages"
    audiences = {"audience": one["audience"]}
    await b.send_cmd(url, {"text": "Incorrect recipient", "audience": [p]}, 409)
    rid = str(uuid4())
    body = {**audiences, "text": "Private drawing notes"}
    first = await b.send_cmd(url, body, 201, rid)
    assert (await b.send_cmd(url, body, 201, rid))["id"] == first["id"]
    await c.read("receipts/" + rid, 404)
    await a.read(url, 404)
    assert (await c.read(root))["unread"] == 1 and not await a.read("notifications")
    second = await b.send_cmd(url, {**audiences, "text": "Reply", "reply_to": first["id"]}, 201)
    assert second["thread_id"] == first["id"]
    old = (await c.read("notifications"))[0]
    await a.send_cmd("notifications/" + old["id"] + "/dismiss", status=404)
    third = await b.send_cmd(url, {**audiences, "text": "Later"}, 201)
    recent = await c.read(url + "?limit=2")
    assert [r["id"] for r in recent] == [second["id"], third["id"]]
    assert [r["id"] for r in await c.read(url + "?before=" + second["id"])] == [first["id"]]
    assert [r["id"] for r in await c.read(url + "?after=" + first["id"])] == [
        second["id"],
        third["id"],
    ]
    read = root + "/read"
    assert (await c.send_cmd(read, {"visible_ids": [second["id"]]}))["unread"] == 2
    assert [r["read"] for r in await c.read(url)] == [False, True, False]
    assert (await c.send_cmd(read, {"through_id": second["id"]}))["unread"] == 1
    assert (await c.send_cmd("notifications/read", {"through_id": old["id"]}))["unread"] == 1
    assert (await c.read(root))["unread"] == 1
    latest = (await c.read("notifications?unread=true"))[0]
    await c.send_cmd("notifications/" + latest["id"] + "/dismiss")
    assert not await c.read("notifications?unread=true")
    assert (await c.read(root))["unread"] == 1
    message = "messages/" + third["id"]
    edit = {"base_version": "1", "text": "Correction"}
    await c.send_cmd(message, edit, 404, method="PATCH")
    await b.send_cmd(message, edit, method="PATCH")
    await b.send_cmd(message, edit, 409, method="PATCH")
    await b.send_cmd(message + "/retract", {"base_version": "2", "reason": "No longer applies"})
    assert (await c.read(url))[-1]["text"] is None
    assert (await c.read(root))["unread"] == 0
    assert not await c.read(url + "?search=Correction")
    project = await create(a, await plan(a, "Film", person_ids=[p]))
    channels = await b.read("conversations?type=project")
    assert len(channels) == 1 and not await c.read("conversations?type=project")
    shared = "conversations/" + channels[0]["id"] + "/messages"
    post = {"audience": channels[0]["audience"], "text": "Project message"}
    await b.send_cmd(shared, {**post, "reply_to": first["id"]}, 404)
    command = str(uuid4())
    await b.send_cmd(shared, post, 201, command)
    assert len(await a.read(shared)) == 1 and len(await a.read("notifications")) == 1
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
    await b.read(shared, 404)
    await b.read("receipts/" + command, 404)
    assert len(await b.read(url)) == 3
    async with studio[2].begin() as conn:
        db = DB(conn)
        for table in ["ops.outbox", "ops.audit_log", "ops.command_receipts"]:
            entries = await db.all("SELECT * FROM " + table)
            assert "Private drawing notes" not in json.dumps(
                [dict(r) for r in entries], default=str
            )
