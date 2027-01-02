from datetime import timedelta

from test_access import admin_login, confirm, member, review
from test_planning import RANGE, fixture
from test_projects import create, plan

from khp.core import business_date


async def test_desk_credit_and_management_scope(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    helper, q = await member(studio, a, "assistant")
    manager, m = await member(studio, a, "lead", role="supervisor")
    project = await create(a, await plan(a, "Week", person_ids=[p, q, m]))
    base = "spaces/" + project["space_id"] + "/tasks"
    today = business_date()
    week = today - timedelta(days=today.weekday())
    own = f"me/dashboard?week={week}&month={today}&view=level"
    team = f"supervision?week={week}&queue="
    await b.read(team + "week", 403)
    await b.read("me/dashboard?week=" + str(week + timedelta(days=1)), 422)
    task = await a.send_cmd(
        base, {"title": "Plan", "due_date": str(today), "owner_id": p, "helper_ids": [q]}, 201
    )
    personal = await b.send_cmd(
        "spaces/" + (await b.read("bootstrap"))["general_space_id"] + "/tasks",
        {"owner_id": p, "title": "Private", "due_date": str(today)},
        201,
    )
    taskpath = "tasks/" + task["id"]
    await a.send_cmd(
        taskpath,
        {"base_version": "1", "changes": {"footage": 22, "level": "2", "estimated_hours": 5}},
        method="PATCH",
    )
    mine = await b.read(own)
    assert mine["active"] == 2 and len(mine["deadlines"]) == 2
    assert (await helper.read(own))["active"] == 1
    [visible] = await manager.read(team + "week")
    assert visible["id"] == task["id"] and personal["id"] not in str(visible)
    assert [i["id"] for i in await manager.read(team + "plan")] == [task["id"]]
    counts = await manager.read(team + "workload")
    assert len(counts) == 2 and all(i["count"] == 1 and i["hours"] == 5 for i in counts)
    pending = await b.send_cmd(
        taskpath + "/deliveries",
        {"base_version": "2", "owner_id": p, "due_date": str(today), "note": "Proof"},
        201,
    )
    assert (await manager.read(team + "reviews"))[0]["reason"] == "Delivery"
    await a.send_cmd(
        "deliveries/" + pending["round_id"] + "/decision",
        {"base_version": "3", "owner_id": p, "due_date": str(today), "decision": "approve"},
    )
    assert not (await b.read(own))["output"]
    await b.send_cmd(
        taskpath + "/complete",
        {"base_version": "4", "round_id": pending["round_id"], "child_ids": []},
    )
    for user in [b, helper]:
        [credit] = (await user.read(own))["output"]
        assert credit == {"label": "2", "seconds": 11, "hours": 2.5, "tasks": [task["id"]]}
    another = await a.send_cmd(base, {"title": "New task", "owner_id": p}, 201)
    await b.send_cmd(
        "tasks/" + another["id"] + "/handoffs",
        {"base_version": "1", "stage": "Ink", "recipient": q, "note": "Review lines"},
    )
    assert (await helper.read(own))["incoming"][0]["reason"] == "handoff"
    assert (await manager.read(team + "handoffs&person_id=" + q))[0]["id"] == another["id"]
    assert (await manager.read(team + "plan"))[0]["id"] == another["id"]
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=m,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    assert not await manager.read(team + "handoffs")
    assert not await manager.read(team + "workload")


async def test_personal_shift_and_team_filter(studio):
    admin, lead, b, p, q, (team, _) = await fixture(studio)
    path = "divisions/" + team + "/shift-plans/2026-12-28"
    view = await lead.read(RANGE + "&division_id=" + team)
    row = {"person_id": q, "day": "2026-12-29", "kind": "work", "start": "09:15", "end": "17:45"}
    body = {
        "state": "published",
        "base_version": "1",
        "policy_version": view["policy_version"],
        "rows": [row],
    }
    await lead.send_cmd(path, body, method="PUT")
    dashboard = "me/dashboard?week=2026-12-28&timezone=UTC"
    assert not (await admin.read(dashboard))["schedule"]
    assert (await b.read(dashboard))["schedule"][0]["time"] == "03:15"
    project = await create(admin, await plan(admin, "Desk", person_ids=[q, p]))
    for owner in [q, (await admin.read("bootstrap"))["viewer"]["id"]]:
        await admin.send_cmd(
            "spaces/" + project["space_id"] + "/tasks", {"owner_id": owner, "title": "Task"}, 201
        )
    [item] = await admin.read("supervision?week=2026-12-28&queue=workload&team_id=" + team)
    assert item["id"] == q and item["count"] == 1
