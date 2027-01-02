"""Owner-only historical rehearsal. Private data never enters HTTP, AI or the reader inbox."""

import argparse
import asyncio
import json
from hashlib import sha256
from pathlib import Path
from uuid import UUID, uuid4

from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import create_async_engine

from .config import database_url
from .core import DB, Model, Problem, fingerprint, require
from .history_source import DATASETS, Snapshot, reconcile
from .security import register, temporary, username_key


class Report(Model):
    id: UUID
    counts: dict[str, int]
    added_rows: int


async def stage(db: DB, source: Snapshot) -> Report:
    source = Snapshot.model_validate(source.model_dump(exclude_unset=True))
    workspace = (await db.one("SELECT id FROM org.workspaces FOR UPDATE"))["id"]
    content = source.model_dump(mode="json", exclude_unset=True)
    digest = fingerprint(content)
    known = await db.optional(
        "SELECT id,counts FROM attendance.history_snapshots WHERE workspace_id=:w AND digest=:d",
        w=workspace,
        d=digest,
    )
    if known:
        return Report(id=known["id"], counts=known["counts"], added_rows=0)
    findings, counts = reconcile(source)
    snapshot = (
        await db.one(
            """INSERT INTO attendance.history_snapshots(workspace_id,source,exported_at,digest,counts)
        VALUES(:w,'workspace',:stamp,:digest,CAST(:counts AS jsonb)) RETURNING id""",
            w=workspace,
            stamp=source.exported_at,
            digest=digest,
            counts=json.dumps(counts),
        )
    )["id"]
    added = 0
    for dataset in DATASETS:
        rows = content[dataset]
        key = fingerprint(rows)
        file = await db.optional(
            """SELECT id FROM attendance.source_files WHERE workspace_id=:w AND dataset=:name AND digest=:key""",
            w=workspace,
            name=dataset,
            key=key,
        )
        if not file:
            file = await db.one(
                """INSERT INTO attendance.source_files(workspace_id,dataset,digest,row_count)
                VALUES(:w,:name,:key,:n) RETURNING id""",
                w=workspace,
                name=dataset,
                key=key,
                n=len(rows),
            )
            for start in range(0, len(rows), 500):
                values = [
                    {
                        "file": file["id"],
                        "site": r.get("workplace", ""),
                        "id": r["id"],
                        "position": i,
                        "payload": json.dumps(r, ensure_ascii=False),
                    }
                    for i, r in enumerate(rows[start : start + 500], start + 1)
                ]
                await db.conn.execute(
                    text("""INSERT INTO attendance.source_rows(file_id,workplace,legacy_id,ordinal,payload)
                  VALUES(:file,:site,:id,:position,CAST(:payload AS jsonb))"""),
                    values,
                )
            added += len(rows)
        await db.run(
            """INSERT INTO attendance.snapshot_files(workspace_id,snapshot,file_id,dataset)
            VALUES(:w,:snapshot,:file,:name)""",
            w=workspace,
            snapshot=snapshot,
            file=file["id"],
            name=dataset,
        )
    for start in range(0, len(findings), 500):
        await db.conn.execute(
            text("""INSERT INTO attendance.reconciliation(snapshot,dataset,workplace,legacy_id,account_key,issues,
            physical_office,raw_local,instant,canonical_source) VALUES(:snapshot,:dataset,:workplace,:legacy_id,:account,
            CAST(:issues AS text[]),:office,:raw,:instant,:source)"""),
            [{**r, "snapshot": snapshot} for r in findings[start : start + 500]],
        )
    await db.audit("history.stage", "committed", w=workspace, target=snapshot)
    return Report(id=snapshot, counts=counts, added_rows=added)


class Provisioned(Model):
    person_id: UUID
    temporary_password: SecretStr | None = None


