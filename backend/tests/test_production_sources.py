from uuid import uuid4

from test_groups import settings
from test_story import artist, checkpoint, room_for


async def test_batch_production_sources_and_revalidation(studio):
    admin, owner, artist2, project, doc = await artist(studio)
    person = (await owner.read("session"))["person_id"]
    path = "documents/" + doc["id"]
    send = await room_for(studio, owner, doc)
    shot, panel, second, other = [str(uuid4()) for _ in range(4)]
    await send("shot.append", shot, panel=panel, scene="1", description="Arrival")
    await send("shot.append", second, panel=other, scene="2", description="Exit")
    head = await checkpoint(owner, path, 2)
    target = "spaces/" + project["space_id"] + "/tasks"
    linked = await admin.send_cmd(target, {"owner_id": person, "title": "Existing setup"}, 201)
    make = {
        "intent": "create",
        "relation": "primary",
        "owner_id": person,
        "title": "Acting pass",
        "phase_id": linked["phase_id"],
    }
    use = {"intent": "link", "relation": "related", "task_id": linked["id"], "task_version": "1"}

    def item(key, change):
        return {
            "document_id": doc["id"],
            "base_version": doc["version"],
            "revision_id": head,
            "source_id": key,
            "change": change,
        }

    policy = (await owner.read("bootstrap"))["policy_version"]

    def batch(*rows):
        return {"base_version": policy, "items": list(rows)}

    url = "production/work-reviews"

    def confirm(review):
        return url + "/" + review["review_id"] + "/confirm"

    await owner.send_cmd(url, batch(item(shot, make), item(shot, make)), 422)
    await owner.send_cmd(url, batch(item(shot, {**make, "start_date": "2029-03-05"})), 403)
    plan = batch(item(shot, make), item(other, use))
    preview = await owner.send_cmd(url, plan)
    data = {"base_version": policy}
    await artist2.send_cmd(confirm(preview), data, 404)
    await owner.send_cmd("work-reviews/" + preview["review_id"] + "/confirm", data, 409)
    assert not await owner.read(path + "/work-links")
    # A stale last row cannot leave a newly created first task behind.
    updated = await admin.send_cmd(
        "tasks/" + linked["id"],
        {"base_version": "1", "changes": {"title": "New setup"}},
        method="PATCH",
    )
    await owner.send_cmd(confirm(preview), data, 409)
    assert not await owner.read(path + "/work-links")
    assert len(await owner.read("tasks?project_id=" + project["project_id"])) == 1
    use["task_version"] = updated["version"]
    preview = await owner.send_cmd(url, plan)
    assert "New setup" in str(preview["effects"]) and "Acting pass" in str(preview["effects"])
    rid = str(uuid4())
    result = await owner.send_cmd(confirm(preview), data, rid=rid)
    assert result == await owner.send_cmd(confirm(preview), data, rid=rid)
    await owner.send_cmd(confirm(preview), data, 409)
    links = await artist2.read(path + "/work-links")
    assert len(links) == 2
    assert {r["title"] for r in links} == {"New setup", "Acting pass"}
    await owner.send_cmd(url, plan, 409)
    user = (await admin.read("session"))["person_id"]
    await settings(
        admin,
        project["project_id"],
        target="participant",
        person_id=user,
        grants=[{"tab": "flow/story", "level": "edit", "create_module": True}],
    )
    policy = (await admin.read("bootstrap"))["policy_version"]
    scheduled = {
        **make,
        "start_date": "2029-03-05",
        "due_date": "2029-03-08",
        "title": "Track camera",
    }
    scheduled_plan = await admin.send_cmd(url, batch(item(second, scheduled)))
    await admin.send_cmd(confirm(scheduled_plan), {"base_version": policy})
    jobs = await owner.read("tasks?project_id=" + project["project_id"])
    [new] = [t for t in jobs if t["title"] == "Track camera"]
    assert new["start_date"] == "2029-03-05" and new["due_date"] == "2029-03-08"
    assert new["phase_id"] == linked["phase_id"] and new["owner_id"] == person
    assert new["creative_sources"][0]["source_id"] == second
    assert new["creative_sources"][0]["revision_id"] == head
    assert new["creative_sources"][0]["available"]
    ref = (await owner.read("tasks/" + linked["id"]))["creative_sources"][0]
    assert ref["parent_id"] == second and ref["source_id"] == other
    viewer = (await artist2.read("session"))["person_id"]
    await settings(
        admin,
        project["project_id"],
        target="participant",
        person_id=viewer,
        grants=[{"tab": "flow/story", "level": "off"}],
    )
    assert not (await artist2.read("tasks/" + linked["id"]))["creative_sources"]
    prefs = await owner.read("me/preferences?surface=home")
    change = {
        "base_version": prefs["version"],
        "surface": "home",
        "settings": {**prefs["settings"], "shotColumns": ["Item", "Due", "Assigned"]},
    }
    await owner.send_cmd("me/preferences", change, method="PATCH")
    assert (await owner.read("me/preferences?surface=home"))["settings"]["shotColumns"] == [
        "Item",
        "Due",
        "Assigned",
    ]
    assert not (await admin.read("me/preferences?surface=home"))["settings"].get("shotColumns")
    change["settings"]["shotColumns"] = ["Item", "Item"]
    await owner.send_cmd("me/preferences", change, 422, method="PATCH")


