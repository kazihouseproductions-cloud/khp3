"""Weekly desk projections retain the scope of each authoritative source."""

from collections import defaultdict
from datetime import date, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .calendars import CalendarEvent, Window, Zone, project_dates
from .core import Context, Ctx, Day, Id, Model, Result, business_date, require
from .plans import card
from .policy import Policy, load_policy
from .reviews import Page, page

router = APIRouter(tags=["desks"])


class PersonalQuery(Model):
    week: Day
    month: Day | None = None
    timezone: Zone = "Asia/Dhaka"
    view: Literal["stage", "level"] = "stage"


class DeskItem(Model):
    id: UUID
    kind: Literal["task", "plan", "person"]
    title: str
    project_id: UUID | None = None
    due: date | None = None
    people: list[UUID] = Field(default_factory=list)
    reason: str
    count: int = 1
    overdue: int = 0
    hours: float = 0


class Output(Model):
    label: str
    seconds: float
    hours: float
    tasks: list[UUID]


class MyDesk(Model):
    week: date
    active: int
    overdue: int
    unread: int
    deadlines: list[DeskItem]
    incoming: list[DeskItem]
    schedule: list[CalendarEvent]
    output: list[Output]


class Queue(Page):
    week: Day
    queue: Literal["reviews", "handoffs", "plan", "workload", "week"] = "reviews"
    person_id: Id | None = None
    team_id: Id | None = None


ACTIVE = """SELECT t.id,t.project_id,t.title,t.start_date,t.due_date,t.stage_owner_id,t.estimated_hours,t.contributors,
   ARRAY(SELECT a.person_id FROM work.task_assignees a WHERE a.workspace_id=t.workspace_id
      AND a.task_id=t.id AND a.ended_at IS NULL ORDER BY a.person_id) assignees,
   q.kind,q.recipient,
   EXISTS(SELECT FROM work.extensions x WHERE x.workspace_id=t.workspace_id AND x.task_id=t.id
         AND x.state='pending') extension,
   EXISTS(SELECT FROM work.delivery_rounds r WHERE r.workspace_id=t.workspace_id AND r.task_id=t.id
      AND r.number>t.delivery_floor AND r.state='pending') delivery
   FROM work.tasks t LEFT JOIN work.review_tickets q ON q.workspace_id=t.workspace_id AND q.task_id=t.id
      AND q.state='pending' AND q.target_version=t.version AND (q.delegation_id IS NULL OR EXISTS(
         SELECT FROM work.delegations g WHERE g.workspace_id=q.workspace_id AND g.id=q.delegation_id
           AND (now() AT TIME ZONE 'Asia/Dhaka')::date BETWEEN g.starts AND least(g.ends,g.stop_date-1)))
   WHERE t.recycled_at IS NULL AND t.completed_at IS NULL AND (NOT :production OR t.project_id IS NOT NULL)
   ORDER BY t.due_date NULLS LAST,t.id"""


def week_end(week: date) -> date:
    require(1900 <= week.year <= 9997 and week.weekday() == 0, 422, "invalid_week")
    return week + timedelta(days=7)


def people(row: RowMapping) -> list[UUID]:
    return sorted(
        set(row["assignees"])
        | set(row["contributors"] or [])
        | ({row["stage_owner_id"]} if row["stage_owner_id"] else set())
    )


def task(row: RowMapping, reason: str) -> DeskItem:
    return DeskItem(
        id=row["id"],
        project_id=row["project_id"],
        kind="task",
        title=row["title"],
        due=row["due_date"],
        people=people(row),
        reason=reason,
        hours=float(row["estimated_hours"] or 0),
    )


async def pending_plans(ctx: Context, policy: Policy) -> list[DeskItem]:
    result = []
    for (
        row
    ) in await ctx.db.all("""SELECT * FROM work.plans WHERE state='pending' AND reviewer=org.actor()
          ORDER BY updated_at,id"""):
        current = await card(ctx, policy, row)
        if current and current.can_decide:
            result.append(
                DeskItem(
                    id=current.id,
                    kind="plan",
                    project_id=current.project_id,
                    title=current.name,
                    reason="Plan review",
                    people=[current.author],
                )
            )
    return result


