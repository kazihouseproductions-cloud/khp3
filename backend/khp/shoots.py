"""Reviewed shooting calls. The call itself owns its one calendar projection."""

import json
from datetime import datetime, time, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header, Query
from pydantic import Field
from sqlalchemy import RowMapping

from . import calendars, reviews
from .calendars import Zone, instant, timezone
from .core import Context, Ctx, Day, Id, Model, Receipt, Result, Version, check_version, require
from .planning import Clock
from .policy import load_policy
from .reviews import Impact, Page, Proposal, Review, page
from .sources import SourceKind, occurrence
from .studio import read_doc

router = APIRouter(tags=["shooting"])


class When(Model):
    calendar_id: Id | None = None
    revision_id: Id
    day: Day
    wall_time: Clock
    zone: Zone
    minutes: int = Field(ge=1, le=1440)
    shoot_order: int = Field(ge=1, le=1000000)


class ScheduleCall(When, Proposal):
    intent: Literal["preview"]
    document_id: Id
    source_id: Id
    call_version: Version | None


class ConfirmCall(Proposal):
    intent: Literal["confirm"]
    review_id: Id


class Call(When):
    id: UUID
    document_id: UUID
    source_id: UUID
    kind: SourceKind
    label: str
    version: str
    starts_at: datetime
    cancelled: bool


class CallFilter(Page):
    subject: Id | None = None
    day: Day | None = None
    include_cancelled: bool = Field(default=False, strict=False)


CALLS = """SELECT c.*,v.kind,v.label FROM work.shoot_calls c JOIN studio.source_versions v
 USING(workspace_id,document_id,revision_id,source_id) WHERE c.document_id=:d"""


def call(row: RowMapping) -> Call:
    return Call(
        **{k: row[k] for k in Call.model_fields if k not in {"version", "wall_time"}},
        version=str(row["version"]),
        wall_time=row["wall_time"].strftime("%H:%M"),
    )


@router.get("/documents/{document}/shoot-calls", operation_id="listShootCalls")
async def listing(
    ctx: Ctx, document: Id, query: Annotated[CallFilter, Query()]
) -> Result[list[Call]]:
    doc = await read_doc(ctx, document)
    require(doc["kind"] == "story", 404, "unavailable")
    rows = await ctx.db.all(
        CALLS
        + """
      AND (NOT c.cancelled OR :cancelled) AND (CAST(:day AS date) IS NULL OR c.day=:day)
      AND (CAST(:s AS uuid) IS NULL OR c.source_id=:s) ORDER BY c.day,c.shoot_order,c.starts_at,c.id""",
        d=document,
        cancelled=query.include_cancelled,
        day=query.day,
        s=query.subject,
    )
    return page(ctx, query, [call(row) for row in rows])


async def current(ctx: Context, document: UUID, subject: UUID) -> Call | None:
    row = await ctx.db.optional(CALLS + " AND c.source_id=:s", d=document, s=subject)
    return call(row) if row else None


async def authorize(ctx: Context, document: UUID) -> RowMapping:
    doc = await read_doc(ctx, document)
    require(doc["kind"] == "story", 404, "unavailable")
    require(ctx.user["manage"])
    policy = await load_policy(ctx)
    require(not policy.project(ctx, doc["project_id"])["archived"], 409, "archived")
    return doc


def moment(body: ScheduleCall) -> datetime:
    require(1900 <= body.day.year < 9999, 422, "invalid_day")
    tz = timezone(body.zone)
    start = instant(body.day, body.wall_time, tz)
    clock = time.fromisoformat(body.wall_time)
    require(clock.hour * 60 + clock.minute + body.minutes <= 1440, 422, "invalid_duration")
    return start


async def impact(
    ctx: Context, doc: RowMapping, subject: UUID, body: ScheduleCall, old: Call | None
) -> Impact:
    require((doc["id"], subject) == (body.document_id, body.source_id), 409, "subject_changed")
    check_version(doc["version"], body.base_version)
    require(body.call_version == (old.version if old else None), 409, "call_changed")
    require(doc["head"] == body.revision_id, 409, "head_changed")
    rev = await ctx.db.one(
        "SELECT sequence FROM studio.document_revisions WHERE document_id=:d AND id=:r",
        d=doc["id"],
        r=doc["head"],
    )
    require(rev["sequence"] == doc["sequence"], 409, "unsaved_edits")
    target = await occurrence(ctx, doc["id"], body.revision_id, subject)
    destination = "the project shooting calendar"
    if body.calendar_id:
        calendar = await calendars.get(ctx, await calendars.scope(ctx), body.calendar_id)
        require(calendar.space_id == doc["space_id"] and not calendar.archived, 404, "unavailable")
        require(calendar.can_edit)
        destination = calendar.label
    start = moment(body)
    rows = await ctx.db.all(
        CALLS
        + """ AND NOT c.cancelled AND c.source_id<>:s AND c.starts_at<:finish
          AND c.starts_at+c.minutes*interval '1 minute'>:start ORDER BY c.starts_at,c.id""",
        d=doc["id"],
        s=subject,
        start=start,
        finish=start + timedelta(minutes=body.minutes),
    )
    effects = [
        f"{doc['title']} · {target.kind} {target.position + 1} · {target.label[:150]}",
        f"{body.day} at {body.wall_time} {body.zone} · {body.minutes} min · order {body.shoot_order}",
        f"Visible on {destination} to people with access to this storyboard.",
    ]
    if old and not old.cancelled:
        effects.append(f"Replaces {old.day} at {old.wall_time} {old.zone}.")
    for r in rows:
        conflict = call(r)
        local = conflict.starts_at.astimezone(timezone(body.zone))
        effects.append(
            f"Overlap · {conflict.kind} {conflict.label[:80]} · {local:%H:%M} · {conflict.minutes} min"
        )
    return Impact(
        title="Review shooting call",
        effects=effects,
        requires_password=False,
        change_token=",".join(str(r["id"]) + "/" + str(r["version"]) for r in rows),
    )


