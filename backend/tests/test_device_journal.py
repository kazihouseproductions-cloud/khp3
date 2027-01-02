import os
from dataclasses import replace
from uuid import uuid4

from test_access import admin_login, member
from test_auth import SECRET, Browser
from test_mood import setup_mood
from test_projects import create, plan
from test_studio import make_sheet, share

from khp.core import DB

URL = "me/device-journal"


async def test_current_rights_only(studio, tmp_path):
    app = studio[0]
    operator = await admin_login(studio)
    b, artist = await member(studio, operator, "artist")
    c, peer = await member(studio, operator, "editor")
    project = await create(operator, await plan(operator, "Rain", person_ids=[artist, peer]))
    task = await operator.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "Scene", "owner_id": artist}, 201
    )
    body = {"kind": "task", "target_id": task["id"], "instance_id": str(uuid4())}
    await Browser(app).send_cmd(URL, body, 401)
    await b.send_cmd(URL, body, 503)
    file = tmp_path / "local-key"
    file.write_bytes(os.urandom(32))
    app.state.settings = replace(app.state.settings, journal_key_file=str(file))
    await c.send_cmd(URL, body, 403)
    await b.send_cmd(URL, {**body, "text": "must stay local"}, 422)
    await b.send_cmd(URL, body, 403, headers={"X-CSRF-Token": "invalid"})
    rid = str(uuid4())
    access = await b.send_cmd(URL, body, rid=rid)
    assert (
        len(access["wrapped"]) == 120
        and access["task_version"] == "1"
        and len(access["data_key"]) == 64
    )
    await b.read("receipts/" + rid, 404)
    again = await b.send_cmd(URL, body)
    assert access["locator"] == again["locator"] and access["data_key"] != again["data_key"]
    recover = {**body, "wrapped": access["wrapped"]}
    await operator.send_cmd(URL, recover, 410)
    await b.send_cmd(URL, {**recover, "instance_id": str(uuid4())}, 410)
    await b.send_cmd(URL, {**recover, "wrapped": "0" * 120}, 410)
    second = Browser(app)
    await second.login(SECRET, "artist")
    assert await second.send_cmd(URL, recover) == access
    await operator.send_cmd(
        "tasks/" + task["id"] + "/assignment", {"base_version": "1", "owner_id": peer}, method="PUT"
    )
    await second.send_cmd(URL, recover, 403)
    await c.send_cmd(URL, recover, 410)
    async with studio[2].begin() as conn:
        for table in ("ops.audit_log", "ops.command_receipts", "ops.outbox"):
            assert not await DB(conn).optional(
                "SELECT 1 FROM " + table + " r WHERE position(:k in row_to_json(r)::text)>0",
                k=access["data_key"],
            )


async def test_message_scope_and_access_changes(studio, tmp_path):
    app = studio[0]
    file = tmp_path / "local-key"
    file.write_bytes(os.urandom(32))
    app.state.settings = replace(app.state.settings, journal_key_file=str(file))
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "writer")
    convo = await b.send_cmd("conversations/direct", {"recipient_id": q})
    other = await a.send_cmd("conversations/direct", {"recipient_id": p})
    body = {"kind": "message", "target_id": convo["id"], "instance_id": str(uuid4())}
    access = await b.send_cmd(URL, body)
    assert access["audience"] == convo["audience"] and access["task_version"] is None
    recover = {**body, "wrapped": access["wrapped"]}
    await a.send_cmd(URL, recover, 404)
    await c.send_cmd(URL, recover, 410)
    await b.send_cmd(URL, {**recover, "target_id": other["id"]}, 410)
    assert await b.send_cmd(URL, recover) == access
    async with studio[2].begin() as conn:
        await DB(conn).run("UPDATE org.workspaces SET policy=policy+1")
    await b.send_cmd(URL, recover, 410)
    file.write_bytes(b"bad")
    await b.send_cmd(URL, body, 503)


async def test_sheet_generation_and_downgrade(studio, tmp_path):
    key = tmp_path / "ephemeral"
    key.write_bytes(os.urandom(32))
    app = studio[0]
    app.state.settings = replace(app.state.settings, journal_key_file=str(key))
    a = await admin_login(studio)
    b, _ = await member(studio, a, "author")
    c, viewer = await member(studio, a, "artist")
    sheet = await make_sheet(b)
    body = {"kind": "sheet", "target_id": sheet["id"], "instance_id": str(uuid4())}
    await b.send_cmd(URL, body, 422)
    await b.send_cmd(URL, {**body, "generation": 2}, 409)
    body["generation"] = 1
    await b.send_cmd(URL, {**body, "kind": "task"}, 422)
    await a.send_cmd(URL, body, 404)
    await share(b, sheet["id"], viewer, "view")
    await c.send_cmd(URL, body, 403)
    await share(b, sheet["id"], viewer, "edit")
    access = await c.send_cmd(URL, body)
    recover = {**body, "wrapped": access["wrapped"]}
    assert await c.send_cmd(URL, recover) == access
    assert access["task_version"] is access["audience"] is None
    await b.send_cmd(URL, recover, 410)
    another = await make_sheet(b)
    await b.send_cmd(URL, {**recover, "target_id": another["id"]}, 410)
    await share(b, sheet["id"], viewer, "view")
    await c.send_cmd(URL, recover, 403)
    await share(b, sheet["id"], viewer, "edit")
    await c.send_cmd(URL, recover, 410)


async def test_board_journal_bound_to_editor_and_epoch(studio, tmp_path):
    key = tmp_path / "ephemeral"
    key.write_bytes(os.urandom(32))
    app = studio[0]
    app.state.settings = replace(app.state.settings, journal_key_file=str(key))
    _, b, c, _, doc = await setup_mood(studio)
    body = {"kind": "mood", "target_id": doc["id"], "instance_id": str(uuid4()), "generation": 1}
    grant = await b.send_cmd(URL, body)
    recover = {**body, "wrapped": grant["wrapped"]}
    assert await b.send_cmd(URL, recover) == grant
    for kind in ("sheet", "story", "cut"):
        await b.send_cmd(URL, {**recover, "kind": kind}, 404)
    await b.send_cmd(URL, {**recover, "generation": 2}, 409)
    await c.send_cmd(URL, recover, 410)
    async with studio[2].begin() as conn:
        await DB(conn).run("UPDATE org.workspaces SET policy=policy+1")
    await b.send_cmd(URL, recover, 410)


async def test_quick_capture_bound_to_private_space(studio, tmp_path):
    app = studio[0]
    a = await admin_login(studio)
    b, _ = await member(studio, a, "capture_editor")
    key = tmp_path / "local-key"
    key.write_bytes(os.urandom(32))
    app.state.settings = replace(app.state.settings, journal_key_file=str(key))
    first = (await a.read("bootstrap"))["general_space_id"]
    second = (await b.read("bootstrap"))["general_space_id"]
    body = {"kind": "capture", "target_id": first, "instance_id": str(uuid4())}
    access = await a.send_cmd(URL, body)
    recover = {**body, "wrapped": access["wrapped"]}
    assert (await a.send_cmd(URL, recover))["data_key"] == access["data_key"]
    await b.send_cmd(URL, recover, 404)
    await b.send_cmd(URL, {**recover, "target_id": second}, 410)
    await a.send_cmd(URL, {**body, "generation": 2}, 422)
    await a.send_cmd(URL, {**body, "text": "On the device"}, 422)
