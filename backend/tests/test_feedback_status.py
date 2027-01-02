from uuid import UUID, uuid4

from test_feedback import setup
from test_groups import settings

from khp.core import DB


async def test_status_and_remove(studio, monkeypatch):
    admin, author, item, path, draft, publish = await setup(studio, monkeypatch)
    url = path + "/feedback"
    note = await author.send_cmd(url, draft, 201)
    target = "feedback/" + note["id"]
    change = target + "/status"
    rid = str(uuid4())
    base = {"base_version": "1", "base_status_version": "1"}
    await author.send_cmd(change, {**base, "status": "done"}, 409)
    private = await author.send_cmd(url, draft, 201)
    await author.send_cmd("feedback/" + private["id"] + "/remove", base)
    delivery = await author.send_cmd(target + "/publish", publish)
    base["base_version"] = "2"
    submit = {**base, "status": "done"}
    await admin.send_cmd(change, submit, 403)
    assert not (await author.read(path))["review"]["approve"]
    await author.send_cmd(change, {**base, "status": "approved"}, 403)
    await author.send_cmd(change, {**base, "status": "complete"}, 403)
    state = await author.send_cmd(change, submit, rid=rid)
    assert state["status"] == "done" and state["status_version"] == "2"
    assert state == await author.send_cmd(change, submit, rid=rid)
    await author.send_cmd(change, {**base, "status": "pending"}, 409)
    await author.send_cmd(target + "/remove", base, 409)
    await settings(
        admin,
        item["project_id"],
        target="participant",
        person_id=(await admin.read("session"))["person_id"],
        grants=[
            {"tab": "flow/edit", "level": "view"},
            {"tab": "flow/review", "level": "edit", "comment": True},
            {"tab": "flow/view", "level": "view"},
        ],
    )
    rights = (await admin.read(path))["review"]
    assert rights["approve"] and rights["complete"]
    base["base_status_version"] = "2"
    state = await admin.send_cmd(change, {**base, "status": "approved"})
    assert state["status"] == "approved" and state["version"] == "2"
    base["base_status_version"] = "3"
    await author.send_cmd(change, {**base, "status": "pending"}, 403)
    await admin.send_cmd(change, {**base, "status": "done"}, 409)
    await admin.send_cmd(change, {**base, "status": "complete"})
    base["base_status_version"] = "4"
    await author.send_cmd(change, {**base, "status": "pending"}, 403)
    await admin.send_cmd(change, {**base, "status": "pending"})
    [returned] = await author.read(url)
    assert returned["status"] == "pending" and returned["revert_count"] == 1
    assert returned["status_version"] == "5"
    assert delivery == await author.read(target + "/dispatch")
    base["base_status_version"] = "5"
    await admin.send_cmd(target + "/remove", base, 403)
    removal = str(uuid4())
    outcome = await author.send_cmd(target + "/remove", base, rid=removal)
    assert outcome == await author.send_cmd(target + "/remove", base, rid=removal)
    assert outcome == {"version": "3", "id": note["id"]}
    for who in (author, admin):
        assert not await who.read(url)
        await who.send_cmd(target + "/replies", {"body": "Stale", "base_version": "3"}, 404)
        await who.send_cmd(change, {**base, "status": "done"}, 404)
    async with studio[2].begin() as conn:
        db = DB(conn)
        key = UUID(note["id"])
        job = await db.one("SELECT state FROM studio.dispatch_jobs WHERE feedback_id=:f", f=key)
        assert job["state"] == "canceled"
        history = await db.all(
            "SELECT status FROM studio.feedback_status WHERE feedback_id=:f ORDER BY version", f=key
        )
        assert [row["status"] for row in history] == ["done", "approved", "complete", "pending"]


