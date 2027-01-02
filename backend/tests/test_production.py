from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_media import enqueue, part
from test_projects import create, plan

from khp.config import database_url
from khp.core import DB
from khp.worker import process_one


async def test_visible_leaves_and_credits(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    _, outsider = await member(studio, a, "other")
    project = await create(a, await plan(a, "Production", person_ids=[p]))
    child = await create(a, await plan(a, "Hidden", project["project_id"]))
    prefix = "spaces/" + project["space_id"]
    project_path = "projects/" + project["project_id"]
    await a.send_cmd(
        "spaces/" + child["space_id"] + "/tasks", {"owner_id": None, "title": "Hidden"}, 201
    )
    parent = await a.send_cmd(prefix + "/tasks", {"owner_id": p, "title": "Parent"}, 201)
    task = await a.send_cmd(
        prefix + "/tasks", {"owner_id": p, "parent_id": parent["id"], "title": "Leaf"}, 201
    )
    await b.send_cmd(
        "tasks/" + task["id"],
        {
            "base_version": "1",
            "changes": {"type": "Painting", "progress_override": 35, "footage": 30},
        },
        method="PATCH",
    )
    totals = await b.read(prefix + "/production?view=breakdown")
    assert (
        totals["total"]["count"] == 1
        and totals["total"]["progress"] == 35
        and totals["total"]["footage"] == 0
    )
    assert totals["groups"][0]["label"] == "Painting"
    assert (await a.read(prefix + "/production"))["total"]["count"] == 2
    await b.read(prefix + "/production?project_id=" + child["project_id"], 404)
    path = project_path + "/credits"
    body = {
        "base_version": "1",
        "task_id": task["id"],
        "task_version": "2",
        "credits": [{"person_id": p, "role_name": "Lead"}],
    }
    await b.send_cmd(path, body, 403, method="PUT")
    await a.send_cmd(
        path,
        {**body, "credits": [{"person_id": outsider, "role_name": "Writer"}]},
        422,
        method="PUT",
    )
    await a.send_cmd(path, {**body, "credits": body["credits"] * 2}, 422, method="PUT")
    await a.send_cmd(path, {**body, "task_version": "1"}, 409, method="PUT")
    rid = str(uuid4())
    saved = await a.send_cmd(path, body, method="PUT", rid=rid)
    assert saved == await a.send_cmd(path, body, method="PUT", rid=rid)
    assert saved["credits"][0]["label"] == "Artist"
    await a.send_cmd(path, body, 409, method="PUT")
    async with studio[2].begin() as conn:
        await DB(conn).run("UPDATE org.people SET display_name='Renamed' WHERE id=:p", p=p)
    assert (await b.read(path + "?task_id=" + task["id"]))["credits"] == saved["credits"]
    assert not (await b.read(path))["credits"]


async def test_gallery_revision_and_cover(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    hidden, _ = await member(studio, a, "other")
    project = await create(a, await plan(a, "Production", person_ids=[p]))
    path = "projects/" + project["project_id"] + "/gallery"
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=p, project_id=project["project_id"], upload=True
        ),
    )
    worker = create_async_engine(database_url("WORKER"))

    async def upload(space, **changes):
        job = await b.send_cmd(
            "uploads",
            {"purpose": "file", "name": "Poster", "space_id": space, "length": 4, **changes},
            201,
        )
        await part(b, job["id"], 0, b"ABCD")
        await enqueue(b, job["id"])
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
        row = await b.read("uploads/" + job["id"])
        return {"file_id": row["file_id"], "version_id": row["version_id"]}

    try:
        private = await upload((await b.read("bootstrap"))["general_space_id"])
        original = await upload(project["space_id"])
        later = await upload(
            project["space_id"], file_id=original["file_id"], expected_head=original["version_id"]
        )
    finally:
        await worker.dispose()
    fields = {"position": 1, "category": "gallery", "caption": "Poster", "cover": True}
    await a.send_cmd(path, {**private, **fields}, 404)
    await b.send_cmd(path, {**original, **fields}, 403)
    first = await a.send_cmd(path, {**original, **fields}, 201)
    assert first["number"] == 1 and first["version_id"] == original["version_id"]
    await a.send_cmd(path, {**later, **fields}, 409)
    second = await a.send_cmd(
        path, {**later, **fields, "previous_cover": first["id"], "previous_version": "1"}, 201
    )
    listing = await b.read(path)
    assert [r["id"] for r in listing if r["cover"]] == [second["id"]]
    await hidden.read(path, 404)
    edit = path + "/" + first["id"]
    await a.send_cmd(edit, {**fields, "base_version": "1"}, 409, method="PATCH")
    updated = await a.send_cmd(
        edit,
        {**fields, "base_version": "2", "cover": False, "category": "behind_the_scenes"},
        method="PATCH",
    )
    assert (await b.read(path + "?category=behind_the_scenes")) == [updated]
