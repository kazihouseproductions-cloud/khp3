"""Credential checks run off the event loop. The database owns attempt history."""

import asyncio
import os
import secrets
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from argon2.low_level import Type

from .core import DB, Context, Problem, digest, require

_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="password")
_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1, type=Type.ID)
_dummy = _hasher.hash(secrets.token_urlsafe(32))


def normalize(value: str) -> str:
    return unicodedata.normalize("NFKC", value).strip().casefold()


def login_key(value: str) -> str:
    # An invalid spelling gets the same work and response as a missing account.
    if any(unicodedata.category(c).startswith("C") for c in value):
        return ""
    return normalize(value)


def username_key(value: str) -> str:
    key = login_key(value)
    require(key and len(key) <= 512, 422, "invalid_username")
    return key


@lru_cache(maxsize=1)
def blocklist() -> frozenset[bytes]:
    names = [Path(__file__).with_name("common.txt")]
    if os.environ.get("KHP_PASSWORD_BLOCKLIST"):
        names.append(Path(os.environ["KHP_PASSWORD_BLOCKLIST"]))
    return frozenset(
        digest(line.casefold())
        for path in names
        for line in path.read_text(encoding="utf8").splitlines()
    )


def validate_password(password: str, username: str) -> None:
    require(
        8 <= len(password) <= 200
        and len(set(password)) > 2
        and digest(password.casefold()) not in blocklist()
        and normalize(password)
        not in {
            normalize(username),
            "kazi house productions",
            "portal.synology.me",
            "portal.kazihouseproductions.synology.me",
        },
        422,
        "password_policy",
    )


async def hashed(password: str) -> str:
    return await asyncio.get_running_loop().run_in_executor(_pool, _hasher.hash, password)


def _verify(verifier: str, password: str) -> bool:
    try:
        return _hasher.verify(verifier, password)
    except VerifyMismatchError:
        return False


async def matches(verifier: str, password: str) -> bool:
    return await asyncio.get_running_loop().run_in_executor(_pool, _verify, verifier, password)


async def verify(
    ctx: Context, operation: str, key: str, password: str, verifier: str | None
) -> None:
    source = ctx.request.client.host if ctx.request.client else "unknown"
    buckets = [digest(f"{operation}:account:{key}"), digest(f"{operation}:source:{source}")]
    blocked = await ctx.db.optional(
        """SELECT ceil(extract(epoch FROM (max(retry_at)-clock_timestamp()))) AS delay
      FROM auth.throttles WHERE bucket=ANY(:keys) AND started>now()-interval '15 minutes'""",
        keys=buckets,
    )
    if blocked and (blocked["delay"] or 0) > 0:
        raise Problem(429, "slow_down", int(blocked["delay"]))
    valid = await matches(verifier or _dummy, password)
    if not valid or not verifier:
        ctx.request.state.failures = buckets
        raise Problem(401 if operation == "login" else 403, "invalid_credentials")
    await ctx.db.run(
        "UPDATE auth.throttles SET failures=0,retry_at=now() WHERE bucket=:b", b=buckets[0]
    )


async def record_failures(db: DB, buckets: list[bytes]) -> None:
    for bucket, threshold in zip(buckets, [5, 40]):
        await db.run(
            """INSERT INTO auth.throttles AS t(bucket,failures) VALUES(:b,1)
            ON CONFLICT(bucket) DO UPDATE SET
            started=CASE WHEN t.started<=now()-interval '15 minutes' THEN now() ELSE t.started END,
            failures=CASE WHEN t.started<=now()-interval '15 minutes' THEN 1 ELSE t.failures+1 END,
            retry_at=CASE WHEN t.started>now()-interval '15 minutes' AND t.failures+1>=:n
                THEN now()+make_interval(secs=>least(300,power(2,least(9,t.failures+1-:n))))
                ELSE now() END""",
            b=bucket,
            n=threshold,
        )


async def reauth(ctx: Context, password: str | None, operation: str = "reauth") -> str:
    require(password, 422, "password_missing")
    row = await ctx.db.one(
        "SELECT verifier FROM auth.credentials WHERE account_id=:a AND NOT temporary",
        a=ctx.user["account_id"],
    )
    await verify(ctx, operation, str(ctx.person), password or "", row["verifier"])
    return str(row["verifier"])


async def invalidate(db: DB, account: UUID, credential: bool = False) -> None:
    await db.run(
        """UPDATE auth.accounts SET generation=generation+1,credential_version=credential_version+:cred,
                 version=version+1 WHERE id=:a""",
        a=account,
        cred=int(credential),
    )
    await db.run(
        """UPDATE auth.sessions SET revoked_at=now(),version=version+1
                  WHERE account_id=:a AND revoked_at IS NULL""",
        a=account,
    )


async def temporary(db: DB, account: UUID, actor: UUID) -> tuple[str, str]:
    value = secrets.token_urlsafe(24)
    row = await db.one(
        """INSERT INTO auth.credentials(account_id,verifier,temporary,issued_by,expires_at)
       VALUES(:a,:v,true,:p,now()+interval '24 hours')
       ON CONFLICT(account_id) DO UPDATE SET verifier=excluded.verifier,temporary=true,
       issued_by=excluded.issued_by,issued_at=now(),exchanged_at=NULL,expires_at=excluded.expires_at
       RETURNING expires_at""",
        a=account,
        v=await hashed(value),
        p=actor,
    )
    return value, row["expires_at"].isoformat()


async def available(db: DB, username: str) -> str:
    key = username_key(username)
    require(
        not await db.optional("SELECT 1 FROM auth.usernames WHERE name_key=:k", k=key),
        409,
        "username_unavailable",
    )
    return key


async def register(
    db: DB,
    person: UUID,
    username: str,
    display: str,
    role: UUID,
    protected: bool,
    department: UUID | None = None,
) -> UUID:
    key = await available(db, username)
    await db.run("INSERT INTO org.people(id,display_name) VALUES(:p,:name)", p=person, name=display)
    row = await db.one(
        "INSERT INTO auth.accounts(person_id,protected) VALUES(:p,:b) RETURNING id",
        p=person,
        b=protected,
    )
    account: UUID = row["id"]
    await db.run(
        "INSERT INTO auth.usernames(name_key,username,account_id) VALUES(:k,:u,:a)",
        k=key,
        u=username.strip(),
        a=account,
    )
    await db.run(
        """INSERT INTO org.memberships(workspace_id,person_id,role_id,department_id)
        VALUES(org.scope(),:p,:role,:d)""",
        p=person,
        role=role,
        d=department,
    )
    if department:
        await db.run(
            "INSERT INTO org.team_members(workspace_id,team_id,person_id) VALUES(org.scope(),:d,:p)",
            p=person,
            d=department,
        )
    await db.run(
        "INSERT INTO space.spaces(workspace_id,person_id) VALUES(org.scope(),:p)", p=person
    )
    return account


def needs_rehash(verifier: str) -> bool:
    return _hasher.check_needs_rehash(verifier)
