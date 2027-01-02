from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_bindings import upload
from test_image_sequences import picture
from test_projects import create, plan


async def test_picture_batch(studio):
    a = await admin_login(studio)
    b, person = await member(studio, a, "artist")
    other, _ = await member(studio, a, "visitor")
    film = await create(a, await plan(a, "Picture", person_ids=[person]))
    pid = film["project_id"]
    project = "projects/" + pid
    listing = project + "/picture-breakdowns"
    tasks = "spaces/" + film["space_id"] + "/tasks"
    single = await a.send_cmd(tasks, {"title": "Existing", "owner_id": person}, 201)
    assignment = {"owner_id": person, "phase_id": single["phase_id"], "due_date": "2030-01-01"}
    await confirm(
        a, await review(a, kind="entry.grants", project_id=pid, person_id=person, upload=True)
    )
    pin = await upload(studio, b, film["space_id"], "Image.png", picture())
    path = "files/" + pin["file_id"] + "/versions/" + pin["version_id"] + "/breakdown"
    assert await a.read(listing) == []
    assert await a.read(project + "/picture-sources") == []
    await other.read(listing, 404)

    def area(title, **kwargs):
        return dict(x=0.1, y=0.2, w=0.5, h=0.6, id=str(uuid4()), title=title, **kwargs)

    group = area("Lantern", group=True, points=[[0.1, 0.2], [0.4, 0.2], [0.3, 0.5]], cost=15.75)
    new = area("Water", create=assignment, note="Pencil lines", hours=2.5, cost=100)
    link = area("Rocks", task=single["id"])
    second = area("Wick", group=True, cost=0)
    cmd = {
        "revision": 0,
        "items": [new, link, group, second],
        "group": {**assignment, "title": "Light"},
    }
    await b.send_cmd(path, cmd, 403, method="PUT")
    for modification in (
        {"points": [[0.1, 0.2]] * 3},
        {"points": [[0.9, 0.2], [0.3, 0.3], [0.3, 0.4]]},
        {"x": 0.8},
        {"w": 0},
        {"task": single["id"]},
        {"cost": -1},
        {"cost": 0.001},
    ):
        await a.send_cmd(
            path, {"revision": 0, "items": [{**new, **modification}]}, 422, method="PUT"
        )
    await a.send_cmd(
        path, {**cmd, "source": {"board": str(uuid4()), "image": str(uuid4())}}, 409, method="PUT"
    )
    await a.send_cmd(path, {**cmd, "items": [new, new]}, 422, method="PUT")
    await a.send_cmd(
        path, {**cmd, "items": [*cmd["items"], area("Error", task=str(uuid4()))]}, 404, method="PUT"
    )
    assert len(await a.read("tasks?project_id=" + pid)) == 1
    assert await a.read(listing) == []
    rid = str(uuid4())
    saved = await a.send_cmd(path, cmd, rid=rid, method="PUT")
    assert saved == await a.send_cmd(path, cmd, rid=rid, method="PUT")
    assert saved == await a.read("receipts/" + rid)
    await a.send_cmd(path, cmd, 409, method="PUT")
    (owner,) = await a.read(listing)
    (peer,) = await b.read(listing)
    assert owner["revision"] == 1 and owner["number"] == 1 and owner["id"] == pin["version_id"]
    assert peer.get("ledger_version") is None and all(i.get("cost") is None for i in peer["items"])
    assert "pin" not in str(peer)
    assert [i.get("cost") for i in owner["items"]] == [100, None, 15.75, 0]
    assert (await a.read(project + "/cost-summary"))["forecast"] == "115.75"
    water, rocks, lantern, wick = owner["items"]
    assert lantern["task"] == wick["task"] and rocks["task"] == single["id"]
    assert lantern["points"] == group["points"]
    assert len(await a.read("tasks?project_id=" + pid)) == 3
    assert (await b.read("tasks/" + water["task"]))["brief"] == "Pencil lines"
    grouped = await b.read("tasks/" + lantern["task"])
    assert [item["label"] for item in grouped["checklist"]] == ["Lantern", "Wick"]
    assert (await b.read("tasks/" + single["id"] + "/history"))[0]["accepted"]["change"] == "Linked"
    assert "cost" not in str(await b.read("tasks/" + water["task"] + "/history"))
    move = {"revision": 1, "items": [{**water, "title": "Ripples", "x": 0.2, "cost": 200}, wick]}
    await a.send_cmd(path, move, 409, method="PUT")
    assert (await a.read("tasks/" + single["id"]))["version"] == "2"
    await a.send_cmd(path, {**move, "ledger_version": owner["ledger_version"]}, method="PUT")
    assert (await a.read(project + "/cost-summary"))["forecast"] == "200.00"
    assert (await b.read("tasks/" + single["id"] + "/history"))[0]["accepted"][
        "change"
    ] == "Unlinked"
    (current,) = await a.read(listing)
    await a.send_cmd(
        path,
        {"revision": 2, "items": [], "ledger_version": owner["ledger_version"]},
        409,
        method="PUT",
    )
    await a.send_cmd(
        path,
        {"revision": 2, "items": [], "ledger_version": current["ledger_version"]},
        method="PUT",
    )
    assert (await a.read(project + "/cost-summary"))["forecast"] == "0.00"
    assert (await b.read(listing))[0]["items"] == []
    assert len(await a.read("tasks?project_id=" + pid)) == 3