async def test_review_assignment_is_not_a_delivery(studio, monkeypatch):
    viewer, author, _, path, draft, publish = await setup(studio, monkeypatch)
    url = path + "/feedback"
    other = (await viewer.read("session"))["person_id"]
    me = publish["assignee"]
    note = {**draft, "assignee_id": other, "department": "  Lighting  "}
    await author.send_cmd(url, {**note, "assignee_id": str(uuid4())}, 409)
    await author.send_cmd(url, {**note, "department": "x" * 37}, 422)
    saved = await author.send_cmd(url, note, 201)
    assert saved["department"] == "Lighting" and saved["assignee_id"] == other
    assert not await viewer.read(url)
    target = "feedback/" + saved["id"]
    release = {**publish, "intent": "note", "assignee": None}
    await author.send_cmd(target + "/publish", {**release, "audience": [me]}, 409)
    await author.send_cmd(target + "/publish", release)
    [row] = await viewer.read(url + "?assignee_id=" + other)
    assert row["assignee_id"] == other
    assert not await viewer.read(url + "?assignee_id=" + me)
    assert not await author.read("tasks")
    fields = {"category": "correction", "body": "Key light", "base_version": "2"}
    edited = await author.send_cmd(target, fields, method="PATCH")
    assert edited["assignee_id"] == other and edited["department"] == "Lighting"
    cleared = await author.send_cmd(
        target,
        {**fields, "assignee_id": None, "department": None, "base_version": "3"},
        method="PATCH",
    )
    assert not cleared.get("assignee_id") and not cleared.get("department")
    private = (await author.send_cmd(url, draft, 201))["id"]
    await author.send_cmd("feedback/" + private + "/publish", {**release, "audience": [me]})
    await author.send_cmd(
        "feedback/" + private, {**fields, "assignee_id": other}, 409, method="PATCH"
    )
    assert len(await viewer.read(url)) == 1


async def test_link_exact_feedback_and_recheck(studio, monkeypatch):
    admin, author, _, path, draft, publish = await setup(studio, monkeypatch)
    url = path + "/feedback"
    reviewer = publish["assignee"]
    release = {**publish, "intent": "note", "assignee": None}
    note = await author.send_cmd(url, draft, 201)
    target = "feedback/" + note["id"]
    doc = await author.read(path)
    preview = path + "/work-reviews"
    link = {
        "base_version": doc["version"],
        "document_id": doc["id"],
        "revision_id": draft["revision_id"],
        "source_id": draft["clip_id"],
        "feedback_id": note["id"],
        "feedback_version": "1",
        "change": {
            "intent": "create",
            "relation": "related",
            "owner_id": reviewer,
            "title": "Adjust hand",
        },
    }

    async def confirm(review, status=200):
        return await author.send_cmd(
            "work-reviews/" + review["review_id"] + "/confirm",
            {"base_version": review["base_version"]},
            status,
        )

    await author.send_cmd(preview, link, 409)
    await author.send_cmd(target + "/publish", release)
    link["feedback_version"] = "2"
    review = await author.send_cmd(preview, link)
    assert "Raise hand" in str(review["effects"])
    await author.send_cmd(
        target,
        {"base_version": "2", "category": "correction", "body": "Raise wrist"},
        method="PATCH",
    )
    await confirm(review, 409)
    assert not await author.read("tasks")
    link["feedback_version"] = "3"
    first = await author.send_cmd(preview, link)
    second = await author.send_cmd(preview, link)
    receipt = await confirm(first)
    await confirm(second, 409)
    [work] = await author.read(path + "/work-links")
    assert work["feedback_id"] == note["id"] and work["task_id"] == receipt["task_id"]
    await author.send_cmd(target + "/remove", {"base_version": "3", "base_status_version": "1"})
    [kept] = await admin.read(path + "/work-links")
    assert not kept.get("feedback_id") and kept["task_id"] == receipt["task_id"]
    narrow = await author.send_cmd(url, draft, 201)
    await author.send_cmd(
        "feedback/" + narrow["id"] + "/publish", {**release, "audience": [reviewer]}
    )
    await author.send_cmd(
        preview, {**link, "feedback_id": narrow["id"], "feedback_version": "2"}, 409
    )


