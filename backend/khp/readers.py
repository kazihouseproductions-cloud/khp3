"""Limited monitor summaries and separate Admin-only evidence and decision references."""

import hmac
from datetime import datetime, time, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field

from .core import COOKIE, DHAKA, Context, Ctx, Day, Id, Model, Result, business_date, now, require
from .reader_wire import Office, Pin

router = APIRouter(tags=["attendance"])
State = Literal["partial", "failed", "complete"]


class Health(Model):
    id: UUID
    office: Office
    enabled: bool
    last_attempt: datetime | None
    last_success: datetime | None
    last_batch: datetime | None
    latest_punch: datetime | None
    capacity: int | None
    used: int | None
    last_state: State | None
    direction: Literal["unverified", "verified"] = "unverified"
    version: str | None = None
    pending: int
    unresolved: int
    lag_seconds: int | None = None
    stale: bool = False


class Queued(Model):
    id: UUID
    finished_at: datetime | None
    last_success: datetime | None


class Interval(Model):
    start: Day | None = None
    end: Day | None = None
    cursor: str | None = Field(default=None, pattern="^[a-f0-9]{64}$")


class EvidenceFilter(Interval):
    reader_id: Id
    pin: Pin | None = None
    status: Literal["unverified", "verification_changed", "future"] | None = None


class ReaderRun(Model):
    id: UUID
    request_id: UUID | None
    read_at: datetime
    finished_at: datetime | None
    state: State
    failure: str | None
    before_count: int
    after_count: int
    scanned: int
    total: int
    accepted: int
    duplicates: int


class Evidence(Model):
    id: UUID
    run_id: UUID
    pin: Pin
    instant: datetime
    raw_local: datetime
    raw_state: int
    verification: int
    first_received: datetime
    reasons: list[str]
    observed_methods: list[int]
    person_id: UUID | None
    assignment_id: UUID | None
    policy_id: UUID | None
    direction: Literal["IN", "OUT"] | None
    decision_id: UUID | None
    decision: Literal["confirm", "exclude", "reverse"] | None
    automatic: bool
    version: str


@router.get("/attendance/readers", operation_id="getReaderHealth")
async def health(ctx: Ctx) -> Result[list[Health]]:
    require(ctx.user["attendance"])
    rows = await ctx.db.all("""SELECT h.id,h.office,h.enabled,h.last_attempt,h.last_state,h.last_success,h.capacity,
        h.used,h.last_batch,h.latest_punch,h.pending,s.unresolved,CASE WHEN s.verified THEN 'verified' ELSE 'unverified' END direction,
        CASE WHEN attendance.monitor_allowed(true) THEN s.version END version
        FROM attendance.reader_health h JOIN attendance.reader_status s USING(id) ORDER BY h.office""")
    data = [Health.model_validate(dict(row)) for row in rows]
    for item in data:
        if item.last_success:
            item.lag_seconds = max(0, int((now() - item.last_success).total_seconds()))
        item.stale = item.enabled and (item.lag_seconds is None or item.lag_seconds >= 900)
    return ctx.result(data)


@router.post("/admin/readers/{reader}/sync-requests", operation_id="queueReaderSync")
async def queue(ctx: Ctx, reader: Id) -> Result[Queued]:
    require(ctx.admin)
    await ctx.db.run(
        "SELECT pg_advisory_xact_lock(hashtextextended(CAST(:reader AS text),0))",
        reader=str(reader),
    )
    status = await ctx.db.one(
        "SELECT enabled,last_success FROM attendance.reader_health WHERE id=:r", r=reader
    )
    require(status["enabled"], 409, "reader_disabled")
    previous = await ctx.previous("queueReaderSync", reader)
    if not previous:
        active = await ctx.db.optional(
            """SELECT id FROM attendance.sync_requests
            WHERE reader_id=:r AND finished_at IS NULL AND frozen_at IS NULL""",
            r=reader,
        )
        if not active:
            active = await ctx.db.one(
                """INSERT INTO attendance.sync_requests(workspace_id,reader_id,actor)
                VALUES(org.scope(),:r,org.actor()) RETURNING id""",
                r=reader,
            )
        previous = await ctx.commit_record(
            "queueReaderSync", reader, subject=reader, sync_request_id=active["id"]
        )
    row = await ctx.db.one(
        "SELECT id,finished_at FROM attendance.sync_requests WHERE reader_id=:r AND id=:id",
        r=reader,
        id=previous.sync_request_id,
    )
    return ctx.result(Queued(**row, last_success=status["last_success"]), previous)


