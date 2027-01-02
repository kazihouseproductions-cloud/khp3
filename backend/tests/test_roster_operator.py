"""Use the test suite's new loopback-only studio, never a configured database."""

import json

import pytest
from sqlalchemy.exc import DBAPIError
from test_auth import Browser

from khp.core import DB, Problem
from khp.roster_operator import apply, compare, snapshot, verify

STAMP = "2026-12-31T09:15:00+06:00"
OWNER = {"source_id": "o", "username": "example.admin", "display_name": "Synthetic operator"}
NEW = {"source_id": "n", "username": "One", "display_name": "Synthetic contributor"}


async def test_read_only_and_collisions(studio):
    _, _, engine = studio
    async with engine.begin() as conn:
        db = DB(conn)
        target = json.loads(json.dumps(await snapshot(db)))
        assert (await db.one("SHOW transaction_read_only"))["transaction_read_only"] == "on"
        assert all("verifier" not in r for r in target["accounts"])
        with pytest.raises(DBAPIError):
            await db.run("UPDATE org.workspaces SET policy=policy+1")
    async with engine.begin() as conn:
        assert await snapshot(DB(conn)) == target
    first = target["first_person"]
    plan = compare([OWNER, NEW], target)
    assert plan["counts"]["new"] == plan["counts"]["matched"] == 1
    assert plan["admin_active"] and plan["contributor_limited"] and not plan["admin_confirmed"]
    assert compare([OWNER], target, admin="separate")["counts"]["unresolved"] == 1
    assert compare([NEW], target, admin="n", links={"n": first})["counts"]["unresolved"] == 1
    assert (
        compare([NEW, {**NEW, "source_id": "z", "username": "ＯＮＥ"}], target)["counts"][
            "unresolved"
        ]
        == 2
    )
    target["retired"] = ["one"]
    assert compare([NEW], target)["review"][0]["reason"] == "retired_name"
    target["accounts"][0]["suspended"] = True
    assert compare([OWNER], target)["counts"]["disabled"] == 1
    with pytest.raises(Problem):
        compare([{**NEW, "disabled": True}], target)


async def pages(user, path):
    query = {"limit": 2}
    result = []
    while True:
        page = await user.get(path, params=query)
        result.extend(user.unwrap(page))
        query["cursor"] = page.json()["meta"].get("next_cursor")
        if not query["cursor"]:
            return result


async def test_atomic_issuance_directory_and_replay(studio):
    app, admin_password, engine = studio
    user = Browser(app)
    await user.login(admin_password)
    await user.replace()
    async with engine.begin() as conn:
        target = await snapshot(DB(conn))
    rows = [OWNER, NEW, {**NEW, "source_id": "n2", "username": "Two"}]
    decisions = {"links": {"o": target["first_person"]}, "admin": "o"}
    plan = compare(rows, target, exported_at=STAMP, **decisions)
    assert plan["counts"]["confirmed"] == 1 and plan["counts"]["new"] == 2
    options = dict(decisions, token=plan["token"], exported_at=STAMP)
    with pytest.raises(Problem, match="review_changed"):
        async with engine.begin() as conn:
            await apply(DB(conn), rows[:-1], **options, seal=lambda _: True)
    with pytest.raises(Problem, match="handoff_failed"):
        async with engine.begin() as conn:
            await apply(DB(conn), rows, **options, seal=lambda _: None)
    async with engine.begin() as conn:
        assert await snapshot(DB(conn)) == target
    captured = []

    def fake_seal(batch):
        captured.extend(batch)
        return b"synthetic"

    async with engine.begin() as conn:
        assert await apply(DB(conn), rows, **options, seal=fake_seal) == b"synthetic"
    assert not captured[0]["temporary_password"] and captured[0]["role"] == "Admin"
    assert len({r["temporary_password"] for r in captured[1:]}) == 2
    async with engine.begin() as conn:
        result = await verify(DB(conn), rows, **decisions, before=target)
        assert result == {"new": 2, "existing": 1, "unused": 2, "linked": 3, "additional": 0}
    async with engine.begin() as conn:
        db = DB(conn)
        assert await apply(db, rows, **options, seal=fake_seal) is None
        assert len(captured) == 3
        assert await db.all("SELECT 1 FROM attendance.punch_events") == []
        log = await db.all("SELECT action FROM ops.audit_log WHERE action LIKE 'roster.%'")
        assert len(log) == 3
        assert (
            await db.one(
                "SELECT count(*) AS n FROM attendance.history_evidence WHERE dataset='accounts'"
            )
        )["n"] == 3
    for _ in range(2):
        directory = await pages(user, "members")
        accounts = await pages(user, "admin/accounts")
        assert {r["id"] for r in directory} == {r["id"] for r in accounts}
        assert {r["username"] for r in accounts} == {r["username"] for r in rows}
        assert all(r["work_mode"] is None for r in accounts)
    contributor = Browser(app)
    issued = captured[1]["temporary_password"]
    assert (await contributor.login(issued, NEW["username"]))["state"] == "password_required"
    await contributor.read("members", 403)
    await contributor.replace("a9v!p2W", 422)
    assert (await contributor.replace("a9v!p2Wx"))["state"] == "active"
    await contributor.read("admin/accounts", 403)
    assert len(await contributor.read("members")) == 3
    await Browser(app).login(issued, NEW["username"], 401)
