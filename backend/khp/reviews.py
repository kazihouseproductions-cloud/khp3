import hmac
import json
from datetime import datetime
from typing import Annotated, Any, TypeVar
from uuid import UUID

from fastapi import Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import COOKIE, Context, Model, Result, Version, check_version, now, require


class Confirmation(Model):
    base_version: Version
    current_password: str | None = Field(default=None, min_length=1, max_length=200, repr=False)


class Impact(Model):
    title: str
    effects: list[str]
    requires_password: bool = True
    change_token: str | None = None


class Review(Impact):
    review_id: UUID
    expires_at: datetime
    base_version: Version


class Proposal(Model):
    base_version: Version


async def review(ctx: Context, kind: str, proposal: Proposal, impact: Impact) -> Review:
    record = await ctx.db.one(
        """INSERT INTO ops.command_reviews(workspace_id,actor,session_id,kind,proposal,impact,policy)
        VALUES(org.scope(),org.actor(),:session,:kind,CAST(:proposal AS jsonb),CAST(:impact AS jsonb),:policy)
        RETURNING id,expires_at""",
        session=ctx.user["session_id"],
        kind=kind,
        proposal=proposal.model_dump_json(),
        impact=impact.model_dump_json(),
        policy=ctx.workspace["policy"],
    )
    return Review(
        **impact.model_dump(),
        review_id=record["id"],
        expires_at=record["expires_at"],
        base_version=proposal.base_version,
    )


async def locked(ctx: Context, kind: str, review_id: UUID, body: Confirmation) -> RowMapping:
    row = await ctx.db.one(
        """SELECT * FROM ops.command_reviews WHERE id=:id AND kind=:kind
           AND session_id=:session AND actor=org.actor() FOR UPDATE""",
        id=review_id,
        kind=kind,
        session=ctx.user["session_id"],
    )
    require(row["expires_at"] > now(), 410, "review_expired")
    require(
        not row["consumed_at"] and row["policy"] == ctx.workspace["policy"], 409, "review_changed"
    )
    check_version(row["proposal"]["base_version"], body.base_version)
    return row


async def consume(ctx: Context, row: RowMapping, impact: Impact) -> None:
    require(row["impact"] == impact.model_dump(mode="json"), 409, "review_changed")
    require(row["expires_at"] > now(), 410, "review_expired")
    await ctx.db.run("UPDATE ops.command_reviews SET consumed_at=now() WHERE id=:id", id=row["id"])


class Page(Model):
    cursor: str | None = Field(default=None, max_length=64)
    limit: int = Field(default=50, ge=1, le=100, strict=False)


class Search(Page):
    search: str = Field(default="", max_length=120)


Paging = Annotated[Page, Query()]
T = TypeVar("T", bound=Model)


def page[T: Model](ctx: Context, query: Page, rows: list[T]) -> Result[list[T]]:
    # The opaque key identifies a specific row in the filtered, stably ordered set.
    scope = json.dumps(
        [
            str(ctx.person),
            ctx.workspace["policy"],
            ctx.request.url.path,
            query.model_dump(mode="json", exclude={"cursor", "limit"}),
        ],
        sort_keys=True,
    )

    def key(item: Any) -> str:
        return hmac.digest(
            ctx.request.cookies[COOKIE].encode(), (scope + str(item.id)).encode(), "sha256"
        ).hex()

    start = 0
    if query.cursor:
        for i, item in enumerate(rows):
            if key(item) == query.cursor:
                start = i + 1
                break
        else:
            require(False, 410, "cursor_expired")
    end = start + query.limit
    return ctx.result(rows[start:end], cursor=key(rows[end - 1]) if end < len(rows) else None)
