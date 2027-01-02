import asyncio
from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_media import enqueue, part

from khp.config import database_url
from khp.core import business_date
from khp.worker import process_one, reclaim


def issue(kind="Leave"):
    content = {
        "Leave": {"leave_type": "Sick", "end": business_date().isoformat()},
        "Equipment": {"equipment": "Pen"},
        "Early leave": {"time": "16:00"},
        "Bug report": {"system": "Viewer", "summary": "No preview"},
    }
    return {
        "kind": kind,
        "reason": "Personal details",
        "date": business_date().isoformat(),
        **content.get(kind, {}),
    }


async def route(a, ops, sub=None):
    return await review(a, kind="routing.edit", operations=ops, substitute=sub)


async def send(b, kind, expected, **details):
    plan = await b.send_cmd("case-reviews", {**issue(kind), **details})
    assert expected in plan["title"] and not plan["requires_password"]
    target = "case-reviews/" + plan["review_id"] + "/confirm"
    key = str(uuid4())
    body = {"base_version": plan["base_version"]}
    one, two = await asyncio.gather(*(b.send_cmd(target, body, 201, key) for _ in range(2)))
    assert one == two and (await b.read("receipts/" + key))["case_id"] == one["case_id"]
    return "cases/" + one["case_id"]


async def act(b, path, version, action, status=200, note=None, rid=None):
    body = {"action": action, "base_version": str(version)}
    if action in ("ask", "answer"):
        return await b.send_cmd(path + "/replies", {**body, "text": note}, status, rid)
    return await b.send_cmd(path + "/transitions", {**body, "reason": note}, status, rid)


async def test_employment_transfers_only_open_requests(studio):
    a = await admin_login(studio)
    first, s = await member(studio, a, "leader", "supervisor")
    second, t = await member(studio, a, "nextlead", "supervisor")
    worker, p = await member(studio, a, "artist", supervisor=s)
    day = business_date().isoformat()
    closed = await send(worker, "Leave", "Leader")
    await act(first, closed, 1, "approve")
    active = await send(worker, "Equipment", "Leader")
    body = {
        "kind": "account.edit",
        "person_id": p,
        "supervisor_id": t,
        "department_id": None,
        "work_mode": "WFH",
        "title": "Artist II",
        "effective_date": day,
    }
    preview = await review(a, **body)
    assert "Open requests to transfer · 1" in preview["effects"] and "Personal details" not in str(
        preview
    )
    await act(first, active, 1, "start")
    await confirm(a, preview, status=409)
    current = await review(a, **body)
    rid = str(uuid4())
    saved = await confirm(a, current, rid)
    assert await confirm(a, current, rid) == saved
    await first.read(active, 404)
    await second.read(closed, 404)
    assert (await first.read(closed))["state"] == "Approved"
    assert (await second.read(active))["state"] == "In review"
    account = await a.read("admin/accounts/" + p)
    assert (account["supervisor_id"], account["work_mode"], account["title"]) == (
        t,
        "WFH",
        "Artist II",
    )
    await worker.read("bootstrap", 401)
    follow = {**body, "supervisor_id": s, "work_mode": "Remote"}
    await confirm(a, await review(a, **follow))
    await second.read(active, 404)
    assert (await first.read(active))["state"] == "In review"
    bad = {
        **body,
        "supervisor_id": p,
        "base_version": (await a.read("bootstrap"))["policy_version"],
    }
    await a.send_cmd("access-reviews", bad, 422)
    await first.send_cmd("access-reviews", bad, 403)


async def evidence(studio, owner, filename, data):
    space = (await owner.read("bootstrap"))["general_space_id"]
    upload = await owner.send_cmd(
        "uploads",
        {"purpose": "evidence", "space_id": space, "name": filename, "length": len(data)},
        201,
    )
    await part(owner, upload["id"], 0, data)
    await enqueue(owner, upload["id"])
    engine = create_async_engine(database_url("WORKER"))
    try:
        assert await process_one(engine, studio[0].state.settings, lambda path: None)
        await reclaim(engine, studio[0].state.settings)
    finally:
        await engine.dispose()
    file = await owner.read("uploads/" + upload["id"])
    assert file["state"] == "published" and not file["attached"]
    return file, "files/" + file["id"] + "/versions/" + file["version_id"] + "/content"


