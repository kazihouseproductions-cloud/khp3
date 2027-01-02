from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan


async def test_selected_publication_and_reply(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, _ = await member(studio, a, "other")
    project = await create(a, await plan(a, "Shared", person_ids=[p]))
    task = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "Board", "owner_id": p}, 201
    )
    room = (await b.read("conversations?type=project"))[0]
    audience = room["audience"]
    messages = "conversations/" + room["id"] + "/messages"
    body = {
        "kind": "task",
        "task_id": task["id"],
        "task_version": "1",
        "audience": audience,
        "text": "Item only",
    }
    await b.send_cmd("discussions", {**body, "audience": [p]}, 409)
    local = await b.send_cmd("discussions", body, 201)
    path = "discussions/" + local["discussion_id"]
    assert not await b.read(messages) and not await a.read("notifications")
    await c.read(path, 404)
    assert (await b.read("tasks/" + task["id"]))["discussion_ids"] == [local["discussion_id"]]
    selected = await b.send_cmd(
        path + "/comments",
        {"audience": audience, "reply_to": local["id"], "text": "Share only this"},
        201,
    )
    publish = "comments/" + selected["id"] + "/deliveries"
    data = {
        "base_version": "1",
        "conversation_id": room["id"],
        "audience": audience,
        "task_version": "1",
    }
    await a.send_cmd(publish, data, 403)
    await b.send_cmd(publish, {**data, "audience": [p]}, 409)
    rid = str(uuid4())
    delivered = await b.send_cmd(publish, data, rid=rid)
    assert delivered == await b.send_cmd(publish, data, rid=rid)
    await b.send_cmd(publish, data, 409)
    posted = await a.read(messages)
    assert len(posted) == 1 and posted[0]["text"] == "Share only this"
    assert posted[0]["task_ids"] == [task["id"]] and not posted[0]["reply_to"]
    reply = await a.send_cmd(
        messages,
        {"text": "Reply in channel", "reply_to": delivered["message_id"], "audience": audience},
        201,
    )
    thread = await b.read(path)
    assert (
        len(thread) == 3
        and thread[-1]["reply_to"] == selected["id"]
        and thread[-1]["message_id"] == reply["id"]
    )
    another = await b.send_cmd(
        path + "/comments",
        {"audience": audience, "text": "Nested", "reply_to": thread[-1]["id"]},
        201,
    )
    await b.send_cmd("comments/" + another["id"] + "/deliveries", data)
    nested = await a.read(messages)
    assert (
        len(nested) == 3
        and nested[-1]["thread_id"] == posted[0]["id"]
        and nested[-1]["reply_to"] == reply["id"]
    )
    mark = "comments/" + local["id"] + "/resolution"
    result = await a.send_cmd(mark, {"base_version": "1", "resolved": True})
    assert result["resolved_by"]
    await b.send_cmd(mark, {"base_version": "1", "resolved": False}, 409)
    await a.send_cmd(
        "messages/" + reply["id"] + "/retract", {"base_version": "1", "reason": "Mistake"}
    )
    assert (await b.read(path))[2]["text"] is None
    # Project access cannot be removed from the current owner of an open assignment.
    await a.send_cmd(
        "tasks/" + task["id"] + "/assignment",
        {"base_version": task["version"], "owner_id": (await a.read("bootstrap"))["viewer"]["id"]},
        method="PUT",
    )
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=p,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    await b.read(path, 404)
    await b.read("receipts/" + rid, 404)
    await a.send_cmd(path + "/comments", {"text": "Changed", "audience": audience}, 409)


async def test_task_changed_before_publication(studio):
    a = await admin_login(studio)
    p = (await a.read("bootstrap"))["viewer"]["id"]
    project = await create(a, await plan(a, "Project"))
    task = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "Before", "owner_id": p}, 201
    )
    room = (await a.read("conversations?type=project"))[0]
    post = await a.send_cmd(
        "discussions",
        {
            "kind": "task",
            "task_id": task["id"],
            "task_version": "1",
            "audience": [p],
            "text": "Old discussion",
        },
        201,
    )
    await a.send_cmd(
        "tasks/" + task["id"], {"base_version": "1", "changes": {"title": "After"}}, method="PATCH"
    )
    for version in ("1", "2"):
        await a.send_cmd(
            "comments/" + post["id"] + "/deliveries",
            {
                "base_version": "1",
                "conversation_id": room["id"],
                "task_version": version,
                "audience": [p],
            },
            409,
        )
    assert not await a.read("conversations/" + room["id"] + "/messages")
