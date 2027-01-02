import secrets
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header, Response
from pydantic import Field

from .core import (
    COOKIE,
    Ctx,
    Id,
    Model,
    Password,
    Result,
    Version,
    check_version,
    csrf,
    digest,
    require,
)
from .security import (
    available,
    hashed,
    invalidate,
    login_key,
    matches,
    needs_rehash,
    reauth,
    validate_password,
    verify,
)

router = APIRouter(tags=["sessions"])


class Login(Model):
    username: str = Field(min_length=1, max_length=120)
    password: Password


class Replacement(Model):
    new_password: Password


class PasswordChange(Replacement):
    current_password: Password


class Rename(Model):
    current_password: Password
    username: str = Field(min_length=1, max_length=120)


class Challenge(Model):
    state: Literal["anonymous"] = "anonymous"
    csrf_token: str


class Restricted(Model):
    state: Literal["password_required"] = "password_required"
    csrf_token: str
    person_id: UUID
    expires_at: datetime


class Active(Model):
    state: Literal["active"] = "active"
    username: str
    csrf_token: str
    person_id: UUID
    expires_at: datetime


class Device(Model):
    id: UUID
    label: str
    issued_at: datetime
    last_used_at: datetime
    expires_at: datetime
    current: bool
    version: str


class Closed(Model):
    closed: int


def cookie(response: Response, pre: bool = False) -> str:
    value = ("pre." if pre else "") + secrets.token_urlsafe(32)
    response.set_cookie(COOKIE, value, path="/", secure=True, httponly=True, samesite="lax")
    return value


def view(
    token: str, person: UUID, expires: datetime, username: str, restricted: bool
) -> Active | Restricted:
    if restricted:
        return Restricted(person_id=person, expires_at=expires, csrf_token=csrf(token))
    return Active(person_id=person, expires_at=expires, username=username, csrf_token=csrf(token))


async def rotate(
    ctx: Ctx, response: Response, account: UUID, restricted: bool = False
) -> Active | Restricted:
    token = cookie(response)
    row = await ctx.db.one(
        """INSERT INTO auth.sessions(account_id,token_digest,restricted,generation,credential_version,expires_at,absolute_end)
       SELECT id,:digest,:limited,generation,credential_version,now()+CASE WHEN :limited THEN interval '10 minutes' ELSE interval '60 minutes' END,
       now()+CASE WHEN :limited THEN interval '10 minutes' ELSE interval '12 hours' END FROM auth.accounts
       WHERE id=:a AND NOT suspended RETURNING expires_at""",
        digest=digest(token),
        limited=restricted,
        a=account,
    )
    user = await ctx.db.one(
        """SELECT a.person_id,u.username FROM auth.accounts a JOIN auth.usernames u ON u.account_id=a.id
         WHERE a.id=:a AND u.retired_at IS NULL""",
        a=account,
    )
    ctx.expires = None
    return view(token, user["person_id"], row["expires_at"], user["username"], restricted)


@router.get("/session", operation_id="getSession")
async def get_session(ctx: Ctx, response: Response) -> Result[Challenge | Restricted | Active]:
    u = ctx.user
    if not u:
        token = ctx.request.cookies.get(COOKIE, "")
        if not token.startswith("pre.") or len(token) != 36:
            token = cookie(response, True)
        return ctx.result(Challenge(csrf_token=csrf(token)))
    return ctx.result(
        view(
            ctx.request.cookies[COOKIE], ctx.person, u["expires_at"], u["username"], u["restricted"]
        )
    )


@router.post("/session/login", operation_id="signIn")
async def sign_in(ctx: Ctx, response: Response, body: Login) -> Result[Active | Restricted]:
    require(
        not ctx.user and ctx.request.cookies[COOKIE].startswith("pre."), 403, "challenge_required"
    )
    key = login_key(body.username)
    row = await ctx.db.optional(
        """SELECT a.id,a.person_id,c.verifier,c.temporary FROM auth.accounts a
        JOIN auth.usernames u ON u.account_id=a.id JOIN auth.credentials c ON c.account_id=a.id
        JOIN org.memberships m ON m.person_id=a.person_id AND m.workspace_id=:w
        WHERE u.name_key=:key AND u.retired_at IS NULL AND NOT a.suspended AND m.active
        AND (NOT c.temporary OR (c.exchanged_at IS NULL AND c.expires_at>clock_timestamp())) FOR UPDATE OF a,c""",
        key=key,
        w=ctx.w,
    )
    await verify(ctx, "login", key, body.password, row["verifier"] if row else None)
    assert row is not None
    ctx.user = dict(row)
    if row["temporary"]:
        await ctx.db.run(
            "UPDATE auth.credentials SET exchanged_at=now() WHERE account_id=:a", a=row["id"]
        )
    elif needs_rehash(row["verifier"]):
        await ctx.db.run(
            "UPDATE auth.credentials SET verifier=:v WHERE account_id=:a",
            a=row["id"],
            v=await hashed(body.password),
        )
    await ctx.audit("signIn", ctx.person)
    return ctx.result(await rotate(ctx, response, row["id"], row["temporary"]))


