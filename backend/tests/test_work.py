import asyncio
from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan


async def test_workflow(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "editor")
    c, _ = await member(studio, a, "outsider", "freelancer")
    project = await create(a, await plan(a, "Project", person_ids=[p]))
    path = f"spaces/{project['space_id']}/tasks"
    own = (await a.read("session"))["person_id"]
    due = "2027-01-15"
    await b.send_cmd(path, {"title": "Incorrect", "owner_id": own}, 403)
    item = await a.send_cmd(path, {"title": "Draw", "owner_id": p, "due_date": due}, 201)
    task = "tasks/" + item["id"]
    await c.read(task, 404)
    await c.read(task + "/history", 404)
    assert len(await b.read("tasks?contributor_id=" + p)) == 1
    assert not await c.read("tasks")
    assert next(m for m in await c.read("members") if m["id"] == p)["ongoing"] == 1

    async def patch(client, fields, rid=None, status=200):
        return await client.send_cmd(
            task, {"base_version": "1", "changes": fields}, status, rid, method="PATCH"
        )

    rid = str(uuid4())
    await asyncio.gather(patch(a, {"brief": "Wide"}, rid), patch(b, {"title": "Draw scene"}))
    latest = await b.read(task)
    assert (latest["title"], latest["brief"], latest["version"]) == ("Draw scene", "Wide", "3")
    new = await patch(a, {"brief": "Big"})
    assert new["version"] == "4"
    assert (await patch(a, {"brief": "Wide"}, rid))["brief"] == "Big"
    await patch(a, {"brief": "Changed"}, rid, 409)
    await b.read("receipts/" + rid, 404)
    await patch(b, {"due_date": due}, status=422)
    history = await b.read(task + "/history")
    assert len(history) == 4 and history[0]["prior"] == {"brief": "Wide"}
    await b.send_cmd(
        task + "/complete", {"base_version": "4", "round_id": None, "child_ids": []}, 409
    )
    pending = await a.send_cmd(
        task + "/deliveries",
        {"base_version": "4", "owner_id": p, "due_date": due, "note": "Ready"},
        201,
    )
    decision = f"deliveries/{pending['round_id']}/decision"
    accept = {"base_version": "5", "owner_id": p, "due_date": due, "decision": "approve"}
    await b.send_cmd(decision, accept, 403)
    await a.send_cmd(decision, {**accept, "base_version": "4"}, 409)
    approved = await a.send_cmd(decision, accept)
    assert approved["delivery"] == "approved" and not approved["completed_at"]
    assert (await b.read(task + "/deliveries"))[0]["self_approval"]
    await a.send_cmd(decision, accept, 409)
    closed = await b.send_cmd(
        task + "/complete", {"base_version": "6", "round_id": pending["round_id"], "child_ids": []}
    )
    assert closed["completed_at"]
    assert not await a.read("tasks?status=open")
    general = (await b.read("bootstrap"))["general_space_id"]
    private = await b.send_cmd(
        "spaces/" + general + "/tasks", {"title": "Private", "owner_id": p}, 201
    )
    await a.read("tasks/" + private["id"], 404)


