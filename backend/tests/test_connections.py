from uuid import uuid4

from test_groups import settings
from test_projects import create, plan
from test_story import artist, checkpoint, room_for


async def test_links_only_in_current_project(studio):
    a, b, c, project, doc = await artist(studio)
    path = "documents/" + doc["id"]
    links = "projects/" + project["project_id"] + "/connections"
    send = await room_for(studio, b, doc)
    shot, panel = str(uuid4()), str(uuid4())
    await send("shot.append", shot, panel=panel, scene="1", description="Title")
    head = await checkpoint(b, path, 1)
    source = {"kind": "source", "document_id": doc["id"], "source_id": shot, "revision_id": head}
    payload = {
        "start": source,
        "end": {**source, "source_id": panel},
        "category": "reference",
        "caption": "Draft",
    }
    await a.send_cmd(links, payload, 403)
    await b.send_cmd(links, {**payload, "end": source}, 422)
    await b.send_cmd(links, {**payload, "end": {**source, "source_id": str(uuid4())}}, 404)
    rid = str(uuid4())
    ref = await b.send_cmd(links, payload, 201, rid)
    assert ref == await b.send_cmd(links, payload, 201, rid)
    await c.send_cmd(links, payload, 409)
    assert [ref] == await b.read(links + "?source_id=" + panel)
    assert not (await a.read(links))[0]["can_edit"]
    url = "connections/" + ref["id"]
    patch = {"caption": "New", "base_version": "1"}
    await c.send_cmd(url, patch, 403, method="PATCH")
    updated = await b.send_cmd(url, patch, method="PATCH")
    assert updated["version"] == "2" and updated["caption"] == "New"
    await b.send_cmd(url, patch, 409, method="PATCH")

    async def task(space):
        t = await a.send_cmd(
            "spaces/" + space + "/tasks", {"title": "Sound", "owner_id": None}, 201
        )
        return {"kind": "task", "task_id": t["id"], "version": t["version"]}

    other = await create(a, await plan(a, "Alternative"))
    outside = await task(other["space_id"])
    await b.send_cmd(links, {**payload, "end": outside}, 404)
    local = await task(project["space_id"])
    await b.send_cmd(links, {**payload, "end": {**local, "version": "9"}}, 409)
    work = await b.send_cmd(links, {**payload, "end": local}, 201)
    assert work["end_label"] == "Sound" and [work] == await b.read(
        links + "?task_id=" + local["task_id"]
    )
    await b.send_cmd(url, None, 409, method="DELETE", headers={"X-Base-Version": "1"})
    remove = str(uuid4())
    for _ in range(2):
        assert (
            await b.send_cmd(url, rid=remove, method="DELETE", headers={"X-Base-Version": "2"})
        )["removed"]
    assert not await b.read(links + "?source_id=" + panel)
    assert len(await b.read(path + "/sources?revision_id=" + head)) == 2
    assert (await b.read("tasks/" + local["task_id"]))["title"] == "Sound"
    await settings(a, project["project_id"], target="switch", tool="flow", enabled=False)
    assert not await b.read(links)
    await b.read("receipts/" + rid, 404)
    await b.send_cmd(links, payload, 404, rid)


