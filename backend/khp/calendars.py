"""Calendar metadata and standalone markers. Derived dates stay with their source."""

import json
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Header, Query
from pydantic import Field, StringConstraints
from sqlalchemy import RowMapping

from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Problem,
    Receipt,
    Result,
    Version,
    check_version,
    now,
    require,
)
from .locations import SpaceCard, cards
from .planning import Clock
from .policy import load_policy
from .reviews import Paging, Proposal, page
from .tasks import Title, command

router = APIRouter(tags=["calendar"])
Zone = Annotated[str, StringConstraints(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9_+/-]+$")]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
Spaces = dict[UUID, SpaceCard]


class NewCalendar(Model):
    label: Name
    color: Color


class EditCalendar(Proposal):
    label: Name | None = None
    color: Color | None = None
    archived: bool | None = None


class Calendar(NewCalendar):
    id: UUID
    owner_id: UUID
    space_id: UUID
    scope: Literal["general", "division", "project"]
    version: str
    archived: bool
    can_edit: bool


class MarkerFields(Model):
    title: Title
    day: Day
    wall_time: Clock | None = None
    zone: Zone = "Asia/Dhaka"
    reminder_minutes: int | None = Field(default=None, ge=0, le=40320)


class MarkerDestination(Model):
    label: Name
    project_space_id: Id | None = None


class PersonalMarker(MarkerFields):
    destination: MarkerDestination


class EditMarker(MarkerFields, Proposal):
    destination: MarkerDestination | None = None


class Marker(MarkerFields):
    id: UUID
    calendar_id: UUID
    project_space_id: UUID | None = None
    version: str
    starts_at: datetime | None
    occurrence_id: UUID
    due_at: datetime | None
    dismissed: bool
    can_edit: bool


class Reminder(Model):
    occurrence_id: Id
    action: Literal["dismiss", "snooze"]
    minutes: int | None = Field(default=None, ge=1, le=10080)


async def scope(ctx: Context) -> Spaces:
    rows = await cards(ctx, await load_policy(ctx))
    await ctx.db.run(
        "SELECT set_config('khp.calendar_spaces',:ids,true)", ids=",".join(str(s.id) for s in rows)
    )
    return {s.id: s for s in rows}


def manage(space: SpaceCard) -> bool:
    return space.kind == "general" or space.can_order


def calendar_view(spaces: Spaces, r: RowMapping) -> Calendar:
    s = spaces[r["space_id"]]
    return Calendar(
        id=r["id"],
        owner_id=r["owner_id"],
        space_id=s.id,
        scope=s.kind,
        version=str(r["version"]),
        archived=r["archived"],
        label=r["label"],
        color=r["color"],
        can_edit=manage(s),
    )


async def get(ctx: Context, spaces: Spaces, cid: UUID) -> Calendar:
    return calendar_view(
        spaces, await ctx.db.one("SELECT * FROM work.calendars WHERE id=:id", id=cid)
    )


async def record(
    ctx: Context,
    op: str,
    inputs: object,
    calendar: Calendar,
    before: Model | None,
    after: Model | None,
    marker: UUID | None = None,
    version: str | None = None,
) -> Receipt:
    subject = marker or calendar.id
    await ctx.db.run(
        """INSERT INTO work.calendar_history(workspace_id,actor,request_id,subject,action,changes)
     VALUES(org.scope(),org.actor(),:rid,:id,:op,CAST(:snapshot AS jsonb))""",
        rid=ctx.request_id,
        id=subject,
        op=op,
        snapshot=json.dumps(
            {
                "before": before.model_dump(mode="json") if before else None,
                "after": after.model_dump(mode="json") if after else None,
            }
        ),
    )
    return await ctx.commit_record(
        op,
        inputs,
        subject=subject,
        calendar_id=calendar.id,
        marker_id=marker,
        space_id=calendar.space_id,
        version=version or calendar.version,
    )


@router.get("/calendars", operation_id="listCalendars")
async def calendars(ctx: Ctx, space_id: Id | None = None) -> Result[list[Calendar]]:
    spaces = await scope(ctx)
    require(not space_id or space_id in spaces, 404, "unavailable")
    rows = await ctx.db.all(
        "SELECT * FROM work.calendars WHERE CAST(:space AS uuid) IS NULL OR space_id=:space ORDER BY lower(label),id",
        space=space_id,
    )
    return ctx.result(
        [
            calendar_view(spaces, r)
            for r in rows
            if not r["archived"] or manage(spaces[r["space_id"]])
        ]
    )


@router.post("/spaces/{space}/calendars", operation_id="createCalendar", status_code=201)
async def create(ctx: Ctx, space: Id, body: NewCalendar) -> Result[Calendar]:
    spaces = await scope(ctx)
    require(space in spaces, 404, "unavailable")
    require(manage(spaces[space]))
    inputs = command(space, body)
    op = "createCalendar"
    if prior := await ctx.previous(op, inputs):
        assert prior.calendar_id
        return ctx.result(await get(ctx, spaces, prior.calendar_id), prior)
    row = await ctx.db.one(
        """INSERT INTO work.calendars(workspace_id,owner_id,space_id,label,color)
       VALUES(org.scope(),org.actor(),:s,:label,:color) RETURNING *""",
        s=space,
        **body.model_dump(),
    )
    saved = calendar_view(spaces, row)
    return ctx.result(saved, await record(ctx, op, inputs, saved, None, saved))


@router.patch("/calendars/{calendar}", operation_id="editCalendar")
async def change(ctx: Ctx, calendar: Id, body: EditCalendar) -> Result[Calendar]:
    spaces = await scope(ctx)
    old = await get(ctx, spaces, calendar)
    require(old.can_edit)
    inputs = command(calendar, body)
    op = "editCalendar"
    if prior := await ctx.previous(op, inputs):
        return ctx.result(old, prior)
    check_version(old.version, body.base_version)
    changed = body.model_dump(exclude={"base_version"}, exclude_unset=True)
    require(changed and None not in changed.values(), 422, "invalid_changes")
    row = await ctx.db.one(
        """UPDATE work.calendars SET label=coalesce(:label,label),color=coalesce(:color,color),
        archived=coalesce(:archived,archived),version=version+1 WHERE id=:id RETURNING *""",
        id=calendar,
        label=body.label,
        color=body.color,
        archived=body.archived,
    )
    saved = calendar_view(spaces, row)
    return ctx.result(saved, await record(ctx, op, inputs, saved, old, saved))


def timezone(zone: str) -> ZoneInfo:
    try:
        return ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError):
        raise Problem(422, "invalid_timezone") from None


