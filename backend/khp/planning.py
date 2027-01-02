"""Dhaka planning weeks and restricted lead notes. No attendance writes."""

import json
from datetime import date, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator
from sqlalchemy.exc import IntegrityError

from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Problem,
    Receipt,
    Result,
    Version,
    check_version,
    require,
)
from .reviews import Page, Proposal, page

router = APIRouter(tags=["planning"])
Clock = Annotated[str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]
Status = Literal["draft", "published"]


class Planned(Model):
    person_id: Id
    day: Day
    kind: Literal["work", "absence"]
    start: Clock | None = None
    end: Clock | None = None

    @model_validator(mode="after")
    def interval(self) -> "Planned":
        if self.kind == "absence":
            if self.start is not None or self.end is not None:
                raise ValueError("An absence occupies the whole planning day")
        elif not self.start or not self.end or self.end <= self.start:
            raise ValueError("Choose ordered Dhaka times")
        return self


class WeekUpdate(Proposal):
    policy_version: Version
    state: Status
    rows: list[Planned] = Field(max_length=1000)


class PlanQuery(Model):
    division_id: Id | None = None
    start: Day
    end: Day
    state: Literal["draft", "published", "working"] = "published"


class PlanRow(Planned):
    division_id: UUID
    state: Status


class WeekHead(Model):
    week: date
    version: Version
    has_draft: bool


class Schedule(Model):
    rows: list[PlanRow]
    weeks: list[WeekHead]
    policy_version: Version


class NoteText(Model):
    day: Day
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=3000)]


class StaffNote(NoteText):
    id: UUID
    person_id: UUID
    author: UUID
    recorded_at: datetime


class NotesQuery(Page):
    start: Day | None = None
    end: Day | None = None


async def lead(ctx: Context, team: UUID, person: UUID | None = None) -> None:
    await ctx.db.one(
        """SELECT 1 WHERE staff.leads(:t) AND
        (CAST(:p AS uuid) IS NULL OR staff.on_team(:t,:p))""",
        t=team,
        p=person,
    )


