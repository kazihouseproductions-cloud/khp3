from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_media import enqueue, part
from test_projects import create, plan

from khp.config import database_url
from khp.worker import process_one


async def test_private_saved_items_and_conversion(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "writer")
    c, q = await member(studio, a, "reader")
    channel = await b.send_cmd("conversations/direct", {"recipient_id": q})
    path = "conversations/" + channel["id"] + "/messages"
    body = {"text": "Private direction", "audience": channel["audience"], "mentions": [q]}
    await b.send_cmd(path, {**body, "mentions": [(await a.read("bootstrap"))["viewer"]["id"]]}, 422)
    post = await b.send_cmd(path, body, 201)
    assert post["mentions"] == [q]
    action = "messages/" + post["id"]
    saved = "me/saved-items/message/" + post["id"]
    await a.send_cmd(saved, {"saved": True}, 404, method="PUT")
    await b.send_cmd(saved, {"saved": True}, method="PUT")
    assert (await b.read("me/saved-items"))[0]["title"] == "Private direction"
    assert not await c.read("me/saved-items")
    assert (await b.read(path))[0]["saved"] and not (await c.read(path))[0]["saved"]
    await c.send_cmd("me/saved-items/conversation/" + channel["id"], {"saved": True}, method="PUT")
    assert len(await c.read("conversations?favorites=true")) == 1
    assert not await b.read("conversations?favorites=true")
    for original in ("seen", "done"):
        await b.send_cmd(action + "/reaction", {"choice": original}, method="PUT")
        assert (await b.read(path))[0]["reaction"] == original
    for person, choice in [(b, "love"), (c, "thanks"), (b, "thanks")]:
        await person.send_cmd(action + "/reaction", {"choice": choice}, method="PUT")
    assert (await b.read(path))[0]["reactions"] == {"thanks": 2}
    await c.send_cmd(action + "/reaction", {"choice": None}, method="PUT")
    assert (await c.read(path))[0]["reactions"] == {"thanks": 1}
    private = (await b.read("bootstrap"))["general_space_id"]
    conversion = {
        "task": {"title": "Draft", "owner_id": p},
        "base_version": "1",
        "space_id": private,
        "audience": [p],
    }
    await b.send_cmd(action + "/tasks", {**conversion, "base_version": "2"}, 409)
    await b.send_cmd(action + "/tasks", {**conversion, "audience": [p, q]}, 409)
    rid = str(uuid4())
    result = await b.send_cmd(action + "/tasks", conversion, 201, rid)
    assert result == await b.send_cmd(action + "/tasks", conversion, 201, rid)
    assert result["source_conversation_id"] == channel["id"]
    assert not (await c.read(path))[0]["task_ids"]
    assert (await b.read(path))[0]["task_ids"] == [result["id"]]
    await b.send_cmd(action + "/tasks", conversion, 409)
    assert len(await b.read("tasks")) == 1
    await b.send_cmd(action + "/retract", {"base_version": "1", "reason": "Remove original"})
    assert not await b.read("me/saved-items")
    assert not (await b.read("tasks/" + result["id"]))["source_message_id"]
    assert not (await c.read(path))[0]["reactions"]


async def test_attachment_revocation(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "writer")
    channel = await b.send_cmd("conversations/direct", {"recipient_id": q})
    root = "conversations/" + channel["id"]
    project = await create(a, await plan(a, "Project", person_ids=[p, q]))
    pid = project["project_id"]
    await confirm(a, await review(a, kind="entry.grants", person_id=p, project_id=pid, upload=True))
    ticket = await b.send_cmd(
        "uploads",
        {"space_id": project["space_id"], "purpose": "file", "name": "Photo.png", "length": 4},
        201,
    )
    await part(b, ticket["id"], 0, b"test")
    await enqueue(b, ticket["id"])
    worker = create_async_engine(database_url("WORKER"))
    try:
        assert await process_one(worker, studio[0].state.settings, lambda _: None)
    finally:
        await worker.dispose()
    file = await b.read("uploads/" + ticket["id"])
    attach = {
        "file_id": file["file_id"],
        "version_id": file["version_id"],
        "storage_audience": channel["audience"],
    }
    post = {"audience": channel["audience"], "text": "See attachment", "files": [attach]}
    await b.send_cmd(root + "/messages", post, 409)
    assert not await c.read(root + "/messages")
    attach["storage_audience"] = [m["id"] for m in await b.read("projects/" + pid + "/people")]
    await b.send_cmd(root + "/messages", post, 201)
    assert (await c.read(root + "/files?type=image"))[0]["version_id"] == file["version_id"]
    assert not await c.read(root + "/files?type=video")
    await confirm(
        a,
        await review(
            a, kind="project.rules", person_id=q, project_id=pid, scope="node", effect="exclude"
        ),
    )
    assert not await c.read(root + "/files")
    visible = (await c.read(root + "/messages"))[0]
    assert visible["text"] == "See attachment" and not visible["files"]
    assert len((await b.read(root + "/messages"))[0]["files"]) == 1
    await b.send_cmd(root + "/messages", post, 409)
