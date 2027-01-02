"""Private account onboarding. No HTTP routes, command line plaintext, or attendance facts.

Pass a DB inside a fresh engine.begin() transaction. Use an authenticated private
channel for snapshots and approval decisions. A preview is never permission to apply.
"""

import json
from collections import Counter
from collections.abc import Callable
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from khp.core import DB, Problem, fingerprint, require
from khp.security import matches, register, temporary, username_key

Record = dict[str, Any]


async def snapshot(db: DB) -> Record:
    """Run as the first command. No verifier, password, contact, or session data."""
    await db.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    return await _target(db)


async def _target(db: DB) -> Record:
    info = await db.one("""SELECT w.id,i.first_person,w.policy,
        (SELECT version_num FROM alembic_version) AS revision,
        EXISTS(SELECT 1 FROM ops.audit_log l WHERE l.workspace_id=w.id
          AND l.target=i.first_person AND l.action='initialize' AND l.outcome='committed') initialized
        FROM org.workspaces w JOIN auth.installation i ON i.workspace_id=w.id""")
    await db.scope(info["id"], info["first_person"])
    accounts = await db.all("""SELECT a.id::text AS account_id,a.person_id::text AS person_id,
        a.version,a.suspended,a.protected,u.username,u.name_key,p.display_name,
        m.active,r.key AS role_key,r.label AS role,r.id::text AS role_id,
        s.source_id,s.snapshot::text AS snapshot_id
        FROM auth.accounts a JOIN org.people p ON p.id=a.person_id
        LEFT JOIN auth.usernames u ON u.account_id=a.id AND u.retired_at IS NULL
        LEFT JOIN org.memberships m ON m.workspace_id=org.scope() AND m.person_id=p.id
        LEFT JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
        LEFT JOIN attendance.source_people s ON s.workspace_id=m.workspace_id AND s.person_id=p.id
        ORDER BY a.id""")
    retired = await db.all("""SELECT name_key FROM auth.usernames
        WHERE retired_at IS NOT NULL ORDER BY name_key""")
    contributor = await db.optional("""SELECT id::text AS id,label,
        NOT (all_projects OR manage OR share OR approve OR supervise OR attendance) AS limited
        FROM org.roles WHERE workspace_id=org.scope() AND key='contributor' AND retired_at IS NULL""")
    return {
        "workspace_id": str(info["id"]),
        "first_person": str(info["first_person"]),
        "initialized": info["initialized"],
        "policy": info["policy"],
        "version": info["revision"],
        "accounts": [dict(r) for r in accounts],
        "retired": [r["name_key"] for r in retired],
        "contributor": dict(contributor) if contributor else None,
    }


def _name(row: Record) -> str | None:
    if any(
        not isinstance(value, str)
        or not value.strip()
        or len(value) > 120
        or any(ord(c) < 32 for c in value)
        for value in row.values()
    ):
        return None
    # register strips surrounding spaces. Hold a spelling that would be changed.
    if row["username"] != row["username"].strip() or row["source_id"] == "separate":
        return None
    try:
        return username_key(row["username"])
    except Problem:
        return None