def cursor_for(ctx: Context, reader: UUID, query: Interval, identifier: UUID) -> str:
    message = (
        f"{ctx.person}/{ctx.workspace['policy']}/{ctx.request.url.path}/{reader}/{identifier}/"
    )
    message += query.model_dump_json(exclude={"cursor"})
    return (
        identifier.hex
        + hmac.digest(ctx.request.cookies[COOKIE].encode(), message.encode(), "sha256").hex()[:32]
    )


async def window(
    ctx: Context, reader: UUID, query: Interval
) -> tuple[datetime, datetime, UUID | None]:
    require(ctx.admin)
    await ctx.db.one("SELECT id FROM attendance.readers WHERE id=:r", r=reader)
    end = query.end or business_date()
    require(2000 <= end.year <= 9998, 422, "invalid_dates")
    start = query.start or end - timedelta(days=29)
    require(start <= end and (end - start).days <= 365, 422, "invalid_dates")
    anchor = None
    if query.cursor:
        anchor = UUID(hex=query.cursor[:32])
        require(
            hmac.compare_digest(query.cursor, cursor_for(ctx, reader, query, anchor)),
            410,
            "cursor_expired",
        )
    return (
        datetime.combine(start, time.min, DHAKA),
        datetime.combine(end + timedelta(days=1), time.min, DHAKA),
        anchor,
    )


@router.get("/admin/readers/{reader}/runs", operation_id="listReaderRuns")
async def runs(
    ctx: Ctx, reader: Id, query: Annotated[Interval, Query()]
) -> Result[list[ReaderRun]]:
    start, end, anchor = await window(ctx, reader, query)
    rows = await ctx.db.all(
        """SELECT id,request_id,read_at,finished_at,state,failure,before_count,after_count,
       scanned,total,accepted,duplicates FROM attendance.sync_runs WHERE reader_id=:r
       AND read_at>=:start AND read_at<:end AND (CAST(:anchor AS uuid) IS NULL OR
       (read_at,id)<(SELECT read_at,id FROM attendance.sync_runs WHERE reader_id=:r AND id=:anchor))
       ORDER BY read_at DESC,id DESC LIMIT 51""",
        r=reader,
        start=start,
        end=end,
        anchor=anchor,
    )
    cursor = cursor_for(ctx, reader, query, rows[49]["id"]) if len(rows) > 50 else None
    return ctx.result([ReaderRun.model_validate(dict(r)) for r in rows[:50]], cursor=cursor)


