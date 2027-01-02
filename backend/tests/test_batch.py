import asyncio
from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan


async def test_atomic_capture(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    project = await create(a, await plan(a, "Film", person_ids=[p]))
    space = project["space_id"]
    existing = await a.send_cmd(
        "spaces/" + space + "/tasks", {"title": "Scene", "owner_id": p}, 201
    )
    parent = {
        "row_id": str(uuid4()),
        "title": "Animation",
        "owner_id": p,
        "parent_id": existing["id"],
        "parent_version": "1",
    }
    child = {
        "row_id": str(uuid4()),
        "title": "Line art",
        "owner_id": p,
        "parent_row_id": parent["row_id"],
    }
    data = {"space_id": space, "kind": "task_capture", "rows": [child, parent]}
    draft = await a.send_cmd("batches", {**data, "rows": [{**child, "title": " "}, parent]}, 201)
    assert not draft["ready"] and draft["rows"][0]["errors"] == ["invalid_title"]
    url = "batches/" + draft["id"]
    await b.read(url, 404)

    async def commit(plan, status=200, rid=None):
        return await a.send_cmd(
            url + "/confirm",
            {"base_version": plan["version"], "digest": plan["digest"]},
            status,
            rid,
        )

    async def correct(plan, rows):
        return await a.send_cmd(
            url, {"base_version": plan["version"], "rows": rows}, method="PATCH"
        )

    await commit(draft, 409)
    assert len(await a.read("tasks")) == 1
    cycle = await correct(
        draft,
        [
            child,
            {
                "row_id": parent["row_id"],
                "parent_row_id": child["row_id"],
                "owner_id": p,
                "title": "Cycle",
            },
        ],
    )
    assert all(r["errors"] == ["parent_cycle"] for r in cycle["rows"])
    fixed = await correct(cycle, [child, parent])
    assert fixed["ready"]
    await commit(draft, 409)
    await b.send_cmd(
        "tasks/" + existing["id"],
        {"base_version": "1", "changes": {"title": "Updated"}},
        method="PATCH",
    )
    await commit(fixed, 409)
    assert len(await a.read("tasks")) == 1
    fresh = await correct(fixed, [child, {**parent, "parent_version": "2"}])
    rid = str(uuid4())
    x, y = await asyncio.gather(commit(fresh, rid=rid), commit(fresh, rid=rid))
    assert x == y and x["request_id"] == rid and x["state"] == "committed"
    assert (await a.read("receipts/" + rid))["batch_id"] == draft["id"]
    assert await a.read(url) == x
    linked = await b.read("tasks/" + x["rows"][0]["task_id"])
    assert linked["parent_id"] == x["rows"][1]["task_id"]
    await a.send_cmd(url, status=409, method="DELETE", headers={"X-Base-Version": x["version"]})
    duplicate = await a.send_cmd("batches", data, 201)
    assert not duplicate["ready"] and "duplicate_source" in duplicate["rows"][0]["errors"]
    discarded = await a.send_cmd(
        "batches/" + duplicate["id"],
        method="DELETE",
        headers={"X-Base-Version": duplicate["version"]},
    )
    assert discarded["state"] == "discarded" and not discarded["rows"]
    assert len(await b.read("tasks")) == 3
    await b.read("receipts/" + rid, 404)
