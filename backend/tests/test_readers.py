import asyncio
import secrets
from datetime import timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from pydantic import SecretStr, ValidationError
from sqlalchemy.exc import ProgrammingError
from test_access import admin_login, member

from khp.core import DB, DHAKA, now
from khp.ingest import Credentials, create_inbox
from khp.reader_wire import Key, Packet, Punch, Run


@pytest.fixture
async def inbox(studio):
    sources = [Key(reader_id=uuid4(), token=SecretStr(secrets.token_urlsafe(32))) for _ in range(2)]
    async with studio[2].begin() as conn:
        for office, key in zip(["Ogopogo", "Mayapur"], sources, strict=True):
            await DB(conn).run(
                """INSERT INTO attendance.readers(workspace_id,id,office,serial,enabled)
                SELECT id,:id,:office,:serial,true FROM org.workspaces""",
                id=key.reader_id,
                office=office,
                serial=str(key.reader_id),
            )
    app = create_inbox(Credentials(keys=sources))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://ingest"
    ) as client:
        try:
            yield client, sources, app
        finally:
            await app.state.engine.dispose()


def auth(source):
    return {
        "Authorization": "Bearer " + source.token.get_secret_value(),
        "X-Collector-Version": "1",
    }


def scan(source, count=1, **kw):
    return Run(
        reader_id=source.reader_id,
        serial=str(source.reader_id),
        before=count,
        after=count,
        scanned=count,
        total=count,
        read_at=kw.pop("read_at", now()),
        **kw,
    )


def punch(pin="0001", verification=1, instant=None):
    stamp = (instant or now()).replace(microsecond=0)
    return Punch(
        pin=pin,
        instant=stamp,
        local=stamp.astimezone(DHAKA).replace(tzinfo=None).isoformat(),
        state=4,
        verification=verification,
    )


def packet(run, *rows, ordinal=0, marker="rows", failure=None):
    return Packet(
        **run.model_dump(), ordinal=ordinal, marker=marker, rows=list(rows), failure=failure
    )


async def sync(client, key, part, status=200, extra=b"", digest=None):
    res = await client.post(
        "/sync",
        headers={
            **auth(key),
            "Content-Type": "application/json",
            "X-Batch-Digest": digest or part.digest(),
        },
        content=part.wire() + extra,
    )
    assert res.status_code == status, (res.status_code, res.text[:120])
    assert res.headers["cache-control"] == "no-store"
    if res.is_error:
        assert not res.content
        return None
    return res.json()


async def test_private_boundary(studio, inbox):
    client, (one, two), app = inbox
    public = await admin_login(studio)
    for url in ("/jobs", "/sync", "/api/v1/jobs", "/api/v1/sync"):
        response = await public.get("https://portal.synology.me" + url)
        assert response.status_code == 404
    assert (await client.get("/jobs", headers={"X-Collector-Version": "1"})).status_code == 401
    assert (await client.get("http://ingest/jobs", headers=auth(one))).status_code == 403
    for h in ("Origin", "Cookie", "X-Forwarded-Proto"):
        assert (await client.get("/jobs", headers={**auth(one), h: "example"})).status_code == 403
    assert (await client.get("/jobs", headers=auth(one))).json() == []
    part = packet(scan(one), punch())
    await sync(client, two, part, 403)
    await sync(client, one, part.model_copy(update={"serial": "wrong"}), 403)
    await sync(client, one, part, 422, extra=b" ")
    await sync(client, one, part, 422, digest="0" * 64)
    await sync(client, one, part, 413, extra=b" " * 160001)
    await sync(client, one, part.model_copy(update={"rows": [punch()] * 501}), 422)
    await sync(
        client,
        one,
        part.model_copy(
            update={"rows": [punch().model_copy(update={"local": "2000-01-01T00:00:00"})]}
        ),
        422,
    )
    with pytest.raises(ValidationError):
        Credentials(keys=[one, one])
    async with app.state.engine.begin() as conn:
        db = DB(conn)
        assert not await db.all("SELECT id FROM attendance.readers")
        await db.run("SELECT set_config('khp.reader',:r,true)", r=str(one.reader_id))
        assert (await db.one("SELECT id FROM attendance.readers"))["id"] == one.reader_id
    with pytest.raises(ProgrammingError):
        async with app.state.engine.begin() as conn:
            await DB(conn).run("SELECT * FROM auth.accounts")