async def provision(db: DB, snapshot: UUID, source_id: str, *, link_admin: bool) -> Provisioned:
    """Call only after separate explicit identity and roster approval. No automatic import."""
    info = await db.one(
        """SELECT w.id,i.first_person FROM org.workspaces w JOIN auth.installation i ON i.workspace_id=w.id FOR UPDATE OF w"""
    )
    workspace = info["id"]
    await db.scope(workspace, info["first_person"])
    prior = await db.optional(
        "SELECT person_id FROM attendance.source_people WHERE workspace_id=:w AND source_id=:id",
        w=workspace,
        id=source_id,
    )
    if prior:
        return Provisioned(person_id=prior["person_id"])
    row = await db.one(
        """SELECT r.payload FROM attendance.history_evidence r WHERE r.workspace_id=:w
        AND r.snapshot=:s AND r.dataset='accounts' AND r.legacy_id=:id AND r.snapshot=(
        SELECT id FROM attendance.history_snapshots WHERE workspace_id=:w ORDER BY exported_at DESC,created_at DESC,id DESC LIMIT 1)""",
        w=workspace,
        s=snapshot,
        id=source_id,
    )
    account = row["payload"]
    require(not account["test"] and not account["disabled"], 409, "inactive_source")
    password = None
    if link_admin:
        person = info["first_person"]
        await db.one(
            """SELECT 1 FROM auth.accounts a JOIN auth.usernames u ON u.account_id=a.id
           WHERE a.person_id=:p AND u.name_key=:k AND u.retired_at IS NULL AND a.protected AND NOT a.suspended""",
            p=person,
            k=username_key(account["username"]),
        )
    else:
        person = uuid4()
        role = await db.one(
            "SELECT id FROM org.roles WHERE workspace_id=:w AND key='contributor'", w=workspace
        )
        identity = await register(
            db, person, account["username"], account["display"], role["id"], False
        )
        password = SecretStr((await temporary(db, identity, info["first_person"]))[0])
    await db.run(
        "INSERT INTO attendance.source_people(workspace_id,source_id,person_id,snapshot) VALUES(:w,:id,:p,:s)",
        w=workspace,
        id=source_id,
        p=person,
        s=snapshot,
    )
    await db.audit(
        "history.link" if link_admin else "history.provision",
        "committed",
        w=workspace,
        target=person,
    )
    if not link_admin:
        await db.run("UPDATE org.workspaces SET policy=policy+1 WHERE id=:w", w=workspace)
    return Provisioned(person_id=person, temporary_password=password)


def unique_fields(items: list[tuple[str, object]]) -> dict[str, object]:
    values = dict(items)
    if len(values) != len(items):
        raise ValueError("Duplicate fields")
    return values


def load(path: Path, digest: str) -> Snapshot:
    if (
        not path.is_absolute()
        or path.is_symlink()
        or not path.is_file()
        or path.stat().st_size > 64 * 1024 * 1024
    ):
        raise ValueError("Expected a bounded regular file")
    data = path.read_bytes()
    if sha256(data).hexdigest() != digest:
        raise ValueError("Digest mismatch")
    json.loads(data, object_pairs_hook=unique_fields)
    return Snapshot.model_validate_json(data)


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("check", "stage"))
    parser.add_argument("projection", type=Path)
    parser.add_argument("sha256")
    args = parser.parse_args()
    try:
        source = load(args.projection, args.sha256)
        if args.action == "check":
            print(json.dumps(reconcile(source)[1], sort_keys=True))
            return
        engine = create_async_engine(database_url("MIGRATION"), hide_parameters=True)
        try:
            async with engine.begin() as conn:
                report = await stage(DB(conn), source)
        finally:
            await engine.dispose()
    except (OSError, Problem, ValueError, SQLAlchemyError, RecursionError):
        raise SystemExit(
            "History verification failed. Keep the snapshot in restricted review."
        ) from None
    print(report.model_dump_json())


if __name__ == "__main__":
    asyncio.run(main())