def instant(day: date, wall_time: str, tz: ZoneInfo) -> datetime:
    local = datetime.combine(day, time.fromisoformat(wall_time))
    aware = local.replace(tzinfo=tz)
    result = aware.astimezone(UTC)
    require(result.astimezone(tz).replace(tzinfo=None) == local, 422, "nonexistent_time")
    require(aware.utcoffset() == aware.replace(fold=1).utcoffset(), 422, "ambiguous_time")
    return result


MARKERS = """SELECT m.*,coalesce(r.snoozed_until,m.due_at) effective_due,r.dismissed_at IS NOT NULL dismissed,
    c.space_id,c.color,c.label calendar_label FROM work.markers m JOIN work.calendars c
    ON c.workspace_id=m.workspace_id AND c.id=m.calendar_id
    LEFT JOIN work.reminder_states r ON r.workspace_id=m.workspace_id AND r.marker_id=m.id
    AND r.occurrence_id=m.occurrence_id AND r.person_id=org.actor() WHERE NOT c.archived AND NOT m.removed"""


def marker_view(spaces: Spaces, r: RowMapping) -> Marker:
    return Marker(
        id=r["id"],
        calendar_id=r["calendar_id"],
        project_space_id=r["project_space_id"],
        version=str(r["version"]),
        title=r["title"],
        day=r["day"],
        wall_time=r["wall_time"].strftime("%H:%M") if r["wall_time"] is not None else None,
        zone=r["zone"],
        starts_at=r["starts_at"],
        reminder_minutes=r["reminder_minutes"],
        occurrence_id=r["occurrence_id"],
        due_at=r["effective_due"],
        dismissed=r["dismissed"],
        can_edit=manage(spaces[r["space_id"]]),
    )


