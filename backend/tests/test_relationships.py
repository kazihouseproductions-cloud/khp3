from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_media import enqueue, part
from test_projects import create, plan

from khp.config import database_url
from khp.core import business_date
from khp.worker import process_one


def expected(row):
    return {"id": row["id"], "version": row["version"]}


async def test_graph_and_pinned_reference(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "writer")
    space = (await b.read("bootstrap"))["general_space_id"]

    def path(task):
        return "tasks/" + task["id"]

    async def add(title):
        return await b.send_cmd("spaces/" + space + "/tasks", {"title": title, "owner_id": p}, 201)

    parent, child, prior = await add("Main"), await add("Child"), await add("Previous")
    link = path(child) + "/relationships"
    body = {
        "base_version": "1",
        "parent_id": parent["id"],
        "predecessor_ids": [prior["id"]],
        "expected": [expected(parent), expected(prior)],
    }
    await a.send_cmd(link, body, 404, method="PUT")
    await b.send_cmd(link, {**body, "expected": []}, 409, method="PUT")
    rid = str(uuid4())
    linked = await b.send_cmd(link, body, rid=rid, method="PUT")
    assert linked["version"] == "2" and linked["predecessor_ids"] == [prior["id"]]
    assert linked == await b.send_cmd(link, body, rid=rid, method="PUT")
    await b.send_cmd(
        path(prior) + "/relationships",
        {
            "base_version": "1",
            "parent_id": None,
            "predecessor_ids": [parent["id"]],
            "expected": [expected(parent)],
        },
        422,
        method="PUT",
    )
    await b.send_cmd(
        path(parent) + "/relationships",
        {
            "base_version": "1",
            "parent_id": child["id"],
            "predecessor_ids": [],
            "expected": [expected(linked)],
        },
        422,
        method="PUT",
    )
    other = await create(a, await plan(a, "Other", person_ids=[p]))
    task = await b.send_cmd(
        "spaces/" + other["space_id"] + "/tasks", {"title": "Outside", "owner_id": p}, 201
    )
    await b.send_cmd(
        path(task) + "/relationships",
        {
            "base_version": "1",
            "parent_id": parent["id"],
            "predecessor_ids": [],
            "expected": [expected(parent)],
        },
        404,
        method="PUT",
    )
    upload = await b.send_cmd(
        "uploads", {"purpose": "file", "name": "Poster", "space_id": space, "length": 4}, 201
    )
    await part(b, upload["id"], 0, b"test")
    await enqueue(b, upload["id"])
    worker = create_async_engine(database_url("WORKER"))
    try:
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
    finally:
        await worker.dispose()
    file = await b.read("uploads/" + upload["id"])
    pin = {"file_id": file["file_id"], "version_id": file["version_id"]}
    await b.send_cmd(
        path(task) + "/references", {"base_version": "1", "files": [pin]}, 404, method="PUT"
    )
    ref = path(child) + "/references"
    result = await b.send_cmd(ref, {"base_version": "2", "files": [pin]}, method="PUT")
    assert result["references"] == [{**pin, "name": "Poster", "number": 1}]
    await b.send_cmd(
        ref,
        {"base_version": "3", "files": [pin, {**pin, "version_id": str(uuid4())}]},
        404,
        method="PUT",
    )
    assert (await b.read(path(child)))["references"] == result["references"]
    assert not (await b.send_cmd(ref, {"base_version": "3", "files": []}, method="PUT"))[
        "references"
    ]
    assert (await b.read(path(child) + "/history"))[0]["prior"]["file_versions"] == [
        pin["version_id"]
    ]


async def test_reopen_approval_and_ancestor_authority(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "actor")
    project = await create(a, await plan(a, "Film", person_ids=[p]))
    base = "spaces/" + project["space_id"] + "/tasks"
    today = business_date().isoformat()
    admin = (await a.read("session"))["person_id"]
    parent = await a.send_cmd(base, {"title": "Parent", "owner_id": admin, "due_date": today}, 201)
    child = await a.send_cmd(
        base, {"title": "Child", "owner_id": p, "parent_id": parent["id"], "due_date": today}, 201
    )

    async def finish(task, children):
        url = "tasks/" + task["id"]
        who = {"owner_id": task["owner_id"], "due_date": today}
        pending = await a.send_cmd(
            url + "/deliveries", {**who, "base_version": "1", "note": "Review"}, 201
        )
        await a.send_cmd(
            "deliveries/" + pending["round_id"] + "/decision",
            {**who, "base_version": "2", "decision": "approve"},
        )
        return await a.send_cmd(
            url + "/complete",
            {"base_version": "3", "round_id": pending["round_id"], "child_ids": children},
        )

    closed = await finish(child, [])
    top = await finish(parent, [child["id"]])
    target = "tasks/" + child["id"]
    form = {
        "base_version": closed["version"],
        "reason": "Another pass",
        "ancestors": [expected(top)],
    }
    await b.send_cmd(target + "/reopen", form, 403)
    await a.send_cmd(target + "/reopen", {**form, "ancestors": []}, 409)
    assert (await a.read(target))["completed_at"]
    rid = str(uuid4())
    opened = await a.send_cmd(target + "/reopen", form, rid=rid)
    assert opened == await a.send_cmd(target + "/reopen", form, rid=rid)
    assert not opened["delivery"] and not opened["completed_at"]
    assert not (await a.read("tasks/" + parent["id"]))["completed_at"]
    assert (await b.read(target + "/deliveries"))[0]["state"] == "approved"
    await b.send_cmd(
        target + "/complete",
        {"base_version": opened["version"], "round_id": None, "child_ids": []},
        409,
    )
    fresh = await b.send_cmd(
        target + "/deliveries",
        {
            "base_version": opened["version"],
            "owner_id": p,
            "due_date": today,
            "note": "Another pass",
        },
        201,
    )
    assert fresh["round_id"] != closed["round_id"]
    assert len(await a.read(target + "/deliveries")) == 2
