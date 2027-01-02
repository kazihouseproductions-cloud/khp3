"""Authorized live invalidations. Task forms and editor operations have separate lifetimes."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import Query
from sqlalchemy import RowMapping

from .core import DB, Context, Id, Model, Problem, require
from .policy import Actor, load_policy

Kind = Literal[
    "message.created",
    "message.changed",
    "message.retracted",
    "conversation.read",
    "notification.changed",
]
PAGE_SIZE = 100


class Subscription(Model):
    cursor: Id
    streams: Literal["messages,alerts"]


QueryStreams = Annotated[Subscription, Query()]


class Change(Model):
    id: UUID
    kind: Kind


class Replay(Model):
    events: list[Change]
    event_cursor: UUID
    policy_version: str
    more: bool


async def bookmark(ctx: Context, position: int, policy: int) -> UUID:
    # Keep a window for multiple tabs and lost responses. Replaying a GET is safe.
    await ctx.db.run("""DELETE FROM ops.live_cursors WHERE issued_at<=now()-interval '1 hour'
        OR id IN (SELECT id FROM ops.live_cursors ORDER BY issued_at DESC,id OFFSET 255)""")
    row = await ctx.db.one(
        """INSERT INTO ops.live_cursors(workspace_id,person_id,session_id,policy,position)
        VALUES(org.scope(),org.actor(),:session,:policy,:position) RETURNING id""",
        session=ctx.user["session_id"],
        policy=policy,
        position=position,
    )
    return UUID(str(row["id"]))


async def permitted(
    db: DB, person: UUID, start: int, end: int, *, hints: bool = False
) -> list[RowMapping]:
    if start == end or not await db.optional(
        """SELECT 1 FROM ops.outbox WHERE sequence>:start AND sequence<=:end AND kind IN
        ('message.created','message.changed','message.retracted','conversation.read','notification.changed','case.changed','work.alert')
        LIMIT 1""",
        start=start,
        end=end,
    ):
        return []
    await load_policy(Actor(db, person))
    # RLS on conversations and private reports is evaluated at read time for both transports.
    projection = "DISTINCT " if hints else "o.sequence,o.id,"
    order = "" if hints else " ORDER BY o.sequence LIMIT :limit"
    return await db.all(
        "SELECT "
        + projection
        + """ CASE WHEN o.kind IN ('case.changed','work.alert') THEN 'notification.changed' ELSE o.kind END AS kind
        FROM ops.outbox o LEFT JOIN chat.conversations c ON c.id=o.subject AND c.workspace_id=o.workspace_id
        WHERE o.sequence>:start AND o.sequence<=:end AND
        ((c.id IS NOT NULL AND o.kind IN ('message.created','message.changed','message.retracted'))
         OR (o.kind='case.changed' AND EXISTS(SELECT FROM staff.requests r WHERE r.id=o.subject))
         OR (o.kind='work.alert' AND EXISTS(SELECT FROM work.alerts a WHERE a.id=o.subject))
         OR (o.actor=org.actor() AND o.kind IN ('conversation.read','notification.changed')))"""
        + order,
        start=start,
        end=end,
        limit=PAGE_SIZE + 1,
    )


async def catch_up(ctx: Context, cursor: UUID) -> Replay:
    saved = await ctx.db.optional(
        """SELECT position,policy FROM ops.live_cursors WHERE id=:id
        AND session_id=:session AND issued_at>clock_timestamp()-interval '1 hour'""",
        id=cursor,
        session=ctx.user["session_id"],
    )
    if not saved:
        raise Problem(410, "cursor_expired")
    start, end = saved["position"], ctx.workspace["event_no"]
    require(0 <= end - start <= 4096, 410, "cursor_expired")
    if start != end:
        window = await ctx.db.one(
            """SELECT count(*) n,
          count(*) FILTER (WHERE kind='policy.changed' AND actor=org.actor()) own
          FROM ops.outbox WHERE sequence>:start AND sequence<=:end""",
            start=start,
            end=end,
        )
        require(window["n"] == end - start, 410, "cursor_expired")
        # Foreign policy changes require a new authorized workspace, even beyond the first page.
        require(ctx.workspace["policy"] - saved["policy"] == window["own"], 409, "policy_changed")
    else:
        require(saved["policy"] == ctx.workspace["policy"], 409, "policy_changed")
    rows = await permitted(ctx.db, ctx.person, start, end)
    more = len(rows) > PAGE_SIZE
    target = rows[PAGE_SIZE - 1]["sequence"] if more else end
    policy = ctx.workspace["policy"]
    if more:
        remaining = await ctx.db.one(
            """SELECT count(*) n FROM ops.outbox
            WHERE sequence>:target AND sequence<=:end AND kind='policy.changed'""",
            target=target,
            end=end,
        )
        policy -= remaining["n"]
    return Replay(
        events=[Change(id=row["id"], kind=row["kind"]) for row in rows[:PAGE_SIZE]],
        event_cursor=await bookmark(ctx, target, policy),
        policy_version=str(ctx.workspace["policy"]),
        more=more,
    )
