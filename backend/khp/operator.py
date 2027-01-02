"""Private operator commands. Never run on API startup or from a public listener."""

import argparse
import asyncio
import getpass
import sys
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import create_async_engine

from .config import database_url
from .core import DB, require
from .security import invalidate, register, temporary

# Immutable key, project scope, manage, share, final, staff, attendance.
ROLES = [
    ("admin", True, True, True, True, True, True),
    ("executive", True, True, True, True, True, True),
    ("supervisor", False, True, False, True, True, False),
    ("contributor", False, False, False, False, False, False),
    ("freelancer", False, False, False, False, False, False),
]


async def initialize(db: DB, username: str, display: str) -> str:
    await db.run("SELECT pg_advisory_xact_lock(706313)")
    require(
        not await db.optional(
            "SELECT 1 FROM org.workspaces UNION SELECT 1 FROM auth.accounts LIMIT 1"
        ),
        409,
        "already_initialized",
    )
    w, p = uuid4(), uuid4()
    require(0 < len(display.strip()) <= 120 and len(username) <= 120, 422, "invalid_identity")
    await db.run("INSERT INTO org.workspaces(id,label) VALUES(:w,'Kazi House Productions')", w=w)
    await db.scope(w, p)
    for key, all_projects, manage, share, approve, supervise, attendance in ROLES:
        await db.run(
            """INSERT INTO org.roles(workspace_id,key,label,all_projects,manage,share,approve,supervise,attendance)
          VALUES(org.scope(),:key,:label,:all,:m,:s,:a,:r,:t)""",
            key=key,
            label=key.title(),
            all=all_projects,
            m=manage,
            s=share,
            a=approve,
            r=supervise,
            t=attendance,
        )
    role = await db.one("SELECT id FROM org.roles WHERE key='admin'")
    account = await register(db, p, username, display.strip(), role["id"], True)
    await db.run("INSERT INTO auth.installation(workspace_id,first_person) VALUES(:w,:p)", w=w, p=p)
    await db.audit("initialize", "committed", actor=p, target=p, w=w)
    return (await temporary(db, account, p))[0]


async def recover(db: DB, account: UUID, reason: str) -> str:
    workspace = await db.one("SELECT id FROM org.workspaces FOR UPDATE")
    row = await db.one(
        "SELECT person_id,protected,suspended FROM auth.accounts WHERE id=:a FOR UPDATE", a=account
    )
    require(row["protected"] and not row["suspended"] and 1 <= len(reason.strip()) <= 400)
    await db.scope(workspace["id"], row["person_id"])
    await invalidate(db, account, True)
    await db.audit(
        "operatorRecovery",
        "committed",
        w=workspace["id"],
        target=row["person_id"],
        reason=getpass.getuser() + " / " + reason,
    )
    return (await temporary(db, account, row["person_id"]))[0]


async def bind_cashbook(db: DB, account: UUID) -> str:
    """Bind once, eliminate any Admin-issued password, require independent delivery."""
    w = (await db.one("SELECT id FROM org.workspaces FOR UPDATE"))["id"]
    require(not await db.optional("SELECT 1 FROM finance.cashbooks"), 409, "already_bound")
    row = await db.one(
        """SELECT a.person_id FROM auth.accounts a
         JOIN org.memberships m ON m.person_id=a.person_id AND m.workspace_id=:w
         WHERE a.id=:a AND m.active AND NOT a.suspended FOR UPDATE OF a""",
        w=w,
        a=account,
    )
    p = row["person_id"]
    await db.scope(w, p)
    await invalidate(db, account, True)
    await db.run("UPDATE auth.accounts SET protected=true WHERE id=:a", a=account)
    await db.run(
        "INSERT INTO finance.cashbooks(workspace_id,account_id) VALUES(:w,:a)", w=w, a=account
    )
    await db.run("UPDATE org.workspaces SET policy=policy+1 WHERE id=:w", w=w)
    await db.audit("bindCashbook", "committed", w=w, target=p, reason=getpass.getuser())
    return (await temporary(db, account, p))[0]


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["initialize", "recover", "bind-cashbook"])
    opts = parser.parse_args()
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise SystemExit("Private interactive terminal required")
    engine = create_async_engine(database_url("MIGRATION"), hide_parameters=True)
    try:
        if opts.command == "initialize":
            user = input("Verified first Admin username > ")
            name = input("Display name > ")
            async with engine.begin() as conn:
                secret = await initialize(DB(conn), user, name)
        elif opts.command == "bind-cashbook":
            account = UUID(input("Independently verified cashbook owner account UUID > "))
            if input(
                "Permanent binding. Type the verified UUID again to revoke existing credentials > "
            ) != str(account):
                raise SystemExit("No changes")
            async with engine.begin() as conn:
                secret = await bind_cashbook(DB(conn), account)
        else:
            account = UUID(input("Verified protected account UUID > "))
            reason = input("Verification method and reason (no personal details) > ")
            if input("Type VERIFIED to confirm independent verification > ") != "VERIFIED":
                raise SystemExit("No changes")
            async with engine.begin() as conn:
                secret = await recover(DB(conn), account, reason)
        print("Single use, expires in 24 hours\n" + secret)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
