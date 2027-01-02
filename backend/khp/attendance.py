"""Personal app events and access-limited shift reads. No reader credentials or commands."""

from datetime import date, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query

from .core import (
    DHAKA,
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .reader_wire import Office
from .reviews import Page, page

router = APIRouter(tags=["attendance"])

Mode = Literal["Studio", "WFH"]
Contract = Literal["Studio", "WFH", "Remote"]
Action = Literal["IN", "OUT"]


class Shift(Model):
    id: UUID
    person_id: UUID
    mode: Mode
    work_date: date
    started_at: datetime
    ended_at: datetime | None
    version: str
    adjustment_id: UUID | None = None
    office: Office | None = None


class AttendanceQuery(Page):
    start: Day | None = None
    end: Day | None = None


class MonitorQuery(AttendanceQuery):
    office: Office | None = None
    person_id: Id | None = None
    mode: Mode | None = None


class AttendanceSummary(Model):
    person_id: UUID
    exempt: bool
    current_mode: Mode | None
    finished: int | None


class MyAttendance(Model):
    work_date: date
    contract: Contract | None
    current: Shift | None
    action: Action | None
    version: str
    reader_status: Literal["not_connected", "unverified", "delayed", "current"]
    history: list[Shift]


class Clock(Model):
    action: Action
    base_version: Version
    current_id: Id | None
    work_date: Day


COLUMNS = "id,person_id,mode,work_date,started_at,ended_at,version::text"


async def shifts(
    ctx: Context, query: AttendanceQuery, person: UUID | None, mode: Mode | None = None
) -> Result[list[Shift]]:
    end = query.end or business_date()
    start = query.start or end - timedelta(days=29)
    require(start <= end and (end - start).days <= 365, 422, "invalid_dates")
    rows = await ctx.db.all(
        "SELECT "
        + COLUMNS
        + (",adjustment_id" if ctx.admin and isinstance(query, MonitorQuery) else "")
        + """,o.office FROM attendance.shifts s LEFT JOIN attendance.shift_offices o ON o.shift_id=s.id
        WHERE NOT voided AND work_date BETWEEN :start AND :end
       AND (CAST(:office AS text) IS NULL OR o.office=:office)
       AND (CAST(:person AS uuid) IS NULL OR person_id=:person) AND (CAST(:mode AS text) IS NULL OR mode=:mode)
       ORDER BY started_at DESC,id""",
        start=start,
        end=end,
        person=person,
        mode=mode,
        office=query.office if isinstance(query, MonitorQuery) else None,
    )
    return page(ctx, query, [Shift.model_validate(dict(r)) for r in rows])


async def status(ctx: Context, today: date) -> MyAttendance:
    row = await ctx.db.optional(
        "SELECT mode FROM org.work_modes WHERE person_id=org.actor() AND effective @> :today",
        today=today,
    )
    contract = row["mode"] if row else None
    active = await ctx.db.optional(
        "SELECT "
        + COLUMNS
        + " FROM attendance.shifts WHERE person_id=org.actor() AND ended_at IS NULL AND NOT voided"
    )
    current = Shift.model_validate(dict(active)) if active else None
    revision = await ctx.db.one(
        "SELECT attendance.collection_summary() health,1+coalesce(sum(version),0) AS v FROM attendance.shifts WHERE person_id=org.actor()"
    )
    action: Action | None = None
    if contract in ("Studio", "WFH"):
        if not current:
            action = "IN"
        elif current.mode == "WFH":
            action = "OUT"
    return MyAttendance(
        work_date=today,
        contract=contract,
        current=current,
        action=action,
        version=str(revision["v"]),
        reader_status=revision["health"],
        history=[],
    )


@router.get("/me/attendance", operation_id="getMyAttendance")
async def mine(ctx: Ctx, query: Annotated[AttendanceQuery, Query()]) -> Result[MyAttendance]:
    result = await status(ctx, business_date())
    history = await shifts(ctx, query, ctx.person)
    result.history = history.data
    return ctx.result(result, cursor=history.meta.next_cursor)


@router.get("/attendance/summaries/{person}", operation_id="getAttendanceSummary")
async def summary(ctx: Ctx, person: Id) -> Result[AttendanceSummary]:
    row = await ctx.db.one("SELECT * FROM attendance.summary(:p)", p=person)
    exempt = row["contract"] == "Remote"
    return ctx.result(
        AttendanceSummary(
            person_id=person,
            exempt=exempt,
            current_mode=row["current_mode"],
            finished=None if exempt or row["contract"] is None else row["finished"],
        )
    )


@router.get("/attendance/shifts", operation_id="monitorAttendance")
async def monitor(ctx: Ctx, query: Annotated[MonitorQuery, Query()]) -> Result[list[Shift]]:
    require(ctx.user["attendance"])
    return await shifts(ctx, query, query.person_id, query.mode)


@router.post("/me/attendance/wfh", operation_id="recordWfh")
async def clock(ctx: Ctx, body: Clock) -> Result[Shift]:
    inputs = body.model_dump(mode="json")
    prior = await ctx.previous("recordWfh", inputs)
    if prior:
        previous = await ctx.db.one(
            "SELECT " + COLUMNS + " FROM attendance.shifts WHERE id=:id AND person_id=org.actor()",
            id=prior.shift_id,
        )
        return ctx.result(Shift.model_validate(dict(previous)), prior)
    await ctx.db.one(
        "SELECT person_id FROM org.memberships WHERE person_id=org.actor() AND active FOR UPDATE"
    )
    instant: datetime = (await ctx.db.one("SELECT clock_timestamp() AS instant"))["instant"]
    today = instant.astimezone(DHAKA).date()
    before = await status(ctx, today)
    require(before.contract in ("Studio", "WFH"))
    check_version(before.version, body.base_version)
    require(
        today == body.work_date
        and before.action == body.action
        and (before.current.id if before.current else None) == body.current_id,
        409,
        "shift_changed",
    )
    if body.action == "IN":
        statement = """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at)
        VALUES(org.scope(),org.actor(),'WFH',:instant) RETURNING """
    else:
        assert before.current
        require(before.current.started_at < instant, 409, "shift_changed")
        statement = """UPDATE attendance.shifts SET ended_at=:instant,version=version+1
        WHERE person_id=org.actor() AND id=:shift AND mode='WFH' AND ended_at IS NULL RETURNING """
    shift = Shift.model_validate(
        dict(await ctx.db.one(statement + COLUMNS, instant=instant, shift=body.current_id))
    )
    event = await ctx.db.one(
        """INSERT INTO attendance.app_events(workspace_id,person_id,direction,instant,request_id,session_id)
      VALUES(org.scope(),org.actor(),:direction,:time,:rid,:sid) RETURNING id""",
        direction=body.action,
        time=instant,
        rid=ctx.request_id,
        sid=ctx.user["session_id"],
    )
    await ctx.db.run(
        """INSERT INTO attendance.shift_events(workspace_id,person_id,shift_id,direction,app_event_id)
      VALUES(org.scope(),org.actor(),:key,:direction,:event)""",
        key=shift.id,
        direction=body.action,
        event=event["id"],
    )
    receipt = await ctx.commit_record(
        "recordWfh",
        inputs,
        subject=shift.id,
        shift_id=shift.id,
        version=shift.version,
        event="attendance.changed",
    )
    return ctx.result(shift, receipt)