async def test_picture_source_permissions(studio):
    from test_groups import settings
    from test_mood import BOX, allow, setup_mood
    from test_story import room_for

    a, b, c, item, doc = await setup_mood(studio)
    await allow(a, b, item)
    pid = item["project_id"]
    pin = await upload(studio, b, item["space_id"], "ref.png", picture())
    path = f"files/{pin['file_id']}/versions/{pin['version_id']}/breakdown"
    image = str(uuid4())
    send = await room_for(studio, b, doc)
    await send("mood.image", image, rectangle=BOX, image=pin)
    root = f"projects/{pid}/picture-sources"
    [source] = await c.read(root)
    assert source["source_id"] == image and source["file_id"] == pin["file_id"]
    entry = {"board": doc["id"], "image": image}
    payload = {"revision": 0, "source": entry, "items": []}
    await a.send_cmd(path, payload, method="PUT")
    await settings(
        a,
        pid,
        target="participant",
        person_id=(await c.read("session"))["person_id"],
        grants=[{"tab": "writer/mood", "level": "off"}],
    )
    await c.read("documents/" + doc["id"], 404)
    assert not await c.read(root)
    await send("mood.remove", image, revision=1)
    await a.send_cmd(path, {**payload, "revision": 1}, 409, method="PUT")
    assert not await a.read(root)


async def test_mixed_production_work(studio):
    from test_groups import settings
    from test_story import artist, checkpoint, room_for

    a, b, _, project, doc = await artist(studio)
    pid = project["project_id"]
    member_id = (await b.read("session"))["person_id"]
    await confirm(
        a, await review(a, kind="entry.grants", project_id=pid, person_id=member_id, upload=True)
    )
    await settings(
        a,
        pid,
        target="participant",
        person_id=(await a.read("session"))["person_id"],
        grants=[{"tab": "flow/story", "level": "edit", "create_module": True}],
    )
    source = str(uuid4())
    send = await room_for(studio, b, doc)
    await send("shot.append", source, panel=str(uuid4()), description="Arrival", scene="1")
    head = await checkpoint(b, "documents/" + doc["id"], 1)
    pin = await upload(studio, b, project["space_id"], "arrival.png", picture())
    path = f"files/{pin['file_id']}/versions/{pin['version_id']}/breakdown"
    listing = f"projects/{pid}/picture-breakdowns"
    task = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks",
        {"title": "Keep assignment", "owner_id": member_id},
        201,
    )
    one = {
        "id": str(uuid4()),
        "title": "Light",
        "note": "Hold for a beat",
        "x": 0,
        "y": 0,
        "w": 0.8,
        "h": 0.9,
        "cost": 93,
    }
    two = {**one, "id": str(uuid4()), "title": "Camera", "cost": 7}
    await a.send_cmd(path, {"revision": 0, "items": [one, two]}, method="PUT")
    policy = (await a.read("bootstrap"))["policy_version"]
    make = {
        "intent": "create",
        "relation": "primary",
        "owner_id": member_id,
        "title": "Light after sunset",
        "phase_id": task["phase_id"],
        "start_date": "2030-03-01",
        "due_date": "2030-03-04",
    }
    link = {
        "intent": "link",
        "relation": "related",
        "task_id": task["id"],
        "task_version": task["version"],
    }
    shot = {
        "base_version": doc["version"],
        "document_id": doc["id"],
        "revision_id": head,
        "source_id": source,
        "change": {**make, "title": "Opening shot"},
    }
    light = {**pin, "area_id": one["id"], "base_version": "1", "change": make}
    camera = {**pin, "area_id": two["id"], "base_version": "1", "change": link}
    batch = {"base_version": policy, "items": [shot, light, camera]}
    url = "production/work-reviews"
    await b.send_cmd(url, {"base_version": policy, "items": [light]}, 403)
    await a.send_cmd(url, {"base_version": policy, "items": [light, light]}, 422)
    pending = await a.send_cmd(url, batch)
    assert all("93" not in e for e in pending["effects"])
    assert "Opening shot" in str(pending["effects"]) and "Light after sunset" in str(
        pending["effects"]
    )
    (first,) = await a.read(listing)
    await a.send_cmd(
        path,
        {
            "revision": 1,
            "items": [one, {**two, "title": "Changed"}],
            "ledger_version": first["ledger_version"],
        },
        method="PUT",
    )

    def confirm_url(row):
        return url + "/" + row["review_id"] + "/confirm"

    await a.send_cmd(confirm_url(pending), {"base_version": policy}, 409)
    assert not await b.read("documents/" + doc["id"] + "/work-links")
    assert len(await b.read("tasks?project_id=" + pid)) == 1
    (renamed,) = await a.read(listing)
    assert int(renamed["ledger_version"]) == int(first["ledger_version"]) + 1
    light["base_version"] = camera["base_version"] = "2"
    pending = await a.send_cmd(url, batch)
    rid = str(uuid4())
    approval = {"base_version": policy}
    receipt = await a.send_cmd(confirm_url(pending), approval, rid=rid)
    assert receipt == await a.send_cmd(confirm_url(pending), approval, rid=rid)
    (final,) = await a.read(listing)
    assert final["revision"] == 3 and final["ledger_version"] == renamed["ledger_version"]
    assert [i["cost"] for i in final["items"]] == [93, 7]
    assert final["items"][1]["task"] == task["id"]
    created = await b.read("tasks/" + final["items"][0]["task"])
    assert created["start_date"] == "2030-03-01" and created["brief"] == "Hold for a beat"
    assert len(await b.read("documents/" + doc["id"] + "/work-links")) == 1
    assert len(await b.read("tasks?project_id=" + pid)) == 3
    assert (await a.read("projects/" + pid + "/cost-summary"))["forecast"] == "100.00"