@router.get("/me/markers", operation_id="listPersonalMarkers")
async def personal_markers(ctx: Ctx, query: Paging) -> Result[list[Marker]]:
    spaces = await scope(ctx)
    own = [k for k, v in spaces.items() if v.kind == "general"]
    rows = await ctx.db.all(
        MARKERS + " AND c.space_id=ANY(CAST(:own AS uuid[])) ORDER BY m.day,m.id", own=own
    )
    return page(ctx, query, [marker_view(spaces, row) for row in rows])


async def read(ctx: Context, spaces: Spaces, marker: UUID) -> Marker:
    return marker_view(spaces, await ctx.db.one(MARKERS + " AND m.id=:id", id=marker))


async def personal_calendar(
    ctx: Context, spaces: Spaces, space: UUID, target: MarkerDestination
) -> Calendar:
    require(space in spaces and spaces[space].kind == "general", 404, "unavailable")
    project = target.project_space_id
    require(
        project is None or (project in spaces and spaces[project].kind == "project"),
        404,
        "unavailable",
    )
    row = await ctx.db.optional(
        """SELECT * FROM work.calendars WHERE NOT archived AND space_id=:space AND lower(label)=lower(:label)""",
        space=space,
        label=target.label,
    )
    if row is None:
        row = await ctx.db.one(
            """INSERT INTO work.calendars(workspace_id,owner_id,space_id,label,color)
               VALUES(org.scope(),org.actor(),:space,:label,'#357568') RETURNING *""",
            space=space,
            label=target.label,
        )
    return calendar_view(spaces, row)


async def save(
    ctx: Context,
    spaces: Spaces,
    calendar: Calendar | None,
    body: MarkerFields,
    old: Marker | None,
    space: UUID | None = None,
) -> Result[Marker]:
    if calendar:
        require(calendar.can_edit)
        require(not calendar.archived, 409, "archived")
    subject = old.id if old else calendar.id if calendar else space
    assert subject
    inputs = command(subject, body)
    op = "editMarker" if old else "createMarker" if calendar else "createPersonalMarker"
    if prior := await ctx.previous(op, inputs):
        assert prior.marker_id
        return ctx.result(await read(ctx, spaces, prior.marker_id), prior)
    project = old.project_space_id if old else None
    if isinstance(body, (EditMarker, PersonalMarker)) and body.destination:
        personal = calendar.space_id if calendar else space
        assert personal
        calendar = await personal_calendar(ctx, spaces, personal, body.destination)
        project = body.destination.project_space_id
    assert calendar
    require(1900 <= body.day.year < 9999, 422, "invalid_day")
    zone = timezone(body.zone)
    start = instant(body.day, body.wall_time, zone) if body.wall_time else None
    due = None
    if body.reminder_minutes is not None:
        due = (start or instant(body.day, "00:00", zone)) - timedelta(minutes=body.reminder_minutes)
    values = {
        "project": project,
        "c": calendar.id,
        "title": body.title,
        "day": body.day,
        "wall": time.fromisoformat(body.wall_time) if body.wall_time else None,
        "zone": body.zone,
        "starts": start,
        "reminder": body.reminder_minutes,
        "due": due,
    }
    if isinstance(body, EditMarker):
        assert old
        check_version(old.version, body.base_version)
        renew = (old.day, old.wall_time, old.zone, old.reminder_minutes) != (
            body.day,
            body.wall_time,
            body.zone,
            body.reminder_minutes,
        )
        row = await ctx.db.one(
            """UPDATE work.markers SET version=version+1,calendar_id=:c,project_space_id=:project,title=:title,day=:day,wall_time=:wall,zone=:zone,
          starts_at=:starts,reminder_minutes=:reminder,due_at=:due,occurrence_id=CASE WHEN :renew THEN gen_random_uuid()
          ELSE occurrence_id END WHERE id=:id RETURNING id""",
            id=old.id,
            renew=renew,
            **values,
        )
    else:
        row = await ctx.db.one(
            """INSERT INTO work.markers(workspace_id,calendar_id,project_space_id,title,day,wall_time,zone,starts_at,reminder_minutes,due_at)
         VALUES(org.scope(),:c,:project,:title,:day,:wall,:zone,:starts,:reminder,:due) RETURNING id""",
            **values,
        )
    saved = await read(ctx, spaces, row["id"])
    return ctx.result(
        saved, await record(ctx, op, inputs, calendar, old, saved, saved.id, saved.version)
    )


