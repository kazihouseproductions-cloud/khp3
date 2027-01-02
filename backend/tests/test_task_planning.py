from datetime import timedelta
from uuid import uuid4

from test_auth import SECRET
from test_task_reviews import actors

from khp.core import business_date


async def test_plan_output_and_cost_boundaries(studio):
    admin, owner, artist, task, person = await actors(studio)
    path = "tasks/" + task["id"]
    url = path + "/production-plan"
    estimate = {"ledger_version": task["estimate_version"], "amount": "120.40"}
    plan = {
        "base_version": "1",
        "type": "Animation",
        "stage": "Drawing",
        "stage_color": "#1a2b3c",
        "level": "L2",
        "estimated_hours": 2.5,
        "footage": 36,
        "progress_override": 0,
        "contributors": [person],
        "credit": True,
        "estimate": estimate,
    }
    await artist.send_cmd(url, plan, 403, method="PUT")
    await owner.send_cmd(url, plan, 403, method="PUT")
    assert (await admin.read(path))["version"] == "1"
    rid = str(uuid4())
    saved = await admin.send_cmd(url, plan, method="PUT", rid=rid)
    assert saved == await admin.send_cmd(url, plan, method="PUT", rid=rid)
    assert saved["version"] == "2" and saved["estimate"] == "120.40"
    assert saved["progress_override"] == 0 and saved["stage_number"] == 1
    assert not saved["helper_ids"] and saved["contributors"] == [person]
    credit = saved["stage_outputs"][0]
    assert credit["hours"] == 2.5 and credit["footage"] == 36 and credit["cost"] == "120.40"
    assert credit["people"] == [task["owner_id"], person]
    public = await artist.read(path)
    assert not public["can_edit"] and public["estimate"] is public["estimate_version"] is None
    assert public["stage_outputs"][0]["cost"] is None
    assert "120.40" not in str(await artist.read(path + "/history"))
    assert (await artist.read("tasks?contributor_id=" + person))[0]["id"] == task["id"]
    await owner.send_cmd(
        url, {"base_version": "2", "credit": True, "footage": 25}, 409, method="PUT"
    )
    assert (await owner.read(path))["footage"] == 36
    await admin.send_cmd(
        url, {"base_version": "2", "stage": "Color", "estimate": estimate}, 409, method="PUT"
    )
    assert (await owner.read(path))["stage"] == "Drawing"
    handoff = {"base_version": "2", "recipient": person, "stage": "Color", "note": "Please paint"}
    changed = await owner.send_cmd(
        url, {"base_version": "2", "handoff": handoff, "footage": 41}, method="PUT"
    )
    assert changed["stage"] == "Drawing" and changed["version"] == "3"
    approved = await artist.send_cmd(
        "handoffs/" + changed["ticket"]["id"] + "/decision",
        {"base_version": "3", "ticket_version": "1", "decision": "accept"},
    )
    assert approved["stage"] == "Color" and approved["stage_number"] == 2
    assert approved["owner_id"] == task["owner_id"] and approved["stage_owner_id"] == person
    assert len(approved["stage_outputs"]) == 1
    changed = await artist.send_cmd(
        url, {"base_version": "4", "stage": "Ready", "progress_override": None}, method="PUT"
    )
    assert changed["progress_override"] is None
    assert changed["stage_outputs"][1]["people"] == [person]
    assert changed["stage_outputs"][1]["footage"] == 41
    clear = await admin.send_cmd(
        url,
        {
            "base_version": "5",
            "estimate": {"ledger_version": saved["estimate_version"], "amount": None},
        },
        method="PUT",
    )
    assert clear["estimate"] is None and clear["stage_outputs"][1]["cost"] == "120.40"