async def test_private_retries_and_review(studio, inbox):
    client, (one, two), _ = inbox
    admin = await admin_login(studio)
    member_browser, _ = await member(studio, admin, "viewer")
    health = "attendance/readers"
    evidence = "admin/attendance/review"
    base = "admin/readers/" + str(one.reader_id)
    criteria = {"reader_id": str(one.reader_id)}
    await member_browser.read(health, 403)
    await member_browser.send_cmd(base + "/sync-requests", status=403)
    await member_browser.send_cmd(evidence, criteria, 403)
    await member_browser.read(base + "/runs", 403)
    assert (await member_browser.read("me/attendance"))["reader_status"] == "delayed"
    await member_browser.read("me/attendance?office=Mayapur", 422)
    await member_browser.read("attendance/shifts?office=Mayapur", 403)
    await admin.read("attendance/shifts?office=invalid", 422)
    assert not await admin.read("attendance/shifts?office=Mayapur")
    assert all(x["stale"] for x in await admin.read(health))
    rid = str(uuid4())
    queued = await admin.send_cmd(base + "/sync-requests", rid=rid)
    for retry in [rid, None]:
        assert queued == await admin.send_cmd(base + "/sync-requests", rid=retry)
    assert (await admin.read("receipts/" + rid))["sync_request_id"] == queued["id"]
    assert (await client.get("/jobs", headers=auth(two))).json() == []
    for _ in range(2):
        assert (await client.get("/jobs", headers=auth(one))).json() == [
            {"id": queued["id"], **criteria}
        ]

    first = scan(one, 2, request_id=UUID(queued["id"]))
    row = punch()
    data = packet(first, row)
    await sync(client, one, packet(first, marker="complete"), 409)
    a, b = await asyncio.gather(sync(client, one, data), sync(client, one, data))
    assert a == b and a["accepted"] == 1
    await sync(client, one, data.model_copy(update={"rows": [punch("01")]}), 409)
    await sync(client, one, packet(first, row), 409)
    partial = (await admin.read(health))[1]
    assert (
        partial["last_state"] == "partial"
        and not partial["last_success"]
        and partial["pending"] == 1
    )
    await sync(client, one, packet(first, ordinal=1, marker="complete"), 409)
    duplicate = packet(first, row.model_copy(update={"verification": 9}), ordinal=1)
    assert (await sync(client, one, duplicate))["duplicates"] == 1
    end = packet(first, ordinal=2, marker="complete")
    assert (await sync(client, one, end)) == (await sync(client, one, end))
    assert (await client.get("/jobs", headers=auth(one))).json() == []
    assert (await admin.send_cmd(base + "/sync-requests", rid=rid))["finished_at"]
    complete = (await admin.read(health))[1]
    assert not complete["stale"] and complete["unresolved"] == 1
    assert not {"pin", "serial", "address", "token"}.intersection(complete)
    await sync(client, one, packet(scan(one, 0), marker="failed", failure="device_unavailable"))
    failed = (await admin.read(health))[1]
    assert failed["last_state"] == "failed" and failed["last_success"] == complete["last_success"]
    history = await admin.read(base + "/runs")
    assert [r["state"] for r in history] == ["failed", "complete"]
    second = scan(two, read_at=now() - timedelta(minutes=16))
    assert (await sync(client, two, packet(second, row)))["accepted"] == 1
    await sync(client, two, packet(second, ordinal=1, marker="complete"))
    assert (await admin.read(health))[0]["stale"]
    assert not await admin.send_cmd(evidence, {**criteria, "pin": "1"})
    found = await admin.send_cmd(
        evidence, {**criteria, "pin": "0001", "status": "verification_changed"}
    )
    assert len(found) == 1 and found[0]["observed_methods"] == [1, 9] and found[0]["raw_state"] == 4
    assert await admin.read("attendance/shifts") == []
    async with studio[2].begin() as conn:
        await DB(conn).run(
            "UPDATE attendance.readers SET enabled=false WHERE id=:id", id=one.reader_id
        )
    await admin.send_cmd(base + "/sync-requests", status=409)
    await sync(client, one, data, 404)


async def test_review_pages(studio, inbox):
    client, (key, other), _ = inbox
    admin = await admin_login(studio)
    run = scan(key, 500)
    rows = [punch(str(i).zfill(5)) for i in range(500)]
    assert (await sync(client, key, packet(run, *rows)))["accepted"] == 500
    target = "admin/attendance/review"
    criteria = {"reader_id": str(key.reader_id)}
    res = await admin.post(target, json=criteria, headers={"X-Request-ID": str(uuid4())})
    first = admin.unwrap(res)
    cursor = res.json()["meta"]["next_cursor"]
    assert len(first) == 50 and cursor
    page = await admin.send_cmd(target, {**criteria, "cursor": cursor})
    assert len({r["id"] for r in first + page}) == 100
    await admin.send_cmd(target, {**criteria, "cursor": cursor, "pin": "007"}, 410)
    await admin.send_cmd(target, {"reader_id": str(other.reader_id), "cursor": cursor}, 410)
