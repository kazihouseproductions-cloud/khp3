import asyncio
import json
from uuid import uuid4

import httpx
import pytest

from khp.config import ORIGIN
from khp.core import COOKIE, DB, Problem
from khp.operator import initialize

SECRET = "A synthetic passphrase 921!"
USER = "example.admin"


class Browser(httpx.AsyncClient):
    def __init__(self, app):
        super().__init__(
            transport=httpx.ASGITransport(app=app),
            base_url=ORIGIN + "/api/v1/",
            headers={"origin": ORIGIN},
        )

    async def read(self, path, status=200, **kw):
        res = await self.get(path, **kw)
        assert res.status_code == status, (path, res.status_code, res.text[:300])
        return self.unwrap(res)

    def unwrap(self, res):
        assert res.headers["cache-control"] == "no-store"
        if res.is_error:
            assert res.headers["content-type"] == "application/problem+json"
            return res.json()
        data = res.json()["data"]
        if isinstance(data, dict) and "csrf_token" in data:
            self.headers["X-CSRF-Token"] = data["csrf_token"]
        return data

    async def send_cmd(self, path, body=None, status=200, rid=None, method="POST", **kw):
        res = await self.request(
            method,
            path,
            headers={"X-Request-ID": rid or str(uuid4()), **kw.pop("headers", {})},
            json=body,
            **kw,
        )
        assert res.status_code == status, (
            path,
            res.status_code,
            res.text[:300] if res.is_error else "unexpected success",
        )
        return self.unwrap(res)

    async def login(self, password, user=USER, status=200):
        await self.read("session")
        return await self.send_cmd(
            "session/login", {"username": user, "password": password}, status
        )

    async def replace(self, new=SECRET, status=200):
        return await self.send_cmd("session/initial-password", {"new_password": new}, status)


async def test_exchange(studio):
    app, temp, engine = studio
    a, b = Browser(app), Browser(app)
    res = await a.get("session")
    assert a.unwrap(res)["state"] == "anonymous"
    directives = {item.strip() for item in res.headers["content-security-policy"].split(";")}
    assert {"default-src 'self'", "object-src 'none'", "media-src 'self' blob:"} <= directives
    header = res.headers["set-cookie"].lower()
    assert (
        "secure" in header
        and "httponly" in header
        and "domain=" not in header
        and "samesite=lax" in header
    )
    before = a.cookies[COOKIE]
    await a.send_cmd(
        "session/login",
        {"username": USER, "password": temp},
        403,
        headers={"Origin": "https://invalid.example"},
    )
    await a.send_cmd(
        "session/login", {"username": USER, "password": temp}, 403, headers={"X-CSRF-Token": "bad"}
    )
    await a.send_cmd("session/login", {"username": USER, "password": temp, "admin": True}, 422)
    await a.read("session?as=another", 400)
    await a.read("me/sessions", 401)
    await a.login("invalid", status=401)
    await a.login(temp, USER + "\t", 401)
    await b.read("session")

    async def race(browser):
        return await browser.post(
            "session/login",
            json={"username": USER.upper(), "password": temp},
            headers={"X-Request-ID": str(uuid4())},
        )

    results = await asyncio.gather(race(a), race(b))
    assert sorted(r.status_code for r in results) == [200, 401]
    i = next(i for i, v in enumerate(results) if v.status_code == 200)
    active, other = (a, b) if i == 0 else (b, a)
    assert active.unwrap(results[i])["state"] == "password_required"
    restricted = active.cookies[COOKIE]
    assert restricted != before
    await active.read("me/sessions", 403)
    await active.replace(temp, 422)
    await active.replace("passwordpassword", 422)
    assert (await active.replace())["state"] == "active"
    assert active.cookies[COOKIE] != restricted
    await other.login(temp, status=401)
    await other.login(SECRET)
    from khp.live import Hello, authorize

    connection = uuid4()
    issued = await active.send_cmd("live-tickets", {"connection_id": str(connection)})
    hello = Hello(
        kind="connect", connection_id=connection, ticket=issued["ticket"], policy_version="1"
    )
    live_engine = app.state.engine
    assert not await authorize(live_engine, other.cookies[COOKIE], hello)
    claimed = await asyncio.gather(
        *(authorize(live_engine, active.cookies[COOKIE], hello) for _ in range(2))
    )
    assert len([r for r in claimed if r]) == 1
    assert not await authorize(live_engine, active.cookies[COOKIE], hello)
    devices = await active.read("me/sessions")
    assert len(devices) == 2
    device = next(d for d in devices if not d["current"])
    await active.send_cmd(
        "me/sessions/" + device["id"],
        method="DELETE",
        headers={"X-Base-Version": device["version"]},
    )
    await other.read("me/sessions", 401)
    await active.send_cmd("me/username", {"current_password": SECRET, "username": "Other.User"})
    await active.send_cmd("me/username", {"current_password": SECRET, "username": USER}, 409)
    await active.send_cmd(
        "me/password", {"current_password": SECRET, "new_password": SECRET + " changed"}
    )
    await active.send_cmd("session/logout")
    await active.login(SECRET, "other.user", 401)
    await active.login(SECRET + " changed", "other.user")
    async with engine.begin() as conn:
        db = DB(conn)
        with pytest.raises(Problem):
            await initialize(db, "duplicate", "duplicate")
        for table in ["ops.command_receipts", "ops.audit_log", "ops.outbox"]:
            data = json.dumps(
                [dict(r) for r in await db.all("SELECT * FROM " + table)], default=str
            )
            assert SECRET not in data and temp not in data and restricted not in data
        await db.run("UPDATE auth.sessions SET expires_at=now()-interval '1 minute'")
    await active.read("me/sessions", 401)
    for _ in range(5):
        await active.login("invalid", "no-account", 401)
    await active.login("invalid", "no-account", 429)
