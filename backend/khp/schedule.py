"""Dated production decisions. The current task is the calendar's committed range."""

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import StringConstraints
from sqlalchemy import RowMapping

from .core import Ctx, Day, Id, Model, Result, Version, business_date, check_version, require
from .policy import load_policy
from .reviews import Page, page
from .tasks import SELECT, Task, command, find, recorded, task_view, update

router = APIRouter(tags=["schedule"])
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]


class Range(Model):
    base_version: Version
    start_date: Day | None
    due_date: Day | None


class Proposed(Range):
    proposed_start: Day | None = None
    proposed_due: Day
    reason: Reason | None = None


class RequestExtension(Proposed):
    reason: Reason
    due_date: Day


class ExpectedExtension(Model):
    base_version: Version
    request_version: Version


class Decision(ExpectedExtension, Range):
    decision: Literal["approve", "decline"]
    response: Reason | None = None


class Queue(Page):
    view: Literal["personal", "supervision"] = "personal"
    project_id: Id | None = None
    person_id: Id | None = None
    type: Literal["extension", "delivery", "handoff", "review"] | None = None
    state: Literal["pending"] = "pending"


def original(task: Task) -> dict[str, Any]:
    return {"start_date": task.start_date, "due_date": task.due_date}


def validate_range(task: Task, body: Range) -> None:
    check_version(task.version, body.base_version)
    require(
        task.start_date == body.start_date
        and task.due_date == body.due_date
        and not task.completed_at
        and task.delivery != "approved",
        409,
        "range_changed",
    )


def proposed(task: Task, body: Proposed) -> dict[str, Any]:
    validate_range(task, body)
    start = body.proposed_start if "proposed_start" in body.model_fields_set else task.start_date
    require(not start or start <= body.proposed_due, 422, "invalid_dates")
    require(not task.extension, 409, "extension_pending")
    if task.due_date and body.proposed_due > task.due_date:
        require(body.reason and body.proposed_due >= business_date(), 422, "invalid_extension")
    return {"start_date": start, "due_date": body.proposed_due}


@router.post("/tasks/{task}/schedule", operation_id="rescheduleTask")
async def schedule(ctx: Ctx, task: Id, body: Proposed) -> Result[Task]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.can_manage or not current.project_id and current.owner_id == ctx.person)
    inputs = command(task, body)
    prior = await ctx.previous("rescheduleTask", inputs)
    if prior:
        return ctx.result(current, prior)
    dates = proposed(current, body)
    require(dates != original(current), 422, "unchanged")
    return await recorded(
        ctx,
        await update(ctx, task, dates),
        "rescheduleTask",
        inputs,
        current.version,
        original(current),
        {**dates, "reason": body.reason},
    )


@router.post("/tasks/{task}/extensions", operation_id="requestExtension", status_code=201)
async def request_extension(ctx: Ctx, task: Id, body: RequestExtension) -> Result[Task]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.project_id and current.owner_id == ctx.person)
    inputs = command(task, body)
    prior = await ctx.previous("requestExtension", inputs)
    if prior:
        return ctx.result(current, prior)
    dates = proposed(current, body)
    require(body.proposed_due > body.due_date, 422, "invalid_extension")
    row = await ctx.db.one(
        """INSERT INTO work.extensions(workspace_id,task_id,requester,owner_id,
        start_date,due_date,proposed_start,proposed_due,reason)
        VALUES(org.scope(),:task,org.actor(),org.actor(),:start,:due,:new_start,:new_due,:reason) RETURNING id""",
        task=task,
        start=current.start_date,
        due=current.due_date,
        new_start=dates["start_date"],
        new_due=dates["due_date"],
        reason=body.reason,
    )
    return await recorded(
        ctx,
        await update(ctx, task, {}),
        "requestExtension",
        inputs,
        current.version,
        original(current),
        {
            **original(current),
            "extension_id": row["id"],
            "proposed_start": dates["start_date"],
            "proposed_due": body.proposed_due,
            "reason": body.reason,
        },
    )


