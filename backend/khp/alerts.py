"""Recipient-only updates with the current visibility of the message or private case."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field

from .chat import Read
from .core import Ctx, Id, Model, Result, require
from .policy import load_policy
from .reviews import Page, page

router = APIRouter(tags=["alerts"])


class Notification(Model):
    id: UUID
    conversation_id: UUID | None
    message_id: UUID | None
    case_id: UUID | None
    task_id: UUID | None
    created_at: datetime
    read_at: datetime | None
    author: UUID


class Filter(Page):
    unread: bool = Field(default=False, strict=False)


class Count(Model):
    unread: int


@router.get("/notifications", operation_id="listNotifications")
async def alerts(ctx: Ctx, query: Annotated[Filter, Query()]) -> Result[list[Notification]]:
    await load_policy(ctx)
    rows = await ctx.db.all(
        """SELECT * FROM staff.inbox WHERE NOT :unread OR read_at IS NULL
        ORDER BY created_at DESC,id DESC""",
        unread=query.unread,
    )
    return page(ctx, query, [Notification.model_validate(dict(r)) for r in rows])


async def change(ctx: Ctx, body: Read, dismiss: bool) -> Result[Count]:
    await load_policy(ctx)
    op = "dismissNotification" if dismiss else "markNotifications"
    inputs = body.model_dump(mode="json")
    receipt = await ctx.previous(op, inputs)
    if not receipt:
        if body.through_id:
            boundary = await ctx.db.one(
                "SELECT created_at,id FROM staff.inbox WHERE id=:id", id=body.through_id
            )
            for table in ("chat.notifications", "staff.alerts", "work.alerts"):
                await ctx.db.run(
                    f"""UPDATE {table} SET read_at=now() WHERE read_at IS NULL
                       AND id IN (SELECT id FROM staff.inbox WHERE (created_at,id)<=(:time,:id))""",
                    time=boundary["created_at"],
                    id=boundary["id"],
                )
        else:
            rows = await ctx.db.all(
                "SELECT id FROM staff.inbox WHERE id=ANY(:ids)", ids=body.visible_ids
            )
            require(len(rows) == len(body.visible_ids), 404, "unavailable")
            column = "dismissed_at" if dismiss else "read_at"
            for table in ("chat.notifications", "staff.alerts", "work.alerts"):
                await ctx.db.run(
                    f"UPDATE {table} SET {column}=now() WHERE {column} IS NULL AND id=ANY(:ids)",
                    ids=body.visible_ids,
                )
        receipt = await ctx.commit_record(
            op, inputs, subject=ctx.person, event="notification.changed"
        )
    count = await ctx.db.one("SELECT count(*) n FROM staff.inbox WHERE read_at IS NULL")
    return ctx.result(Count(unread=count["n"]), receipt)


@router.post("/notifications/read", operation_id="markNotifications")
async def mark(ctx: Ctx, body: Read) -> Result[Count]:
    return await change(ctx, body, False)


@router.post("/notifications/{notification}/dismiss", operation_id="dismissNotification")
async def dismiss(ctx: Ctx, notification: Id) -> Result[Count]:
    return await change(ctx, Read(visible_ids=[notification]), True)