async def test_delegation_is_bound_to_one_task(studio):
    admin, owner, artist, task, person = await actors(studio)
    path = "tasks/" + task["id"]
    url = path + "/production-plan"
    space = "spaces/" + task["space_id"]
    other = await admin.send_cmd(
        space + "/tasks", {"title": "Another", "owner_id": task["owner_id"]}, 201
    )
    delegate = {
        "recipient": person,
        "grant_id": None,
        "current_password": SECRET,
        "ends": str(business_date() + timedelta(days=1)),
    }
    body = {"base_version": "1", "delegation": delegate, "stage": "Layout"}
    await admin.send_cmd(
        url, {**body, "delegation": {**delegate, "current_password": "Wrong"}}, 403, method="PUT"
    )
    saved = await admin.send_cmd(url, body, method="PUT")
    assert saved["plan_delegate"] == person
    options = space + "/task-options?task_id="
    assert person in (await owner.read(options + task["id"]))["reviewers"]["plan_final"]
    assert person not in (await owner.read(options + other["id"]))["reviewers"]["plan_final"]
    proposal = {
        "kind": "plan_final",
        "recipient": person,
        "note": "Ready to check",
        "base_version": "1",
    }
    await owner.send_cmd("tasks/" + other["id"] + "/reviews", proposal, 403)
    await owner.send_cmd(
        path + "/reviews", {**proposal, "kind": "review", "base_version": "2"}, 403
    )
    sent = await owner.send_cmd(path + "/reviews", {**proposal, "base_version": "2"})
    assert sent["ticket"]["recipient"] == person
    end = {**delegate, "recipient": None, "grant_id": saved["plan_grant"], "ends": None}
    changed = await admin.send_cmd(url, {"base_version": "3", "delegation": end}, method="PUT")
    assert not changed["ticket"] and not changed["plan_delegate"]
    await artist.send_cmd(
        "reviews/" + sent["ticket"]["id"] + "/decision",
        {"base_version": "4", "ticket_version": "1", "decision": "approve"},
        409,
    )
    await owner.send_cmd(path + "/reviews", {**proposal, "base_version": "4"}, 403)
    assert SECRET not in str(await admin.read(path + "/history"))


async def test_planned_teammate_is_not_an_assignment(studio):
    admin, owner, artist, task, person = await actors(studio)
    path = "tasks/" + task["id"]
    lead = (await admin.read("bootstrap"))["viewer"]["id"]
    ask = {
        "kind": "review",
        "request_type": "teammate",
        "recipient": lead,
        "note": "Extra artist",
        "teammate_id": person,
        "base_version": "1",
    }
    await owner.send_cmd(path + "/reviews", {**ask, "teammate_id": task["owner_id"]}, 422)
    pending = await owner.send_cmd(path + "/reviews", ask)
    assert not pending["contributors"] and pending["ticket"]["teammate_id"] == person
    key = "reviews/" + pending["ticket"]["id"] + "/decision"
    approve = {"base_version": "2", "ticket_version": "1", "decision": "approve"}
    await artist.send_cmd(key, approve, 403)
    result = await admin.send_cmd(key, approve)
    assert result["contributors"] == [person] and not result["helper_ids"]
    week = "2026-12-28"
    assert (await artist.read("me/dashboard?week=" + week))["active"] == 1
    load = await admin.read(f"supervision?week={week}&queue=workload&person_id={person}")
    assert len(load) == 1 and load[0]["count"] == 1
    assert result["delivery"] is None and not (await artist.read(path))["can_edit"]
    await artist.send_cmd(
        path + "/production-plan", {"base_version": "3", "stage": "Test"}, 403, method="PUT"
    )
    await artist.send_cmd(
        path + "/reviews",
        {
            "kind": "review",
            "request_type": "change",
            "recipient": lead,
            "note": "Adjust artwork",
            "base_version": "3",
        },
    )


