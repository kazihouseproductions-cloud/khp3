from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan


async def test_watches_and_notifications(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c = await a.send_cmd("conversations/direct", {"recipient_id": p})
    key = c["id"]
    uri = "conversations/" + key
    url = "me/subscriptions?conversation_id=" + key

    async def send(text, **extra):
        return await a.send_cmd(
            uri + "/messages", {"audience": c["audience"], "text": text, **extra}, 201
        )

    async def settings(mode, version, status=200):
        return await b.send_cmd(
            "me/alert-settings",
            {"conversation_id": key, "mode": mode, "base_version": version},
            status,
            method="PUT",
        )

    assert (await b.read(url))["setting"]["mode"] == "all"
    await settings("mute", "1")
    await settings("watched", "1", 409)
    root = await send("New idea", mentions=[p])
    assert not await b.read("notifications")
    assert (await b.read(uri))["unread"] == 1
    await settings("watched", "2")
    sub = "me/subscriptions/" + str(uuid4())
    body = {"conversation_id": key, "thread_id": root["id"]}
    watch = await b.send_cmd(sub, body, method="PUT")
    assert not (await a.read(url))["watches"]
    await a.send_cmd(sub, None, 404, headers={"X-Base-Version": "1"}, method="DELETE")
    assert (await b.read(url))["watches"] == [watch]
    await send("Independent")
    await send("Mention in watched thread", reply_to=root["id"], mentions=[p])
    await send("Another reply", reply_to=root["id"])
    assert len(await b.read("notifications")) == 2
    rule = await b.send_cmd(
        sub, {"conversation_id": key, "phrase": "PAINT", "base_version": "1"}, method="PUT"
    )
    assert rule["version"] == "2"
    await send("Other reply", reply_to=root["id"])
    await send("Paint the door")
    assert len(await b.read("notifications")) == 3
    await b.send_cmd(sub, None, 409, headers={"X-Base-Version": "1"}, method="DELETE")
    await b.send_cmd(sub, None, headers={"X-Base-Version": "2"}, method="DELETE")
    await send("Paint the floor")
    assert len(await b.read("notifications")) == 3
    assert not (await b.read(url))["watches"]
    assert (await b.read(uri))["unread"] == 7
    await settings("mentions", "3")
    await send("Ordinary")
    await send("Please check", mentions=[p])
    assert len(await b.read("notifications")) == 4


async def test_personal_receive_from(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "writer")
    src = await create(a, await plan(a, "Paint", person_ids=[p]))
    dest = await create(a, await plan(a, "Stage", person_ids=[p, q]))

    async def channel(project):
        return (await a.read("conversations?project_id=" + project["project_id"]))[0]

    source, target = await channel(src), await channel(dest)
    path = "me/subscriptions/" + str(uuid4())
    body = {"conversation_id": source["id"], "destination_id": target["id"], "phrase": "approved"}
    await c.send_cmd(path, body, 404, method="PUT")
    await b.send_cmd(path, body, method="PUT")
    for value in ["Waiting", "Final approved"]:
        await a.send_cmd(
            "conversations/" + source["id"] + "/messages",
            {"text": value, "audience": source["audience"]},
            201,
        )
    uri = "me/subscriptions?conversation_id=" + target["id"]
    assert [r["excerpt"] for r in (await b.read(uri))["received"]] == ["Final approved"]
    assert not (await c.read(uri))["received"]
    assert not await b.read("conversations/" + target["id"] + "/messages")
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=p,
            project_id=src["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    assert not (await b.read(uri))["received"]
    assert not (await b.read(uri))["watches"]


async def test_project_route_requires_both_channels(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "writer")

    async def channel(label, people):
        project = await create(a, await plan(a, label, person_ids=people))
        return (await a.read("conversations?project_id=" + project["project_id"]))[0]

    src = await channel("Source", [p])
    dst = await channel("Destination", [p, q])
    url = "me/subscriptions?conversation_id=" + dst["id"]
    uri = "project-routes/" + str(uuid4())
    rule = {"conversation_id": src["id"], "destination_id": dst["id"], "phrase": "scene"}
    await b.send_cmd(uri, rule, 403, method="PUT")
    await a.send_cmd(uri, rule, method="PUT")
    await a.send_cmd("project-routes/" + str(uuid4()), rule, 409, method="PUT")
    await b.send_cmd(
        "me/subscriptions/" + str(uuid4()),
        {"conversation_id": src["id"], "all_messages": True},
        method="PUT",
    )
    await b.send_cmd(
        "me/alert-settings",
        {"conversation_id": src["id"], "mode": "watched", "base_version": "1"},
        method="PUT",
    )
    for text in ("First SCENE", "Other"):
        await a.send_cmd(
            "conversations/" + src["id"] + "/messages",
            {"text": text, "audience": src["audience"]},
            201,
        )
    assert len(await b.read("notifications")) == 2
    assert [r["excerpt"] for r in (await b.read(url))["received"]] == ["First SCENE"]
    assert not (await c.read(url))["received"] and not (await c.read(url))["routes"]
    assert not await b.read("conversations/" + dst["id"] + "/messages")
    await a.send_cmd(uri, None, 409, headers={"X-Base-Version": "2"}, method="DELETE")
    await a.send_cmd(uri, None, headers={"X-Base-Version": "1"}, method="DELETE")
    assert not (await b.read(url))["received"]
