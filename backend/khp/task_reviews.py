"""Task review tickets never authorize a delivery, a phase transition or an assignment."""

from typing import Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter
from pydantic import Field, model_validator

from .core import Context, Ctx, Id, Model, Name, Result, Version, check_version, require
from .delegations import ReviewKind, manager, reviewer
from .plans import Plan, PlanDecision, decide_plan
from .policy import Policy, load_policy
from .schedule import Reason
from .tasks import Task, command, find, recorded, update

router = APIRouter(tags=["task reviews"])


class Handoff(Model):
    base_version: Version
    recipient: Id
    stage: Name
    note: Reason


class ReviewRequest(Model):
    base_version: Version
    recipient: Id
    kind: ReviewKind
    request_type: Literal["change", "teammate"] | None = None
    teammate_id: Id | None = None
    brief: str | None = Field(default=None, max_length=8000)
    stage: Name | None = None
    note: Reason

    @model_validator(mode="after")
    def fields(self) -> "ReviewRequest":
        if (self.request_type is not None and self.kind != "review") or (
            (self.request_type == "teammate") != (self.teammate_id is not None)
        ):
            raise ValueError("Specify one participant for a teammate proposal")
        if (self.kind == "brief") != (self.brief is not None) or (self.kind == "stage") != (
            self.stage is not None
        ):
            raise ValueError("Provide only the proposed field for this review type")
        return self


class TicketDecision(Model):
    base_version: Version
    ticket_version: Version
    response: Reason | None = None


class HandoffDecision(TicketDecision):
    decision: Literal["accept", "decline"]


class ReviewDecision(TicketDecision):
    decision: Literal["approve", "return"]


async def alert(ctx: Context, task: UUID, person: UUID) -> None:
    key = uuid4()
    await ctx.db.run(
        """INSERT INTO work.alerts(workspace_id,id,task_id,person_id,author)
        VALUES(org.scope(),:id,:t,:p,org.actor())""",
        id=key,
        t=task,
        p=person,
    )
    await ctx.event("work.alert", key)


def eligible(policy: Policy, task: Task, person: UUID, kind: str) -> bool:
    project = task.project_id
    return bool(
        project
        and policy.visible(project, person)
        and (
            manager(policy, project, person)
            or person in (task.owner_id, task.stage_owner_id)
            or (kind != "handoff" and person in (*task.helper_ids, *task.contributors))
        )
    )


def check_open(task: Task) -> None:
    require(
        task.project_id and not task.completed_at and task.delivery not in ("pending", "approved"),
        409,
        "review_changed",
    )


async def queue_ticket(
    ctx: Context, current: Task, body: Handoff | ReviewRequest, delegation: UUID | None = None
) -> dict[str, Any]:
    """The task has already been bumped under the writer lock."""
    project, task = current.project_id, current.id
    kind = "handoff" if isinstance(body, Handoff) else body.kind
    before = current.brief if kind == "brief" else current.stage
    proposed = body.brief if isinstance(body, ReviewRequest) and kind == "brief" else body.stage
    request_type = body.request_type if isinstance(body, ReviewRequest) else None
    teammate = body.teammate_id if isinstance(body, ReviewRequest) else None
    ticket = await ctx.db.one(
        """INSERT INTO work.review_tickets(workspace_id,project_id,task_id,
       sender,recipient,kind,delegation_id,proposed,prior_value,prior_owner,prior_stage_owner,note,target_version,request_type,teammate_id)
       VALUES(org.scope(),:p,:t,org.actor(),:recipient,:kind,:delegation,:proposed,:prior,:owner,:artist,:note,:target,:request_type,:teammate)
       RETURNING id""",
        p=project,
        t=task,
        recipient=body.recipient,
        kind=kind,
        delegation=delegation,
        proposed=proposed,
        prior=before,
        owner=current.owner_id,
        artist=current.stage_owner_id,
        note=body.note,
        target=int(current.version),
        request_type=request_type,
        teammate=teammate,
    )
    await alert(ctx, task, body.recipient)
    return {
        "ticket_id": ticket["id"],
        "kind": kind,
        "recipient": body.recipient,
        "proposed": proposed,
        "note": body.note,
        "request_type": request_type,
        "teammate_id": teammate,
    }


def check_teammate(policy: Policy, task: Task, member: UUID | None) -> None:
    require(
        task.project_id
        and member
        and policy.visible(task.project_id, member)
        and member not in [task.owner_id, *task.contributors, *task.helper_ids]
        and len(task.contributors) < 50,
        422,
        "ineligible_contributor",
    )


