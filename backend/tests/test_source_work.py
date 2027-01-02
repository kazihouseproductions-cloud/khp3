from uuid import uuid4

from test_groups import settings
from test_story import artist, checkpoint, room_for


async def test_project_work_review_and_resync(studio):
    a, b, c, project, doc = await artist(studio)
    user = (await b.read("session"))["person_id"]
    path = "documents/" + doc["id"]
    preview = path + "/work-reviews"
    links = path + "/work-links"
    send = await room_for(studio, b, doc)
    shot, panel = str(uuid4()), str(uuid4())
    await send("shot.append", shot, panel=panel, scene="1", description="Entry")
    head = await checkpoint(b, path, 1)

    def request(change, source=shot):
        return {
            "base_version": "1",
            "document_id": doc["id"],
            "revision_id": head,
            "source_id": source,
            "change": change,
        }

    async def commit(review, status=200, rid=None):
        return await b.send_cmd(
            "work-reviews/" + review["review_id"] + "/confirm",
            {"base_version": review["base_version"]},
            status,
            rid,
        )

    make = {"intent": "create", "relation": "primary", "owner_id": user}
    await b.send_cmd(preview, request({**make, "owner_id": None}), 403)
    await a.send_cmd(preview, request(make), 403)
    first = await b.send_cmd(preview, request(make))
    second = await b.send_cmd(preview, request(make))
    assert not await c.read(links)
    assert "Entry" in str(first["effects"]) and "Project task visible to" in str(first["effects"])
    rid = str(uuid4())
    receipt = await commit(first, rid=rid)
    assert receipt == await commit(first, rid=rid)
    await commit(second, 409)
    [link] = await b.read(links)
    task = "tasks/" + link["task_id"]
    assert (await b.read(task))["footage"] == 1

    def modify(link, intent="sync"):
        return {
            "intent": intent,
            "link_id": link["id"],
            "link_version": link["version"],
            "task_id": link["task_id"],
            "task_version": link["task_version"],
        }

    sync = await b.send_cmd(preview, request(modify(link)))
    await send("shot.description", shot, value="Entrance")
    await commit(sync, 409)
    await send("panel.retime", panel, previous=24, frames=48)
    head = await checkpoint(b, path, 3)
    stale = await b.send_cmd(preview, request(modify(link)))
    await b.send_cmd(
        task,
        {"base_version": link["task_version"], "changes": {"title": "Manual title"}},
        method="PATCH",
    )
    await commit(stale, 409)
    [link] = await b.read(links)
    assert link["protected"] == ["title"]
    sync = await b.send_cmd(preview, request(modify(link)))
    assert "Keep manual fields" in str(sync["effects"])
    await commit(sync)
    updated = await b.read(task)
    assert (updated["title"], updated["brief"], updated["footage"], updated["owner_id"]) == (
        "Manual title",
        "Entrance",
        2,
        user,
    )
    attach = {
        "intent": "link",
        "task_id": link["task_id"],
        "task_version": updated["version"],
        "relation": "primary",
    }
    await b.send_cmd(preview, request(attach, panel), 409)
    await commit(await b.send_cmd(preview, request({**attach, "relation": "related"}, panel)))
    [related] = await b.read(links + "?source_id=" + panel)
    await b.send_cmd(preview, request(modify(related), panel), 409)
    [original] = await b.read(links + "?source_id=" + shot)
    await commit(await b.send_cmd(preview, request(modify(original, "unlink"))))
    assert (await b.read(task))["version"] == updated["version"]
    assert not await c.read(links + "?source_id=" + shot)
    assert len(await c.read(links)) == 1
    await settings(a, project["project_id"], target="switch", tool="flow", enabled=False)
    await b.read("receipts/" + rid, 404)
    await b.read(links, 404)
    assert (await b.read(task))["title"] == "Manual title"