async def output(ctx: Context, policy: Policy, query: PersonalQuery) -> list[Output]:
    month = (query.month or query.week).replace(day=1)
    require(1900 <= month.year <= 9997, 422, "invalid_month")
    rows = await ctx.db.all(
        """SELECT t.id,t.project_id,t.stage,t.level,t.stage_owner_id,t.footage,t.estimated_hours,t.contributors,
        ARRAY(SELECT a.person_id FROM work.task_assignees a WHERE a.workspace_id=t.workspace_id
          AND a.task_id=t.id AND a.ended_at IS NULL) assignees
       FROM work.tasks t JOIN work.delivery_rounds r ON t.workspace_id=r.workspace_id AND t.id=r.task_id
       WHERE t.project_id IS NOT NULL AND t.recycled_at IS NULL AND t.completed_at IS NOT NULL AND t.footage>0
       AND r.state='approved' AND r.number>t.delivery_floor AND (r.submitted_at AT TIME ZONE 'Asia/Dhaka')::date>=:first
       AND (r.submitted_at AT TIME ZONE 'Asia/Dhaka')::date<:last
       AND NOT EXISTS(SELECT FROM work.tasks child WHERE child.workspace_id=t.workspace_id
              AND child.parent_id=t.id AND child.recycled_at IS NULL) ORDER BY t.id""",
        first=month,
        last=(month + timedelta(days=32)).replace(day=1),
    )
    results: dict[str, Output] = {}
    for r in rows:
        eligible = {p for p in people(r) if policy.visible(r["project_id"], p)}
        if r["stage_owner_id"] in eligible:
            eligible = {r["stage_owner_id"]}
        if ctx.person not in eligible:
            continue
        label = r[query.view] or "Unspecified"
        group = results.setdefault(label, Output(label=label, seconds=0, hours=0, tasks=[]))
        group.seconds += float(r["footage"]) / len(eligible)
        group.hours += float(r["estimated_hours"] or 0) / len(eligible)
        group.tasks.append(r["id"])
    return [results[k] for k in sorted(results)]


@router.get("/me/dashboard", operation_id="getMyDesk")
async def personal(ctx: Ctx, query: Annotated[PersonalQuery, Query()]) -> Result[MyDesk]:
    end = week_end(query.week)
    policy = await load_policy(ctx)
    due = []
    incoming = await pending_plans(ctx, policy)
    active = late = 0
    today = business_date()
    for r in await ctx.db.all(ACTIVE, production=False):
        if ctx.person == r["recipient"]:
            incoming.append(task(r, r["kind"]))
        if ctx.person not in people(r):
            continue
        active += 1
        if r["due_date"] and r["due_date"] < today:
            late += 1
        if r["due_date"] and query.week <= r["due_date"] < end:
            due.append(task(r, "Deadline"))
    schedule = await project_dates(ctx, Window(start=query.week, end=end, timezone=query.timezone))
    unread = await ctx.db.one("SELECT count(*) n FROM staff.inbox WHERE read_at IS NULL")
    return ctx.result(
        MyDesk(
            week=query.week,
            active=active,
            overdue=late,
            unread=unread["n"],
            deadlines=due,
            incoming=incoming,
            schedule=schedule.data,
            output=await output(ctx, policy, query),
        )
    )


@router.get("/supervision", operation_id="getSupervision")
async def supervision(ctx: Ctx, query: Annotated[Queue, Query()]) -> Result[list[DeskItem]]:
    require(ctx.user["manage"])
    policy = await load_policy(ctx)
    end = week_end(query.week)
    if query.team_id:
        require(
            ctx.admin or query.team_id in policy.teams.get(ctx.person, set()), 404, "unavailable"
        )
    today = business_date()
    grouped: dict[UUID, list[RowMapping]] = defaultdict(list)
    rows: list[DeskItem] = []

    def match(p: UUID) -> bool:
        return (not query.person_id or query.person_id == p) and (
            not query.team_id or query.team_id in policy.teams.get(p, set())
        )

    if query.queue == "reviews":
        rows.extend(r for r in await pending_plans(ctx, policy) if any(match(p) for p in r.people))
    for row in await ctx.db.all(ACTIVE, production=True):
        assigned = people(row)
        if query.queue == "workload":
            for person in assigned:
                if match(person) and policy.visible(row["project_id"], person):
                    grouped[person].append(row)
            continue
        involved = assigned + (
            [row["recipient"]]
            if row["recipient"] and query.queue in ("handoffs", "reviews")
            else []
        )
        if (query.person_id or query.team_id) and not any(match(p) for p in involved):
            continue
        start = row["start_date"] or row["due_date"]
        stop = row["due_date"] or row["start_date"]
        if query.queue == "reviews":
            reasons = [
                name
                for name, condition in [
                    ("Extension", row["extension"]),
                    ("Delivery", row["delivery"]),
                    ("Review", row["kind"] and row["kind"] != "handoff"),
                ]
                if condition
            ]
            if reasons:
                rows.append(task(row, ", ".join(reasons)))
        elif query.queue == "handoffs" and row["kind"] == "handoff":
            rows.append(task(row, "Handoff"))
        elif query.queue == "plan" and (
            not row["start_date"] or not row["due_date"] or not row["assignees"]
        ):
            rows.append(task(row, "Needs planning"))
        elif query.queue == "week" and start and start < end and stop >= query.week:
            rows.append(task(row, "Scheduled"))
    for person, items in sorted(grouped.items()):
        rows.append(
            DeskItem(
                id=person,
                title=policy.people[person]["display_name"],
                kind="person",
                reason="Active",
                count=len(items),
                overdue=sum(1 for r in items if r["due_date"] and r["due_date"] < today),
                hours=sum(float(r["estimated_hours"] or 0) for r in items),
            )
        )
    return page(ctx, query, rows)
