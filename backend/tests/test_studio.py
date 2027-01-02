from uuid import uuid4

from test_access import admin_login, confirm, member


async def make_sheet(b, title="Budget"):
    general = (await b.read("bootstrap"))["general_space_id"]
    route = "spaces/" + general + "/documents"
    command = {"kind": "sheet", "title": title}
    rid = str(uuid4())
    one = await b.send_cmd(route, command, 201, rid)
    assert one == await b.send_cmd(route, command, 201, rid)
    return one


async def share(b, key, person, permission, denied=False):
    doc = await b.read("documents/" + key)
    body = {
        "kind": "document.share",
        "base_version": doc["policy_version"],
        "document_version": doc["version"],
        "sequence": doc["sequence"],
        "document_id": key,
        "person_id": person,
        "permission": permission,
    }
    plan = await b.send_cmd("access-reviews", body, 403 if denied else 200)
    if not denied:
        await confirm(b, plan)


async def test_private_sheets(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "owner")
    c, q = await member(studio, a, "artist")
    sheet = await make_sheet(b)
    another = await make_sheet(b)
    assert sheet["id"] != another["id"] and len(await b.read("documents")) == 2
    key = sheet["id"]
    path = "documents/" + key
    initial = path + "/checkpoints/" + sheet["checkpoint_id"]
    assert not await a.read("documents")
    await a.read(initial, 404)
    await a.read(path, 404)
    await c.read(path + "/history", 404)
    await b.read(path + "/checkpoints/" + another["checkpoint_id"], 404)
    await share(b, key, q, "view")
    assert len(await c.read("documents?shared_with_me=true")) == 1
    assert not (await c.read(path))["can_edit"]
    snapshot = await c.read(initial)
    assert len(snapshot["content"]["rows"]) == 5
    await share(c, key, p, "edit", True)
    capture = {"generation": 1, "sequence": 0, "label": "First"}
    await c.send_cmd(path + "/revisions", capture, 404)
    await share(b, key, q, "edit")
    rid = str(uuid4())
    saved = await c.send_cmd(path + "/revisions", capture, 201, rid)
    assert await c.send_cmd(path + "/revisions", capture, 201, rid) == saved
    assert len(await b.read(path + "/revisions")) == 2
    await c.send_cmd(path + "/revisions", {**capture, "sequence": 1}, 409)
    await c.send_cmd(path + "/revisions", {**capture, "content": {}}, 422)
    saved_path = path + "/revisions/" + saved["id"]
    assert (await b.read(saved_path))["content"] == snapshot["content"]
    copy = {"title": "Recovered", "space_id": sheet["space_id"], "revision_id": saved["id"]}
    await c.send_cmd(path + "/copies", copy, 403)
    restored = await b.send_cmd(path + "/copies", copy, 201)
    copied = await b.read(
        "documents/" + restored["id"] + "/checkpoints/" + restored["checkpoint_id"]
    )
    assert copied["content"]["columns"] != snapshot["content"]["columns"]
    await c.read("documents/" + restored["id"], 404)
    await c.send_cmd(path, {"base_version": "1", "title": "Renamed"}, method="PATCH")
    await b.send_cmd(path, {"base_version": "1", "title": "Old"}, 409, method="PATCH")
    await share(b, key, q, "remove")
    assert not await c.read("documents")
    await c.read(path, 404)
    await c.read(saved_path, 404)
    await c.read("receipts/" + rid, 404)
