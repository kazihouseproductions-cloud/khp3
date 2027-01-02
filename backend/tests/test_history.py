import json
import secrets
from datetime import UTC, datetime
from hashlib import sha256
from uuid import uuid4

import pytest
from pydantic import SecretStr, ValidationError
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.ext.asyncio import create_async_engine
from test_auth import Browser
from test_readers import packet, punch, scan

from khp.config import database_url
from khp.core import DB, Problem
from khp.history import load, provision, stage
from khp.history_source import SITES, Snapshot, reconcile
from khp.ingest import record
from khp.reader_wire import Key


def fixture():
    base = {
        "id": "ev1",
        "workplace": "mayapur",
        "pin": "0001",
        "member": "w1",
        "local": "2026-12-04 12:00:00",
        "code": "4",
        "verification": "1",
        "sensor": "01",
    }
    return {
        "exported_at": "2026-12-31T08:15:00+06:00",
        "accounts": [
            {
                "id": "a",
                "username": "example.admin",
                "display": "Initial",
                "disabled": False,
                "test": False,
            },
            {
                "id": "b",
                "username": "NoMembership",
                "display": "Synthetic",
                "disabled": False,
                "test": False,
            },
            {
                "id": "c",
                "username": "Preserve",
                "display": "Disabled",
                "disabled": True,
                "test": True,
            },
        ],
        "workplaces": [{"id": k, "workplace": k, "name": v} for k, v in SITES.items()],
        "access": [{"id": "access", "account": "b", "role": "admin", "workplace": "office"}],
        "memberships": [
            {"id": "w1", "workplace": "mayapur", "account": "a"},
            {"id": "w1", "workplace": "ogopogo", "account": None},
        ],
        "bindings": [
            {"id": "binding", "workplace": "mayapur", "member": "w1", "held": True, "pin": "0001"}
        ],
        "settings": [
            {
                "id": k,
                "workplace": k,
                "enabled": k in ("ogopogo", "mayapur"),
                "shared_from": "mayapur" if k == "game_dev" else None,
            }
            for k in SITES
        ],
        "punches": [
            base,
            {**base, "workplace": "game_dev", "member": None},
            {**base, "id": "ev2", "member": "old", "workplace": "game_dev"},
            {**base, "workplace": "ogopogo"},
        ],
        "reviews": [
            {
                "id": "r1",
                "day": "2026-12-04",
                "workplace": "game_dev",
                "member": None,
                "status": "",
                "note": None,
            }
        ],
        "overrides": [
            {
                "id": "o1",
                "day": "2026-12-04",
                "workplace": "mayapur",
                "member": "w1",
                "start": "12:00",
                "end": None,
            }
        ],
    }


def test_controls(tmp_path):
    data = fixture()
    path = tmp_path / "synthetic.json"
    raw = json.dumps(data).encode()
    path.write_bytes(raw)
    with pytest.raises(ValueError):
        load(path, "0" * 64)
    snapshot = load(path, sha256(raw).hexdigest())
    rows, counts = reconcile(snapshot)
    assert counts["candidate_groups"] == 3 and counts["pairs"] == counts["unpaired_shared"] == 1
    assert (
        counts["real_accounts"] == 2
        and counts["unresolved_punches"] == 3
        and counts["unresolved_reviews"] == 1
    )
    assert "missing_reference" in rows[1]["issues"] and rows[1]["account"] is None
    assert "missing_member" in rows[2]["issues"] and "missing_account" in rows[3]["issues"]
    data["workplaces"][0]["name"] = "Mayapur"
    with pytest.raises(Problem):
        Snapshot.model_validate_json(json.dumps(data))
    with pytest.raises(ValidationError):
        Snapshot.model_validate_json(json.dumps({**fixture(), "password": "forbidden"}))
    duplicate = fixture()
    duplicate["punches"].append(duplicate["punches"][0])
    with pytest.raises(Problem):
        Snapshot.model_validate_json(json.dumps(duplicate))


async def test_rehearsal(studio):
    app, _, owner = studio
    source = Snapshot.model_validate_json(json.dumps(fixture()))
    async with owner.begin() as conn:
        db = DB(conn)
        report = await stage(db, source)
        assert report.added_rows == 23
        assert (await stage(db, source)).added_rows == 0
        assert (await db.one("SELECT count(*) n FROM auth.accounts"))["n"] == 1
        assert (await db.one("SELECT count(*) n FROM attendance.punch_events"))["n"] == 0
        [row] = await db.all("SELECT * FROM attendance.history_evidence WHERE dataset='reviews'")
        assert (
            row["payload"]["status"] == ""
            and row["payload"]["note"] is None
            and "pin" not in row["payload"]
        )
        assert (
            await db.one(
                "SELECT payload FROM attendance.history_evidence WHERE dataset='overrides'"
            )
        )["payload"]["end"] is None
        event = await db.one(
            "SELECT * FROM attendance.history_evidence WHERE dataset='punches' AND workplace='mayapur'"
        )
        assert (
            event["account_key"] == "a"
            and "pin_hold" in event["issues"]
            and event["payload"]["pin"] == "0001"
        )
        assert event["instant"] == datetime(2026, 12, 4, 6, tzinfo=UTC)
        device = Key(reader_id=uuid4(), token=SecretStr(secrets.token_urlsafe(32)))
        await db.run(
            """INSERT INTO attendance.readers(workspace_id,id,office,serial,enabled) SELECT id,:id,'Ogopogo',:serial,true FROM org.workspaces""",
            id=device.reader_id,
            serial=str(device.reader_id),
        )
        reading = scan(device, 2)
        await record(
            db,
            packet(
                reading,
                punch(instant=event["instant"]),
                punch(instant=datetime(2026, 12, 4, 12, tzinfo=UTC)),
            ),
        )
        await record(db, packet(reading, ordinal=1, marker="complete"))
        candidate = await db.all(
            "SELECT basis FROM attendance.live_candidates WHERE workplace='mayapur'"
        )
        assert {r["basis"] for r in candidate} == {"same_fields", "shifted_time"}
        with pytest.raises(Problem):
            await provision(db, report.id, "c", link_admin=False)
        first = await provision(db, report.id, "a", link_admin=True)
        user = await provision(db, report.id, "b", link_admin=False)
        assert not first.temporary_password and user.temporary_password
        assert (
            await db.one(
                """SELECT key FROM org.memberships m JOIN org.roles r ON r.id=m.role_id WHERE person_id=:p""",
                p=user.person_id,
            )
        )["key"] == "contributor"
        assert not await db.all("SELECT * FROM org.work_modes WHERE person_id=:p", p=user.person_id)
        assert not await db.all("SELECT * FROM attendance.shifts")
        revised = fixture()
        revised["exported_at"] = "2027-01-01T13:14:00+06:00"
        revised["reviews"][0]["status"] = "Reviewed"
        another = await stage(db, Snapshot.model_validate_json(json.dumps(revised)))
        assert another.added_rows == 1 and another.id != report.id
        again = await provision(db, another.id, "b", link_admin=False)
        assert user.person_id == again.person_id and not again.temporary_password
    browser = Browser(app)
    await browser.login(user.temporary_password.get_secret_value(), "NoMembership")
    await browser.replace()
    assert not (await browser.read("bootstrap"))["viewer"]["admin"]
    for role in ("API", "WORKER", "INGEST"):
        engine = create_async_engine(database_url(role))
        try:
            with pytest.raises(ProgrammingError):
                async with engine.begin() as conn:
                    await DB(conn).all("SELECT * FROM attendance.history_evidence")
        finally:
            await engine.dispose()