def clock(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def minutes(value: str) -> int:
    return int(value[:2]) * 60 + int(value[-2:])


@router.get("/planned-shifts", operation_id="listPlannedShifts")
async def shifts(ctx: Ctx, query: Annotated[PlanQuery, Query()]) -> Result[Schedule]:
    require(
        0 <= (query.end - query.start).days < 93
        and 1900 <= query.start.year
        and query.end.year < 9999,
        422,
        "invalid_range",
    )
    heads: dict[date, WeekHead] = {}
    if query.division_id:
        await lead(ctx, query.division_id)
        week = query.start - timedelta(days=query.start.weekday())
        while week <= query.end:
            heads[week] = WeekHead(week=week, version="1", has_draft=False)
            week += timedelta(days=7)
        for h in await ctx.db.all(
            "SELECT * FROM staff.shift_weeks WHERE team_id=:t AND week BETWEEN :a AND :b",
            t=query.division_id,
            a=min(heads),
            b=query.end,
        ):
            heads[h["week"]] = WeekHead(
                week=h["week"], version=str(h["version"]), has_draft=h["draft"]
            )
    else:
        require(query.state == "published", 403)
    rows = await ctx.db.all(
        """SELECT * FROM staff.planned_shifts WHERE day BETWEEN :a AND :b
      AND ((CAST(:t AS uuid) IS NULL AND person_id=org.actor() AND NOT draft) OR team_id=:t)
      AND staff.on_team(team_id,person_id)
      ORDER BY day,starts,person_id,team_id""",
        a=query.start,
        b=query.end,
        t=query.division_id,
    )
    entries = []
    for r in rows:
        draft = heads[r["week"]].has_draft if query.state == "working" else query.state == "draft"
        if r["draft"] == draft:
            entries.append(
                PlanRow(
                    person_id=r["person_id"],
                    division_id=r["team_id"],
                    day=r["day"],
                    kind="absence" if r["absence"] else "work",
                    start=None if r["absence"] else clock(r["starts"]),
                    end=None if r["absence"] else clock(r["ends"]),
                    state="draft" if draft else "published",
                )
            )
    return ctx.result(
        Schedule(
            rows=entries, weeks=list(heads.values()), policy_version=str(ctx.workspace["policy"])
        )
    )


@router.put("/divisions/{division}/shift-plans/{week}", operation_id="saveShiftPlan")
async def save(ctx: Ctx, division: Id, week: Day, body: WeekUpdate) -> Result[Receipt]:
    await lead(ctx, division)
    inputs = (division, week, body.model_dump(mode="json"))
    old = await ctx.previous("saveShiftPlan", inputs)
    if old:
        return ctx.result(old, old)
    check_version(ctx.workspace["policy"], body.policy_version)
    require(week.weekday() == 0 and 1900 <= week.year < 9999, 422, "invalid_week")
    members = {
        r["person_id"]
        for r in await ctx.db.all(
            """SELECT person_id FROM org.team_members
           WHERE team_id=:t AND staff.on_team(team_id,person_id)""",
            t=division,
        )
    }
    keys = set()
    records = []
    for item in body.rows:
        require(item.person_id in members, 409, "roster_changed")
        require(0 <= (item.day - week).days < 7, 422, "invalid_week")
        key = (item.person_id, item.day)
        require(key not in keys, 422, "duplicate_day")
        keys.add(key)
        records.append(
            {
                "person_id": str(item.person_id),
                "day": item.day.isoformat(),
                "absence": item.kind == "absence",
                "starts": minutes(item.start) if item.start else 0,
                "ends": minutes(item.end) if item.end else 1440,
            }
        )
    draft = body.state == "draft"
    await ctx.db.run(
        """INSERT INTO staff.shift_weeks(workspace_id,team_id,week) VALUES(org.scope(),:t,:w)
       ON CONFLICT DO NOTHING""",
        t=division,
        w=week,
    )
    current = await ctx.db.one(
        "SELECT version FROM staff.shift_weeks WHERE team_id=:t AND week=:w FOR UPDATE",
        t=division,
        w=week,
    )
    check_version(current["version"], body.base_version)
    version = current["version"] + 1
    await ctx.db.run(
        "UPDATE staff.shift_weeks SET version=:v,draft=:d WHERE team_id=:t AND week=:w",
        v=version,
        d=draft,
        t=division,
        w=week,
    )
    await ctx.db.run(
        """INSERT INTO staff.shift_history(workspace_id,team_id,week,version,draft,author,snapshot)
       VALUES(org.scope(),:t,:w,:v,:d,org.actor(),CAST(:snapshot AS jsonb))""",
        t=division,
        w=week,
        v=version,
        d=draft,
        snapshot=json.dumps([r.model_dump(mode="json") for r in body.rows]),
    )
    await ctx.db.run(
        "DELETE FROM staff.planned_shifts WHERE team_id=:t AND week=:w AND (draft OR NOT :d)",
        t=division,
        w=week,
        d=draft,
    )
    try:
        await ctx.db.run(
            """INSERT INTO staff.planned_shifts(workspace_id,team_id,week,version,draft,person_id,day,absence,starts,ends)
             SELECT org.scope(),:t,:w,:v,:d,person_id,day,absence,starts,ends
               FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS x(person_id uuid,day date,absence boolean,starts smallint,ends smallint)""",
            t=division,
            w=week,
            v=version,
            d=draft,
            rows=json.dumps(records),
        )
    except IntegrityError as error:
        if getattr(error.orig, "sqlstate", None) == "23P01":
            raise Problem(409, "shift_overlap") from None
        raise
    receipt = await ctx.commit_record(
        "saveShiftPlan",
        inputs,
        division_id=division,
        version=str(version),
        subject=division,
        event="schedule.saved" if draft else "schedule.published",
    )
    return ctx.result(receipt, receipt)


class ShiftChange(Model):
    day: date
    author: UUID
    recorded_at: datetime
    state: Status
    value: Planned | None


@router.get("/divisions/{division}/members/{person}/shift-changes", operation_id="getShiftChanges")
async def recent_changes(ctx: Ctx, division: Id, person: Id) -> Result[list[ShiftChange]]:
    await lead(ctx, division, person)
    # A draft starts from the last working copy. A publication replaces the
    # previous public week, even when the draft itself has not changed.
    rows = await ctx.db.all(
        """
        SELECT h.author,h.recorded_at,h.draft,delta.day,delta.value
        FROM staff.shift_history h
        LEFT JOIN LATERAL (
          SELECT prev.snapshot FROM staff.shift_history prev
          WHERE prev.workspace_id=h.workspace_id AND prev.team_id=h.team_id
            AND prev.week=h.week AND prev.version<h.version AND (h.draft OR NOT prev.draft)
          ORDER BY prev.version DESC LIMIT 1
        ) prior ON true
        CROSS JOIN LATERAL (
          SELECT coalesce(new.day,old.day) AS day,new.item AS value
          FROM (SELECT item->>'day' AS day,item FROM jsonb_array_elements(h.snapshot) item
                WHERE item->>'person_id'=:p) new
          FULL JOIN (SELECT item->>'day' AS day,item FROM jsonb_array_elements(prior.snapshot) item
                WHERE item->>'person_id'=:p) old USING(day)
          WHERE new.item IS DISTINCT FROM old.item
        ) delta
        WHERE h.team_id=:team
        ORDER BY h.recorded_at DESC,h.version DESC,delta.day DESC LIMIT 5
    """,
        p=str(person),
        team=division,
    )
    return ctx.result(
        [
            ShiftChange(
                day=date.fromisoformat(row["day"]),
                author=row["author"],
                recorded_at=row["recorded_at"],
                state="draft" if row["draft"] else "published",
                value=Planned.model_validate(row["value"]) if row["value"] else None,
            )
            for row in rows
        ]
    )


@router.get("/divisions/{division}/members/{person}/notes", operation_id="listStaffNotes")
async def notes(
    ctx: Ctx, division: Id, person: Id, query: Annotated[NotesQuery, Query()]
) -> Result[list[StaffNote]]:
    await lead(ctx, division, person)
    require(not query.start or not query.end or query.start <= query.end, 422, "invalid_range")
    rows = await ctx.db.all(
        """SELECT id,person_id,author,day,body AS text,recorded_at FROM staff.notes WHERE team_id=:t AND person_id=:p
      AND day BETWEEN :a AND :b ORDER BY day DESC,recorded_at DESC,id""",
        t=division,
        p=person,
        a=query.start or date.min,
        b=query.end or date.max,
    )
    return page(ctx, query, [StaffNote(**dict(row)) for row in rows])


@router.post(
    "/divisions/{division}/members/{person}/notes", operation_id="addStaffNote", status_code=201
)
async def add_note(ctx: Ctx, division: Id, person: Id, body: NoteText) -> Result[Receipt]:
    await lead(ctx, division, person)
    inputs = (division, person, body.model_dump(mode="json"))
    old = await ctx.previous("addStaffNote", inputs)
    if old:
        return ctx.result(old, old)
    row = await ctx.db.one(
        """INSERT INTO staff.notes(workspace_id,team_id,person_id,author,day,body)
       VALUES(org.scope(),:t,:p,org.actor(),:day,:text) RETURNING id""",
        t=division,
        p=person,
        day=body.day,
        text=body.text,
    )
    receipt = await ctx.commit_record(
        "addStaffNote",
        inputs,
        subject=row["id"],
        division_id=division,
        note_id=row["id"],
        person_id=person,
        event="staff.note_added",
    )
    return ctx.result(receipt, receipt)