async def test_supervisor_and_parent_versions(studio):
    admin, owner, artist, task, person = await actors(studio)
    path = "tasks/" + task["id"]
    lead = (await admin.read("bootstrap"))["viewer"]["id"]
    who = task["owner_id"]
    members = (await owner.read("projects?scope=all&purpose=directory"))[0]["participants"]
    assert {p["id"] for p in members if p["planning_lead"]} == {lead}
    space = "spaces/" + task["space_id"] + "/tasks"
    request = {"title": "Check ink", "owner_id": who, "review_supervisor_id": lead}
    await owner.send_cmd(space, {**request, "review_supervisor_id": person}, 422)
    child = await owner.send_cmd(space, request, 201)
    assert child["review_supervisor_id"] == lead
    child_path = "tasks/" + child["id"]
    change = {
        "base_version": "1",
        "parent": {"id": task["id"], "expected": [{"id": task["id"], "version": "5"}]},
        "stage": "Ink",
    }
    await owner.send_cmd(child_path + "/production-plan", change, 409, method="PUT")
    assert (await owner.read(child_path))["stage"] is None
    change["parent"]["expected"][0]["version"] = "1"
    attached = await owner.send_cmd(child_path + "/production-plan", change, method="PUT")
    assert attached["parent_id"] == task["id"] and attached["stage"] == "Ink"
    await owner.send_cmd(
        path + "/production-plan",
        {
            "base_version": "1",
            "parent": {"id": child["id"], "expected": [{"id": child["id"], "version": "2"}]},
        },
        422,
        method="PUT",
    )
    await owner.send_cmd(
        child_path, {"base_version": "1", "review_supervisor_id": None}, 409, method="PATCH"
    )
    edited = await owner.send_cmd(
        child_path,
        {"base_version": "2", "changes": {"brief": "Hold"}, "review_supervisor_id": None},
        method="PATCH",
    )
    assert edited["brief"] == "Hold" and edited["review_supervisor_id"] is None
    next_task = await admin.send_cmd(
        child_path,
        {
            "base_version": "3",
            "assignment": {"owner_id": who, "helper_ids": [person]},
            "review_supervisor_id": lead,
        },
        method="PATCH",
    )
    assert next_task["helper_ids"] == [person] and next_task["review_supervisor_id"] == lead
    await artist.send_cmd(
        child_path, {"base_version": "4", "review_supervisor_id": None}, 403, method="PATCH"
    )
    changed = await admin.send_cmd(
        child_path + "/assignment", {"base_version": "4", "owner_id": lead}, method="PUT"
    )
    assert changed["review_supervisor_id"] is None and changed["owner_id"] == lead
    assert (await owner.read(child_path + "/history"))[0]["prior"]["review_supervisor_id"] == lead


async def test_returned_delivery_preserves_submitted_deadline(studio):
    admin, owner, _, task, _ = await actors(studio)
    today = business_date()
    original = str(today + timedelta(days=2))
    later = str(today + timedelta(days=5))
    path = "tasks/" + task["id"]
    await admin.send_cmd(
        path + "/schedule",
        {"base_version": "1", "start_date": None, "due_date": None, "proposed_due": original},
    )
    expected = {"owner_id": task["owner_id"], "due_date": original}
    sent = await owner.send_cmd(
        path + "/deliveries", {**expected, "base_version": "2", "note": "Timing"}, 201
    )
    decision = "deliveries/" + sent["round_id"] + "/decision"
    request = {
        **expected,
        "base_version": "3",
        "revised_due": later,
        "decision": "return",
        "feedback": "Revise",
    }
    await admin.send_cmd(decision, {**request, "decision": "approve"}, 422)
    await admin.send_cmd(decision, {**request, "feedback": ""}, 422)
    await admin.send_cmd(decision, {**request, "revised_due": original}, 422)
    assert (await owner.read(path))["delivery"] == "pending"
    rid = str(uuid4())
    changed = await admin.send_cmd(decision, request, rid=rid)
    assert changed == await admin.send_cmd(decision, request, rid=rid)
    assert changed["due_date"] == later and changed["version"] == "4"
    assert (await owner.read(path + "/deliveries"))[0]["due_date"] == original
    revision = await owner.send_cmd(
        path + "/deliveries",
        {**expected, "due_date": later, "base_version": "4", "note": "New timing"},
        201,
    )
    proposal = str(today + timedelta(days=7))
    extension = await owner.send_cmd(
        path + "/extensions",
        {
            "base_version": "5",
            "start_date": None,
            "due_date": later,
            "proposed_due": proposal,
            "reason": "Check frames",
        },
        201,
    )
    await admin.send_cmd(
        "deliveries/" + revision["round_id"] + "/decision",
        {
            **request,
            "base_version": extension["version"],
            "due_date": later,
            "revised_due": proposal,
        },
        409,
    )
    fresh = await owner.read(path)
    assert fresh["delivery"] == "pending" and fresh["due_date"] == later
    assert fresh["extension"]["id"] == extension["extension"]["id"]
    assert [r["due_date"] for r in await owner.read(path + "/deliveries")] == [later, original]