async def test_private_requests(studio):
    a = await admin_login(studio)
    admin = (await a.read("session"))["person_id"]
    await a.send_cmd("case-reviews", issue(), 409)
    sup, s = await member(studio, a, "leader", "supervisor")
    worker, p = await member(studio, a, "artist", supervisor=s)
    await confirm(a, await route(a, admin, s))
    await worker.send_cmd("case-reviews", {**issue("Early leave"), "time": "25:10"}, 422)
    await worker.send_cmd("case-reviews", {**issue(), "reviewer_id": admin}, 422)
    raw = b"Synthetic private case evidence"
    file, link = await evidence(studio, worker, "case.txt", raw)
    versions = [file["version_id"]]
    await sup.read(link, 404)
    await sup.send_cmd("case-reviews", {**issue(), "evidence_versions": versions}, 404)
    await worker.send_cmd("case-reviews", {**issue(), "evidence_versions": versions * 2}, 422)
    case = await send(worker, "Leave", "Leader", evidence_versions=versions)
    await worker.send_cmd("case-reviews", {**issue(), "evidence_versions": versions}, 404)
    assert (await worker.read("uploads/" + file["id"]))["attached"]
    assert (await sup.read(case))["evidence"][0]["name"] == "case.txt"
    assert (await sup.get(link)).content == raw
    await a.read(link, 404)
    await a.read(case, 404)
    assert await a.read("cases?view=assigned") == []
    assert (await sup.read("cases?view=needs_me"))[0]["requester_id"] == p
    note = (await sup.read("notifications"))[0]
    assert "Personal details" not in str(note)
    assert (await sup.send_cmd("notifications/read", {"through_id": note["id"]}))["unread"] == 0
    await act(worker, case, 1, "approve", 403)
    receipt = str(uuid4())
    answer_file, answer_link = await evidence(studio, worker, "answer.txt", b"New evidence")
    refs = [answer_file["version_id"]]
    await sup.send_cmd(
        case + "/replies",
        {"action": "ask", "base_version": "1", "text": "Question", "evidence_versions": refs},
        422,
    )
    await act(sup, case, 1, "ask", note="Which day?", rid=receipt)
    await act(sup, case, 2, "approve", 403)
    await act(worker, case, 1, "answer", 409, "Tuesday")
    assert (await worker.read("cases?view=needs_me"))[0]["state"] == "Needs information"
    answer = {"base_version": "2", "action": "answer", "text": "Tuesday", "evidence_versions": refs}
    for wrong, status in [
        (refs * 2, 422),
        (refs + versions, 409),
        (refs + [str(uuid4()) for _ in range(9)], 422),
    ]:
        await worker.send_cmd(case + "/replies", {**answer, "evidence_versions": wrong}, status)
    assert not (await worker.read("uploads/" + answer_file["id"]))["attached"]
    assert (await worker.read(case))["version"] == "2"
    await sup.read(answer_link, 404)
    reply_id = str(uuid4())
    sent = await worker.send_cmd(case + "/replies", answer, rid=reply_id)
    assert sent == await worker.send_cmd(case + "/replies", answer, rid=reply_id)
    assert len((await sup.read(case))["evidence"]) == 2
    assert (await sup.get(answer_link)).content == b"New evidence"
    assert (await worker.read(case))["state"] == "Pending"
    await act(sup, case, 3, "escalate", 422)
    await act(sup, case, 3, "escalate", note="Operations needed")
    await sup.read(link, 404)
    await sup.read(answer_link, 404)
    assert (await a.get(answer_link)).content == b"New evidence"
    assert (await a.get(link)).content == raw
    await sup.read(case, 404)
    await sup.read("receipts/" + receipt, 404)
    await sup.send_cmd("notifications/" + note["id"] + "/dismiss", status=404)
    assert await sup.read("notifications") == []
    await act(a, case, 4, "decline", 422)
    await act(a, case, 4, "approve")
    state = await worker.read(case)
    assert state["state"] == "Approved" and len(state["history"]) == 5 and state["escalated"]
    assert (await worker.read("cases?view=closed"))[0]["id"] == state["id"]
    await act(worker, case, 5, "reopen", 403, "No")
    other = await send(a, "Attendance correction", "Leader")
    await act(a, other, 1, "approve", 403)
    await act(sup, other, 1, "approve")
    assert (await a.read("me/attendance"))["history"] == []
    early = await send(worker, "Early leave", "Leader")
    await act(worker, early, 1, "withdraw")
    assert (await sup.read(early))["state"] == "Withdrawn"


