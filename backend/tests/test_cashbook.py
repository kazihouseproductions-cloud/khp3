import asyncio
import csv
import io
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_auth import SECRET, Browser

from khp.cash_exports import process_cash_export
from khp.config import database_url
from khp.core import DB, Problem, business_date
from khp.operator import bind_cashbook
from khp.worker import reclaim


async def configured(studio):
    _, _, engine = studio
    admin = await admin_login(studio)
    b, p = await member(studio, admin, "journal")
    await admin.read("cashbook", 404)
    await b.read("cashbook", 404)
    async with engine.begin() as conn:
        db = DB(conn)
        who = (await db.one("SELECT id FROM auth.accounts WHERE person_id=:p", p=p))["id"]
        fresh = await bind_cashbook(db, who)
    with pytest.raises(Problem):
        async with engine.begin() as conn:
            await bind_cashbook(DB(conn), uuid4())
    await b.read("cashbook", 401)
    await b.login(SECRET, "journal", 401)
    await b.login(fresh, "journal")
    password = "Verified synthetic phrase 195"
    await b.replace(password)
    assert "Accounts" not in (await admin.read("bootstrap"))["navigation"]
    assert "Accounts" in (await b.read("bootstrap"))["navigation"]
    info = await admin.read("admin/accounts/" + p)
    assert info["recovery"] == "operator"
    await admin.send_cmd(
        "admin/accounts/" + p + "/temporary-password",
        {
            "base_version": info["version"],
            "identity_verified": True,
            "reason": "verification",
            "current_password": SECRET,
        },
        403,
    )
    return admin, b, password


def item(amount="10.10", version="1"):
    return {
        "entry_date": business_date().isoformat(),
        "kind": "Income",
        "category": "Tests",
        "note": "=1+1",
        "amount": amount,
        "base_version": version,
    }


async def test_owner_post_void_and_limits(studio):
    admin, b, password = await configured(studio)
    route = "cashbook/entries"
    await admin.send_cmd(route, item(), 404)
    for price in [1, 0.1, "0", "-10.00", "1.237", "10000000000.01", "1e7", "NaN"]:
        await b.send_cmd(route, item(price), 422)
    await b.send_cmd(
        route, {**item(), "entry_date": (business_date() + timedelta(days=1)).isoformat()}, 422
    )
    rid = str(uuid4())
    first, second = await asyncio.gather(*(b.send_cmd(route, item(), rid=rid) for _ in range(2)))
    assert first == second and first["number"] == 1
    await b.send_cmd(route, item("20"), 409, rid=rid)
    await admin.read("receipts/" + rid, 404)
    await b.send_cmd(route, item(), 409)
    posted = await b.send_cmd(route, {**item("0.19", "2"), "kind": "Expense"})
    assert posted["number"] == 2 and (await b.read("cashbook"))["balance"] == "9.91"
    assert (await b.read("cashbook?kind=Income"))["expenses"] == "0.00"
    path = route + "/" + posted["id"] + "/void"
    void = {"reason": "Duplicate", "base_version": "3", "current_password": password}
    await b.send_cmd(path, {**void, "current_password": "wrong"}, 403)
    await admin.send_cmd(path, {**void, "current_password": SECRET}, 404)
    key = str(uuid4())
    r = await b.send_cmd(path, void, rid=key)
    assert r["reason"] == "Duplicate" and r == await b.send_cmd(path, void, rid=key)
    await b.send_cmd(path, {**void, "base_version": "4"}, 409)
    book = await b.read("cashbook")
    assert book["balance"] == "10.10" and book["version"] == "4" and len(book["entries"]) == 2
    assert "Duplicate" not in str(await admin.read("admin/audit"))
    assert "Duplicate" not in str(await b.read("receipts/" + key))


async def test_restricted_csv(studio):
    admin, b, password = await configured(studio)
    app, _, engine = studio
    entry = await b.send_cmd("cashbook/entries", item())
    command = {
        "base_version": "2",
        "current_password": password,
        "format": "csv",
        "category": "Tests",
    }
    await admin.send_cmd("cashbook/exports", {**command, "current_password": SECRET}, 404)
    await b.send_cmd("cashbook/exports", {**command, "current_password": "x"}, 403)
    key = str(uuid4())
    job = await b.send_cmd("cashbook/exports", command, rid=key)
    assert job["state"] == "queued" and not job["file_id"]
    assert (await b.send_cmd("cashbook/exports", command, rid=key)) == job
    await b.send_cmd(
        "cashbook/entries/" + entry["id"] + "/void",
        {"current_password": password, "reason": "Later void", "base_version": "2"},
    )
    await b.send_cmd("cashbook/entries", item("44", "3"))
    worker = create_async_engine(database_url("WORKER"))
    config = app.state.settings
    try:
        assert await process_cash_export(worker, config)
        assert not await process_cash_export(worker, config)
        path = "exports/" + job["id"]
        ready = await b.read(path)
        assert ready["state"] == "ready"
        url = "files/" + ready["file_id"] + "/versions/" + ready["version_id"] + "/content"
        second = Browser(app)
        await second.login(password, "journal")
        for user in [admin, second]:
            await user.read(path, 404)
            await user.read("receipts/" + key, 404)
            await user.read(url, 404)
            assert (await user.head(url)).status_code == 404
        result = await b.get(url)
        assert result.status_code == 200
        rows = list(csv.reader(io.StringIO(result.content.decode("utf-8-sig"))))
        assert len(rows) == 2 and rows[1][4:7] == ["'=1+1", "10.10", "Posted"]
        assert (await b.get(url, headers={"Range": "bytes=0-3"})).content == result.content[:4]
        async with engine.begin() as conn:
            await DB(conn).run("UPDATE finance.cash_exports SET expires_at=now()-interval '1 hour'")
        await b.read(url, 404)
        assert (await b.read(path))["state"] == "expired"
        assert not await process_cash_export(worker, config)
        assert await reclaim(worker, config) == 1
        assert not list((config.storage / "objects").iterdir())
        await b.send_cmd("cashbook/exports", {**command, "base_version": "4"})
        await b.send_cmd("session/logout")
        assert not await process_cash_export(worker, config)
        assert not list((config.storage / "objects").iterdir())
    finally:
        await worker.dispose()
