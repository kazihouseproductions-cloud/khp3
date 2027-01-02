import asyncio
from datetime import datetime, timedelta
from uuid import uuid4

from test_groups import settings
from test_playback import setup_cut

from khp.core import DB
from khp.dispatch import run_due


async def setup(studio, monkeypatch):
    a, b, item, doc, body, _, cut = await setup_cut(studio, monkeypatch)
    path = "documents/" + doc["id"]
    high = cut["clips"][1]
    audience = [p["id"] for p in (await b.read(path))["review"]["members"]]
    assert len(audience) == 2
    draft = {
        "revision_id": body["revision_id"],
        "first": 44,
        "end": 49,
        "clip_id": high["id"],
        "take_id": high["active"],
        "category": "correction",
        "body": "Raise hand",
    }
    actor = (await b.read("session"))["person_id"]
    publish = {
        "base_version": "1",
        "intent": "task",
        "assignee": actor,
        "mode": "hour",
        "audience": audience,
    }
    return a, b, item, path, draft, publish


async def due(studio):
    async with studio[2].begin() as conn:
        await DB(conn).run("UPDATE studio.dispatch_jobs SET due=now() WHERE state='pending'")


async def test_private_and_scheduled_task(studio, monkeypatch):
    a, b, _, path, draft, publish = await setup(studio, monkeypatch)
    url = path + "/feedback"
    await b.send_cmd(url, {**draft, "end": 97}, 422)
    await b.send_cmd(url, {**draft, "take_id": str(uuid4())}, 422)
    note = await b.send_cmd(url, draft, 201)
    assert note["source_first"] == 44 and not note["audience"]
    assert not await a.read(url)
    target = "feedback/" + note["id"]
    await a.read(target + "/dispatch", 404)
    await b.send_cmd(target + "/replies", {"base_version": "1", "body": "reply"}, 409)
    await b.send_cmd(target + "/publish", {**publish, "audience": [publish["assignee"]]}, 409)
    rid = str(uuid4())
    accepted = await b.send_cmd(target + "/publish", publish, rid=rid)
    assert accepted["state"] == "pending"
    pending = path + "/pending-corrections"
    assert not await a.read(pending)
    [scheduled] = await b.read(pending)
    assert scheduled["job_id"] == accepted["job_id"] and scheduled["id"] == note["id"]
    assert accepted == await b.send_cmd(target + "/publish", publish, rid=rid)
    [visible] = await a.read(url + "?state=published&first=45&end=46")
    assert datetime.fromisoformat(accepted["due"]) - datetime.fromisoformat(
        visible["published_at"]
    ) == timedelta(hours=1)
    assert not await run_due(studio[0].state.engine)
    update = {"base_version": "2", "category": "correction", "body": "Raise left hand"}
    await a.send_cmd(target, update, 403, method="PATCH")
    await b.send_cmd(target, update, method="PATCH")
    await b.send_cmd(target, update, 409, method="PATCH")
    assert (await b.read(target + "/dispatch"))["due"] == accepted["due"]
    reply = {"base_version": "3", "body": "Check silhouette"}
    await a.send_cmd(target + "/replies", reply, 403)
    result = await b.send_cmd(target + "/replies", reply, 201)
    assert len(result["replies"]) == 1
    await due(studio)
    decision = {"job_id": accepted["job_id"], "base_version": "3"}
    _, manual = await asyncio.gather(
        run_due(studio[0].state.engine), b.send_cmd(target + "/dispatch", decision)
    )
    assert manual["state"] == "delivered"
    assert not await b.read(pending)
    assert manual == await b.send_cmd(target + "/dispatch", decision)
    await b.send_cmd(target + "/cancel-dispatch", decision, 409)
    assert not await run_due(studio[0].state.engine)
    [task] = await b.read("tasks")
    assert task["id"] == manual["task_id"] and task["brief"] == update["body"]
    [link] = await b.read(path + "/work-links")
    assert link["feedback_id"] == note["id"] and link["task_id"] == task["id"]
    assert link["revision_id"] == draft["revision_id"] and link["relation"] == "related"
    another = await b.send_cmd(url, draft, 201)
    second = "feedback/" + another["id"]
    await b.send_cmd(second + "/publish", publish)
    await b.send_cmd(second, {**update, "assignee_id": publish["assignee"]}, method="PATCH")
    assert (await b.read(second + "/dispatch"))["state"] == "canceled"
    await due(studio)
    assert not await run_due(studio[0].state.engine)
    assert len(await b.read("tasks")) == 1


async def test_message_manual_cancel_and_block(studio, monkeypatch):
    a, b, item, path, draft, publish = await setup(studio, monkeypatch)
    actor = publish["assignee"]
    engine = studio[0].state.engine
    url = path + "/feedback"

    async def new():
        return "feedback/" + (await b.send_cmd(url, draft, 201))["id"]

    target = await new()
    channel = (await b.read("conversations?project_id=" + item["project_id"]))[0]
    send = {**publish, "intent": "message", "assignee": None, "conversation_id": channel["id"]}
    await b.send_cmd(target + "/publish", send, 403)
    grants = [
        {"tab": "flow/edit", "level": "edit"},
        {"tab": "flow/review", "level": "edit", "comment": True, "share": True},
        {"tab": "flow/view", "level": "view"},
    ]
    await settings(a, item["project_id"], target="participant", person_id=actor, grants=grants)
    rule = path + "/dispatch-policy"
    for i, mode in enumerate(["manual", "immediate", "hour"]):
        await b.send_cmd(rule, {"mode": mode, "base_version": str(i)}, method="PUT")
        await b.send_cmd(rule, {"mode": mode, "base_version": str(i)}, 409, method="PUT")
        if i:
            target = await new()
        job = await b.send_cmd(target + "/publish", {**send, "mode": mode})
        if not i:
            assert job["state"] == "manual" and not job["due"]
            assert not await run_due(engine)
            assert (
                await b.send_cmd(
                    target + "/cancel-dispatch", {"base_version": "2", "job_id": job["job_id"]}
                )
            )["state"] == "canceled"
        elif i == 1:
            assert job["state"] == "delivered" and job["message_id"] and not job["task_id"]
    await settings(a, item["project_id"], target="participant", person_id=actor, grants=[grants[0]])
    await due(studio)
    assert await run_due(engine)
    assert not await run_due(engine)
    await b.read(url, 404)
    async with studio[2].connect() as conn:
        db = DB(conn)
        assert (await db.one("SELECT count(*) n FROM chat.messages"))["n"] == 1
        assert (await db.one("SELECT count(*) n FROM studio.dispatch_jobs WHERE state='blocked'"))[
            "n"
        ] == 1
        assert (await db.one("SELECT count(*) n FROM work.tasks"))["n"] == 0