def compare(
    rows: list[Record],
    target: Record,
    *,
    links: dict[str, str] | None = None,
    admin: str | None = None,
    exported_at: str | None = None,
) -> Record:
    """Compare the independently verified, active, non-test projection locally.

    All review results are private. Only counts may be published. A separate
    Admin or a verified source ID plus a person-ID mapping is required to apply.
    """
    require(
        rows
        and all(
            set(r) == {"source_id", "username", "display_name"}
            and all(isinstance(v, str) for v in r.values())
            for r in rows
        ),
        422,
        "invalid_roster",
    )
    if exported_at is not None:
        require(datetime.fromisoformat(exported_at).tzinfo, 422, "missing_export_timezone")
    links = {} if links is None else links
    accounts = target["accounts"]
    first = target["first_person"]
    people = {p["person_id"]: p for p in accounts}
    names = {p["name_key"]: p for p in accounts if p["name_key"]}
    mapped = {p["source_id"]: p for p in accounts if p["source_id"] is not None}
    retired = set(target["retired"])
    keys = [_name(r) for r in rows]
    by_key = Counter(keys)
    by_id = Counter(r["source_id"] for r in rows)
    by_link = Counter(links.values())
    owner = people.get(first, {})
    valid_admin = bool(
        target["initialized"]
        and owner
        and owner["active"]
        and owner["protected"]
        and not owner["suspended"]
        and owner["role_key"] == "admin"
        and owner["username"]
    )
    admin_confirmed = valid_admin and (
        (admin == "separate" and first not in by_link and not owner["source_id"])
        or (
            admin is not None
            and admin in by_id
            and (links.get(admin) == first or owner["source_id"] == admin)
        )
    )
    require(links.keys() <= by_id.keys(), 422, "unknown_source_link")
    review: list[Record] = []
    counts = dict.fromkeys(("new", "linked", "matched", "confirmed", "disabled", "unresolved"), 0)
    for row, key in zip(rows, keys, strict=True):
        sid = row["source_id"]
        prior, named = mapped.get(sid), names.get(key)
        chosen = people.get(links[sid]) if sid in links else None
        person = prior or named or chosen
        status = "unresolved"
        if key is None:
            reason = "invalid_identity"
        elif by_id[sid] != 1 or by_key[key] != 1:
            reason = "duplicate_source"
        elif key in retired:
            reason = "retired_name"
        elif sid in links and (not chosen or by_link[links[sid]] != 1 or chosen != person):
            reason = "invalid_link"
        elif person and (person["suspended"] or not person["active"]):
            status, reason = "disabled", "inactive_target"
        elif person and (
            person["source_id"] not in (None, sid) or (prior and named and prior != named)
        ):
            reason = "conflicting_source"
        elif admin == sid and (not person or person["person_id"] != first):
            reason = "admin_mismatch"
        elif not person:
            status, reason = "new", "new_contributor"
        elif person["person_id"] == first and admin is not None and sid != admin:
            reason = "admin_mismatch"
        elif prior:
            status, reason = "linked", "preserve_existing"
        elif not chosen:
            status, reason = "matched", "verify_person_id"
        elif chosen["username"] != row["username"]:
            reason = "different_username"
        else:
            status, reason = "confirmed", "verified_person_id"
        counts[status] += 1
        review.append(
            {
                **row,
                "status": status,
                "reason": reason,
                "person_id": person["person_id"] if person else None,
            }
        )
    token = fingerprint(
        {
            "scope": "workspace-accounts-only-v1",
            "rows": rows,
            "exported_at": exported_at,
            "target": target,
            "links": links,
            "admin": admin,
        }
    ).hex()
    return {
        "counts": counts,
        "review": review,
        "token": token,
        "admin_confirmed": admin_confirmed,
        "admin_active": valid_admin,
        "contributor_limited": bool(target["contributor"] and target["contributor"]["limited"]),
    }


def _require_approved(plan: Record) -> None:
    require(plan["admin_confirmed"], 409, "admin_unconfirmed")
    require(plan["contributor_limited"], 409, "contributor_permissions")
    require(
        not any(plan["counts"][s] for s in ("unresolved", "disabled", "matched")),
        409,
        "roster_unresolved",
    )