async def replace(
    ctx: Ctx, response: Response, new: str, old: str, operation: str
) -> Result[Active]:
    validate_password(new, ctx.user["username"])
    require(not await matches(old, new), 422, "password_reuse")
    a = ctx.user["account_id"]
    await invalidate(ctx.db, a, True)
    await ctx.db.run(
        """UPDATE auth.credentials SET temporary=false,verifier=:v,issued_at=now(),issued_by=org.actor(),
                      exchanged_at=NULL,expires_at=NULL WHERE account_id=:a""",
        v=await hashed(new),
        a=a,
    )
    await ctx.commit_record(
        operation, {"session": ctx.user["session_id"]}, subject=ctx.person, event="session.closed"
    )
    active = await rotate(ctx, response, a)
    assert isinstance(active, Active)
    return ctx.result(active)


@router.post("/session/initial-password", operation_id="replaceInitialPassword")
async def initial(ctx: Ctx, response: Response, body: Replacement) -> Result[Active]:
    require(ctx.user["restricted"])
    row = await ctx.db.one(
        "SELECT verifier FROM auth.credentials WHERE account_id=:a AND temporary AND exchanged_at IS NOT NULL",
        a=ctx.user["account_id"],
    )
    return await replace(
        ctx, response, body.new_password, row["verifier"], "replaceInitialPassword"
    )


@router.post("/me/password", operation_id="changePassword")
async def change(ctx: Ctx, response: Response, body: PasswordChange) -> Result[Active]:
    return await replace(
        ctx,
        response,
        body.new_password,
        await reauth(ctx, body.current_password, "change"),
        "changePassword",
    )


@router.post("/me/username", operation_id="changeUsername")
async def rename(ctx: Ctx, response: Response, body: Rename) -> Result[Active]:
    await reauth(ctx, body.current_password, "change")
    key = await available(ctx.db, body.username)
    a = ctx.user["account_id"]
    await invalidate(ctx.db, a)
    await ctx.db.run(
        "UPDATE auth.usernames SET retired_at=now() WHERE account_id=:a AND retired_at IS NULL", a=a
    )
    await ctx.db.run(
        "INSERT INTO auth.usernames(name_key,username,account_id) VALUES(:key,:u,:a)",
        key=key,
        u=body.username.strip(),
        a=a,
    )
    await ctx.commit_record(
        "changeUsername", {"username": key}, subject=ctx.person, event="session.closed", policy=True
    )
    active = await rotate(ctx, response, a)
    assert isinstance(active, Active)
    return ctx.result(active)


@router.post("/session/logout", operation_id="signOut")
async def logout(ctx: Ctx, response: Response) -> Result[Challenge]:
    await ctx.db.run(
        "UPDATE auth.sessions SET revoked_at=now(),version=version+1 WHERE id=:id",
        id=ctx.user["session_id"],
    )
    await ctx.audit("signOut", ctx.person)
    await ctx.event("session.closed", ctx.person)
    return ctx.result(Challenge(csrf_token=csrf(cookie(response, True))))


@router.get("/me/sessions", operation_id="listSessions")
async def devices(ctx: Ctx) -> Result[list[Device]]:
    rows = await ctx.db.all(
        """SELECT id,issued_at,last_used_at,expires_at,version FROM auth.sessions
       WHERE account_id=:a AND revoked_at IS NULL AND expires_at>now() ORDER BY issued_at DESC,id""",
        a=ctx.user["account_id"],
    )
    return ctx.result(
        [
            Device(
                id=r["id"],
                current=r["id"] == ctx.user["session_id"],
                label="Portal browser",
                issued_at=r["issued_at"],
                last_used_at=r["last_used_at"],
                expires_at=r["expires_at"],
                version=str(r["version"]),
            )
            for r in rows
        ]
    )


async def close(ctx: Ctx, device: UUID | None, version: str | None) -> Result[Closed]:
    operation = "closeSession" if device else "closeOtherSessions"
    fields = {"device": device, "version": version}
    prior = await ctx.previous(operation, fields)
    if prior:
        return ctx.result(Closed(closed=0), prior)
    if device and version:
        require(device != ctx.user["session_id"], 409, "use_logout")
        row = await ctx.db.one(
            "SELECT version FROM auth.sessions WHERE id=:d AND account_id=:a AND revoked_at IS NULL",
            d=device,
            a=ctx.user["account_id"],
        )
        check_version(row["version"], version)
    changed = await ctx.db.run(
        """UPDATE auth.sessions SET revoked_at=now(),version=version+1
       WHERE id<>:current AND account_id=:a AND revoked_at IS NULL AND (:all_devices OR id=:d)""",
        current=ctx.user["session_id"],
        a=ctx.user["account_id"],
        d=device,
        all_devices=device is None,
    )
    receipt = await ctx.commit_record(operation, fields, subject=ctx.person, event="session.closed")
    return ctx.result(Closed(closed=changed.rowcount), receipt)


@router.delete("/me/sessions/{session}", operation_id="closeSession")
async def close_session(
    ctx: Ctx, session: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Closed]:
    return await close(ctx, session, x_base_version)


@router.post("/me/sessions/close-others", operation_id="closeOtherSessions")
async def close_others(ctx: Ctx) -> Result[Closed]:
    return await close(ctx, None, None)