async def submit(ctx: Context, task: UUID, body: Handoff | ReviewRequest) -> Result[Task]:
    policy = await load_policy(ctx)
    current = await find(ctx, task, True)
    operation = "createHandoff" if isinstance(body, Handoff) else "requestReview"
    kind = "handoff" if isinstance(body, Handoff) else body.kind
    inputs = command(task, body)
    receipt = await ctx.previous(operation, inputs)
    if receipt:
        return ctx.result(current, receipt)
    check_version(current.version, body.base_version)
    check_open(current)
    project = current.project_id
    assert project is not None
    require(eligible(policy, current, ctx.person, kind))
    require(
        body.recipient != ctx.person and policy.visible(project, body.recipient),
        422,
        "ineligible_recipient",
    )
    require(
        not current.ticket or current.can_manage or current.ticket.sender == ctx.person,
        409,
        "pending_review",
    )
    delegation = None
    if isinstance(body, ReviewRequest):
        delegation = await reviewer(ctx, policy, project, body.recipient, kind, task=task)
        if body.request_type == "teammate":
            require(manager(policy, project, body.recipient))
            check_teammate(policy, current, body.teammate_id)
    before = current.brief if kind == "brief" else current.stage
    # Bump before inserting. An intervening task edit retires the old proposal.
    changed = await update(ctx, task, {})
    accepted = await queue_ticket(ctx, changed, body, delegation)
    return await recorded(
        ctx,
        await find(ctx, task),
        operation,
        inputs,
        current.version,
        {"previous_value": before},
        accepted,
    )


async def decide(ctx: Context, key: UUID, body: HandoffDecision | ReviewDecision) -> Result[Task]:
    policy = await load_policy(ctx)
    handoff = isinstance(body, HandoffDecision)
    op = "decideHandoff" if handoff else "decideReview"
    row = await ctx.db.one("SELECT * FROM work.review_tickets WHERE id=:k FOR UPDATE", k=key)
    kind = row["kind"]
    require((kind == "handoff") == handoff, 404, "unavailable")
    require(ctx.person == row["recipient"] and ctx.person != row["sender"])
    task = await find(ctx, row["task_id"], True)
    inputs = command(key, body)
    receipt = await ctx.previous(op, inputs)
    if receipt:
        return ctx.result(task, receipt)
    check_version(row["version"], body.ticket_version)
    check_version(task.version, body.base_version)
    check_open(task)
    project = task.project_id
    assert project is not None
    require(
        row["state"] == "pending"
        and row["target_version"] == int(task.version)
        and task.ticket
        and task.ticket.id == key
        and row["prior_owner"] == task.owner_id
        and row["prior_stage_owner"] == task.stage_owner_id
        and row["prior_value"] == (task.brief if kind == "brief" else task.stage),
        409,
        "review_changed",
    )
    require(eligible(policy, task, row["sender"], kind))
    if not handoff:
        grant = await reviewer(
            ctx, policy, project, ctx.person, kind, row["delegation_id"], task=task.id
        )
        require(grant == row["delegation_id"], 409, "review_changed")
    approved = body.decision in ("accept", "approve")
    require(approved or body.response, 422, "response_required")
    state = "approved" if approved else "returned"
    changes: dict[str, Any] = {}
    if row["request_type"] == "teammate":
        require(manager(policy, project, ctx.person))
        if approved:
            check_teammate(policy, task, row["teammate_id"])
            changes["contributors"] = [*task.contributors, row["teammate_id"]]
    if approved and kind in ("brief", "stage", "handoff"):
        changes["brief" if kind == "brief" else "stage"] = row["proposed"]
        if kind != "brief" and task.stage != row["proposed"]:
            from .task_planning import next_stage

            changes["stage_number"] = await next_stage(ctx, task)
        if handoff:
            changes["stage_owner_id"] = ctx.person
    await ctx.db.run(
        """UPDATE work.review_tickets SET state=:state,decided_at=now(),
        response=:response,version=version+1 WHERE id=:id""",
        state=state,
        response=body.response,
        id=key,
    )
    changed = await update(ctx, task.id, changes)
    await alert(ctx, task.id, row["sender"])
    return await recorded(
        ctx,
        changed,
        op,
        inputs,
        task.version,
        task.model_dump(mode="json", include=set(changes)),
        {
            **changes,
            "ticket_id": key,
            "kind": kind,
            "decision": body.decision,
            "response": body.response,
        },
    )


@router.post("/tasks/{task}/handoffs", operation_id="createHandoff")
async def send_handoff(ctx: Ctx, task: Id, body: Handoff) -> Result[Task]:
    return await submit(ctx, task, body)


@router.post("/handoffs/{handoff}/decision", operation_id="decideHandoff")
async def decide_handoff(ctx: Ctx, handoff: Id, body: HandoffDecision) -> Result[Task]:
    return await decide(ctx, handoff, body)


@router.post("/tasks/{task}/reviews", operation_id="requestReview")
async def request(ctx: Ctx, task: Id, body: ReviewRequest) -> Result[Task]:
    return await submit(ctx, task, body)


@router.post("/reviews/{review}/decision", operation_id="decideReview")
async def resolve(
    ctx: Ctx, review: Id, body: ReviewDecision | PlanDecision
) -> Result[Task] | Result[Plan]:
    if isinstance(body, PlanDecision):
        return await decide_plan(ctx, review, body)
    return await decide(ctx, review, body)