@router.post("/calendars/{calendar}/markers", operation_id="createMarker", status_code=201)
async def create_marker(ctx: Ctx, calendar: Id, body: MarkerFields) -> Result[Marker]:
    spaces = await scope(ctx)
    return await save(ctx, spaces, await get(ctx, spaces, calendar), body, None)


@router.post("/spaces/{space}/markers", operation_id="createPersonalMarker", status_code=201)
async def create_personal(ctx: Ctx, space: Id, body: PersonalMarker) -> Result[Marker]:
    spaces = await scope(ctx)
    require(space in spaces and spaces[space].kind == "general", 404, "unavailable")
    return await save(ctx, spaces, None, body, None, space)


@router.patch("/markers/{marker}", operation_id="editMarker")
async def change_marker(ctx: Ctx, marker: Id, body: EditMarker) -> Result[Marker]:
    spaces = await scope(ctx)
    old = await read(ctx, spaces, marker)
    return await save(ctx, spaces, await get(ctx, spaces, old.calendar_id), body, old)


@router.delete("/markers/{marker}", operation_id="removeMarker")
async def remove(
    ctx: Ctx, marker: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Receipt]:
    spaces = await scope(ctx)
    op = "removeMarker"
    inputs = (marker, x_base_version)
    if prior := await ctx.previous(op, inputs):
        assert prior.calendar_id
        require((await get(ctx, spaces, prior.calendar_id)).can_edit)
        return ctx.result(prior, prior)
    old = await read(ctx, spaces, marker)
    calendar = await get(ctx, spaces, old.calendar_id)
    require(calendar.can_edit)
    check_version(old.version, x_base_version)
    await ctx.db.run(
        "UPDATE work.markers SET removed=true,version=version+1,due_at=NULL,reminder_minutes=NULL WHERE id=:id",
        id=marker,
    )
    receipt = await record(ctx, op, inputs, calendar, old, None, marker, str(int(old.version) + 1))
    return ctx.result(receipt, receipt)


@router.put("/markers/{marker}/reminder", operation_id="setReminderState")
async def reminder(ctx: Ctx, marker: Id, body: Reminder) -> Result[Marker]:
    spaces = await scope(ctx)
    old = await read(ctx, spaces, marker)
    calendar = await get(ctx, spaces, old.calendar_id)
    op = "setReminderState"
    inputs = command(marker, body)
    if prior := await ctx.previous(op, inputs):
        return ctx.result(old, prior)
    require(
        old.occurrence_id == body.occurrence_id and old.due_at is not None,
        409,
        "occurrence_changed",
    )
    require((body.action == "snooze") == bool(body.minutes), 422, "invalid_snooze")
    until = None
    if body.minutes:
        require(old.due_at and old.due_at <= now() and not old.dismissed, 409, "reminder_not_due")
        until = now() + timedelta(minutes=body.minutes)
    await ctx.db.run(
        """INSERT INTO work.reminder_states(workspace_id,person_id,marker_id,occurrence_id,snoozed_until,dismissed_at)
        VALUES(org.scope(),org.actor(),:id,:occ,:until,:dismissed)
        ON CONFLICT(workspace_id,person_id,marker_id,occurrence_id) DO UPDATE SET
        snoozed_until=excluded.snoozed_until,dismissed_at=excluded.dismissed_at""",
        id=marker,
        occ=old.occurrence_id,
        until=until,
        dismissed=None if until else now(),
    )
    saved = await read(ctx, spaces, marker)
    receipt = await record(ctx, op, inputs, calendar, old, saved, marker, saved.version)
    return ctx.result(saved, receipt)


