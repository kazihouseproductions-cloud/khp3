from io import BytesIO
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import ZipFile

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_auth import SECRET, Browser
from test_groups import settings
from test_story import artist, checkpoint, room_for
from test_studio import make_sheet, share

from khp.config import database_url
from khp.exports import process_export
from khp.worker import reclaim


async def test_performance_export(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    _, q = await member(studio, a, "editor")
    version = (await a.read("bootstrap"))["policy_version"]
    body = {"base_version": version, "person_ids": [p, q], "format": "xlsx"}
    await b.send_cmd("export-reviews", body, 404)
    await a.send_cmd("export-reviews", {**body, "person_ids": [p, p]}, 422)
    review = await a.send_cmd("export-reviews", body)
    assert review["requires_password"]
    path = "export-reviews/" + review["review_id"] + "/confirm"
    await a.send_cmd(path, {"base_version": version}, 422)
    data = {"base_version": version, "current_password": SECRET}
    rid = str(uuid4())
    job = await a.send_cmd(path, data, 202, rid)
    assert job == await a.send_cmd(path, data, 202, rid)
    worker = create_async_engine(database_url("WORKER"))
    try:
        assert await process_export(worker, studio[0].state.settings)
        status = "exports/" + job["id"]
        ready = await a.read(status)
        assert ready["state"] == "ready"
        url = "files/" + job["id"] + "/versions/" + ready["version_id"] + "/content"
        raw = await a.get(url)
        assert raw.status_code == 200 and "xlsx" in raw.headers["content-disposition"]
        with ZipFile(BytesIO(raw.content)) as book:
            for part in book.namelist():
                ElementTree.fromstring(book.read(part))
            content = book.read("xl/worksheets/sheet1.xml")
            assert (
                content.count(b"<row ") == 3 and b"Unrated" in content and p.encode() not in content
            )
        for path in [url, status, "receipts/" + rid]:
            await b.read(path, 404)
        await member(studio, a, "newperson")
        await a.read(url, 404)
        await a.read(status, 404)
        assert not await process_export(worker, studio[0].state.settings)
        assert await reclaim(worker, studio[0].state.settings) > 0
    finally:
        await worker.dispose()


async def test_pinned_document_jobs(studio):
    a, b, c, item, doc = await artist(studio)
    edit = await room_for(studio, b, doc)
    shot, panel = str(uuid4()), str(uuid4())
    path = "documents/" + doc["id"]
    await edit("shot.append", shot, panel=panel, scene="Initial")
    await edit("panel.caption", panel, value="=1+1")
    head = await checkpoint(b, path, 2)
    body = {"document_id": doc["id"], "revision_id": head, "base_version": "1", "format": "csv"}
    await a.send_cmd("export-reviews", body, 403)
    plan = await b.send_cmd("export-reviews", body)
    rid = str(uuid4())
    confirm = "export-reviews/" + plan["review_id"] + "/confirm"
    job = await b.send_cmd(confirm, {"base_version": "1"}, 202, rid)
    assert (await b.send_cmd(confirm, {"base_version": "1"}, 202, rid))["id"] == job["id"]
    await b.send_cmd(confirm, {"base_version": "1"}, 409)
    assert job["state"] == "queued" and not job["version_id"]
    status = "exports/" + job["id"]
    await edit("panel.caption", panel, value="Updated")
    await checkpoint(b, path, 3)
    worker = create_async_engine(database_url("WORKER"))
    config = studio[0].state.settings
    try:
        assert await process_export(worker, config)
        assert not await process_export(worker, config)
        ready = await b.read(status)
        assert ready["state"] == "ready"
        link = "files/" + ready["file_id"] + "/versions/" + ready["version_id"] + "/content"
        raw = await b.get(link)
        assert raw.status_code == 200 and "'=1+1" in raw.text and "Updated" not in raw.text
        assert (await b.get(link, headers={"range": "bytes=0-4"})).status_code == 206
        assert "Revision.csv" in raw.headers["content-disposition"]
        other = Browser(studio[0])
        await other.login(SECRET, "creator")
        for client in [a, c, other]:
            await client.read(link, 404)
            await client.read(status, 404)
            await client.read("receipts/" + rid, 404)
        p = (await b.read("session"))["person_id"]
        await settings(
            a,
            item["project_id"],
            target="participant",
            person_id=p,
            grants=[{"tab": "flow/story", "level": "edit"}],
        )
        await b.read(link, 404)
        await b.read(status, 404)
        assert not await process_export(worker, config)
        assert await reclaim(worker, config) > 0
        sheet = await make_sheet(b)
        await share(b, sheet["id"], (await c.read("session"))["person_id"], "edit")
        request = {
            "format": "json",
            "base_version": "1",
            "document_id": sheet["id"],
            "revision_id": sheet["checkpoint_id"],
        }
        await c.send_cmd("export-reviews", request, 403)
        plan = await b.send_cmd("export-reviews", request)
        assert plan["requires_password"]
        confirm = "export-reviews/" + plan["review_id"] + "/confirm"
        await b.send_cmd(confirm, {"base_version": "1"}, 422)
        job = await b.send_cmd(confirm, {"base_version": "1", "current_password": SECRET}, 202)
        assert await process_export(worker, config)
        ready = await b.read("exports/" + job["id"])
        assert (
            await b.get(
                "files/" + ready["file_id"] + "/versions/" + ready["version_id"] + "/content"
            )
        ).json()["format"] == "sheet/1"
    finally:
        await worker.dispose()