async def _source(db: DB, rows: list[Record], exported_at: str) -> UUID:
    # Use the accounts projection and IDs understood by history.provision.
    # Never manufacture workplace, punch or membership datasets.
    data = [
        {
            "id": r["source_id"],
            "username": r["username"],
            "display": r["display_name"],
            "test": False,
            "disabled": False,
        }
        for r in rows
    ]
    batch = await db.one(
        """INSERT INTO attendance.history_snapshots(workspace_id,source,exported_at,digest,counts)
        VALUES(org.scope(),'workspace',:stamp,:digest,CAST(:counts AS jsonb)) RETURNING id""",
        stamp=datetime.fromisoformat(exported_at),
        digest=fingerprint({"accounts": data, "exported_at": exported_at}),
        counts=json.dumps({"accounts": len(data), "real_accounts": len(data)}),
    )
    digest = fingerprint(data)
    file = await db.optional(
        """SELECT id FROM attendance.source_files
        WHERE workspace_id=org.scope() AND dataset='accounts' AND digest=:d""",
        d=digest,
    )
    if not file:
        file = await db.one(
            """INSERT INTO attendance.source_files(workspace_id,dataset,digest,row_count)
            VALUES(org.scope(),'accounts',:d,:n) RETURNING id""",
            d=digest,
            n=len(data),
        )
        await db.run(
            """INSERT INTO attendance.source_rows(file_id,workplace,legacy_id,ordinal,payload)
            SELECT :file,'',value->>'id',ordinality,value
            FROM jsonb_array_elements(CAST(:rows AS jsonb)) WITH ORDINALITY""",
            file=file["id"],
            rows=json.dumps(data),
        )
    await db.run(
        """INSERT INTO attendance.snapshot_files(workspace_id,snapshot,file_id,dataset)
        VALUES(org.scope(),:batch,:file,'accounts')""",
        batch=batch["id"],
        file=file["id"],
    )
    return UUID(str(batch["id"]))


async def _check(
    db: DB,
    before: Record,
    plan: Record,
    rows: list[Record],
    links: dict[str, str],
    admin: str,
) -> dict[str, int]:
    """Check the same invariants before commit and in a new post-commit transaction."""
    after = await _target(db)
    repeated = compare(rows, after, links=links, admin=admin)
    _require_approved(repeated)
    require(repeated["counts"]["linked"] == len(rows), 409, "missing_links")
    old = {r["person_id"]: r for r in before["accounts"]}
    current = {r["person_id"]: r for r in after["accounts"]}
    by_source = {r["source_id"]: r for r in current.values() if r["source_id"]}
    added = []
    for row in plan["review"]:
        acct = by_source[row["source_id"]]
        if row["status"] == "new":
            require(
                acct["person_id"] not in old
                and acct["role_key"] == "contributor"
                and acct["role_id"] == before["contributor"]["id"]
                and not acct["protected"]
                and acct["username"] == row["username"]
                and acct["display_name"] == row["display_name"],
                409,
                "new_account_mismatch",
            )
            added.append(UUID(acct["person_id"]))
        else:
            require(acct["person_id"] == row["person_id"], 409, "wrong_link")
    require(
        current.keys() == old.keys() | {str(p) for p in added}
        and all(
            before[k] == after[k]
            for k in (
                "workspace_id",
                "first_person",
                "initialized",
                "version",
                "retired",
                "contributor",
            )
        ),
        409,
        "installation_changed",
    )
    confirmed = {r["person_id"] for r in plan["review"] if r["status"] == "confirmed"}
    for person, account in old.items():
        permitted = {"source_id", "snapshot_id"} if person in confirmed else set()
        require(
            all(current[person][k] == v for k, v in account.items() if k not in permitted),
            409,
            "existing_account_changed",
        )
    # Assert both directory projections and absence of inferred permissions or work modes.
    valid = await db.one(
        """SELECT count(*) AS n FROM auth.accounts a
        JOIN auth.credentials c ON c.account_id=a.id
        JOIN org.memberships m ON m.person_id=a.person_id AND m.workspace_id=org.scope()
        JOIN space.spaces s ON s.person_id=m.person_id AND s.workspace_id=m.workspace_id
        WHERE a.person_id=ANY(CAST(:ids AS uuid[])) AND m.active AND NOT a.suspended
        AND m.department_id IS NULL AND c.temporary AND c.exchanged_at IS NULL
        AND c.expires_at=c.issued_at+interval '24 hours' AND c.expires_at>clock_timestamp()
        AND NOT EXISTS(SELECT FROM org.work_modes WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM org.team_members WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM org.reporting_lines WHERE a.person_id IN(person_id,supervisor_id))
        AND NOT EXISTS(SELECT FROM space.project_rules WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM space.tool_members WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM space.module_grants WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM space.upload_grants WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM finance.cost_grants WHERE person_id=a.person_id)
        AND NOT EXISTS(SELECT FROM finance.cashbooks WHERE account_id=a.id)""",
        ids=added,
    )
    require(valid["n"] == len(added), 409, "new_account_state")
    return {
        "new": len(added),
        "existing": len(rows) - len(added),
        "unused": valid["n"],
        "linked": len(rows),
        "additional": repeated["counts"]["new"],
    }


