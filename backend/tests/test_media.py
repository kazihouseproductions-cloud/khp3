from dataclasses import replace
from hashlib import sha256
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.config import database_url
from khp.core import DB
from khp.files import byte_range
from khp.worker import Invalid, claim, finish, process_one, reclaim


@pytest.mark.parametrize(
    "header,expected",
    [
        ("bytes=3-5", (3, 6)),
        ("bytes=1-", (1, 10)),
        ("bytes=-2", (8, 10)),
        ("bytes=6-100", (6, 10)),
        ("bytes=10-", None),
        ("bytes=-0", None),
        ("bytes=4-3", None),
        ("bytes=0-1,2-3", (0, 10)),
        ("items=1-2", (0, 10)),
    ],
)
def test_ranges(header, expected):
    assert byte_range(header, 10) == expected


async def part(browser, uid, offset, content, status=204):
    res = await browser.patch(
        "uploads/" + uid + "/content",
        content=content,
        headers={
            "Content-Type": "application/offset+octet-stream",
            "Tus-Resumable": "1.0.0",
            "Upload-Offset": str(offset),
            "X-Request-ID": str(uuid4()),
        },
    )
    assert res.status_code == status, res.text
    if status == 204:
        assert int(res.headers["upload-offset"]) == offset + len(content)


async def enqueue(b, uid):
    state = await b.read("uploads/" + uid)
    assert state["length"] == state["offset"]
    assert state["parts"][0]["start"] == 0
    return await b.send_cmd("uploads/" + uid + "/complete", {"base_version": state["version"]}, 202)