async def test_project_scene_headings_preserve_id_and_private_prose(studio):
    from test_native_editors import channel

    admin, owner, peer, project, _ = await artist(studio)
    p = (await owner.read("session"))["person_id"]
    q = (await peer.read("session"))["person_id"]
    for person in (p, q):
        await settings(
            admin,
            project["project_id"],
            target="participant",
            person_id=person,
            grants=[{"tab": "writer/write", "level": "edit", "create_module": True}],
        )
    group = await owner.send_cmd(
        "spaces/" + project["space_id"] + "/document-groups",
        {"kind": "writer", "slots": ["write"], "title": "River arrival"},
        201,
    )
    [doc] = group["documents"]
    path = "documents/" + doc["id"]
    snap = path + "/checkpoints/" + doc["checkpoint_id"]
    [heading] = (await owner.read(snap))["content"]["entries"]
    shot = heading["id"]
    edit = await channel(studio, owner, doc)
    other = str(uuid4())
    rows = [
        {**heading, "text": "EXT. RIVER - DAY", "info": {"synopses": "Only in the writing room"}},
        {"kind": "block", "id": other, "type": "Dialogue", "text": "A private line"},
    ]
    change = {
        "operation": "writer.splice",
        "after": None,
        "before": None,
        "remove": [shot],
        "entries": rows,
    }
    await edit(0, change)
    head = await checkpoint(owner, path, 1)
    [scene] = await peer.read(path + "/sources?kind=scene&revision_id=" + head)
    assert scene["id"] == shot and scene["label"] == "EXT. RIVER - DAY"
    assert scene["first_frame"] == scene["end_frame"] == 0
    proposal = {
        "document_id": doc["id"],
        "base_version": "1",
        "revision_id": head,
        "source_id": shot,
        "change": {"intent": "create", "relation": "primary", "owner_id": p},
    }
    view = await owner.send_cmd(path + "/work-reviews", proposal)
    result = await owner.send_cmd(
        "work-reviews/" + view["review_id"] + "/confirm", {"base_version": view["base_version"]}
    )
    task = "tasks/" + result["task_id"]
    current = await peer.read(task)
    assert current["footage"] is None and current["brief"] == scene["label"]
    assert current["creative_sources"][0]["kind"] == "scene"
    # The original inspector accepts one task per line, including on a
    # scene with a primary. A reviewed group and its children commit together.
    url = "production/work-reviews"
    version = (await owner.read("bootstrap"))["policy_version"]
    series = {
        "base_version": version,
        "scene_plan": {"parent_title": "River lighting"},
        "items": [
            {
                **proposal,
                "estimated_hours": 1.25,
                "department": "Lighting",
                "change": {**proposal["change"], "title": name, "relation": "related"},
            }
            for name in ["Key light", "Backlight"]
        ],
    }
    await owner.send_cmd(url, {**series, "scene_plan": None}, 422)
    await owner.send_cmd(url, {**series, "items": [series["items"][0], proposal]}, 422)
    planned = await owner.send_cmd(url, series)
    assert not any("private line" in s for s in planned["effects"])
    assert len(await owner.read(path + "/work-links")) == 1
    target = url + "/" + planned["review_id"] + "/confirm"
    rid = str(uuid4())
    command = {"base_version": version}
    committed = await owner.send_cmd(target, command, rid=rid)
    assert committed == await owner.send_cmd(target, command, rid=rid)
    links = await owner.read(path + "/work-links")
    children = [
        await owner.read("tasks/" + row["task_id"]) for row in links if row["relation"] == "related"
    ]
    assert len(children) == 2
    assert all(
        child["estimated_hours"] == 1.25 and child["type"] == "Lighting" for child in children
    )
    assert children[0]["parent_id"] == children[1]["parent_id"]
    group_task = await owner.read("tasks/" + children[0]["parent_id"])
    assert group_task["title"] == "River lighting"
    rows[0]["type"] = "Action"
    await edit(1, {**change, "remove": [shot, other]})
    last = await checkpoint(owner, path, 2)
    assert not await owner.read(path + "/sources?revision_id=" + last)
    assert (await owner.read(path + "/sources?revision_id=" + head))[0]["id"] == shot
    assert not (await peer.read(task))["creative_sources"][0]["available"]