async def verify(
    db: DB,
    rows: list[Record],
    *,
    links: dict[str, str],
    admin: str,
    before: Record,
) -> dict[str, int]:
    """Call in a fresh transaction after commit, before distributing the handoff."""
    await db.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    plan = compare(rows, before, links=links, admin=admin)
    _require_approved(plan)
    return await _check(db, before, plan, rows, links, admin)


async def apply(
    db: DB,
    rows: list[Record],
    *,
    links: dict[str, str],
    admin: str,
    token: str,
    exported_at: str,
    seal: Callable[[list[Record]], Any],
) -> Any:
    """Apply only an approved plan. The trusted callback must encrypt before commit.

    Use a fresh transaction and let any failure escape its context to roll back.
    Keep the ciphertext private until commit succeeds. A replay returns None.
    """
    await db.run("SET LOCAL lock_timeout='5s'")
    await db.one("SELECT id FROM org.workspaces FOR UPDATE")
    await db.run("SELECT id FROM auth.accounts ORDER BY id FOR SHARE")
    before = await _target(db)
    plan = compare(rows, before, links=links, admin=admin, exported_at=exported_at)
    _require_approved(plan)
    if plan["counts"]["linked"] == len(rows):
        return None
    require(bool(exported_at) and plan["token"] == token, 409, "review_changed")
    workspace = UUID(before["workspace_id"])
    owner = UUID(before["first_person"])
    contributor = UUID(before["contributor"]["id"])
    existing = {r["person_id"]: r for r in before["accounts"]}
    # A row-version comparison stays on the NAS. No credential value leaves PostgreSQL.
    original = await db.all(
        "SELECT account_id,xmin::text AS version FROM auth.credentials ORDER BY account_id FOR SHARE"
    )
    batch = await _source(db, rows, exported_at)
    delivery: list[Record] = []
    issued: set[str] = set()
    for row in plan["review"]:
        new = row["status"] == "new"
        person = uuid4() if new else UUID(row["person_id"])
        password = expiry = None
        if new:
            account = await register(
                db, person, row["username"], row["display_name"], contributor, False
            )
            password, expiry = await temporary(db, account, owner)
            saved = await db.one(
                "SELECT verifier FROM auth.credentials WHERE account_id=:id", id=account
            )
            require(
                password not in issued and await matches(saved["verifier"], password),
                409,
                "issuance_failed",
            )
            issued.add(password)
        if row["status"] != "linked":
            await db.run(
                """INSERT INTO attendance.source_people(workspace_id,source_id,person_id,snapshot)
                VALUES(org.scope(),:sid,:person,:batch)""",
                sid=row["source_id"],
                person=person,
                batch=batch,
            )
            await db.audit(
                "roster.provision" if new else "roster.link",
                "committed",
                w=workspace,
                target=person,
                rid=batch,
                reason="Verified Workspace account projection",
            )
        source = row if new else existing[str(person)]
        delivery.append(
            {
                "display_name": source["display_name"],
                "username": source["username"],
                "role": before["contributor"]["label"] if new else source["role"],
                "status": "Active - password change required"
                if new
                else "Existing - password unchanged",
                "temporary_password": password,
                "expires_at": expiry,
            }
        )
    if issued:
        await db.run("UPDATE org.workspaces SET policy=policy+1 WHERE id=org.scope()")
    await _check(db, before, plan, rows, links, admin)
    require(
        original
        == await db.all(
            """SELECT account_id,xmin::text AS version FROM auth.credentials
            WHERE account_id=ANY(CAST(:ids AS uuid[])) ORDER BY account_id""",
            ids=[UUID(r["account_id"]) for r in existing.values()],
        ),
        409,
        "existing_credentials_changed",
    )
    sealed = seal(delivery)
    require(sealed and sealed is not delivery, 409, "handoff_failed")
    return sealed