def check_request(current: Task, row: RowMapping, body: ExpectedExtension) -> None:
    check_version(current.version, body.base_version)
    check_version(row["version"], body.request_version)
    require(
        current.extension
        and current.extension.id == row["id"]
        and current.owner_id == row["owner_id"]
        and current.due_date == row["due_date"]
        and current.start_date == row["start_date"]
        and not current.completed_at
        and current.delivery != "approved",
        409,
        "extension_changed",
    )


async def resolve(
    ctx: Ctx, extension: UUID, body: ExpectedExtension, operation: str
) -> Result[Task]:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM work.extensions WHERE id=:e FOR UPDATE", e=extension)
    current = await find(ctx, row["task_id"], True)
    acting = ctx.person == row["requester"]
    require((current.can_manage and not acting) if isinstance(body, Decision) else acting)
    inputs = command(extension, body)
    prior = await ctx.previous(operation, inputs)
    if prior:
        return ctx.result(current, prior)
    check_request(current, row, body)
    dates: dict[str, Any] = {}
    response = None
    state = "withdrawn"
    if isinstance(body, Decision):
        validate_range(current, body)
        response = body.response
        if body.decision == "approve":
            require(row["proposed_due"] >= business_date(), 409, "proposal_expired")
            dates = {"start_date": row["proposed_start"], "due_date": row["proposed_due"]}
            state = "approved"
        else:
            require(response, 422, "response_required")
            state = "declined"
    await ctx.db.run(
        """UPDATE work.extensions SET state=:state,response=:response,decided_by=org.actor(),
        decided_at=now(),version=version+1 WHERE id=:e""",
        e=extension,
        response=response,
        state=state,
    )
    changed = await update(ctx, current.id, dates)
    return await recorded(
        ctx,
        changed,
        operation,
        inputs,
        current.version,
        {**original(current), "extension": "pending"},
        {**original(changed), "extension": state, "extension_id": extension, "response": response},
    )


@router.post("/extensions/{extension}/decision", operation_id="decideExtension")
async def decide(ctx: Ctx, extension: Id, body: Decision) -> Result[Task]:
    return await resolve(ctx, extension, body, "decideExtension")


@router.post("/extensions/{extension}/withdraw", operation_id="withdrawExtension")
async def withdraw(ctx: Ctx, extension: Id, body: ExpectedExtension) -> Result[Task]:
    return await resolve(ctx, extension, body, "withdrawExtension")


@router.get("/reviews", operation_id="getReviewQueue")
async def reviews(ctx: Ctx, query: Annotated[Queue, Query()]) -> Result[list[Task]]:
    policy = await load_policy(ctx)
    if query.project_id:
        policy.project(ctx, query.project_id)
    if query.view == "supervision":
        require(ctx.user["manage"])
    else:
        require(query.person_id in (None, ctx.person))
    rows = await ctx.db.all(
        SELECT
        + """ AND t.project_id IS NOT NULL AND t.completed_at IS NULL AND
        (d.state='pending' OR EXISTS(SELECT FROM work.extensions e WHERE e.workspace_id=t.workspace_id AND e.task_id=t.id AND e.state='pending')
        OR EXISTS(SELECT FROM work.review_tickets q WHERE q.workspace_id=t.workspace_id AND q.task_id=t.id AND q.state='pending'))
        ORDER BY t.due_date,t.id"""
    )
    result = []
    for row in rows:
        node = task_view(ctx, dict(row))
        ticket = node.ticket
        incoming = bool(ticket and ticket.recipient == ctx.person)
        if query.view == "personal" and node.owner_id != ctx.person and not incoming:
            continue
        if (query.project_id and node.project_id != query.project_id) or (
            query.person_id
            and node.owner_id != query.person_id
            and not (ticket and ticket.recipient == query.person_id)
        ):
            continue
        extension = node.extension and (
            query.view == "personal" or node.extension.requester != ctx.person
        )
        delivery = node.delivery == "pending"
        ordinary = query.view == "supervision" or node.owner_id == ctx.person
        category = "handoff" if ticket and ticket.kind == "handoff" else "review"
        if (
            ordinary
            and (
                (extension and query.type in (None, "extension"))
                or (delivery and query.type in (None, "delivery"))
            )
        ) or (ticket and (ordinary or incoming) and query.type in (None, category)):
            result.append(node)
    result.sort(key=lambda task: not task.extension)
    return page(ctx, query, result)
