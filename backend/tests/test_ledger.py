import asyncio
from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_bindings import upload
from test_image_sequences import picture
from test_media import enqueue, part
from test_projects import create, plan

from khp.config import database_url
from khp.core import DB, business_date
from khp.worker import process_one, reclaim


async def grant(a, project, person, scope):
    target = {"person_id": person, "project_id": project}
    data = (
        {"kind": "cost.grant", "scope": scope, "start": "2025-01-01"}
        if scope
        else {"kind": "cost.revoke"}
    )
    return await confirm(a, await review(a, **target, **data))


async def test_pinned_picture_estimates(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    film = await create(a, await plan(a, "Art", person_ids=[p]))
    other = await create(a, await plan(a, "Elsewhere", person_ids=[p]))
    project = film["project_id"]
    path = "projects/" + project
    await confirm(
        a, await review(a, kind="entry.grants", project_id=project, person_id=p, upload=True)
    )
    pin = await upload(studio, b, film["space_id"], "Picture.png", picture())
    region = {**pin, "x": 500, "y": 150, "width": 2500, "height": 6400, "label": "Paint"}
    version = (await a.read(path + "/ledger"))["version"]
    body = {
        "area": region,
        "quantity": "3",
        "unit_price": "20",
        "unit": "hour",
        "reason": "Design",
        "base_version": version,
    }
    key = str(uuid4())
    url = path + "/estimates/" + key
    await b.send_cmd(url, body, 403, method="PUT")
    await a.send_cmd(
        "projects/" + other["project_id"] + "/estimates/" + key,
        {
            **body,
            "base_version": (await a.read("projects/" + other["project_id"] + "/ledger"))[
                "version"
            ],
        },
        404,
        method="PUT",
    )
    await a.send_cmd(url, {**body, "area": {**region, "width": 9999}}, 422, method="PUT")
    rid = str(uuid4())
    one = await a.send_cmd(url, body, rid=rid, method="PUT")
    assert one == await a.send_cmd(url, body, rid=rid, method="PUT")
    ledger = await a.read(path + "/ledger")
    assert ledger["rows"][0]["area"] == {**region, "id": key}
    body.update(base_version=ledger["version"], unit_price="25")
    await a.send_cmd(url, {**body, "area": {**region, "x": 350}}, 409, method="PUT")
    await a.send_cmd(url, body, method="PUT")
    assert (await a.read(path + "/cost-summary"))["forecast"] == "75.00"
    assert len((await a.read(path + "/ledger"))["rows"]) == 2
    await grant(a, project, p, "summary")
    await b.read(path + "/ledger", 403)
    assert "Paint" not in str(await b.read(path + "/cost-summary"))


async def test_claim_receipt_and_revocation(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "director", "supervisor")
    film = await create(a, await plan(a, "Film", person_ids=[p, q]))
    alt = await create(a, await plan(a, "Other", person_ids=[p, q]))
    project, space = film["project_id"], film["space_id"]
    root = "projects/" + project
    ledger = root + "/ledger"
    summary = root + "/cost-summary"
    await c.read(summary, 403)
    await c.read(ledger, 403)
    await grant(a, project, q, "summary")
    assert (await c.read(root))["cost_access"] == "summary"
    assert set(await c.read(summary)) == {"ceiling", "forecast", "pending", "posted", "unpriced"}
    await c.read(ledger, 403)
    await c.read(root + "/rates", 403)
    await c.read("projects/" + alt["project_id"] + "/cost-summary", 403)
    payload = b"Synthetic item receipt"
    upload = await b.send_cmd(
        "uploads",
        {"space_id": space, "purpose": "receipt", "name": "private.txt", "length": len(payload)},
        201,
    )
    await part(b, upload["id"], 0, payload)
    await enqueue(b, upload["id"])
    worker = create_async_engine(database_url("WORKER"))
    try:
        assert await process_one(worker, studio[0].state.settings, lambda path: None)
        await reclaim(worker, studio[0].state.settings)
    finally:
        await worker.dispose()
    evidence = await b.read("uploads/" + upload["id"])
    assert (
        evidence["purpose"] == "receipt"
        and evidence["state"] == "published"
        and not evidence["attached"]
    )
    url = "files/" + upload["id"] + "/versions/" + evidence["version_id"] + "/content"
    await a.read(url, 404)
    assert (await b.get(url)).content == payload
    assert not await b.read("resources?space_id=" + space)
    assert not await a.read("resources?space_id=" + space)
    body = {
        "kind": "item",
        "item": "Travel",
        "quantity": "1.5",
        "unit_price": "1.67",
        "day": business_date().isoformat(),
        "receipt_versions": [evidence["version_id"]],
    }
    await b.send_cmd("projects/" + alt["project_id"] + "/claims", body, 404)
    await c.send_cmd(root + "/claims", body, 404)
    rid = str(uuid4())
    receipt = await b.send_cmd(root + "/claims", body, 201, rid)
    assert receipt == await b.send_cmd(root + "/claims", body, 201, rid)
    await b.send_cmd(root + "/claims", body, 404)
    path = "claims/" + receipt["claim_id"]
    assert (await b.read("uploads/" + upload["id"]))["attached"]
    own = await b.read(path)
    assert own["ledger_version"] is None and own["amount"] == "2.51"
    assert (await c.read(summary))["pending"] == "2.51"
    assert not await c.read("me/expense-claims")
    await c.read(path, 404)
    await c.read(url, 404)
    await grant(a, project, q, "review")
    assert (await c.get(url, headers={"Range": "bytes=0-2"})).content == payload[:3]
    assert len((await c.read(ledger))["rows"]) == 1
    view = await c.read(path)
    assert view["can_decide"] and len(view["receipts"]) == 1
    decision = {
        "base_version": "1",
        "ledger_version": view["ledger_version"],
        "decision": "accepted",
        "reason": "Checked",
    }
    await grant(a, project, p, "review")
    await b.send_cmd(path + "/decision", decision, 403)
    await c.send_cmd(
        root + "/budget",
        {
            "base_version": view["ledger_version"],
            "ceiling": "500",
            "reason": "Plan",
            "effective": body["day"],
        },
        403,
        method="PUT",
    )
    command_id = str(uuid4())
    first, duplicate = await asyncio.gather(
        *[c.send_cmd(path + "/decision", decision, rid=command_id) for _ in range(2)]
    )
    assert first == duplicate
    await a.send_cmd(path + "/decision", decision, 409)
    assert (await c.read(summary))["posted"] == "2.51"
    assert (await b.read("me/expense-claims"))[0]["state"] == "accepted"
    line = (await c.read(ledger))["rows"][0]
    assert line["id"] == first["entry_id"] and line["can_reverse"]
    reverse = ledger + "/" + line["id"] + "/reversals"
    form = {
        "request_id": command_id,
        "base_version": first["version"],
        "reason": "Incorrect quantity",
    }
    await a.send_cmd(reverse, form, 404)
    await c.send_cmd(reverse, form)
    assert (await b.read(path))["reversed"]
    assert (await c.read(summary))["posted"] == "0.00"
    await grant(a, project, q, None)
    await c.read(ledger, 403)
    await c.read(path, 404)
    await c.read(url, 404)
    await c.read("receipts/" + command_id, 404)
    await c.send_cmd(path + "/decision", decision, 404, command_id)
    async with studio[2].begin() as conn:
        db = DB(conn)
        assert (await db.one("SELECT count(*) n FROM finance.ledger_entries"))["n"] == 2
        assert not await db.all("SELECT * FROM finance.cash_entries")


async def test_budget_and_labor(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    film = await create(a, await plan(a, "Film", person_ids=[p]))
    root = "projects/" + film["project_id"]
    today = business_date().isoformat()
    summary = root + "/cost-summary"
    ledger = root + "/ledger"

    async def version():
        return (await a.read(ledger))["version"]

    ceiling = {
        "effective": today,
        "ceiling": "150",
        "reason": "Allocation",
        "base_version": await version(),
    }
    await a.send_cmd(root + "/budget", ceiling, method="PUT")
    await a.send_cmd(root + "/budget", ceiling, 409, method="PUT")
    budget = {"amount": "220.50", "purpose": "Revised ceiling", "start": today, "end": today}
    await b.send_cmd(root + "/budget-requests", budget, 201)
    request = (await a.read(root + "/budget-requests?state=pending"))[0]
    decide = "budget-requests/" + request["id"] + "/decision"
    command = {
        "base_version": "1",
        "ledger_version": await version(),
        "decision": "accepted",
        "reason": "Approved ceiling",
    }
    rid = str(uuid4())
    assert await a.send_cmd(decide, command, rid=rid) == await a.send_cmd(decide, command, rid=rid)
    assert (await b.read(root + "/budget-requests"))[0]["state"] == "accepted"
    totals = await a.read(summary)
    assert totals["ceiling"] == "220.50" and totals["posted"] == "0.00"
    task = await a.send_cmd(
        "spaces/" + film["space_id"] + "/tasks",
        {"owner_id": p, "title": "Drawing", "due_date": today},
        201,
    )
    target = "tasks/" + task["id"]
    estimate = {
        "base_version": await version(),
        "task_version": task["version"],
        "quantity": "2.5",
        "unit_price": "1.25",
        "unit": "hour",
        "reason": "Sketch",
    }
    await a.send_cmd(root + "/estimates/" + task["id"], estimate, method="PUT")
    assert (await a.read(summary))["forecast"] == "3.13"
    rate = {
        "base_version": await version(),
        "person_id": p,
        "unit": "hour",
        "start": today,
        "unit_price": "20.0025",
    }
    await a.send_cmd(root + "/rates", rate, 201)
    await a.send_cmd(root + "/rates", {**rate, "base_version": await version()}, 409)
    applied = (await a.read(root + "/rates?person_id=" + p + "&effective=" + today))[0]
    labor = {
        "base_version": await version(),
        "person_id": p,
        "day": today,
        "unit": "hour",
        "quantity": "2",
        "task_id": task["id"],
        "task_version": task["version"],
        "rate_revision": applied["revision"],
    }
    await a.send_cmd(root + "/labor", labor, 404)
    submission = await b.send_cmd(
        target + "/deliveries",
        {"base_version": "1", "owner_id": p, "due_date": today, "note": "Completed sketch"},
        201,
    )
    await a.send_cmd(
        "deliveries/" + submission["round_id"] + "/decision",
        {"base_version": "2", "owner_id": p, "due_date": today, "decision": "approve"},
    )
    done = await b.send_cmd(
        target + "/complete",
        {"base_version": "3", "round_id": submission["round_id"], "child_ids": []},
    )
    labor["task_version"] = done["version"]
    await a.send_cmd(root + "/labor", {**labor, "rate_revision": None}, 409)
    post = await a.send_cmd(root + "/labor", labor, 201)
    assert (await a.read(summary))["posted"] == "40.01"
    await a.send_cmd(
        root + "/labor",
        {**labor, "base_version": post["version"], "unit": "day", "rate_revision": None},
        201,
    )
    totals = await a.read(summary)
    assert totals["unpriced"] == 1 and totals["posted"] == "40.01"
    lines = (await a.read(ledger))["rows"]
    assert lines[0]["amount"] is None and lines[1]["rate_id"] == applied["id"]
    await a.send_cmd(
        ledger + "/" + post["entry_id"] + "/reversals",
        {"base_version": await version(), "request_id": post["request_id"], "reason": "Too late"},
        409,
    )
