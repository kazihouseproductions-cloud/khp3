import asyncio
from datetime import timedelta
from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan

from khp.core import business_date


async def test_checklist_and_review(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "drawing")
    c, _ = await member(studio, a, "outsider")
    project = await create(a, await plan(a, "Project", person_ids=[p]))
    path = f"spaces/{project['space_id']}/tasks"

    def date(n):
        return (business_date() + timedelta(days=n)).isoformat()

    dates = {"start_date": date(1), "due_date": date(3)}
    item = await a.send_cmd(path, {"title": "Shot", "owner_id": p, **dates}, 201)
    task = "tasks/" + item["id"]
    url = task + "/checklist"
    rid = str(uuid4())
    first = {"label": "First", "base_version": "1"}
    await c.send_cmd(url, first, 404)
    one = await b.send_cmd(url, first, 201, rid)
    assert await b.send_cmd(url, first, 201, rid) == one
    await b.send_cmd(url, first, 409)
    second = await a.send_cmd(url, {"label": "Second", "base_version": "2", "position": 0}, 201)
    x, y = [v["id"] for v in second["checklist"]]
    target = url + "/" + x

    async def edit(client, **fields):
        return await client.send_cmd(target, {"base_version": "1", **fields}, method="PATCH")

    await asyncio.gather(edit(a, label="Edited"), edit(b, checked=True))
    both = await b.read(task)
    assert both["progress"] == 50 and both["checklist"][0]["checked_by"] == p
    assert both["checklist"][0]["label"] == "Edited"
    await b.send_cmd(url + "-order", {"base_version": "3", "item_ids": [y, y]}, 409, method="PUT")
    ordered = await b.send_cmd(
        url + "-order", {"base_version": "3", "item_ids": [y, x]}, method="PUT"
    )
    assert ordered["checklist"][0]["id"] == y
    await a.send_cmd(target, status=409, method="DELETE", headers={"X-Base-Version": "2"})
    removed = await b.send_cmd(target, method="DELETE", headers={"X-Base-Version": "3"})
    assert removed["progress"] == 0 and len(removed["checklist"]) == 1
    assert len(await b.read(task + "/history")) == 7
    ask = {
        "base_version": removed["version"],
        **dates,
        "proposed_start": date(3),
        "proposed_due": date(6),
        "reason": "More time",
    }
    await a.send_cmd(task + "/extensions", ask, 403)
    await b.send_cmd(task + "/extensions", {**ask, "proposed_due": date(2)}, 422)
    pending = await b.send_cmd(task + "/extensions", ask, 201)
    assert pending["due_date"] == date(3)
    await b.send_cmd(task + "/extensions", {**ask, "base_version": pending["version"]}, 409)
    await a.send_cmd(task + "/schedule", {**ask, "base_version": pending["version"]}, 409)
    extension = "extensions/" + pending["extension"]["id"]
    decide = extension + "/decision"
    approval = {
        **dates,
        "decision": "approve",
        "request_version": "1",
        "base_version": pending["version"],
    }
    await b.send_cmd(decide, approval, 403)
    await c.send_cmd(decide, approval, 404)
    await a.send_cmd(decide, {**approval, "decision": "decline"}, 422)
    submitted = await b.send_cmd(
        task + "/deliveries",
        {
            "owner_id": p,
            "base_version": pending["version"],
            "due_date": date(3),
            "note": "First pass",
        },
        201,
    )
    await a.send_cmd(decide, approval, 409)
    assert len(await a.read("reviews?view=supervision")) == 1
    assert len(await b.read("reviews")) == 1
    await b.read("reviews?view=supervision", 403)
    assert not await c.read("reviews")
    approved = await a.send_cmd(decide, {**approval, "base_version": submitted["version"]})
    assert approved["start_date"] == date(3) and approved["due_date"] == date(6)
    assert approved["extension"] is None and approved["delivery"] == "pending"
    assert (await b.read(task + "/deliveries"))[0]["due_date"] == date(3)
    assert not await a.read("reviews?view=supervision&type=extension")
    update = {
        "start_date": date(3),
        "due_date": date(6),
        "proposed_due": date(7),
        "base_version": approved["version"],
    }
    await a.send_cmd(task + "/schedule", update, 422)
    changed = await a.send_cmd(task + "/schedule", {**update, "reason": "Production adjustment"})
    assert changed["due_date"] == date(7) and changed["start_date"] == date(3)
    future = {
        **ask,
        "due_date": date(7),
        "start_date": date(3),
        "proposed_due": date(10),
        "base_version": changed["version"],
    }
    pending = await b.send_cmd(task + "/extensions", future, 201)
    withdrawn = await b.send_cmd(
        "extensions/" + pending["extension"]["id"] + "/withdraw",
        {"base_version": pending["version"], "request_version": "1"},
    )
    assert not withdrawn["extension"] and withdrawn["due_date"] == date(7)
    pending = await b.send_cmd(
        task + "/extensions", {**future, "base_version": withdrawn["version"]}, 201
    )
    done = await a.send_cmd(
        "deliveries/" + submitted["round_id"] + "/decision",
        {
            "decision": "approve",
            "base_version": pending["version"],
            "owner_id": p,
            "due_date": date(7),
        },
    )
    assert done["extension"] is None and not await a.read("reviews?view=supervision")
    assert await a.read(task + "/history")
