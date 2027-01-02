"""Shared HTTP contract, transaction boundaries and durable command records."""

import json
from collections.abc import AsyncIterator, Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime
from hashlib import sha256
from hmac import compare_digest
from typing import Annotated, Any, Literal, TypeVar
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import Depends, Request
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints
from sqlalchemy import CursorResult, RowMapping, text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

COOKIE = "__Host-khp3"
DHAKA = ZoneInfo("Asia/Dhaka")
T = TypeVar("T")


def now() -> datetime:
    return datetime.now(UTC)


def business_date() -> date:
    return now().astimezone(DHAKA).date()


def identifier(value: object) -> UUID:
    if isinstance(value, UUID):
        return value
    if isinstance(value, str) and len(value) == 36 and str(UUID(value)) == value.lower():
        return UUID(value)
    raise ValueError("Expected UUID")


def parse_date(value: object) -> date:
    if type(value) is date:
        return value
    if (
        isinstance(value, str)
        and len(value) == 10
        and date.fromisoformat(value).isoformat() == value
    ):
        return date.fromisoformat(value)
    raise ValueError("Expected business date")


Id = Annotated[UUID, BeforeValidator(identifier)]
Day = Annotated[date, BeforeValidator(parse_date)]
Version = Annotated[str, StringConstraints(pattern=r"^[1-9][0-9]{0,18}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Password = Annotated[str, Field(min_length=1, max_length=200, repr=False)]


class Model(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class Receipt(Model):
    request_id: UUID
    outcome: Literal["committed"] = "committed"
    person_id: UUID | None = None
    project_id: UUID | None = None
    space_id: UUID | None = None
    directory_id: UUID | None = None
    task_id: UUID | None = None
    upload_id: UUID | None = None
    batch_id: UUID | None = None
    draft_id: UUID | None = None
    conversation_id: UUID | None = None
    message_id: UUID | None = None
    discussion_id: UUID | None = None
    comment_id: UUID | None = None
    document_id: UUID | None = None
    group_id: UUID | None = None
    revision_id: UUID | None = None
    publication_id: UUID | None = None
    selection_id: UUID | None = None
    image_sequence_id: UUID | None = None
    generation_id: UUID | None = None
    playback_id: UUID | None = None
    preparation_id: UUID | None = None
    feedback_id: UUID | None = None
    connection_id: UUID | None = None
    shift_id: UUID | None = None
    attendance_change_id: UUID | None = None
    sync_request_id: UUID | None = None
    division_id: UUID | None = None
    note_id: UUID | None = None
    claim_id: UUID | None = None
    budget_request_id: UUID | None = None
    budget_id: UUID | None = None
    delegation_id: UUID | None = None
    plan_id: UUID | None = None
    gallery_id: UUID | None = None
    library_id: UUID | None = None
    collection_id: UUID | None = None
    calendar_id: UUID | None = None
    marker_id: UUID | None = None
    board_id: UUID | None = None
    rate_id: UUID | None = None
    estimate_id: UUID | None = None
    entry_id: UUID | None = None
    cash_entry_id: UUID | None = None
    case_id: UUID | None = None
    export_id: UUID | None = None
    version: str | None = None
    previous_version: str | None = None
    overwritten_fields: list[str] = []


class Meta(Model):
    trace_id: str
    server_time: datetime = Field(default_factory=now)
    next_cursor: str | None = None
    receipt: Receipt | None = None
    expires_at: datetime | None = None


class Result[T](Model):
    data: T
    meta: Meta


class Problem(Exception):
    def __init__(self, status: int, code: str, retry: int | None = None):
        self.status, self.code, self.retry = status, code, retry


def require(ok: object, status: int = 403, code: str = "forbidden") -> None:
    if not ok:
        raise Problem(status, code)


def check_version(actual: object, expected: str) -> None:
    require(str(actual) == expected, 409, "version_changed")


def digest(value: str) -> bytes:
    return sha256(value.encode()).digest()


def csrf(token: str) -> str:
    return digest("csrf:" + token).hex()


def fingerprint(fields: object) -> bytes:
    return digest(
        json.dumps(fields, sort_keys=True, ensure_ascii=False, default=str, separators=(",", ":"))
    )


class DB:
    def __init__(self, conn: AsyncConnection):
        self.conn = conn

    async def run(self, stmt: str, **values: Any) -> CursorResult[Any]:
        return await self.conn.execute(text(stmt), values)

    async def all(self, stmt: str, **values: Any) -> list[RowMapping]:
        return list((await self.run(stmt, **values)).mappings())

    async def optional(self, stmt: str, **values: Any) -> RowMapping | None:
        return (await self.run(stmt, **values)).mappings().one_or_none()

    async def one(self, stmt: str, **values: Any) -> RowMapping:
        row = await self.optional(stmt, **values)
        if row is None:
            raise Problem(404, "unavailable")
        return row

    async def scope(self, w: UUID, p: UUID) -> None:
        await self.run(
            "SELECT set_config('khp.workspace',:w,true),set_config('khp.actor',:p,true)",
            w=str(w),
            p=str(p),
        )

    async def audit(
        self,
        action: str,
        outcome: str,
        *,
        actor: UUID | None = None,
        w: UUID | None = None,
        target: UUID | None = None,
        rid: UUID | None = None,
        reason: str | None = None,
    ) -> None:
        await self.run(
            """INSERT INTO ops.audit_log(workspace_id,actor,action,outcome,target,request_id,reason)
            VALUES(:w,:p,:a,:o,:t,:rid,:r)""",
            w=w,
            p=actor,
            a=action,
            o=outcome,
            t=target,
            rid=rid,
            r=reason,
        )


@dataclass
class Context:
    db: DB
    request: Request
    user: Mapping[str, Any]
    workspace: Mapping[str, Any]
    request_id: UUID
    expires: datetime | None = None

    @property
    def w(self) -> UUID:
        return identifier(self.workspace["id"])

    @property
    def person(self) -> UUID:
        return identifier(self.user["person_id"])

    @property
    def admin(self) -> bool:
        return bool(self.user["key"] == "admin")

    def result(
        self, data: T, receipt: Receipt | None = None, cursor: str | None = None
    ) -> Result[T]:
        return Result(
            data=data,
            meta=Meta(
                trace_id=self.request.state.trace,
                receipt=receipt,
                next_cursor=cursor,
                expires_at=self.expires,
            ),
        )

    async def audit(
        self, action: str, target: UUID | None = None, reason: str | None = None
    ) -> None:
        await self.db.audit(
            action,
            "committed",
            actor=self.person,
            w=self.w,
            rid=self.request_id,
            target=target,
            reason=reason,
        )

    async def event(self, kind: str, target: UUID | None = None, policy: bool = False) -> None:
        await self.db.run(
            """WITH next AS (UPDATE org.workspaces SET event_no=event_no+1,
             policy=policy+:bump WHERE id=org.scope() RETURNING event_no)
             INSERT INTO ops.outbox(workspace_id,sequence,actor,kind,subject)
             SELECT org.scope(),event_no,org.actor(),:kind,:target FROM next""",
            kind=kind,
            target=target,
            bump=int(policy),
        )

    async def previous(self, operation: str, inputs: object) -> Receipt | None:
        row = await self.db.optional(
            """SELECT * FROM ops.command_receipts WHERE workspace_id=org.scope()
            AND actor=org.actor() AND request_id=:rid""",
            rid=self.request_id,
        )
        if not row:
            return None
        require(
            row["operation"] == operation and row["fingerprint"] == fingerprint(inputs),
            409,
            "request_id_reused",
        )
        return Receipt.model_validate_json(json.dumps(row["result"]))

    async def commit_record(
        self,
        operation: str,
        inputs: object,
        *,
        subject: UUID | None = None,
        reason: str | None = None,
        event: str | None = None,
        policy: bool = False,
        **fields: Any,
    ) -> Receipt:
        result = Receipt(request_id=self.request_id, **fields)
        await self.db.run(
            """INSERT INTO ops.command_receipts(workspace_id,actor,request_id,operation,fingerprint,result)
          VALUES(org.scope(),org.actor(),:rid,:op,:fp,CAST(:result AS jsonb))""",
            rid=self.request_id,
            op=operation,
            fp=fingerprint(inputs),
            result=result.model_dump_json(exclude_none=True),
        )
        await self.audit(operation, subject, reason)
        await self.event(event or operation, subject, policy)
        return result


async def session_row(db: DB, token: str) -> RowMapping | None:
    return await db.optional(
        """SELECT s.id session_id,s.restricted,s.expires_at,s.account_id,a.person_id,u.username
      FROM auth.sessions s JOIN auth.accounts a ON a.id=s.account_id JOIN auth.usernames u ON u.account_id=a.id
      WHERE s.token_digest=:token AND NOT a.suspended AND u.retired_at IS NULL
       AND s.generation=a.generation AND s.credential_version=a.credential_version
       AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()""",
        token=digest(token),
    )


async def load_user(db: DB, w: UUID, token: str) -> dict[str, Any] | None:
    s = await session_row(db, token)
    if not s:
        return None
    await db.scope(w, s["person_id"])
    role = await db.optional("""SELECT r.*,p.display_name,m.title FROM org.memberships m JOIN org.people p ON p.id=m.person_id
       JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
       WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active""")
    return {**s, **role} if role else None


async def transaction(request: Request) -> AsyncIterator[Context]:
    engine: AsyncEngine = request.app.state.engine
    token = request.cookies.get(COOKIE, "")
    write = request.method not in {"GET", "HEAD"}
    path = request.url.path
    rid = uuid4()
    if write:
        try:
            rid = identifier(request.headers.get("x-request-id"))
        except ValueError:
            raise Problem(400, "request_id_required") from None
    async with engine.begin() as conn:
        db = DB(conn)
        # One studio, one bounded lock order for policy, reviews, receipts and events.
        workspace = await db.optional(
            """SELECT w.* FROM auth.installation i JOIN org.workspaces w ON w.id=i.workspace_id"""
            + (" FOR UPDATE OF w" if write else " FOR SHARE OF w")
        )
        if not workspace:
            raise Problem(503, "uninitialized")
        user = await load_user(db, workspace["id"], token)
        if not user and path == "/api/v1/session/login":
            await db.run("SELECT set_config('khp.workspace',:w,true)", w=str(workspace["id"]))
        request.state.actor = user["person_id"] if user else None
        request.state.workspace = workspace["id"]
        request.state.rid = rid
        if path not in {"/api/v1/session", "/api/v1/session/login"}:
            require(user, 401, "session_ended")
            if user and user["restricted"]:
                require(
                    path in {"/api/v1/session/initial-password", "/api/v1/session/logout"},
                    403,
                    "password_required",
                )
        if user and not write and path != "/api/v1/session" and "x-csrf-token" in request.headers:
            require(
                compare_digest(csrf(token).encode(), request.headers["x-csrf-token"].encode()),
                401,
                "session_ended",
            )
        if write:
            require(
                token
                and compare_digest(
                    csrf(token).encode(), request.headers.get("x-csrf-token", "").encode()
                ),
                403,
                "csrf",
            )
        ctx = Context(db, request, user or {}, dict(workspace), rid)
        if (
            user
            and not user["restricted"]
            and write
            and path
            not in {"/api/v1/live-tickets", "/api/v1/session/logout", "/api/v1/me/device-journal"}
        ):
            row = await db.one(
                """UPDATE auth.sessions SET last_used_at=clock_timestamp(),
               expires_at=least(absolute_end,clock_timestamp()+interval '60 minutes') WHERE id=:id RETURNING expires_at""",
                id=user["session_id"],
            )
            ctx.expires = row["expires_at"]
        yield ctx


Ctx = Annotated[Context, Depends(transaction, scope="function")]
