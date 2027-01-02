import asyncio
from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan


async def test_task_field_compensation(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    project = await create(a, await plan(a, "Test", person_ids=[p]))
    item = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "First", "owner_id": p}, 201
    )
    task = "tasks/" + item["id"]
    rid = str(uuid4())
    await b.send_cmd(
        task,
        {
            "base_version": "1",
            "changes": {"title": "Second", "priority": "urgent", "estimated_hours": 2.5},
        },
        rid=rid,
        method="PATCH",
    )
    assert (await b.read(task + "/history"))[0]["undo_request_id"] == rid
    assert (await a.read(task + "/history"))[0]["undo_request_id"] is None
    change = {
        "kind": "task_fields",
        "original_request_id": rid,
        "task_id": item["id"],
        "base_version": "2",
    }
    await a.send_cmd("undo-reviews", change, 404)
    check = await b.send_cmd("undo-reviews", change)
    assert len(check["effects"]) == 3 and not check["requires_password"]
    confirm = "undo-reviews/" + check["review_id"] + "/confirm"
    await a.send_cmd(confirm, {"base_version": "2"}, 404)
    repeat = str(uuid4())

    async def commit():
        return await b.send_cmd(confirm, {"base_version": "2"}, rid=repeat)

    left, right = await asyncio.gather(commit(), commit())
    assert (
        left == right
        and left["version"] == "3"
        and left["title"] == "First"
        and left["priority"] == "normal"
        and left["estimated_hours"] is None
    )
    assert (await b.read(task + "/history"))[0]["action"] == "confirmUndo"
    await b.send_cmd(confirm, {"base_version": "2"}, 409)
    await b.send_cmd("undo-reviews", {**change, "base_version": "3"}, 409)
    rid = str(uuid4())
    await b.send_cmd(
        task, {"base_version": "3", "changes": {"brief": "New"}}, rid=rid, method="PATCH"
    )
    newer = await b.send_cmd(
        "undo-reviews", {**change, "original_request_id": rid, "base_version": "4"}
    )
    await a.send_cmd(
        task, {"base_version": "4", "changes": {"title": "Concurrent"}}, method="PATCH"
    )
    await b.send_cmd("undo-reviews/" + newer["review_id"] + "/confirm", {"base_version": "4"}, 409)
    assert (await b.read(task))["brief"] == "New"