async def test_mood_card_sources_preserve_id_and_exclude_conversation(studio):
    from test_mood import BOX, setup_mood
    from test_native_editors import channel

    _, owner, peer, _, board = await setup_mood(studio)
    user = (await owner.read("bootstrap"))["viewer"]
    send = await channel(studio, owner, board)
    path = "documents/" + board["id"]
    card = str(uuid4())
    await send(
        0, {"operation": "mood.text", "id": card, "text": "Late afternoon", "rectangle": BOX}
    )
    thread = {
        "id": str(uuid4()),
        "author": user["display_name"],
        "authorId": user["id"],
        "body": "Private lighting discussion",
        "resolved": False,
        "createdAt": "2027-01-02T02:00:00Z",
    }
    await send(
        1,
        {
            "operation": "mood.layout",
            "id": board["id"],
            "layout": {"cards": {card: {"discussion": [thread]}}, "links": []},
        },
    )
    head = await checkpoint(owner, path, 2)
    [pin] = await peer.read(path + "/sources?revision_id=" + head)
    assert pin["id"] == card and pin["kind"] == "card" and pin["label"] == "Late afternoon"
    proposal = {
        "document_id": board["id"],
        "base_version": board["version"],
        "source_id": card,
        "revision_id": head,
        "estimated_hours": 1.5,
        "change": {"intent": "create", "relation": "primary", "owner_id": user["id"]},
    }
    plan = {
        "items": [proposal],
        "base_version": (await owner.read("bootstrap"))["policy_version"],
        "scene_plan": {},
    }
    preview = await owner.send_cmd("production/work-reviews", plan)
    assert "Private lighting" not in str(preview)
    await owner.send_cmd(
        "production/work-reviews/" + preview["review_id"] + "/confirm",
        {"base_version": plan["base_version"]},
    )
    [link] = await owner.read(path + "/work-links")
    task = await peer.read("tasks/" + link["task_id"])
    assert (
        task["brief"] == "Late afternoon"
        and task["estimated_hours"] == 1.5
        and task["footage"] is None
    )
    assert task["creative_sources"][0]["document_kind"] == "mood"