async def test_native_download_grant_and_recheck(studio, monkeypatch):
    admin, actor, item, path, draft, publish = await setup(studio, monkeypatch)
    url = path + "/media-export-check"
    base = {"kind": "full", "generation": 1, "sequence": 6}
    await admin.send_cmd(url, base, 403)
    await actor.send_cmd(url, base)
    await actor.send_cmd(url, {**base, "sequence": 4}, 409)
    await actor.send_cmd(url, {**base, "kind": "selected", "clips": [str(uuid4())]}, 422)
    await actor.send_cmd(url, {**base, "kind": "selected", "clips": [draft["clip_id"]]})
    key = (await actor.send_cmd(path + "/feedback", draft, 201))["id"]
    note = "feedback/" + key
    selection = {"id": key, "version": "1", "status_version": "1", "replies": 0}
    export = {**base, "kind": "feedback", "notes": [selection]}
    await actor.send_cmd(url, export, 403)

    async def grant(enabled):
        await settings(
            admin,
            item["project_id"],
            target="participant",
            person_id=publish["assignee"],
            grants=[
                {"tab": "flow/edit", "level": "edit", "export": True},
                {"tab": "flow/review", "level": "edit", "comment": True, "export": enabled},
                {"tab": "flow/view", "level": "view"},
            ],
        )

    await grant(True)
    await actor.send_cmd(url, export, 404)
    await actor.send_cmd(note + "/publish", {**publish, "intent": "note", "assignee": None})
    selection["version"] = "2"
    request = str(uuid4())
    first = await actor.send_cmd(url, export, rid=request)
    assert first == await actor.send_cmd(url, export, rid=request)
    await actor.send_cmd(note + "/replies", {"base_version": "2", "body": "Change"}, 201)
    await actor.send_cmd(url, export, 409, rid=request)
    request = str(uuid4())
    selection["replies"] = 1
    await actor.send_cmd(url, export, rid=request)
    await grant(False)
    await actor.send_cmd(url, export, 403, rid=request)


async def test_grouped_feedback_batch_keeps_two_notes_on_one_shot(studio, monkeypatch):
    from test_story import checkpoint, room_for

    _, author, _, path, draft, publish = await setup(studio, monkeypatch)
    doc = await author.read(path)
    release = {**publish, "intent": "note", "assignee": None}
    me = publish["assignee"]
    items = []
    for body in ("Adjust hand", "Lift head"):
        note = await author.send_cmd(path + "/feedback", {**draft, "body": body}, 201)
        await author.send_cmd("feedback/" + note["id"] + "/publish", release)
        items.append(
            {
                "base_version": doc["version"],
                "document_id": doc["id"],
                "revision_id": draft["revision_id"],
                "source_id": draft["clip_id"],
                "feedback_id": note["id"],
                "feedback_version": "2",
                "department": "Animation",
                "change": {
                    "intent": "create",
                    "relation": "related",
                    "owner_id": me,
                    "title": body,
                },
            }
        )
    # The marks are still on the reviewed version when a new cut is saved.
    send = await room_for(studio, author, doc)
    await send("clip.append", uuid4(), label="Another shot", start=120, track=0)
    await checkpoint(author, path, doc["sequence"] + 1)
    route = "production/work-reviews"
    proposal = {
        "base_version": (await author.read("bootstrap"))["policy_version"],
        "items": items,
        "feedback_groups": [
            {"label": "Shot 2", "owner_id": me, "feedback_ids": [i["feedback_id"] for i in items]}
        ],
    }
    await author.send_cmd(
        route, {**proposal, "feedback_groups": proposal["feedback_groups"] * 2}, 422
    )
    await author.send_cmd(route, {**proposal, "items": items * 2}, 422)
    review = await author.send_cmd(route, proposal)
    assert not await author.read("tasks")
    assert "Shot 2" in str(review["effects"])
    target = route + "/" + review["review_id"] + "/confirm"
    rid = str(uuid4())
    confirmation = {"base_version": review["base_version"]}
    receipt = await author.send_cmd(target, confirmation, rid=rid)
    assert await author.send_cmd(target, confirmation, rid=rid) == receipt
    work = await author.read(path + "/work-links")
    assert {link["feedback_id"] for link in work} == set(
        proposal["feedback_groups"][0]["feedback_ids"]
    )
    assert all(link["revision_id"] == draft["revision_id"] for link in work)
    tasks = await author.read("tasks")
    assert len(tasks) == 3
    [parent] = [t for t in tasks if not t["parent_id"]]
    assert parent["title"] == "Shot 2"
    assert {
        t["title"] for t in tasks if t["parent_id"] == parent["id"] and t["type"] == "Animation"
    } == {"Adjust hand", "Lift head"}
    await author.send_cmd(route, proposal, 409)