class Window(Model):
    reminders_only: bool = Field(default=False, strict=False)
    start: Day
    end: Day
    timezone: Zone = "Asia/Dhaka"
    scope: Literal["mine", "visible"] = "mine"
    space_id: Id | None = None
    calendar_id: Id | None = None


class CalendarEvent(Model):
    parent_id: UUID | None = None
    calendar_label: str | None = None
    id: UUID
    kind: Literal["task", "shift", "absence", "marker", "shoot"]
    document_id: UUID | None = None
    source_id: UUID | None = None
    version: str
    space_id: UUID
    title: str
    start: date
    end: date
    time: str | None = None
    until: str | None = None
    edit_rule: Literal["task", "staff", "marker", "read", "shoot"]
    marker: Marker | None = None
    color: str | None = None


async def work_dates(
    ctx: Context, query: Window, spaces: Spaces, tz: ZoneInfo
) -> list[CalendarEvent]:
    events: list[CalendarEvent] = []
    tasks = await ctx.db.all(
        """SELECT t.id,t.title,t.space_id,t.version,coalesce(t.start_date,t.due_date) begins,
        coalesce(t.due_date,t.start_date) ends FROM work.tasks t
        WHERE t.recycled_at IS NULL AND coalesce(t.start_date,t.due_date)<:finish AND coalesce(t.due_date,t.start_date)>=:start
        AND (CAST(:space AS uuid) IS NULL OR t.space_id=:space)
        AND (:all_tasks OR t.project_id IS NULL OR t.stage_owner_id=org.actor() OR EXISTS(SELECT FROM work.task_assignees a
           WHERE a.workspace_id=t.workspace_id AND a.task_id=t.id AND a.person_id=org.actor() AND a.ended_at IS NULL))""",
        start=query.start,
        finish=query.end,
        space=query.space_id,
        all_tasks=query.scope == "visible",
    )
    for r in tasks:
        if r["space_id"] in spaces:
            events.append(
                CalendarEvent(
                    id=r["id"],
                    kind="task",
                    space_id=r["space_id"],
                    title=r["title"],
                    version=str(r["version"]),
                    start=r["begins"],
                    end=r["ends"],
                    edit_rule="task",
                )
            )
    shifts = await ctx.db.all(
        """SELECT p.*,s.id space_id FROM staff.planned_shifts p
         JOIN space.spaces s ON s.workspace_id=p.workspace_id AND s.team_id=p.team_id
         WHERE NOT draft AND p.person_id=org.actor() AND staff.on_team(p.team_id,p.person_id)
         AND (CAST(:space AS uuid) IS NULL OR s.id=:space) AND p.day BETWEEN :a AND :b""",
        space=query.space_id,
        a=query.start - timedelta(days=2),
        b=query.end + timedelta(days=2),
    )
    for r in shifts:
        if r["space_id"] not in spaces:
            continue
        first = last = r["day"]
        begins = ends = None
        if not r["absence"]:
            midnight = datetime.combine(r["day"], time(), tzinfo=ZoneInfo("Asia/Dhaka"))
            start = (midnight + timedelta(minutes=r["starts"])).astimezone(tz)
            stop = (midnight + timedelta(minutes=r["ends"])).astimezone(tz)
            first, last = start.date(), stop.date()
            begins, ends = start.strftime("%H:%M"), stop.strftime("%H:%M")
        if first < query.end and last >= query.start:
            events.append(
                CalendarEvent(
                    id=r["id"],
                    space_id=r["space_id"],
                    kind="absence" if r["absence"] else "shift",
                    version=str(r["version"]),
                    title="Planned absence" if r["absence"] else "Planned shift",
                    start=first,
                    end=last,
                    time=begins,
                    until=ends,
                    edit_rule="staff",
                )
            )
    return events