@router.post("/admin/attendance/review", operation_id="searchReaderEvidence")
async def evidence(ctx: Ctx, body: EvidenceFilter) -> Result[list[Evidence]]:
    reader = body.reader_id
    start, end, anchor = await window(ctx, reader, body)
    # Return all observed methods for conflicting rows. Never include the PIN in audit data.
    rows = await ctx.db.all(
        """SELECT e.id,e.run_id,e.pin,e.instant,e.raw_local,e.raw_state,
       e.verification,e.first_received,x.reasons,x.observed_methods,
       CASE WHEN d.action='confirm' THEN d.person_id ELSE a.person_id END AS person_id,
       CASE WHEN d.action='confirm' THEN d.assignment_id ELSE a.id END AS assignment_id,
       CASE WHEN d.action='confirm' THEN d.policy_id ELSE p.id END AS policy_id,
       CASE WHEN d.action='confirm' THEN d.direction WHEN e.raw_state=p.in_code THEN 'IN' WHEN e.raw_state=p.out_code THEN 'OUT' END direction,
       d.id decision_id,d.action decision,coalesce(d.automatic,false) automatic,(coalesce(d.revision,0)+1)::text version
       FROM attendance.punch_events e
       LEFT JOIN attendance.reader_assignments a ON a.reader_id=e.reader_id AND a.pin=e.pin AND a.effective @> e.raw_local::date
       LEFT JOIN attendance.reader_policies p ON p.reader_id=e.reader_id AND p.effective @> e.raw_local::date
         AND e.first_received>=p.recorded_at
       LEFT JOIN LATERAL (SELECT id,action,revision,automatic,person_id,direction,assignment_id,policy_id FROM attendance.punch_decisions
        WHERE reader_id=e.reader_id AND event_id=e.id ORDER BY revision DESC LIMIT 1) d ON true
       CROSS JOIN LATERAL (SELECT array_agg(DISTINCT reason ORDER BY reason) reasons,
        array_agg(DISTINCT verification ORDER BY verification) observed_methods
        FROM attendance.reader_exceptions WHERE reader_id=e.reader_id AND event_id=e.id) x
       WHERE e.reader_id=:r AND e.instant>=:start AND e.instant<:end
       AND (CAST(:pin AS text) IS NULL OR e.pin=:pin)
       AND (CAST(:status AS text) IS NULL OR :status=ANY(x.reasons))
       AND (CAST(:anchor AS uuid) IS NULL OR (e.instant,e.id)<
         (SELECT instant,id FROM attendance.punch_events WHERE reader_id=:r AND id=:anchor))
       ORDER BY e.instant DESC,e.id DESC LIMIT 51""",
        r=reader,
        start=start,
        end=end,
        anchor=anchor,
        pin=body.pin,
        status=body.status,
    )
    cursor = cursor_for(ctx, reader, body, rows[49]["id"]) if len(rows) > 50 else None
    await ctx.audit("searchReaderEvidence", reader)
    return ctx.result([Evidence.model_validate(dict(r)) for r in rows[:50]], cursor=cursor)


class ReaderMapping(Model):
    id: UUID
    reader_id: UUID
    pin: str
    person_id: UUID | None
    start: Day
    stop: Day


class ReaderChange(Model):
    id: UUID
    reader_id: UUID
    pin: str | None
    actor: UUID
    recorded_at: datetime
    action: str
    reason: str
    instant: datetime | None
    person_id: UUID | None
    start: Day | None
    stop: Day | None


class ReaderRecords(Model):
    assignments: list[ReaderMapping]
    history: list[ReaderChange]


@router.get("/admin/attendance/reader-records", operation_id="getReaderRecords")
async def reader_records(ctx: Ctx) -> Result[ReaderRecords]:
    require(ctx.admin)
    assignments = await ctx.db.all("""SELECT id,reader_id,pin,person_id,lower(effective) AS start,upper(effective) AS stop
      FROM attendance.reader_assignments WHERE prior_effective IS NULL ORDER BY reader_id,pin,start DESC""")
    history = await ctx.db.all("""SELECT id,reader_id,pin,actor,recorded_at,
       CASE WHEN replaces IS NOT NULL THEN 'Edit assignment' WHEN person_id IS NULL THEN 'Hold PIN' ELSE 'Assign PIN' END AS action,
       reason,NULL::timestamptz AS instant,person_id,
       lower(coalesce(prior_effective,effective)) AS start,upper(coalesce(prior_effective,effective)) AS stop
       FROM attendance.reader_assignments
       UNION ALL SELECT id,reader_id,NULL,actor,recorded_at,'Verify directions',reason,NULL,NULL, NULL,NULL FROM attendance.reader_policies
       UNION ALL SELECT d.id,d.reader_id,e.pin,d.actor,d.recorded_at,d.action,d.reason,e.instant,d.person_id,NULL,NULL
       FROM attendance.punch_decisions d JOIN attendance.punch_events e ON e.id=d.event_id AND e.reader_id=d.reader_id
       WHERE NOT d.automatic ORDER BY recorded_at DESC,id DESC LIMIT 300""")
    return ctx.result(
        ReaderRecords(
            assignments=[ReaderMapping.model_validate(dict(r)) for r in assignments],
            history=[ReaderChange.model_validate(dict(r)) for r in history],
        )
    )