async def test_original_task_form(studio):
    admin = await admin_login(studio)
    member_session, person = await member(studio, admin, "contributor")
    manager = (await admin.read("session"))["person_id"]
    project = await create(admin, await plan(admin, "Camera", person_ids=[person]))
    flow = await admin.read("projects/" + project["project_id"] + "/workflow")
    url = "spaces/" + project["space_id"] + "/tasks"
    body = {
        "title": "River scene",
        "owner_id": person,
        "checklist": ["Rig", "Lamp", "Lamp"],
        "checked_positions": [1],
    }
    await admin.send_cmd(url, {**body, "checked_positions": [3]}, 422)
    item = await admin.send_cmd(url, body, 201)
    first, second, third = item["checklist"]
    assert second["checked_by"] == manager and not first["checked_at"]
    path = "tasks/" + item["id"]

    def keep(row, checked):
        return {"id": row["id"], "label": row["label"], "checked": checked}

    checks = [keep(second, True), keep(first, True), {"label": "Lens", "checked": False}]
    change = {
        "base_version": item["version"],
        "changes": {"title": "River arrival", "brief": "Long lens"},
        "phase": {"phase_id": flow["phases"][1]["id"], "workflow_version": flow["version"]},
        "schedule": {"proposed_start": "2030-01-01", "proposed_due": "2030-01-03"},
        "assignment": {"owner_id": manager, "helper_ids": [person]},
        "checklist": checks,
    }
    await member_session.send_cmd(path, change, 403, method="PATCH")
    await admin.send_cmd(
        path,
        {**change, "phase": {**change["phase"], "phase_id": flow["phases"][-1]["id"]}},
        409,
        method="PATCH",
    )
    await admin.send_cmd(path, {**change, "checklist": [checks[0], checks[0]]}, 409, method="PATCH")
    await admin.send_cmd(
        path, {**change, "assignment": {"owner_id": str(uuid4())}}, 422, method="PATCH"
    )
    # The rejected assignment was checked after the checklist changes. All writes roll back.
    assert (await admin.read(path))["checklist"] == item["checklist"]
    rid = str(uuid4())
    saved = await admin.send_cmd(path, change, 200, rid, method="PATCH")
    assert saved == await admin.send_cmd(path, change, 200, rid, method="PATCH")
    assert saved["version"] == "2" and saved["due_date"] == "2030-01-03"
    assert saved["title"] == "River arrival" and saved["owner_id"] == manager
    assert saved["phase_id"] == change["phase"]["phase_id"]
    assert saved["helper_ids"] == [person] and saved["progress"] == 67
    a, b, c = saved["checklist"]
    assert a["checked_at"] == second["checked_at"] and a["id"] == second["id"]
    assert b["id"] == first["id"] and b["checked_by"] == manager
    assert c["id"] != third["id"] and c["label"] == "Lens"
    await admin.send_cmd(path, change, 409, method="PATCH")
    await member_session.send_cmd(
        path,
        {"base_version": "2", "checklist": [], "assignment": {"owner_id": person}},
        403,
        method="PATCH",
    )
    assert (await admin.read(path))["checklist"] == saved["checklist"]
    cleared = await member_session.send_cmd(
        path, {"base_version": "2", "checklist": []}, method="PATCH"
    )
    assert not cleared["checklist"] and cleared["progress"] == 0
    events = await admin.read(path + "/history")
    assert len(events) == 3 and events[1]["accepted"]["title"] == "River arrival"
    assert events[0]["undo_request_id"] is None
    assert events[1]["accepted"]["checklist"][0]["id"] == second["id"]
    assert events[2]["accepted"]["checked_positions"] == [1]


async def test_cutroom_project_links(studio):
    a = await admin_login(studio)
    artist, person = await member(studio, a, "story_editor")
    other, _ = await member(studio, a, "elsewhere", "freelancer")
    project = await create(a, await plan(a, "Rushes", person_ids=[person]))
    target = "spaces/" + project["space_id"] + "/tasks"
    link = "bc" * 32
    body = {"title": "Lanterns", "owner_id": person, "cutroom_key": link}
    await a.send_cmd(target, {**body, "cutroom_key": "invalid"}, 422)
    rid = str(uuid4())
    row = await a.send_cmd(target, body, 201, rid)
    assert row["cutroom_key"] == link
    assert (await a.send_cmd(target, body, 201, rid))["id"] == row["id"]
    await artist.send_cmd(target, body, 409)
    await a.send_cmd(target, {"title": "Not an import", "owner_id": person}, 201)
    path = "tasks?origin=cutroom&project_id=" + project["project_id"]
    assert [r["id"] for r in await artist.read(path)] == [row["id"]]
    await other.read(path, 404)
    await other.read("tasks/" + row["id"], 404)
    assert not await other.read("tasks?origin=cutroom")
    change = {"base_version": row["version"], "changes": {"title": "Final lanterns"}}
    await a.send_cmd("tasks/" + row["id"], change, method="PATCH")
    [edited] = await artist.read(path)
    assert edited["cutroom_key"] == link and edited["title"] == "Final lanterns"
    refresh = {**change, "expected_cutroom_key": link, "changes": {"title": "Updated from Cutroom"}}
    await a.send_cmd("tasks/" + row["id"], refresh, 409, method="PATCH")
    refresh["base_version"] = edited["version"]
    await a.send_cmd(
        "tasks/" + row["id"], {**refresh, "expected_cutroom_key": "ff" * 32}, 409, method="PATCH"
    )
    applied = await a.send_cmd("tasks/" + row["id"], refresh, method="PATCH")
    assert applied["title"] == "Updated from Cutroom" and applied["cutroom_key"] == link
    await artist.send_cmd(
        "tasks/" + row["id"], {**change, "cutroom_key": "cd" * 32}, 422, method="PATCH"
    )
    home = (await a.read("bootstrap"))["general_space_id"]
    await a.send_cmd(
        "spaces/" + home + "/tasks",
        {**body, "owner_id": (await a.read("session"))["person_id"]},
        422,
    )
    second = await create(a, await plan(a, "Other rushes", person_ids=[person]))
    independent = await a.send_cmd("spaces/" + second["space_id"] + "/tasks", body, 201)
    assert independent["id"] != row["id"]
