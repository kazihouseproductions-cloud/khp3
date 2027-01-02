import asyncio
from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import DB


async def drafts_for(project, client, scope="mine"):
    return await client.read("drafts?space_id=" + project["space_id"] + "&scope=" + scope)


async def test_private_to_task(studio):
    admin = await admin_login(studio)
    owner, p = await member(studio, admin, "author")
    space = (await owner.read("bootstrap"))["general_space_id"]
    options = await owner.read(f"spaces/{space}/task-options")
    assert options["audience"] == [p] and not options["triage_audience"]
    await admin.read(f"spaces/{space}/task-options", 404)
    rid = str(uuid4())
    new = {"space_id": space, "kind": "capture", "text": "Light study", "brief": "Unpublished"}
    saved = await owner.send_cmd("drafts", new, 201, rid)
    assert await owner.send_cmd("drafts", new, 201, rid) == saved
    await owner.send_cmd("drafts", {**new, "text": "different"}, 409, rid)
    assert "Unpublished" not in str(await owner.read("receipts/" + rid))
    assert not await admin.read("drafts")
    url = "drafts/" + saved["draft_id"]
    await admin.send_cmd(url, {"base_version": "1", "text": "Not mine"}, 404, method="PATCH")
    await owner.send_cmd(url, {"base_version": "1", "brief": "Keep this brief"}, method="PATCH")
    await owner.send_cmd(url, {"base_version": "1", "text": "old"}, 409, method="PATCH")
    current = (await owner.read("drafts?kind=capture"))[0]
    assert current["version"] == "2" and current["text"] == "Light study"
    assert not await owner.read("tasks")
    assert not await owner.read("notifications")
    task = {"title": current["text"], "brief": current["brief"], "owner_id": p}
    commit = {"task": task, "space_id": space, "base_version": "2", "audience": [p]}
    await owner.send_cmd(url + "/tasks", {**commit, "task": {**task, "owner_id": None}}, 403)
    assert len(await owner.read("drafts")) == 1 and not await owner.read("tasks")
    rid = str(uuid4())
    one, two = await asyncio.gather(
        *[owner.send_cmd(url + "/tasks", commit, 201, rid) for _ in range(2)]
    )
    assert one["id"] == two["id"] and one["brief"] == "Keep this brief"
    assert not await owner.read("drafts") and len(await owner.read("tasks")) == 1
    await owner.send_cmd(url + "/tasks", commit, 409)
    await owner.send_cmd(url, status=409, method="DELETE", headers={"X-Base-Version": "2"})
    async with studio[2].begin() as conn:
        row = await DB(conn).one("SELECT state,body,brief,task_id FROM work.drafts")
        assert (
            row["state"] == "consumed" and not row["body"] and not row["brief"] and row["task_id"]
        )


async def test_deliberate_triage(studio):
    admin = await admin_login(studio)
    owner, p = await member(studio, admin, "author")
    peer, q = await member(studio, admin, "peer")
    lead, s = await member(studio, admin, "manager", "supervisor")
    project = await create(admin, await plan(admin, "Study", person_ids=[p, q, s]))
    project_id = project["project_id"]
    space = project["space_id"]
    options = await owner.read(f"spaces/{space}/task-options")
    assert {m["id"] for m in options["people"]} == {p}
    audience = options["audience"]
    assert set(options["triage_audience"]) == set(audience) - {q}
    rid = str(uuid4())
    saved = await owner.send_cmd(
        "drafts", {"kind": "task", "space_id": space, "text": "Blocking"}, 201, rid
    )
    path = "drafts/" + saved["draft_id"]
    share = {"base_version": "1", "project_id": project_id, "audience": options["triage_audience"]}
    assert not await drafts_for(project, admin, "triage")
    await owner.send_cmd(path + "/triage", {**share, "audience": audience}, 409)
    await owner.send_cmd(path + "/triage", share)
    assert not await drafts_for(project, peer, "triage")
    assert len(await drafts_for(project, lead, "triage")) == 1
    await lead.send_cmd(path, {"base_version": "2", "text": "No"}, 403, method="PATCH")
    await owner.send_cmd(path, {"base_version": "2", "text": "No"}, 409, method="PATCH")
    assert not await lead.read("tasks")
    plan_body = {
        "base_version": "2",
        "space_id": space,
        "audience": audience,
        "task": {"title": "Blocking", "owner_id": p},
    }
    await peer.send_cmd(path + "/tasks", plan_body, 404)
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            project_id=project_id,
            person_id=q,
            scope="node",
            effect="exclude",
        ),
    )
    await lead.send_cmd(path + "/tasks", plan_body, 409)
    plan_body["audience"] = (await lead.read(f"spaces/{space}/task-options"))["audience"]
    results = await asyncio.gather(
        *[
            client.post(path + "/tasks", json=plan_body, headers={"X-Request-ID": str(uuid4())})
            for client in (lead, admin)
        ]
    )
    assert sorted(result.status_code for result in results) == [201, 409]
    published = await lead.read("tasks")
    assert len(published) == 1 and not await owner.read("drafts")
    assert published[0]["owner_id"] == p
    await admin.send_cmd(
        "tasks/" + published[0]["id"] + "/assignment",
        {"base_version": published[0]["version"], "owner_id": s},
        method="PUT",
    )
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            project_id=project_id,
            person_id=p,
            scope="node",
            effect="exclude",
        ),
    )
    await owner.read("receipts/" + rid, 404)
    await owner.read("drafts?space_id=" + space, 404)