async def test_select_verified_project_file_version(studio):
    from sqlalchemy.ext.asyncio import create_async_engine
    from test_access import confirm, review
    from test_media import enqueue, part

    from khp.config import database_url
    from khp.worker import process_one

    a, b, c, project, doc = await artist(studio)
    owner = (await b.read("session"))["person_id"]
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=owner, project_id=project["project_id"], upload=True
        ),
    )
    worker = create_async_engine(database_url("WORKER"))

    async def upload(space, **extra):
        job = await b.send_cmd(
            "uploads",
            {"purpose": "file", "name": "Design", "space_id": space, "length": 4, **extra},
            201,
        )
        await part(b, job["id"], 0, b"ABCD")
        await enqueue(b, job["id"])
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
        row = await b.read("uploads/" + job["id"])
        return {"kind": "file", "file_id": row["file_id"], "version_id": row["version_id"]}

    try:
        private = await upload((await b.read("bootstrap"))["general_space_id"])
        first = await upload(project["space_id"])
        second = await upload(
            project["space_id"], file_id=first["file_id"], expected_head=first["version_id"]
        )
    finally:
        await worker.dispose()
    assert second["version_id"] != first["version_id"]
    shot = str(uuid4())
    send = await room_for(studio, b, doc)
    await send("shot.append", shot, scene="1", panel=uuid4())
    head = await checkpoint(b, "documents/" + doc["id"], 1)
    start = {"kind": "source", "source_id": shot, "document_id": doc["id"], "revision_id": head}
    path = "projects/" + project["project_id"] + "/connections"
    for target in (private, {**first, "version_id": private["version_id"]}):
        await b.send_cmd(path, {"start": start, "end": target, "category": "reference"}, 404)
    await b.send_cmd(path, {"start": start, "end": first, "category": "reference"}, 201)
    [link] = await c.read(path + "?file_id=" + first["file_id"])
    assert link["end"] == first


async def test_document_and_task_links(studio):
    admin, author, _, project, doc = await artist(studio)
    path = "documents/" + doc["id"]
    links = "projects/" + project["project_id"] + "/connections"
    tasks = "spaces/" + project["space_id"] + "/tasks"
    send = await room_for(studio, author, doc)
    shot, panel = str(uuid4()), str(uuid4())
    await send("shot.append", shot, panel=panel, scene="2", description="A new day")
    head = await checkpoint(author, path, 1)
    entire = {"kind": "source", "document_id": doc["id"], "revision_id": head, "source_id": None}
    frame = {**entire, "source_id": panel}
    other = {**entire, "revision_id": doc["checkpoint_id"]}
    await author.send_cmd(
        links,
        {"start": entire, "end": {**other, "revision_id": str(uuid4())}, "category": "cast"},
        404,
    )
    await author.send_cmd(
        links, {"start": {**entire, "frame": 2}, "end": other, "category": "props"}, 422
    )
    await author.send_cmd(
        links, {"start": {**frame, "frame": 2}, "end": other, "category": "props"}, 422
    )
    link = await author.send_cmd(links, {"start": entire, "end": other, "category": "props"}, 201)
    assert link["category"] == "props" and link["start"]["source_id"] is None
    assert link["start_label"] == doc["title"] and link["end_label"] == doc["title"]
    invalid = {
        "title": "Wrong source",
        "owner_id": (await author.read("session"))["person_id"],
        "creative_pins": [frame, {**entire, "revision_id": str(uuid4())}],
    }
    await author.send_cmd(tasks, invalid, 404)
    assert len(await author.read(links)) == 1
    assert not await author.read("tasks?search=Wrong")
    payload = {
        "title": "Follow scene",
        "owner_id": (await author.read("session"))["person_id"],
        "creative_pins": [frame],
    }
    rid = str(uuid4())
    task = await author.send_cmd(tasks, payload, 201, rid)
    assert await author.send_cmd(tasks, payload, 201, rid) == task
    route = "tasks/" + task["id"]
    [ref] = await author.read(links + "?task_id=" + task["id"])
    assert ref["start"]["source_id"] == panel
    assert "creative_pins" not in (await admin.read(route + "/history"))[0]["accepted"]
    swap = {
        "base_version": task["version"],
        "creative_pins": {
            "add": [entire],
            "remove": [{"id": ref["id"], "version": ref["version"]}],
        },
    }
    saved = await author.send_cmd(route, swap, method="PATCH")
    assert saved["version"] != task["version"]
    await author.send_cmd(route, swap, 409, method="PATCH")
    [remaining] = await author.read(links + "?task_id=" + task["id"])
    assert remaining["start"]["source_id"] is None
    await settings(admin, project["project_id"], target="switch", tool="flow", enabled=False)
    assert not await author.read(links)