async def test_breakdown_item_source_and_translation(studio):
    from test_native_editors import channel

    admin, owner, peer, project, _ = await artist(studio)
    p = (await owner.read("session"))["person_id"]
    q = (await peer.read("session"))["person_id"]
    for person in (p, q):
        await settings(
            admin,
            project["project_id"],
            target="participant",
            person_id=person,
            grants=[{"tab": "writer/write", "level": "edit", "create_module": True}],
        )
    group = await owner.send_cmd(
        "spaces/" + project["space_id"] + "/document-groups",
        {"kind": "writer", "slots": ["write"], "title": "River arrival"},
        201,
    )
    [doc] = group["documents"]
    path = "documents/" + doc["id"]
    snap = path + "/checkpoints/" + doc["checkpoint_id"]
    [heading] = (await owner.read(snap))["content"]["entries"]
    shot = heading["id"]
    edit = await channel(studio, owner, doc)
    asset = str(uuid4())
    prop_key = '["Props","lantern"]'
    await edit(
        0,
        {
            "operation": "writer.splice",
            "after": None,
            "before": None,
            "remove": [shot],
            "entries": [{**heading, "text": "INT. HALL", "info": {"translations": {"bn": "ঘর"}}}],
        },
    )
    await edit(
        1,
        {
            "operation": "writer.material",
            "key": "catalog/sheetCells",
            "material": {
                "kind": "catalog",
                "name": "sheetCells",
                "values": {prop_key: "Private production notes"},
            },
        },
    )
    await edit(
        2,
        {
            "operation": "writer.material",
            "key": "catalog/languageVersions",
            "material": {"kind": "catalog", "name": "languageVersions", "values": {"bn": "all"}},
        },
    )
    await edit(
        3,
        {
            "operation": "writer.material",
            "key": asset,
            "material": {
                "kind": "item",
                "key": prop_key,
                "label": "Lantern",
                "department": "Props",
            },
        },
    )
    head = await checkpoint(owner, path, 4)
    [pin] = await peer.read(path + "/sources?kind=asset&revision_id=" + head)
    assert pin["id"] == asset and pin["label"] == "Lantern"
    data = (await peer.read(path + "/content"))["content"]
    assert data["entries"][0]["info"]["translations"] == {"bn": "ঘর"}
    assert data["materials"]["catalog/sheetCells"]["values"][prop_key] == "Private production notes"
    proposal = {
        "document_id": doc["id"],
        "base_version": "1",
        "revision_id": head,
        "source_id": asset,
        "change": {"intent": "create", "relation": "primary", "owner_id": p},
    }
    view = await owner.send_cmd(path + "/work-reviews", proposal)
    result = await owner.send_cmd(
        "work-reviews/" + view["review_id"] + "/confirm", {"base_version": view["base_version"]}
    )
    task = "tasks/" + result["task_id"]
    current = await peer.read(task)
    assert current["brief"] == "Lantern"
    assert current["footage"] is None
    assert current["creative_sources"][0]["source_id"] == asset

    second = str(uuid4())
    await edit(
        4,
        {
            "operation": "writer.material",
            "key": second,
            "material": {
                "kind": "item",
                "key": '["Props","mirror"]',
                "label": "Mirror",
                "department": "Props",
            },
        },
    )
    head = await checkpoint(owner, path, 5)
    policy = (await owner.read("bootstrap"))["policy_version"]

    def child(source, relation):
        return {
            **proposal,
            "revision_id": head,
            "source_id": source,
            "estimated_hours": 2.5,
            "department": "Lighting",
            "change": {"intent": "create", "relation": relation, "owner_id": p},
        }

    batch = {
        "base_version": policy,
        "items": [child(asset, "related"), child(second, "primary")],
        "scene_plan": {
            "picture": True,
            "parent_title": "River set",
            "parent_owner_id": p,
            "parent_department": "Sets",
        },
    }
    url = "production/work-reviews"

    async def confirm_picture():
        review = await owner.send_cmd(url, batch)
        root = url + "/" + review["review_id"]
        result = await owner.send_cmd(root + "/confirm", {"base_version": policy})
        return root + "/undo", {"base_version": policy, "confirmation_id": result["request_id"]}

    undo, receipt = await confirm_picture()
    listing = "tasks?project_id=" + project["project_id"]
    items = await owner.read(listing)
    assert len(items) == 4
    parent = next(row for row in items if row["title"] == "River set")
    children = [row for row in items if row["parent_id"] == parent["id"]]
    assert len(children) == 2 and parent["type"] == "Sets"
    assert all(row["type"] == "Lighting" and row["estimated_hours"] == 2.5 for row in children)
    await peer.send_cmd(undo, receipt, 404)
    await owner.send_cmd(undo, {**receipt, "confirmation_id": str(uuid4())}, 404)
    rid = str(uuid4())
    undone = await owner.send_cmd(undo, receipt, rid=rid)
    assert await owner.send_cmd(undo, receipt, rid=rid) == undone
    assert [r["id"] for r in await owner.read(listing)] == [current["id"]]
    assert len(await peer.read(path + "/work-links")) == 1
    undo, receipt = await confirm_picture()
    live = next(row for row in await owner.read(listing) if row["title"] == "Mirror")
    await admin.send_cmd(
        "tasks/" + live["id"],
        {"base_version": live["version"], "changes": {"title": "Keep this mirror"}},
        method="PATCH",
    )
    await owner.send_cmd(undo, receipt, 409)
    assert len(await owner.read(listing)) == 4 and len(await peer.read(path + "/work-links")) == 3


