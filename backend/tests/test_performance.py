from datetime import timedelta
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import business_date
from khp.performance import mean, score


def test_dates_and_weighting():
    due = business_date()
    assert [score(due + timedelta(days=i), due) for i in (-2, 0, 1, 5, 10, 20)] == [
        110,
        100,
        90,
        50,
        0,
        0,
    ]
    assert mean([mean([110, 100]), mean([0])]) == 53
    assert mean([None]) is None


async def finish(a, space, p, late, rounds):
    due = (business_date() - timedelta(days=late)).isoformat()
    base = {"owner_id": p, "due_date": due}
    work = await a.send_cmd("spaces/" + space + "/tasks", {**base, "title": "Deliver"}, 201)
    path = "tasks/" + work["id"]
    for number in range(rounds):
        submitted = await a.send_cmd(
            path + "/deliveries", {**base, "base_version": work["version"], "note": "Test"}, 201
        )
        work = await a.send_cmd(
            "deliveries/" + submitted["round_id"] + "/decision",
            {
                **base,
                "base_version": submitted["version"],
                "feedback": "Reviewed",
                "decision": "return" if number + 1 < rounds else "approve",
            },
        )
    return await a.send_cmd(
        path + "/complete",
        {"round_id": work["round_id"], "child_ids": [], "base_version": work["version"]},
    )


async def test_member_metrics(studio):
    a = await admin_login(studio)
    lead, s = await member(studio, a, "supervisor", "supervisor")
    b, p = await member(studio, a, "artist", supervisor=s)
    c, q = await member(studio, a, "other")
    project = await create(a, await plan(a, "Production", person_ids=[p]))
    space = project["space_id"]
    profile = "members/" + p
    timing = "performance/" + p
    await c.read(timing, 404)
    assert (await b.read(timing))["average"] is None
    await a.send_cmd(
        "spaces/" + space + "/tasks", {"owner_id": p, "title": "Restricted title"}, 201
    )
    assert (await c.read(profile))["ongoing"] == 1 and (await c.read(profile))[
        "visible_ongoing"
    ] == 0
    assert not await c.read(profile + "/tasks")
    assert len(await b.read(profile + "/tasks?status=open")) == 1
    await b.read(profile + "/tasks?contributor_id=" + q, 422)
    general = (await b.read("bootstrap"))["general_space_id"]
    await b.send_cmd("spaces/" + general + "/tasks", {"title": "Private", "owner_id": p}, 201)
    assert len(await b.read(profile + "/tasks")) == 1
    early = await finish(a, space, p, -1, 2)
    late = await finish(a, space, p, 2, 1)
    result = await lead.read(timing)
    assert result["average"] == 95 and result["count"] == 2
    assert (await a.read(timing + "?task_id=" + early["id"]))["average"] == 110
    assert (await b.read(timing + "?end=2020-02-01"))["average"] is None
    compare = "performance/comparisons"
    await lead.send_cmd(compare, {"person_ids": [p, q]}, 404)
    comparison = await a.send_cmd(compare, {"person_ids": [p, q]})
    assert comparison[1]["average"] is None and "tasks" not in comparison[0]
    assert (
        comparison[0]["attempts"] == 3
        and comparison[0]["early"] == 2
        and comparison[0]["late"] == 1
    )
    assert comparison[1]["attempts"] == 0
    body = {
        "effective": business_date().isoformat(),
        "score": 75,
        "reason": "Examples",
        "base_version": "1",
    }
    await b.send_cmd(timing + "/ratings", body, 403)
    await lead.send_cmd(timing + "/ratings", {**body, "score": 101}, 422)
    key = str(uuid4())
    for _ in range(2):
        summary = await lead.send_cmd(timing + "/ratings", body, rid=key)
        assert summary["average"] == 95 and summary["manual"] == 75 and summary["version"] == "2"
    await a.send_cmd(timing + "/ratings", body, 409)
    command = "tasks/" + late["id"] + "/score-adjustments"
    patch = {
        "round_id": late["round_id"],
        "base_version": "1",
        "task_version": late["version"],
        "kind": "forgive",
        "reason": "Excused",
    }
    await b.send_cmd(command, patch, 403)
    await c.send_cmd(command, patch, 404)
    changed = await lead.send_cmd(command, patch)
    assert changed["average"] == 100
    assert changed["late"] == 1 and changed["revised"] == 1
    await lead.send_cmd(command, patch, 409)
    result = await a.send_cmd(command, {**patch, "base_version": "2", "kind": "exclude"})
    assert result["count"] == 0 and result["average"] is None
    assert result["excluded"] == 1 and result["late"] == 0
    result = await a.send_cmd(command, {**patch, "base_version": "3", "kind": "reverse"})
    assert result["average"] == 100
    result = await a.send_cmd(
        command, {**patch, "base_version": "4", "kind": "override", "value": 25}
    )
    attempt = result["tasks"][0]["attempts"][0]
    assert attempt["original"] == 80 and attempt["score"] == 25 and len(attempt["adjustments"]) == 4
    assert (await b.read(timing))["average"] == 68
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            project_id=project["project_id"],
            person_id=s,
            effect="exclude",
            scope="node",
        ),
    )
    assert not (await lead.read(timing))["tasks"]
    await lead.read(timing + "?task_id=" + early["id"], 404)
    await lead.send_cmd(command, patch, 404)


async def test_original_score_form(studio):
    admin = await admin_login(studio)
    artist, person = await member(studio, admin, "pencil")
    stranger, _ = await member(studio, admin, "sound")
    project = await create(admin, await plan(admin, "Episode", person_ids=[person]))
    work = await finish(admin, project["space_id"], person, 2, 2)
    path = "performance/" + person
    post = "tasks/" + work["id"] + "/final-score"

    def change(info):
        [task] = info["tasks"]
        first = task["attempts"][0]
        return {
            "person_id": person,
            "task_version": task["task_version"],
            "base_version": task["scoring_version"],
            "rounds": {r["round_id"]: r["version"] for r in task["attempts"]},
            "excluded": [first["round_id"]],
            "override": None,
            "scoring_due": business_date().isoformat(),
            "reason": "Approved delay",
        }

    initial = await admin.read(path)
    draft = change(initial)
    await stranger.send_cmd(post, draft, 404)
    await artist.send_cmd(post, draft, 403)
    await admin.send_cmd(post, {**draft, "rounds": {}}, 409)
    await admin.send_cmd(post, {**draft, "excluded": [str(uuid4())]}, 422)
    rid = str(uuid4())
    adjusted = await admin.send_cmd(post, draft, rid=rid)
    assert adjusted == await admin.send_cmd(post, draft, rid=rid)
    assert (
        adjusted["original_average"] == 80
        and adjusted["average"] == 100
        and adjusted["excluded"] == 1
    )
    assert adjusted["tasks"][0]["attempts"][1]["due"] == initial["tasks"][0]["attempts"][1]["due"]
    await admin.send_cmd(post, draft, 409)
    overridden = await admin.send_cmd(post, {**change(adjusted), "override": 75})
    assert overridden["average"] == 75 and (await artist.read(path))["average"] == 75
    restored = await admin.send_cmd(
        post, {**change(overridden), "excluded": [], "scoring_due": None}
    )
    assert restored["average"] == 80 and restored["excluded"] == 0
    assert [item["result"] for item in restored["tasks"][0]["scoring"]] == [100, 75, 80]
    assert (await admin.read("receipts/" + rid))["task_id"] == work["id"]