async def test_transfer(studio, tmp_path):
    app, _, engine = studio
    settings = replace(app.state.settings, storage=tmp_path, reserve_floor=0)
    app.state.settings = settings
    worker = create_async_engine(database_url("WORKER"))
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    space = (await b.read("bootstrap"))["general_space_id"]
    payload = b"abcedfg12345678"
    body = {
        "name": "File.mov",
        "length": len(payload),
        "space_id": space,
        "purpose": "file",
        "sha256": sha256(payload).hexdigest(),
    }
    await b.send_cmd("uploads", {**body, "length": 2_000_000_001}, 422)
    await b.send_cmd("uploads", {**body, "name": "../x"}, 422)
    u = await b.send_cmd("uploads", body, 201)
    uid = u["id"]
    await a.read("uploads/" + uid, 404)
    await part(b, uid, 0, payload[:6])
    await part(b, uid, 0, payload[:6], 409)
    headers = {"Tus-Resumable": "1.0.0"}
    assert (await b.head(u["content_url"].removeprefix("/api/v1/"), headers=headers)).headers[
        "upload-offset"
    ] == "6"
    await part(b, uid, 6, payload[6:])
    await enqueue(b, uid)
    lost = await claim(worker)
    assert lost and not await claim(worker)
    async with engine.begin() as conn:
        await DB(conn).run("UPDATE media.verifications SET due=now()-interval '1 second'")
        await DB(conn).run("UPDATE ops.compute_slot SET until_at=now()-interval '1 second'")
    # Synthetic scanner result only. Never invoked by the deployed worker.
    inspected = []

    def synthetic_scan(path):
        assert path.read_bytes() == payload
        inspected.append(path.name)

    await process_one(worker, settings, synthetic_scan)
    await finish(worker, lost, None, "obsolete")
    assert len(inspected) == 1
    wrong = await b.send_cmd("uploads", {**body, "name": "Invalid", "sha256": "0" * 64}, 201)
    await part(b, wrong["id"], 0, payload)
    await enqueue(b, wrong["id"])
    await process_one(worker, settings, synthetic_scan)
    assert (await b.read("uploads/" + wrong["id"]))["failure"] == "checksum"
    waiting = await b.send_cmd("uploads", {**body, "name": "Waiting"}, 201)
    await part(b, waiting["id"], 0, payload)
    await enqueue(b, waiting["id"])

    def unavailable(path):
        raise OSError("scanner unavailable")

    await process_one(worker, settings, unavailable)
    held = await b.read("uploads/" + waiting["id"])
    assert held["state"] == "verifying" and not held["file_id"]
    assert held["failure"] == "inspection_unavailable"
    await reclaim(worker, settings)
    assert len(list((tmp_path / "parts").iterdir())) == 1
    assert len(list((tmp_path / "objects").iterdir())) == 1
    await b.send_cmd(
        "uploads/" + waiting["id"], method="DELETE", headers={"X-Base-Version": held["version"]}
    )
    assert (await b.read("uploads/" + waiting["id"]))["state"] == "canceled"
    result = await b.read("uploads/" + uid)
    assert result["state"] == "published"
    assert len(await b.read("resources?space_id=" + space)) == 1
    path = f"files/{result['file_id']}/versions/{result['version_id']}/content"
    await a.read(path, 404)
    res = await b.head(path, headers={"Range": "bytes=0-1"})
    assert (
        res.status_code == 200
        and not res.content
        and int(res.headers["Content-Length"]) == len(payload)
    )
    etag = res.headers["etag"]
    assert (await b.get(path, headers={"Range": "bytes=-5", "If-Range": etag})).content == payload[
        -5:
    ]
    assert (
        await b.get(path, headers={"Range": "bytes=-5", "If-Range": '"old"'})
    ).content == payload
    assert (await b.get(path, headers={"Range": "bytes=999-"})).status_code == 416
    assert (await b.get(path, headers={"Range": "bytes=0-4"})).status_code == 206
    project = await create(a, await plan(a, "Graphics", person_ids=[p]))
    shared = {**body, "space_id": project["space_id"]}
    await b.send_cmd("uploads", shared, 403)

    async def grant(value):
        await confirm(
            a,
            await review(
                a, kind="entry.grants", person_id=p, project_id=project["project_id"], upload=value
            ),
        )

    await grant(True)
    another = await b.send_cmd("uploads", shared, 201)
    await part(b, another["id"], 0, payload)
    await enqueue(b, another["id"])
    await grant(False)
    await process_one(worker, settings, synthetic_scan)
    assert not await a.read("resources?space_id=" + project["space_id"])
    assert len(inspected) == 1
    aborted = await b.send_cmd("uploads", {**body, "name": "aborted"}, 201)
    await part(b, aborted["id"], 0, payload + b"excess", 413)
    await part(b, aborted["id"], 0, payload[:4])
    async with engine.begin() as conn:
        await DB(conn).run(
            "UPDATE media.upload_sessions SET expires_at=now()-interval '1 second' WHERE id=:id",
            id=aborted["id"],
        )
    await reclaim(worker, settings)
    await b.read("uploads/" + aborted["id"], 410)
    assert not list((tmp_path / "parts").iterdir())
    assert (await b.get(path)).content == payload
    dangerous = await b.send_cmd("uploads", {**body, "name": "rejected"}, 201)
    await part(b, dangerous["id"], 0, payload)
    await enqueue(b, dangerous["id"])

    def reject(_):
        raise Invalid("quarantined")

    await process_one(worker, settings, reject)
    await reclaim(worker, settings)
    assert len(list((tmp_path / "objects").iterdir())) == 2
    assert len(await b.read("resources?space_id=" + space)) == 1
    assert not await reclaim(worker, settings)
    await grant(True)

    async def revision(data, **options):
        info = {**shared, **options, "sha256": sha256(data).hexdigest(), "length": len(data)}
        ticket = await b.send_cmd("uploads", info, 201)
        await part(b, ticket["id"], 0, data)
        await enqueue(b, ticket["id"])
        await process_one(worker, settings, lambda path: None)
        saved = await b.read("uploads/" + ticket["id"])
        assert saved["state"] == "published"
        return {"file_id": saved["file_id"], "version_id": saved["version_id"]}

    original = await revision(b"first")
    due = "2030-01-01"
    created = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks",
        {"title": "Pinned", "owner_id": p, "due_date": due},
        201,
    )
    route = "tasks/" + created["id"] + "/deliveries"
    expected = {"base_version": "1", "owner_id": p, "due_date": due}
    await b.send_cmd(route, expected, 422)
    await b.send_cmd(
        route, {**expected, "file_id": result["file_id"], "version_id": result["version_id"]}, 404
    )
    delivery = await b.send_cmd(route, {**expected, **original}, 201)
    head = await revision(
        b"next", file_id=original["file_id"], expected_head=original["version_id"]
    )
    pinned = (await a.read(route))[0]
    assert pinned["file_number"] == 1 and pinned["version_id"] == original["version_id"]
    decide = "deliveries/" + delivery["round_id"] + "/decision"
    decision = {**expected, "base_version": delivery["version"], "decision": "approve"}
    await a.send_cmd(decide, {**decision, **head}, 409)
    await a.send_cmd(decide, {**decision, **original})
    assert (
        await a.get(f"files/{pinned['file_id']}/versions/{pinned['version_id']}/content")
    ).content == b"first"
    await worker.dispose()