async def test_location_maps_and_artwork_reuse_current_project_upload_permissions(studio):
    import pytest
    from pydantic import ValidationError
    from test_bindings import upload
    from test_image_sequences import picture
    from test_mood import allow
    from test_native_editors import channel

    from khp.core import Problem

    admin, owner, peer, project, _ = await artist(studio)
    for user in (owner, peer):
        await settings(
            admin,
            project["project_id"],
            target="participant",
            person_id=(await user.read("session"))["person_id"],
            grants=[
                {
                    "tab": "writer/write",
                    "level": "edit",
                    "create_module": True,
                    "upload": user is owner,
                }
            ],
        )
    await allow(admin, owner, project)
    group = await owner.send_cmd(
        "spaces/" + project["space_id"] + "/document-groups",
        {"kind": "writer", "slots": ["write"], "title": "On location"},
        201,
    )
    [doc] = group["documents"]
    image = await upload(studio, owner, project["space_id"], "loc.png", picture())
    private = await upload(
        studio, owner, (await owner.read("bootstrap"))["general_space_id"], "private.png", picture()
    )
    write = await channel(studio, owner, doc)
    other = await channel(studio, peer, doc)

    def table(name, values):
        return {
            "operation": "writer.material",
            "key": "catalog/" + name,
            "material": {"kind": "catalog", "name": name, "values": values},
        }

    gate = "location/front"
    lens = {
        "id": str(uuid4()),
        "name": "A",
        "x": 45.25,
        "y": 40,
        "rotation": -90,
        "width": 55,
        "photos": [image],
    }
    with pytest.raises(ValidationError):
        await write(0, table("plans42", {gate: {"parent": "hall"}, "hall": {"parent": gate}}))
    with pytest.raises(ValidationError):
        await write(0, table("plans42", {gate: {"blueprint": "https://example.invalid"}}))
    with pytest.raises(Problem):
        await write(0, table("plans42", {gate: {"angles": [{**lens, "photos": [private]}]}}))
    plan = {
        "blueprint": image,
        "angles": [lens],
        "marks62": [{"pts": [[10, 20], [20, 10]], "kind": "Box", "c": "#282828"}],
    }
    with pytest.raises(Problem):
        await other(0, table("plans42", {gate: plan}))
    await write(0, table("plans42", {gate: plan}))
    await other(1, table("plans42", {gate: {**plan, "address50": "South entrance"}}))
    await write(2, table("levels59", {gate: "2"}))
    path = "documents/" + doc["id"]
    head = await checkpoint(owner, path, 3)
    material = (await peer.read(path + "/checkpoints/" + head))["content"]["materials"]
    assert material["catalog/levels59"]["values"][gate] == "2"
    saved = material["catalog/plans42"]["values"][gate]
    assert saved["address50"] == "South entrance"
    assert saved["angles"][0]["photos"] == [image]
    assert saved["marks62"][0]["kind"] == "Box"
    shot_id, panel_id = str(uuid4()), str(uuid4())

    def detached(pin):
        shot = {
            "id": shot_id,
            "scene": "1",
            "panels": [{"id": panel_id, "frames": 36, "image": {**pin, "sequence": 0}}],
            "direction": {"shootStart": 0, "shootMinutes": 25},
        }
        return table("isolatedCoverage38", {"draft": {"shots": [shot], "fps": 24}})

    with pytest.raises(Problem):
        await write(3, detached(private))
    duplicate = detached(image)
    draft = duplicate["material"]["values"]["draft"]
    draft["shots"].append(draft["shots"][0])
    with pytest.raises(ValidationError):
        await write(3, duplicate)
    with pytest.raises(Problem):
        await other(3, detached(image))
    await write(3, detached(image))
    changed = detached(image)
    changed["material"]["values"]["draft"]["shots"][0]["description"] = "Hold the reverse"
    await other(4, changed)
    draft_head = await checkpoint(owner, path, 5)
    saved_draft = (await peer.read(path + "/checkpoints/" + draft_head))["content"]["materials"]
    shot = saved_draft["catalog/isolatedCoverage38"]["values"]["draft"]["shots"][0]
    assert shot["description"] == "Hold the reverse"
    assert shot["direction"]["shootStart"] == 0
    assert shot["panels"][0]["image"]["version_id"] == image["version_id"]
    row_id = str(uuid4())
    options = {
        "dept": "Props",
        "cost": "28.40",
        "hours": "1.5",
        "route": "Art",
        "who": "",
        "due": "",
    }
    picture_row = {"id": row_id, "name": "Lamplight", "x": 40, "y": 10, "w": 25, "h": 38, **options}
    chart = {
        "title62": "Studio",
        "owner": "location/front",
        "target": "location/front",
        "job": "Grouped tasks",
        "individual": True,
        "dest": "Props",
        "texts": [{"text": "Edge", "x": 40, "y": 5}],
        "project62": "",
        "scene": "",
        "loc": "",
        "updated": 100,
        "lines": [[[32, 50], [68, 50]]],
        "image": image,
        "common": options,
        "rows": [picture_row],
        "parentTask": {"name": "Studio pieces"},
    }
    with pytest.raises(ValidationError):
        await write(5, table("picture59", {gate: {**chart, "rows": [{**picture_row, "w": 72}]}}))
    with pytest.raises(Problem):
        await write(5, table("picture59", {gate: {**chart, "image": private}}))
    with pytest.raises(Problem):
        await other(5, table("picture59", {gate: chart}))
    await write(5, table("picture59", {gate: chart}))
    await other(
        6, table("picture59", {gate: {**chart, "rows": [{**picture_row, "cost": "32.00"}]}})
    )
    art = str(uuid4())
    dream = {
        "kind": "artwork",
        "owner": "@dream",
        "dreamDepartment": "Props",
        "dreamScene": "",
        "image": image,
        "photo": {"name": "Window", "stage": "Concept", "added": 44, "caption": "Blue"},
    }
    await write(7, {"operation": "writer.material", "key": art, "material": dream})
    await write(8, table("departmentBoardPositions", {art: {"x": 412, "y": 93}}))
    actor = (await owner.read("session"))["person_id"]
    author = (await owner.read("bootstrap"))["viewer"]["display_name"]
    note = {
        "id": str(uuid4()),
        "author": author,
        "authorId": actor,
        "createdAt": "2027-01-02T03:00:00Z",
        "body": "Lower right",
        "scene": "",
        "image": art,
        "x": 0.75,
        "y": 0.88,
        "resolved": False,
    }

    def discussion(topic, votes):
        artwork = {
            "threads": [topic],
            "reactions": {art: votes},
            "uploads": {
                art: {
                    "imageId": art,
                    "name": "Window",
                    "author": author,
                    "authorId": actor,
                    "added": 44,
                }
            },
        }
        board = {"nodes": [], "layout": {"cards": {}, "links": [], "artwork": artwork}}
        return {
            "operation": "writer.material",
            "key": "layout",
            "material": {"kind": "layout", "board": board},
        }

    with pytest.raises(Problem):
        await other(9, discussion(note, {actor: "heart"}))
    await write(9, discussion(note, {actor: "heart"}))
    with pytest.raises(Problem):
        await other(10, discussion(note, {actor: "down"}))
    with pytest.raises(Problem):
        await other(10, discussion({**note, "body": "Rewrite"}, {actor: "heart"}))
    voter = (await peer.read("session"))["person_id"]
    reply = {
        "id": str(uuid4()),
        "authorId": voter,
        "author": (await peer.read("bootstrap"))["viewer"]["display_name"],
        "body": "Fixed",
        "createdAt": "2027-01-02T04:00:00Z",
    }
    await other(
        10,
        discussion({**note, "replies": [reply], "resolved": True}, {actor: "heart", voter: "up"}),
    )
    gallery_head = await checkpoint(owner, path, 11)
    stored = (await owner.read(path + "/checkpoints/" + gallery_head))["content"]["materials"]
    assert stored["catalog/picture59"]["values"][gate]["rows"][0]["cost"] == "32.00"
    assert stored[art]["dreamDepartment"] == "Props"
    actual = stored["layout"]["board"]["layout"]["artwork"]
    assert actual["reactions"][art] == {actor: "heart", voter: "up"}
    assert actual["threads"][0]["replies"][0]["authorId"] == voter

    from hashlib import sha256
    from pathlib import Path

    pdf = Path(__file__).with_name("original-pages.pdf").read_bytes()
    pin = await upload(
        studio, owner, project["space_id"], "Studio.pdf", pdf, media_type="application/pdf"
    )
    source_id = str(uuid4())
    source = {
        "kind": "pdf",
        "title": "Studio",
        "rank": 2,
        "file": pin,
        "pdfBytes": len(pdf),
        "pdfHash": sha256(pdf).hexdigest(),
    }
    pdf_edit = {"operation": "writer.material", "key": source_id, "material": source}
    with pytest.raises(Problem):
        await other(11, pdf_edit)
    for bad in [{"file": private}, {"pdfHash": "0" * 64}, {"pdfBytes": len(pdf) - 1}]:
        with pytest.raises(Problem):
            await write(11, {**pdf_edit, "material": {**source, **bad}})
    await write(11, pdf_edit)
    with pytest.raises(Problem):
        await other(12, {**pdf_edit, "material": {**source, "file": private}})
    pdf_rev = await checkpoint(owner, path, 12)
    refreshed = (await peer.read(path + "/checkpoints/" + pdf_rev))["content"]["materials"]
    assert refreshed[source_id] == source


