"""Original task production dialog. All fields, output, grant and ticket share one commit."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, model_validator

from . import ledger
from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Password,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .cost_policy import level
from .policy import Policy, load_policy
from .relationships import ExpectedTask, Links, validate_graph
from .security import reauth
from .task_reviews import Handoff, check_open, eligible, queue_ticket
from .tasks import Task, find, recorded, update

router = APIRouter(tags=["tasks"])


class Parent(Model):
    id: Id | None
    expected: list[ExpectedTask] = Field(max_length=502)


class PlanEstimate(Model):
    ledger_version: Version
    amount: ledger.Price | None


class ApprovalGrant(Model):
    grant_id: Id | None
    recipient: Id | None
    ends: Day | None
    current_password: Password


class ProductionPlan(Model):
    base_version: Version
    type: str | None = Field(default=None, max_length=80)
    level: str | None = Field(default=None, max_length=80)
    stage: Name | None = None
    stage_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    estimated_hours: float | None = Field(default=None, ge=0, le=100000)
    footage: float | None = Field(default=None, ge=0, le=10000000)
    progress_override: int | None = Field(default=None, ge=0, le=100)
    contributors: list[Id] | None = Field(default=None, max_length=50)
    parent: Parent | None = None
    credit: bool = False
    estimate: PlanEstimate | None = None
    delegation: ApprovalGrant | None = None
    handoff: Handoff | None = None

    @model_validator(mode="after")
    def validate_plan(self) -> "ProductionPlan":
        fields = self.model_fields_set - {"base_version"}
        if (
            not fields
            or any(
                not getattr(self, key)
                for key in fields & {"parent", "credit", "estimate", "delegation", "handoff"}
            )
            or "contributors" in fields
            and self.contributors is None
        ):
            raise ValueError("Expected a plan change")
        if self.handoff and ("stage" in fields or self.handoff.base_version != self.base_version):
            raise ValueError("Only the recipient can accept the proposed stage")
        return self


async def stamp(ctx: Context, task: Task, *, closing: bool) -> None:
    people = (
        [task.stage_owner_id]
        if task.stage_owner_id
        else list(
            dict.fromkeys(p for p in [task.owner_id, *task.helper_ids, *task.contributors] if p)
        )
    )
    policy = await load_policy(ctx)
    project = task.project_id
    assert project
    participants = [p for p in people if p and policy.visible(project, p)]
    require(closing or participants, 422, "no_contributors")
    output = await ctx.db.optional(
        """INSERT INTO work.stage_outputs(workspace_id,project_id,task_id,stage_number,closing,stage,
             level,people,hours,footage,actor)
        VALUES(org.scope(),:project,:task,:number,:closing,:stage,:level,:people,:hours,:footage,org.actor())
        ON CONFLICT(workspace_id,task_id,stage_number) DO NOTHING RETURNING stage_number""",
        project=project,
        task=task.id,
        number=task.stage_number,
        closing=closing,
        stage=task.stage,
        level=task.level,
        people=participants,
        hours=task.estimated_hours,
        footage=task.footage,
    )
    require(closing or output is not None, 409, "output_recorded")


async def next_stage(ctx: Context, task: Task) -> int:
    if task.stage:
        await stamp(ctx, task, closing=True)
    return task.stage_number + 1


async def price(ctx: Context, current: Task, project: UUID, value: PlanEstimate) -> None:
    require(await level(ctx, project) == "manage")
    revision = await ledger.lock(ctx, project, value.ledger_version)
    estimate = ledger.Estimate(
        base_version=value.ledger_version,
        task_version=current.version,
        quantity="1",
        unit="item",
        unit_price=value.amount or "0",
        reason="Production plan" if value.amount is not None else "Use subtask totals",
    )
    key = await ledger.append_estimate(
        ctx, project, current.id, estimate, revision, cleared=value.amount is None
    )
    await ledger.ledger_event(ctx, project, revision, "setEstimate", key)
    await ctx.audit("setEstimate", key)
    await ctx.event("ledger.changed", key)


async def delegate(ctx: Context, policy: Policy, current: Task, grant: ApprovalGrant) -> None:
    project = current.project_id
    assert project
    require(current.can_manage)
    today = business_date()
    prior = await ctx.db.optional(
        """SELECT * FROM work.delegations WHERE task_id=:t
             AND ended_at IS NULL FOR UPDATE""",
        t=current.id,
    )
    active = prior if prior and prior["ends"] >= today else None
    require((active["id"] if active else None) == grant.grant_id, 409, "delegation_changed")
    if active:
        require(ctx.admin or ctx.person == active["lead_id"])
    if grant.recipient:
        require(
            grant.recipient not in (current.owner_id, ctx.person)
            and policy.visible(project, grant.recipient)
            and grant.ends
            and grant.ends >= today,
            422,
            "invalid_delegation",
        )
    else:
        require(active is not None and grant.ends is None, 422, "invalid_delegation")
    await reauth(ctx, grant.current_password)
    if prior:
        await ctx.db.run(
            """UPDATE work.delegations SET stop_date=:today,ended_at=now(),
             ended_by=org.actor(),version=version+1 WHERE id=:id""",
            today=today,
            id=prior["id"],
        )
        await ctx.audit("endDelegation", prior["id"])
    if grant.recipient:
        row = await ctx.db.one(
            """INSERT INTO work.delegations(workspace_id,project_id,task_id,lead_id,
           delegate_id,kinds,starts,ends)
           VALUES(org.scope(),:p,:t,org.actor(),:recipient,ARRAY['plan_final'],:today,:ends) RETURNING id""",
            p=project,
            t=current.id,
            recipient=grant.recipient,
            today=today,
            ends=grant.ends,
        )
        await ctx.audit("createDelegation", row["id"])
    await ctx.event("policy.changed", current.id, policy=True)


@router.put("/tasks/{task}/production-plan", operation_id="saveTaskPlan")
async def save(ctx: Ctx, task: Id, body: ProductionPlan) -> Result[Task]:
    policy = await load_policy(ctx)
    current = await find(ctx, task, True)
    inputs = (
        task,
        body.model_dump(
            mode="json", exclude_unset=True, exclude={"delegation": {"current_password"}}
        ),
    )
    if prior := await ctx.previous("saveTaskPlan", inputs):
        return ctx.result(current, prior)
    check_version(current.version, body.base_version)
    check_open(current)
    project = current.project_id
    assert project
    require(eligible(policy, current, ctx.person, "handoff"))
    require(
        not current.ticket or current.can_manage or current.ticket.sender == ctx.person,
        409,
        "pending_review",
    )
    fields: dict[str, Any] = body.model_dump(
        exclude_unset=True,
        exclude={"base_version", "parent", "credit", "estimate", "delegation", "handoff"},
    )
    if body.contributors is not None:
        require(
            len(set(body.contributors)) == len(body.contributors)
            and all(
                p not in (current.owner_id, *current.helper_ids) and policy.visible(project, p)
                for p in body.contributors
            ),
            422,
            "ineligible_contributor",
        )
    if body.parent:
        require(current.can_edit)
        await validate_graph(
            ctx,
            current,
            Links(
                base_version=body.base_version,
                parent_id=body.parent.id,
                expected=body.parent.expected,
                predecessor_ids=current.predecessor_ids,
            ),
        )
        fields["parent_id"] = body.parent.id
    if body.handoff:
        require(
            body.handoff.recipient != ctx.person
            and policy.visible(project, body.handoff.recipient),
            422,
            "ineligible_recipient",
        )
    if body.delegation:
        await delegate(ctx, policy, current, body.delegation)
    if "stage" in fields and current.stage != body.stage:
        fields["stage_number"] = await next_stage(ctx, current)
    if body.estimate:
        await price(ctx, current, project, body.estimate)
    changed = await update(ctx, task, fields)
    audit_fields = set(fields)
    if body.delegation:
        audit_fields.update({"plan_delegate", "plan_delegate_end", "plan_grant"})
    accepted = changed.model_dump(mode="json", include=audit_fields)
    if body.credit:
        await stamp(ctx, changed, closing=False)
        accepted["output_number"] = changed.stage_number
    if body.handoff:
        accepted.update(await queue_ticket(ctx, changed, body.handoff))
    if body.credit or body.handoff:
        changed = await find(ctx, task)
    return await recorded(
        ctx,
        changed,
        "saveTaskPlan",
        inputs,
        current.version,
        current.model_dump(mode="json", include=audit_fields),
        accepted,
    )