async def record(ctx: Context, op: str, inputs: object, old: Call | None, saved: Call) -> Receipt:
    await ctx.db.run(
        """INSERT INTO work.calendar_history(workspace_id,actor,request_id,subject,action,changes)
     VALUES(org.scope(),org.actor(),:rid,:id,:op,CAST(:snapshot AS jsonb))""",
        rid=ctx.request_id,
        id=saved.id,
        op=op,
        snapshot=json.dumps(
            {
                "before": old.model_dump(mode="json") if old else None,
                "after": saved.model_dump(mode="json"),
            }
        ),
    )
    return await ctx.commit_record(
        op,
        inputs,
        subject=saved.id,
        marker_id=saved.id,
        document_id=saved.document_id,
        revision_id=saved.revision_id,
        version=saved.version,
    )


@router.put("/documents/{document}/shoot-calls/{subject}", operation_id="saveShootCall")
async def save(
    ctx: Ctx,
    document: Id,
    subject: Id,
    body: Annotated[ScheduleCall | ConfirmCall, Field(discriminator="intent")],
) -> Result[Review] | Result[Receipt]:
    doc = await authorize(ctx, document)
    old = await current(ctx, document, subject)
    if isinstance(body, ScheduleCall):
        details = await impact(ctx, doc, subject, body, old)
        return ctx.result(await reviews.review(ctx, "shoot", body, details))
    inputs = (document, subject, body.model_dump(mode="json"))
    if prior := await ctx.previous("saveShootCall", inputs):
        return ctx.result(prior, prior)
    row = await reviews.locked(
        ctx, "shoot", body.review_id, reviews.Confirmation(base_version=body.base_version)
    )
    desired = ScheduleCall.model_validate(row["proposal"])
    await reviews.consume(ctx, row, await impact(ctx, doc, subject, desired, old))
    await ctx.db.run(
        """INSERT INTO work.shoot_calls(workspace_id,document_id,source_id,revision_id,day,wall_time,zone,starts_at,minutes,shoot_order,calendar_id)
        VALUES(org.scope(),:d,:s,:r,:day,:t,:z,:start,:n,:position,:calendar)
        ON CONFLICT(workspace_id,document_id,source_id) DO UPDATE SET revision_id=excluded.revision_id,day=excluded.day,
          wall_time=excluded.wall_time,zone=excluded.zone,starts_at=excluded.starts_at,minutes=excluded.minutes,
          shoot_order=excluded.shoot_order,calendar_id=excluded.calendar_id,cancelled=false,version=work.shoot_calls.version+1""",
        d=document,
        s=subject,
        r=desired.revision_id,
        day=desired.day,
        t=time.fromisoformat(desired.wall_time),
        z=desired.zone,
        start=moment(desired),
        n=desired.minutes,
        position=desired.shoot_order,
        calendar=desired.calendar_id,
    )
    saved = await current(ctx, document, subject)
    assert saved
    receipt = await record(ctx, "saveShootCall", inputs, old, saved)
    return ctx.result(receipt, receipt)


@router.delete("/documents/{document}/shoot-calls/{subject}", operation_id="cancelShootCall")
async def cancel(
    ctx: Ctx, document: Id, subject: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Receipt]:
    await authorize(ctx, document)
    inputs = (document, subject, x_base_version)
    if prior := await ctx.previous("cancelShootCall", inputs):
        return ctx.result(prior, prior)
    old = await current(ctx, document, subject)
    require(old and not old.cancelled, 404, "unavailable")
    assert old
    check_version(old.version, x_base_version)
    await ctx.db.run(
        "UPDATE work.shoot_calls SET cancelled=true,version=version+1 WHERE id=:id", id=old.id
    )
    saved = await current(ctx, document, subject)
    assert saved
    receipt = await record(ctx, "cancelShootCall", inputs, old, saved)
    return ctx.result(receipt, receipt)