async def test_routing_review_and_reopen(studio):
    a = await admin_login(studio)
    admin = (await a.read("session"))["person_id"]
    sup, s = await member(studio, a, "supervisor", "supervisor")
    worker, _ = await member(studio, a, "artist")
    await confirm(a, await route(a, admin))
    await a.send_cmd("case-reviews", issue("Bug report"), 409)
    plan = await worker.send_cmd("case-reviews", issue("Equipment"))
    await confirm(a, await route(a, admin, s))
    await worker.send_cmd(
        "case-reviews/" + plan["review_id"] + "/confirm",
        {"base_version": plan["base_version"]},
        409,
    )
    case = await send(worker, "Equipment", "Synthetic operator")
    await act(a, case, 1, "resolve", 403, "Already handled")
    preview = await route(a, s, admin)
    assert (
        "Personal details" not in str(preview)
        and "Open requests to transfer · 1" in preview["effects"]
    )
    await act(a, case, 1, "start")
    await confirm(a, preview, status=409)
    await confirm(a, await route(a, s, admin))
    await a.read(case, 404)
    assert (await sup.read(case))["history"][-1]["action"] == "transfer"
    await act(sup, case, 3, "ask", note="Which pen?")
    await act(worker, case, 4, "answer", note="Tablet")
    assert (await sup.read(case))["state"] == "In review"
    await act(sup, case, 5, "resolve", note="Replaced")
    await confirm(a, await route(a, admin, s))
    assert (await sup.read(case))["state"] == "Resolved"
    await a.read(case, 404)
    await act(worker, case, 6, "reopen", note="Still broken")
    await sup.read(case, 404)
    assert (await a.read(case))["state"] == "Submitted"
    await a.send_cmd(
        "access-reviews",
        {
            "kind": "account.status",
            "person_id": s,
            "active": False,
            "reason": "Inactive",
            "base_version": (await a.read("admin/organization"))["version"],
        },
        409,
    )
    await worker.send_cmd("case-reviews", {**issue("Bug report"), "summary": ""}, 422)
    bug = await send(worker, "Bug report", "Synthetic operator")
    await act(a, bug, 1, "start")
    await act(a, bug, 2, "resolve", 422)
    await act(a, bug, 2, "resolve", note="Fixed")
    assert (await worker.read(bug))["state"] == "Resolved"


async def test_request_routes_and_linked_task_scope(studio):
    from test_projects import create, plan

    a = await admin_login(studio)
    assert not await a.read("me/request-routes")
    admin = (await a.read("session"))["person_id"]
    sup, s = await member(studio, a, "manager", "supervisor")
    worker, p = await member(studio, a, "artist", supervisor=s)
    await confirm(a, await route(a, admin, s))
    routes = {row["kind"]: row for row in await worker.read("me/request-routes")}
    profile = await worker.read("bootstrap")
    assert profile["supervisor_id"] == s and profile["supervisor_name"] == "Manager"
    assert profile["viewer"]["share"] is False
    assert len(routes) == 5
    assert routes["Equipment"]["reviewer_id"] == s and routes["Equipment"]["supervisor"]
    assert routes["Bug report"]["reviewer_id"] == admin and not routes["Bug report"]["supervisor"]
    project = await create(a, await plan(a, "Confidential", person_ids=[p]))
    task = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"owner_id": p, "title": "Check lighting"}, 201
    )
    await worker.send_cmd("case-reviews", {**issue("Equipment"), "task_id": str(uuid4())}, 404)
    case = await send(worker, "Equipment", "Manager", task_id=task["id"])
    own = await worker.read(case)
    assert own["linked_task"]["title"] == task["title"]
    assert own["history"][0]["actor_id"] == p
    # The team lead initially inherits their report's project access.
    assert (await sup.read(case))["linked_task"]["id"] == task["id"]
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=s,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    await sup.read("tasks/" + task["id"], 404)
    record = await sup.read(case)
    assert record["linked_task"] is None and record["details"]["task_id"] is None
    assert task["id"] not in str(record)
    [item] = await sup.read("cases?view=assigned")
    assert item["subject"] == "Pen" and item["date"] == issue()["date"]
    assert "details" not in item and "linked_task" not in item
    await act(sup, case, 1, "escalate", note="Check the warranty")
    await sup.read(case, 404)
    assert (await a.read(case))["linked_task"]["id"] == task["id"]