async def test_message_draft_consumed_once(studio):
    admin = await admin_login(studio)
    author, p = await member(studio, admin, "writer")
    friend, q = await member(studio, admin, "reader")
    convo = await author.send_cmd("conversations/direct", {"recipient_id": q})
    second = await author.send_cmd(
        "conversations/direct", {"recipient_id": (await admin.read("session"))["person_id"]}
    )
    target = "conversations/" + convo["id"] + "/messages"
    root = await friend.send_cmd(target, {"text": "Question", "audience": [p, q]}, 201)
    data = {
        "kind": "reply",
        "conversation_id": convo["id"],
        "reply_to": root["id"],
        "text": "Unfinished",
    }
    draft = await author.send_cmd("drafts", data, 201)
    assert not await friend.read("drafts?conversation_id=" + convo["id"])
    assert not await friend.read("notifications")
    saved = {"id": draft["draft_id"], "base_version": "1"}
    payload = {"draft": saved, "text": "Published", "audience": [p, q]}
    await author.send_cmd(
        "conversations/" + second["id"] + "/messages",
        {**payload, "audience": second["audience"]},
        409,
    )
    await author.send_cmd(target, payload, 409)
    assert not await friend.read("notifications") and len(await friend.read(target)) == 1
    payload["reply_to"] = root["id"]
    rid = str(uuid4())
    published = await author.send_cmd(target, payload, 201, rid)
    assert (await author.send_cmd(target, payload, 201, rid)) == published
    assert published["sequence"] == "2" and published["reply_to"] == root["id"]
    await author.send_cmd(target, payload, 409)
    assert not await author.read("drafts") and len(await friend.read("notifications")) == 1
    discarded = await author.send_cmd("drafts", data, 201)
    path = "drafts/" + discarded["draft_id"]
    rid = str(uuid4())
    for _ in range(2):
        result = await author.send_cmd(
            path, method="DELETE", headers={"X-Base-Version": "1"}, rid=rid
        )
        assert result["version"] == "2"
    assert not await author.read("drafts")


async def test_unplaced_task_with_dates(studio):
    owner = await admin_login(studio)
    artist, peer = await member(studio, owner, "rush_editor")
    project = await create(owner, await plan(owner, "Paint", person_ids=[peer]))
    personal = (await owner.read("bootstrap"))["general_space_id"]
    new = {
        "space_id": personal,
        "kind": "task",
        "text": "Dawn colour",
        "start_date": "2030-02-11",
        "due_date": "2030-02-13",
    }
    await owner.send_cmd("drafts", {**new, "due_date": "2030-02-10"}, 422)
    await owner.send_cmd("drafts", {**new, "kind": "capture"}, 422)
    saved = await owner.send_cmd("drafts", new, 201)
    [item] = await owner.read("drafts?kind=task")
    assert (
        item["project_id"] is None
        and item["start_date"] == new["start_date"]
        and item["due_date"] == new["due_date"]
    )
    assert not await artist.read("drafts")
    target = project["space_id"]
    audience = (await owner.read("spaces/" + target + "/task-options"))["audience"]
    task = {
        "title": item["text"],
        "start_date": item["start_date"],
        "due_date": item["due_date"],
        "owner_id": peer,
    }
    consume = {"space_id": target, "base_version": "1", "audience": audience, "task": task}
    path = "drafts/" + saved["draft_id"] + "/tasks"
    await artist.send_cmd(path, consume, 404)
    await owner.send_cmd(path, {**consume, "audience": [peer]}, 409)
    result = await owner.send_cmd(path, consume, 201)
    assert result["project_id"] == project["project_id"] and result["due_date"] == new["due_date"]
    assert not await owner.read("drafts")
    await owner.send_cmd(path, consume, 409)
    async with studio[2].begin() as conn:
        row = await DB(conn).one("SELECT state,start_date,due_date,space_id FROM work.drafts")
        assert (
            row["state"] == "consumed"
            and not row["start_date"]
            and not row["due_date"]
            and str(row["space_id"]) == target
        )


async def test_reviewed_draft_plan(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "boards_author")
    me = (await a.read("session"))["person_id"]
    project = await create(a, await plan(a, "Board exchange", person_ids=[p]))
    space = project["space_id"]
    draft = {
        "kind": "task",
        "text": "Window",
        "brief": "Matte painting",
        "transfer_key": "cd" * 32,
        "space_id": space,
        "plan": {
            "stage": "Rough",
            "estimated_hours": 4.5,
            "contributors": [p],
            "type": "Artwork",
            "progress_override": 20,
        },
    }
    await b.send_cmd("drafts", draft, 403)
    await a.send_cmd("drafts", {**draft, "plan": {"delegation": {"recipient": str(p)}}}, 422)
    await a.send_cmd("drafts", {**draft, "plan": {"contributors": [str(uuid4())]}}, 422)
    receipt = await a.send_cmd("drafts", draft, 201)
    await a.send_cmd("drafts", draft, 409)
    [unassigned] = await a.read("drafts")
    assert unassigned["plan"]["estimated_hours"] == 4.5 and unassigned["transfer_key"] == "cd" * 32
    assert not await b.read("drafts")
    details = {
        "space_id": space,
        "base_version": "1",
        "task": {"title": "New window", "owner_id": me},
        "audience": (await a.read("spaces/" + space + "/task-options"))["audience"],
    }
    node = await a.send_cmd("drafts/" + receipt["draft_id"] + "/tasks", details, 201)
    assert (
        node["stage"] == "Rough" and node["estimated_hours"] == 4.5 and node["contributors"] == [p]
    )
    assert (await a.read("tasks/" + node["id"] + "/history"))[0]["accepted"][
        "progress_override"
    ] == 20
    assert not await a.read("drafts")
    await a.send_cmd("drafts", draft, 409)
