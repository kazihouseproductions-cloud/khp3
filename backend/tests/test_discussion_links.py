from test_access import confirm, review
from test_bindings import upload
from test_groups import grant
from test_task_reviews import actors


async def test_discussion_pins_reply_refresh_and_selective_publication(studio):
    admin, owner, artist, task, person = await actors(studio)
    project = task["project_id"]
    root = "spaces/" + task["space_id"]
    await confirm(
        admin,
        await review(
            admin, kind="entry.grants", person_id=task["owner_id"], project_id=project, upload=True
        ),
    )
    pin = await upload(studio, owner, task["space_id"], "Proof.txt", b"Reel")
    await grant(admin, project, task["owner_id"])
    await grant(admin, project, person)
    group = await owner.send_cmd(
        root + "/document-groups", {"title": "Pages", "kind": "writer", "slots": ["sheets"]}, 201
    )
    [sheet] = group["documents"]
    other = await admin.send_cmd(root + "/tasks", {"title": "Revisions", "owner_id": person}, 201)
    [room] = await owner.read("conversations?type=project")
    audience = room["audience"]
    url = "tasks/" + task["id"]
    messages = "conversations/" + room["id"] + "/messages"
    body = {
        "kind": "task",
        "task_id": task["id"],
        "task_version": "1",
        "audience": audience,
        "text": "",
    }
    await owner.send_cmd("discussions", body, 422)
    refs = {
        "files": [{**pin, "storage_audience": audience}],
        "task_ids": [other["id"]],
        "document_ids": [sheet["id"]],
    }
    await owner.send_cmd("discussions", {**body, **refs, "task_ids": [other["id"]] * 2}, 422)
    record = await owner.send_cmd("discussions", {**body, **refs}, 201)
    thread = "discussions/" + record["discussion_id"]
    [row] = await artist.read(thread)
    assert row["task_ids"] == refs["task_ids"] and row["documents"] == [
        {"kind": "sheet", "id": sheet["id"]}
    ]
    assert row["files"][0]["version_id"] == pin["version_id"] and row["files"][0]["number"] == 1
    initial = await owner.read(url)
    reply = await artist.send_cmd(
        thread + "/comments",
        {"reply_to": record["id"], "text": "Checked", "audience": audience},
        201,
    )
    after = await owner.read(url)
    assert initial["discussion_revision"] != after["discussion_revision"]
    assert (
        initial["version"] == after["version"]
        and initial["discussion_ids"] == after["discussion_ids"]
    )
    assert (await owner.read(thread))[-1]["id"] == reply["id"]
    assert not await artist.read(messages)
    send = {
        "task_version": "1",
        "base_version": "1",
        "audience": audience,
        "conversation_id": room["id"],
    }
    await owner.send_cmd("comments/" + record["id"] + "/deliveries", send)
    [post] = await artist.read(messages)
    assert set(post["task_ids"]) == {task["id"], other["id"]}
    assert (
        post["documents"] == row["documents"]
        and post["files"][0]["version_id"] == pin["version_id"]
    )
    await artist.send_cmd(
        messages,
        {"audience": audience, "text": "", "reply_to": post["id"], "document_ids": [sheet["id"]]},
        201,
    )
    assert (await owner.read(thread))[-1]["documents"] == row["documents"]
    await grant(admin, project, person, level="off", create_module=False)
    assert not (await artist.read(thread))[0]["documents"]
    assert not (await artist.read(messages))[0]["documents"]
    await owner.send_cmd("discussions", {**body, **refs}, 409)
    await owner.send_cmd(
        messages, {"audience": audience, "text": "", "document_ids": [sheet["id"]]}, 409
    )


async def test_anchored_comment_and_message(studio):
    from uuid import uuid4

    from test_groups import settings
    from test_story import artist, checkpoint, room_for

    admin, author, peer, project, doc = await artist(studio)
    [channel] = await author.read("conversations?type=project")
    messages = "conversations/" + channel["id"] + "/messages"
    actor = (await author.read("session"))["person_id"]
    task = await author.send_cmd(
        "spaces/" + project["space_id"] + "/tasks",
        {"owner_id": actor, "title": "Index the panel"},
        201,
    )
    send = await room_for(studio, author, doc)
    shot, panel = str(uuid4()), str(uuid4())
    await send("shot.append", shot, panel=panel, scene="2", description="Index")
    rev = await checkpoint(author, "documents/" + doc["id"], 1)
    pin = {
        "kind": "source",
        "document_id": doc["id"],
        "source_id": panel,
        "revision_id": rev,
        "frame": None,
    }
    audience = channel["audience"]
    body = {
        "text": "Watch this panel",
        "audience": audience,
        "document_ids": [doc["id"]],
        "document_pins": [pin],
    }
    await author.send_cmd(messages, {**body, "document_ids": []}, 422)
    await author.send_cmd(messages, {**body, "document_pins": [pin, pin]}, 422)
    await author.send_cmd(messages, {**body, "document_pins": [{**pin, "frame": 1}]}, 422)
    await author.send_cmd(
        messages, {**body, "document_pins": [{**pin, "source_id": str(uuid4())}]}, 404
    )
    assert not await peer.read(messages)
    comment = await author.send_cmd(
        "discussions",
        {**body, "kind": "task", "task_id": task["id"], "task_version": task["version"]},
        201,
    )
    assert comment["document_pins"] == [pin]
    await author.send_cmd(
        "comments/" + comment["id"] + "/deliveries",
        {
            "task_version": task["version"],
            "base_version": "1",
            "audience": audience,
            "conversation_id": channel["id"],
        },
    )
    [post] = await peer.read(messages)
    assert post["document_pins"] == [pin]
    await peer.send_cmd(messages, {**body, "reply_to": post["id"]}, 201)
    thread = "discussions/" + comment["discussion_id"]
    assert (await author.read(thread))[-1]["document_pins"] == [pin]
    await settings(admin, project["project_id"], target="switch", tool="flow", enabled=False)
    for route in (thread, messages):
        assert all(
            not row["document_pins"] and not row["documents"] for row in await peer.read(route)
        )
