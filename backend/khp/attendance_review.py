"""Explicit Admin attendance decisions. Ingestion never assumes a direction or rewrites history."""

import json
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, StringConstraints, TypeAdapter
from sqlalchemy import RowMapping

from .core import (
    DHAKA,
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Problem,
    Receipt,
    Result,
    check_version,
    fingerprint,
    now,
    require,
)
from .reader_wire import Pin
from .reviews import Confirmation, Impact, Proposal, Review, consume, locked
from .reviews import review as propose
from .security import reauth

router = APIRouter(tags=["attendance review"])
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
LocalTime = Annotated[
    str, StringConstraints(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?$")
]


class Decision(Proposal):
    reason: Reason


class Period(Decision):
    reader_id: Id
    start: Day
    end: Day


class Mapping(Period):
    kind: Literal["mapping", "hold"]
    assignment_id: Id | None = None
    pin: Pin
    person_id: Id | None = None


class Direction(Period):
    kind: Literal["direction"]
    in_event: Id
    out_event: Id
    witness_id: Id


class PunchDecision(Decision):
    kind: Literal["punch"]
    reader_id: Id
    event_id: Id
    action: Literal["confirm", "exclude", "reverse"]
    previous: Id | None = None


class Adjustment(Decision):
    kind: Literal["adjustment"]
    shift_id: Id
    case_id: Id | None = None
    reconciliation: Reason | None = None
    start: LocalTime
    end: LocalTime


class Reversal(Decision):
    kind: Literal["reversal"]
    shift_id: Id
    adjustment_id: Id


Change = Annotated[
    Mapping | Direction | PunchDecision | Adjustment | Reversal, Field(discriminator="kind")
]


class Assessment(Model):
    impact: Impact
    person: UUID | None = None
    direction: Literal["IN", "OUT"] | None = None
    shift: UUID | None = None
    old_start: datetime | None = None
    old_end: datetime | None = None
    start: datetime | None = None
    end: datetime | None = None
    assignment: UUID | None = None
    policy: UUID | None = None
    in_code: int | None = None
    out_code: int | None = None


def stamp(value: datetime | None) -> str:
    return value.astimezone(DHAKA).isoformat() if value else "open"


def local(value: str) -> datetime:
    try:
        return datetime.fromisoformat(value).replace(tzinfo=DHAKA)
    except ValueError:
        raise Problem(422, "invalid_local_time") from None


async def participant(ctx: Context, person: UUID) -> str:
    row = await ctx.db.one(
        """SELECT p.display_name FROM org.memberships m JOIN org.people p ON p.id=m.person_id
       JOIN auth.accounts a ON a.person_id=p.id WHERE m.person_id=:p AND m.active AND NOT a.suspended FOR UPDATE OF m""",
        p=person,
    )
    return str(row["display_name"])


async def reader_lock(ctx: Context, reader: UUID) -> RowMapping:
    await ctx.db.run("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:r AS text),0))", r=reader)
    return await ctx.db.one(
        """SELECT r.office,r.enabled,s.version FROM attendance.readers r
            JOIN attendance.reader_status s ON s.id=r.id WHERE r.id=:r""",
        r=reader,
    )


async def assign(ctx: Context, body: Mapping | Direction) -> Assessment:
    reader = await reader_lock(ctx, body.reader_id)
    check_version(reader["version"], body.base_version)
    require(2000 <= body.start.year and body.start < body.end, 422, "invalid_dates")
    interval = f"{reader['office']} · {body.start} through the day before {body.end}"
    if isinstance(body, Mapping):
        require((body.kind == "mapping") == bool(body.person_id), 422, "invalid_mapping")
        label = await participant(ctx, body.person_id) if body.person_id else "Hold"
        previous = []
        if body.assignment_id:
            old = await ctx.db.one(
                """SELECT a.pin,lower(a.effective) AS start,upper(a.effective) AS stop,
                   p.display_name FROM attendance.reader_assignments a
                   LEFT JOIN org.people p ON p.id=a.person_id WHERE a.reader_id=:reader AND a.id=:prior
                   AND a.pin=:pin AND a.prior_effective IS NULL""",
                reader=body.reader_id,
                prior=body.assignment_id,
                pin=body.pin,
            )
            previous.append(
                f"Replace {old['display_name'] or 'hold'} · {old['start']} until {old['stop']} (exclusive)"
            )
        require(
            not await ctx.db.optional(
                """SELECT 1 FROM attendance.reader_assignments WHERE reader_id=:r AND pin=:pin
           AND id IS DISTINCT FROM CAST(:prior AS uuid)
           AND effective && daterange(:a,:b,'[)') LIMIT 1""",
                prior=body.assignment_id,
                r=body.reader_id,
                pin=body.pin,
                a=body.start,
                b=body.end,
            ),
            409,
            "overlapping_assignment",
        )
        affected = await ctx.db.one(
            """SELECT count(*) n FROM attendance.punch_events WHERE reader_id=:r AND pin=:pin
           AND raw_local>=:a AND raw_local<:b""",
            r=body.reader_id,
            pin=body.pin,
            a=body.start,
            b=body.end,
        )
        return Assessment(
            impact=Impact(
                title="Review reader assignment",
                effects=[
                    interval,
                    *previous,
                    f"PIN {body.pin} · {label}",
                    f"{affected['n']} existing punches. No automatic changes to earlier shifts.",
                    body.reason,
                ],
            )
        )
    require(body.witness_id != ctx.person, 403, "independent_witness_required")
    witness = await participant(ctx, body.witness_id)
    require(
        not await ctx.db.optional(
            """SELECT 1 FROM attendance.reader_policies WHERE reader_id=:r
        AND effective && daterange(:a,:b,'[)') LIMIT 1""",
            r=body.reader_id,
            a=body.start,
            b=body.end,
        ),
        409,
        "overlapping_policy",
    )
    rows = await ctx.db.all(
        """SELECT e.id,e.pin,e.instant,e.raw_state FROM attendance.punch_events e JOIN attendance.sync_runs r
       ON e.reader_id=r.reader_id AND e.run_id=r.id WHERE e.reader_id=:r AND e.id IN (:i,:o) AND r.state='complete'
       AND e.instant<=clock_timestamp() AND NOT EXISTS(SELECT FROM attendance.reader_exceptions x
         WHERE x.reader_id=e.reader_id AND x.event_id=e.id AND x.reason<>'unverified') ORDER BY e.instant""",
        r=body.reader_id,
        i=body.in_event,
        o=body.out_event,
    )
    require(
        len(rows) == 2
        and rows[0]["id"] == body.in_event
        and rows[0]["pin"] == rows[1]["pin"]
        and rows[0]["instant"] < rows[1]["instant"]
        and rows[0]["raw_state"] != rows[1]["raw_state"],
        422,
        "invalid_witness_pair",
    )
    first, last = rows
    return Assessment(
        in_code=first["raw_state"],
        out_code=last["raw_state"],
        impact=Impact(
            title="Review witnessed directions",
            effects=[
                interval,
                f"Independent witness · {witness}",
                f"IN {first['raw_state']} · {stamp(first['instant'])}",
                f"OUT {last['raw_state']} · {stamp(last['instant'])}",
                "Only newly received events can use these codes.",
                body.reason,
            ],
        ),
    )


async def check_interval(
    ctx: Context, person: UUID, shift: UUID | None, start: datetime, end: datetime | None
) -> None:
    require(start <= now() and (not end or start < end <= now()), 422, "invalid_shift_interval")
    conflict = await ctx.db.optional(
        """SELECT 1 FROM attendance.shifts WHERE person_id=:p AND NOT voided
          AND id IS DISTINCT FROM :shift AND tstzrange(started_at,ended_at,'[)') && tstzrange(:a,:b,'[)') LIMIT 1""",
        p=person,
        shift=shift,
        a=start,
        b=end,
    )
    require(not conflict, 409, "overlapping_shift")


async def adjustment(ctx: Context, body: Adjustment | Reversal) -> Assessment:
    row = await ctx.db.one(
        "SELECT * FROM attendance.shifts WHERE id=:id AND NOT voided FOR UPDATE", id=body.shift_id
    )
    person = row["person_id"]
    require(ctx.person != person)
    name = await participant(ctx, person)
    check_version(row["version"], body.base_version)
    before = row["started_at"]
    prior_end = row["ended_at"]
    if isinstance(body, Adjustment):
        require(bool(body.case_id) != bool(body.reconciliation), 422, "evidence_required")
        basis = body.reconciliation
        if body.case_id:
            case = await ctx.db.one(
                """SELECT attendance.approved(:id,:p,:day) version,
               EXISTS(SELECT FROM attendance.attendance_adjustments WHERE case_id=:id) used""",
                id=body.case_id,
                p=person,
                day=row["work_date"],
            )
            require(case["version"] and not case["used"], 409, "approval_unavailable")
            basis = f"Approved correction {body.case_id} · revision {case['version']}"
        start = local(body.start)
        end: datetime | None = local(body.end)
        require(
            start.date() == row["work_date"] and (start, end) != (before, prior_end),
            422,
            "invalid_correction",
        )
    else:
        require(row["adjustment_id"] == body.adjustment_id, 409, "adjustment_changed")
        previous = await ctx.db.one(
            "SELECT * FROM attendance.attendance_adjustments WHERE id=:id AND shift_id=:s",
            id=body.adjustment_id,
            s=body.shift_id,
        )
        require(
            previous["reverses"] is None
            and (previous["new_start"], previous["new_end"]) == (before, prior_end),
            409,
            "shift_changed",
        )
        start, end = previous["old_start"], previous["old_end"]
        basis = f"Reverse adjustment {body.adjustment_id}"
    await check_interval(ctx, person, body.shift_id, start, end)
    assert basis
    return Assessment(
        person=person,
        shift=body.shift_id,
        old_start=before,
        old_end=prior_end,
        start=start,
        end=end,
        impact=Impact(
            title="Review attendance correction",
            effects=[
                f"{name} · {row['mode']}",
                basis,
                f"Before · {stamp(before)} to {stamp(prior_end)}",
                f"After · {stamp(start)} to {stamp(end)}",
                body.reason,
            ],
        ),
    )


async def punch(ctx: Context, body: PunchDecision) -> Assessment:
    reader = await reader_lock(ctx, body.reader_id)
    event = await ctx.db.one(
        """SELECT e.*,r.state,a.person_id,a.id assignment,p.id policy,
        CASE WHEN p.in_code=e.raw_state THEN 'IN' WHEN p.out_code=e.raw_state THEN 'OUT' END direction,
        EXISTS(SELECT FROM attendance.reader_exceptions x WHERE x.reader_id=e.reader_id AND x.event_id=e.id
           AND x.reason<>'unverified') conflict
        FROM attendance.punch_events e JOIN attendance.sync_runs r ON r.id=e.run_id AND r.reader_id=e.reader_id
        LEFT JOIN attendance.reader_assignments a ON a.reader_id=e.reader_id AND a.pin=e.pin AND a.effective @> e.raw_local::date
        LEFT JOIN attendance.reader_policies p ON p.reader_id=e.reader_id AND p.effective @> e.raw_local::date
           AND p.recorded_at<=e.first_received WHERE e.id=:e AND e.reader_id=:r""",
        e=body.event_id,
        r=body.reader_id,
    )
    prior = await ctx.db.optional(
        """SELECT * FROM attendance.punch_decisions WHERE event_id=:e AND reader_id=:r
       ORDER BY revision DESC LIMIT 1""",
        e=body.event_id,
        r=body.reader_id,
    )
    check_version(prior["revision"] + 1 if prior else 1, body.base_version)
    require(body.previous == (prior["id"] if prior else None), 409, "decision_changed")
    reverse = body.action == "reverse"
    require(reverse == bool(prior and prior["action"] != "reverse"), 409, "decision_changed")
    instant = event["instant"]
    effect = Impact(
        title="Review physical punch",
        effects=[
            f"{reader['office']} · PIN {event['pin']} · {stamp(instant)}",
            f"Raw state {event['raw_state']} · {body.action}",
            body.reason,
        ],
    )
    if body.action == "exclude" or (reverse and prior and prior["action"] == "exclude"):
        effect.effects.append("Keep the original event. No shift changes.")
        return Assessment(impact=effect)
    if reverse:
        assert prior
        person, direction = prior["person_id"], prior["direction"]
    else:
        require(
            event["state"] == "complete"
            and reader["enabled"]
            and instant <= now()
            and not event["conflict"],
            409,
            "unverified_event",
        )
        person, direction = event["person_id"], event["direction"]
        require(person and direction, 409, "missing_assignment_or_direction")
        require(
            await ctx.db.optional(
                """SELECT mode FROM org.work_modes WHERE person_id=:p
          AND effective @> CAST(:day AS date) AND mode='Studio'""",
                p=person,
                day=event["raw_local"].date(),
            ),
            409,
            "ineligible_mode",
        )
    require(person != ctx.person)
    name = await participant(ctx, person)
    effect.effects.append(f"{name} · Studio {direction}")
    result = Assessment(
        impact=effect,
        person=person,
        direction=direction,
        assignment=event["assignment"],
        policy=event["policy"],
    )
    if reverse:
        assert prior
        linked = await ctx.db.one(
            """SELECT * FROM attendance.shifts WHERE id=:s AND person_id=:p
           AND mode='Studio' AND NOT voided FOR UPDATE""",
            s=prior["shift_id"],
            p=person,
        )
        require(linked["adjustment_id"] is None, 409, "review_adjustments_first")
        result.shift = linked["id"]
        result.old_start = linked["started_at"]
        result.old_end = linked["ended_at"]
        if direction == "IN":
            require(
                linked["ended_at"] is None and linked["started_at"] == instant,
                409,
                "reverse_out_first",
            )
            effect.effects.append("Void the open Studio interval and retain its decision history.")
        else:
            require(linked["ended_at"] == instant, 409, "shift_changed")
            result.start = linked["started_at"]
            await check_interval(ctx, person, result.shift, linked["started_at"], None)
            effect.effects.append(f"Reopen the Studio interval from {stamp(result.start)}.")
        effect.change_token = fingerprint([linked["id"], linked["version"]]).hex()
    elif direction == "IN":
        await check_interval(ctx, person, None, instant, None)
        result.start = instant
        effect.effects.append(f"Open a Studio shift from {stamp(instant)}.")
    else:
        opened = await ctx.db.optional(
            """SELECT * FROM attendance.shifts WHERE person_id=:p AND NOT voided
             AND ended_at IS NULL FOR UPDATE""",
            p=person,
        )
        if not opened or opened["mode"] != "Studio" or opened["started_at"] >= instant:
            raise Problem(409, "no_matching_studio_shift")
        result.shift = opened["id"]
        result.old_start = result.start = opened["started_at"]
        result.end = instant
        effect.effects.append(
            f"Close the Studio interval from {stamp(result.start)} at {stamp(instant)}."
        )
        effect.change_token = fingerprint([opened["id"], opened["version"]]).hex()
    return result


async def assess(ctx: Context, body: Change) -> Assessment:
    require(ctx.admin)
    if isinstance(body, (Mapping, Direction)):
        return await assign(ctx, body)
    if isinstance(body, PunchDecision):
        return await punch(ctx, body)
    return await adjustment(ctx, body)


async def apply_punch(
    ctx: Context, body: PunchDecision, plan: Assessment
) -> tuple[UUID, UUID | None]:
    shift = plan.shift
    version = None
    if body.action == "confirm" and plan.direction == "IN":
        row = await ctx.db.one(
            """INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at)
             VALUES(org.scope(),:p,'Studio',:start) RETURNING id,version""",
            p=plan.person,
            start=plan.start,
        )
        shift, version = row["id"], row["version"]
    elif shift:
        row = await ctx.db.one(
            """UPDATE attendance.shifts SET version=version+1,ended_at=:end,voided=:void
            WHERE id=:s AND person_id=:p AND NOT voided AND mode='Studio' RETURNING version""",
            end=plan.end,
            void=not plan.start,
            s=shift,
            p=plan.person,
        )
        version = row["version"]
    decision = await ctx.db.one(
        """INSERT INTO attendance.punch_decisions(workspace_id,reader_id,event_id,revision,action,
        prior_id,direction,person_id,shift_id,shift_version,assignment_id,policy_id,reason,actor)
        VALUES(org.scope(),:r,:e,:v,:action,:prior,:direction,:p,:s,:sv,:mapping,:policy,:reason,org.actor()) RETURNING id""",
        r=body.reader_id,
        e=body.event_id,
        v=int(body.base_version),
        action=body.action,
        prior=body.previous,
        direction=plan.direction,
        p=plan.person,
        s=shift,
        sv=version,
        mapping=plan.assignment,
        policy=plan.policy,
        reason=body.reason,
    )
    return decision["id"], shift


async def apply(ctx: Context, body: Change, plan: Assessment) -> tuple[UUID, UUID | None]:
    if isinstance(body, PunchDecision):
        return await apply_punch(ctx, body, plan)
    if isinstance(body, Mapping):
        if body.assignment_id:
            result = await ctx.db.one(
                "SELECT attendance.retire_mapping(:reader,:prior,:pin) AS retired",
                reader=body.reader_id,
                prior=body.assignment_id,
                pin=body.pin,
            )
            require(result["retired"], 409, "assignment_changed")
        row = await ctx.db.one(
            """INSERT INTO attendance.reader_assignments(workspace_id,reader_id,pin,person_id,effective,actor,reason,replaces)
          VALUES(org.scope(),:reader_id,:pin,:person_id,daterange(:start,:end,'[)'),org.actor(),:reason,:assignment_id) RETURNING id""",
            **body.model_dump(exclude={"kind", "base_version"}),
        )
        return row["id"], None
    if isinstance(body, Direction):
        row = await ctx.db.one(
            """INSERT INTO attendance.reader_policies(workspace_id,reader_id,effective,actor,reason,witness_id,
             in_event,out_event,in_code,out_code) VALUES(org.scope(),:reader_id,daterange(:start,:end,'[)'),org.actor(),
             :reason,:witness_id,:in_event,:out_event,:in_code,:out_code) RETURNING id""",
            in_code=plan.in_code,
            out_code=plan.out_code,
            **body.model_dump(exclude={"kind", "base_version"}),
        )
        return row["id"], None
    saved = await ctx.db.one(
        """INSERT INTO attendance.attendance_adjustments(workspace_id,person_id,shift_id,actor,reason,
            case_id,reconciliation,reverses,version,old_start,old_end,new_start,new_end) VALUES(org.scope(),:p,:s,org.actor(),
            :reason,:case,:basis,:reverses,:v,:before,:prior_end,:start,:end) RETURNING id""",
        p=plan.person,
        s=plan.shift,
        reason=body.reason,
        case=body.case_id if isinstance(body, Adjustment) else None,
        basis=body.reconciliation if isinstance(body, Adjustment) else None,
        reverses=body.adjustment_id if isinstance(body, Reversal) else None,
        v=int(body.base_version) + 1,
        before=plan.old_start,
        prior_end=plan.old_end,
        start=plan.start,
        end=plan.end,
    )
    await ctx.db.one(
        """UPDATE attendance.shifts SET started_at=:a,ended_at=:b,version=version+1,
        adjustment_id=(SELECT a.id FROM attendance.attendance_adjustments a
            WHERE a.shift_id=:s AND a.reverses IS NULL AND NOT EXISTS(
                SELECT FROM attendance.attendance_adjustments b WHERE b.reverses=a.id)
            ORDER BY a.version DESC LIMIT 1)
        WHERE id=:s AND NOT voided AND person_id=:p RETURNING id""",
        s=plan.shift,
        p=plan.person,
        a=plan.start,
        b=plan.end,
    )
    return saved["id"], plan.shift


@router.post("/admin/attendance/reviews", operation_id="previewAttendanceChange")
async def preview(ctx: Ctx, body: Change) -> Result[Review]:
    plan = await assess(ctx, body)
    return ctx.result(await propose(ctx, "attendance", body, plan.impact))


@router.post("/admin/attendance/reviews/{review}/confirm", operation_id="confirmAttendanceChange")
async def confirm(ctx: Ctx, review: Id, body: Confirmation) -> Result[Receipt]:
    require(ctx.admin)
    op = "confirmAttendanceChange"
    inputs = (review, body.base_version)
    if prior := await ctx.previous(op, inputs):
        return ctx.result(prior, prior)
    record = await locked(ctx, "attendance", review, body)
    proposal = TypeAdapter(Change).validate_json(json.dumps(record["proposal"]))
    await reauth(ctx, body.current_password)
    plan = await assess(ctx, proposal)
    await consume(ctx, record, plan.impact)
    change_id, shift = await apply(ctx, proposal, plan)
    receipt = await ctx.commit_record(
        op,
        inputs,
        subject=change_id,
        attendance_change_id=change_id,
        shift_id=shift,
        event="attendance.changed",
    )
    return ctx.result(receipt, receipt)
