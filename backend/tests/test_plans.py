from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan


def item(name, **fields):
    return {"item_id": str(uuid4()), "title": name, **fields}


def publish(row):
    return {
        "base_version": row["version"],
        "expected": {i["task_id"]: i["task_version"] for i in row["items"] if i["task_id"]},
        "digest": row["digest"],
    }


async def test_private_review_and_publish(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "writer")
    lead = (await a.read("bootstrap"))["viewer"]["id"]
    project = await create(a, await plan(a, "Billboard", person_ids=[p, q]))
    space = "spaces/" + project["space_id"]
    root = item("Root", owner_id=p)
    child = item("Child", parent_item_id=root["item_id"], owner_id=q)
    new = {"name": "Launch", "items": [child, root]}
    await b.send_cmd(
        space + "/plans",
        {**new, "items": [child, {**root, "parent_item_id": child["item_id"]}]},
        422,
    )
    draft = await b.send_cmd(space + "/plans", new, 201)
    path = "plans/" + draft["id"]
    assert await a.read(space + "/plans") == [] and not await c.read(space + "/plans")
    await a.read(path, 404)
    await b.send_cmd(path + "/publish", publish(draft), 403)
    await b.send_cmd(path + "/reviews", {"base_version": "1", "reviewer": q}, 403)
    sent = await b.send_cmd(path + "/reviews", {"base_version": "1", "reviewer": lead})
    decide = "reviews/" + sent["review_id"] + "/decision"
    answer = {
        "plan_id": draft["id"],
        "base_version": "2",
        "ticket_version": "2",
        "decision": "return",
    }
    await b.send_cmd(decide, answer, 403)
    await c.send_cmd(decide, answer, 404)
    await a.send_cmd(decide, answer, 422)
    returned = await a.send_cmd(decide, {**answer, "response": "Add a date"})
    assert returned["state"] == "returned" and not returned["can_publish"]
    await b.send_cmd(path, {**new, "base_version": "2"}, 409, method="PATCH")
    root["due_date"] = "2030-05-02"
    saved = await b.send_cmd(path, {**new, "base_version": "3"}, method="PATCH")
    assert saved["state"] == "draft"
    await a.read(path, 404)
    sent = await b.send_cmd(path + "/reviews", {"base_version": "4", "reviewer": lead})
    accept = {**answer, "base_version": "5", "ticket_version": "5", "decision": "approve"}
    await a.send_cmd(decide, accept, 409)
    approved = await a.send_cmd("reviews/" + sent["review_id"] + "/decision", accept)
    assert approved["can_publish"] and not await b.read("tasks")
    await a.send_cmd(path + "/publish", {**publish(approved), "digest": draft["digest"]}, 409)
    rid = str(uuid4())
    done = await a.send_cmd(path + "/publish", publish(approved), rid=rid)
    assert done["state"] == "published" and done == await a.send_cmd(
        path + "/publish", publish(approved), rid=rid
    )
    assert len(await c.read(space + "/plans")) == 1
    assert len(await b.read("tasks")) == 2
    task1, task2 = done["items"]
    assert (await c.read("tasks/" + task1["task_id"]))["parent_id"] == task2["task_id"]
    assert (await c.read("tasks/" + task2["task_id"]))["due_date"] == "2030-05-02"
    await b.send_cmd(path, {**new, "base_version": "7"}, 403, method="PATCH")


async def test_live_references(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    project = await create(a, await plan(a, "Test", person_ids=[p]))
    space = "spaces/" + project["space_id"]
    task = await a.send_cmd(
        space + "/tasks", {"title": "Initial", "owner_id": p, "due_date": "2030-04-02"}, 201
    )
    link = item(
        "Revised", owner_id=p, due_date=task["due_date"], task_id=task["id"], task_version="1"
    )
    partial = {"name": "Plan", "items": [item("First"), link]}
    await a.send_cmd(space + "/plans", {**partial, "items": [{**link, "owner_id": None}]}, 409)
    draft = await a.send_cmd(space + "/plans", partial, 201)
    key = "plans/" + draft["id"]
    live = "tasks/" + task["id"]
    await b.send_cmd(live, {"base_version": "1", "changes": {"title": "New title"}}, method="PATCH")
    await a.send_cmd(key + "/publish", publish(draft), 409)
    assert len(await a.read("tasks")) == 1
    link["task_version"] = "2"
    corrected = await a.send_cmd(key, {**partial, "base_version": "1"}, method="PATCH")
    await a.send_cmd(key + "/publish", {**publish(corrected), "expected": {}}, 409)
    await a.send_cmd(key + "/publish", publish(corrected))
    final = await b.read(live)
    assert (final["title"], final["owner_id"], final["due_date"]) == (
        "Revised",
        p,
        task["due_date"],
    )
    assert len(await a.read("tasks")) == 2