async def test_beat_dialogue_coverage_and_continuity(studio):
    import pytest
    from test_bindings import upload
    from test_image_sequences import picture
    from test_mood import allow
    from test_native_editors import channel

    from khp.core import Problem

    admin, owner, peer, project, _ = await artist(studio)
    for user in (owner, peer):
        await settings(
            admin,
            project["project_id"],
            target="participant",
            person_id=(await user.read("session"))["person_id"],
            grants=[
                {"tab": "writer/write", "level": "edit", "create_module": True, "upload": True}
            ],
        )
    await allow(admin, owner, project)
    group = await owner.send_cmd(
        "spaces/" + project["space_id"] + "/document-groups",
        {"kind": "writer", "slots": ["write"], "title": "Day one"},
        201,
    )
    [doc] = group["documents"]
    path = "documents/" + doc["id"]
    [heading] = (await owner.read(path + "/content"))["content"]["entries"]
    scene = heading["id"]
    beat, alt, take, line = [str(uuid4()) for _ in range(4)]
    author = (await owner.read("bootstrap"))["viewer"]["display_name"]
    edit = await channel(studio, owner, doc)

    def item(key, value):
        return {"operation": "writer.material", "key": key, "material": value}

    await edit(
        0,
        {
            "operation": "writer.splice",
            "after": scene,
            "before": None,
            "remove": [],
            "entries": [
                {"id": line, "kind": "block", "type": "Dialogue", "text": "Find the clock."}
            ],
        },
    )
    await edit(
        1,
        item(
            beat,
            {
                "kind": "beat",
                "title": "Search",
                "description": "Before dawn",
                "sceneId": scene,
                "status": "Planned",
                "position": 0,
                "canvasX": 42,
            },
        ),
    )
    await edit(
        2,
        item(
            alt, {"kind": "dialogue", "position": 0, "text": "The clock is gone.", "blockId": line}
        ),
    )
    log = {
        "kind": "shooting",
        "author": author,
        "scriptId": "main",
        "sceneId": scene,
        "language": "en",
        "created": "2027-01-02T02:00:00Z",
        "number": 2,
        "shot": 4,
        "strokeX": 0.4,
        "rating": "Good",
        "note": "Keep the pause",
        "filename": "Clock.mov",
        "marks": [{"id": line, "start": 5, "quote": "the clock"}],
    }
    with pytest.raises(Problem):
        await edit(3, item(take, {**log, "author": "Another writer"}))
    await edit(3, item(take, log))
    with pytest.raises(Problem):
        await edit(4, item(str(uuid4()), log))
    photo = await upload(studio, owner, project["space_id"], "still.png", picture())
    gallery = {
        "kind": "catalog",
        "name": "artSections59",
        "values": {
            "hall": {
                "groups": [
                    {
                        "name": "Set",
                        "files": [
                            {
                                **photo,
                                "id": str(uuid4()),
                                "media": "image",
                                "name": "Set photo",
                                "at": 4,
                            }
                        ],
                    }
                ]
            }
        },
    }
    await edit(4, item("catalog/artSections59", gallery))
    head = await checkpoint(owner, path, 5)
    stored = (await peer.read(path + "/checkpoints/" + head))["content"]
    assert stored["materials"][take]["rating"] == "Good"
    assert stored["materials"][beat]["title"] == "Search"
    assert stored["materials"]["catalog/artSections59"] == gallery
    from khp.writing import Writing

    copied = Writing.model_validate(stored).copy_with_new_ids().model_dump(mode="json")
    a, b = [e["id"] for e in copied["entries"]]
    assert a != scene and b != line
    assert copied["materials"][take]["marks"][0]["id"] == copied["materials"][alt]["blockId"] == b
    assert copied["materials"][beat]["sceneId"] == copied["materials"][take]["sceneId"] == a