@router.get("/calendar", operation_id="getCalendar")
async def project_dates(ctx: Ctx, query: Annotated[Window, Query()]) -> Result[list[CalendarEvent]]:
    require(
        1900 <= query.start.year
        and query.end.year < 9999
        and 0 < (query.end - query.start).days <= 371,
        422,
        "invalid_range",
    )
    tz = timezone(query.timezone)
    spaces = await scope(ctx)
    require(not query.space_id or query.space_id in spaces, 404, "unavailable")
    if query.calendar_id:
        calendar = await get(ctx, spaces, query.calendar_id)
        require(
            not calendar.archived and (not query.space_id or query.space_id == calendar.space_id),
            404,
            "unavailable",
        )
    events = [] if query.reminders_only else await work_dates(ctx, query, spaces, tz)
    if not query.reminders_only and (
        query.scope == "visible" or query.space_id or query.calendar_id
    ):
        shootings = await ctx.db.all(
            """SELECT c.id,c.starts_at,c.minutes,c.source_id,c.document_id,c.version,
            v.kind,v.position,v.label,v.parent_id,d.title,d.space_id,k.label calendar_label,k.color FROM work.shoot_calls c
            JOIN studio.source_versions v USING(workspace_id,document_id,revision_id,source_id)
            JOIN studio.documents d ON d.workspace_id=c.workspace_id AND d.id=c.document_id
            LEFT JOIN work.calendars k ON k.workspace_id=c.workspace_id AND k.id=c.calendar_id AND k.space_id=d.space_id
            WHERE NOT c.cancelled AND c.day BETWEEN :a AND :b AND (CAST(:s AS uuid) IS NULL OR d.space_id=:s)
            AND (c.calendar_id IS NULL OR k.archived=false) AND (CAST(:cid AS uuid) IS NULL OR c.calendar_id=:cid)""",
            cid=query.calendar_id,
            a=query.start - timedelta(days=3),
            b=query.end + timedelta(days=2),
            s=query.space_id,
        )
        for shoot in shootings:
            begin = shoot["starts_at"].astimezone(tz)
            finish = (shoot["starts_at"] + timedelta(minutes=shoot["minutes"])).astimezone(tz)
            last = (
                (shoot["starts_at"] + timedelta(minutes=shoot["minutes"], seconds=-1))
                .astimezone(tz)
                .date()
            )
            if begin.date() < query.end and last >= query.start and shoot["space_id"] in spaces:
                events.append(
                    CalendarEvent(
                        id=shoot["id"],
                        version=str(shoot["version"]),
                        kind="shoot",
                        calendar_label=shoot["calendar_label"],
                        color=shoot["color"],
                        document_id=shoot["document_id"],
                        source_id=shoot["source_id"],
                        parent_id=shoot["parent_id"],
                        space_id=shoot["space_id"],
                        title=f"Shoot · {shoot['title']} · {shoot['kind']} {shoot['position'] + 1} · {shoot['label'][:80]}",
                        edit_rule="shoot" if ctx.user["manage"] else "read",
                        start=begin.date(),
                        end=last,
                        time=begin.strftime("%H:%M"),
                        until=finish.strftime("%H:%M"),
                    )
                )
    rows = await ctx.db.all(
        MARKERS
        + (" AND m.reminder_minutes IS NOT NULL" if query.reminders_only else "")
        + """ AND m.day BETWEEN :a AND :b
        AND (CAST(:s AS uuid) IS NULL OR c.space_id=:s) AND (CAST(:cid AS uuid) IS NULL OR c.id=:cid)""",
        a=query.start - timedelta(days=2),
        b=query.end + timedelta(days=2),
        s=query.space_id,
        cid=query.calendar_id,
    )
    for r in rows:
        marker = marker_view(spaces, r)
        if (
            query.scope == "mine"
            and not query.calendar_id
            and not query.space_id
            and spaces[r["space_id"]].kind != "general"
        ):
            continue
        start = marker.starts_at.astimezone(tz) if marker.starts_at else None
        day = start.date() if start else marker.day
        if query.start <= day < query.end:
            events.append(
                CalendarEvent(
                    id=marker.id,
                    version=marker.version,
                    kind="marker",
                    calendar_label=r["calendar_label"],
                    title=marker.title,
                    space_id=r["space_id"],
                    color=r["color"],
                    edit_rule="marker" if marker.can_edit else "read",
                    start=day,
                    end=day,
                    time=start.strftime("%H:%M") if start else None,
                    marker=marker,
                )
            )
    return ctx.result(
        sorted(events, key=lambda e: (e.start, e.time or "", e.title.casefold(), e.id))
    )
