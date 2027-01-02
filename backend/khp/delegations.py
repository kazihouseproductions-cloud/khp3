"""Project-scoped task review authority, independent of final delivery rights."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Password,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .policy import Policy, load_policy
from .reviews import Page, page
from .security import reauth

router = APIRouter(tags=["review delegations"])
ReviewKind = Literal["brief", "stage", "review", "plan_final"]


class DelegationInput(Model):
    lead_id: Id
    delegate_id: Id
    kinds: list[ReviewKind] = Field(min_length=1, max_length=4)
    starts: Day
    ends: Day
    current_password: Password


class EndDelegation(Model):
    base_version: Version
    stop_date: Day
    current_password: Password


class Delegation(Model):
    task_id: UUID | None
    id: UUID
    project_id: UUID
    lead_id: UUID
    delegate_id: UUID
    kinds: list[ReviewKind]
    starts: date
    ends: date
    stop_date: date | None
    version: str
    effective: bool


class DelegationList(Page):
    day: Day | None = None


def manager(policy: Policy, project: UUID, person: UUID) -> bool:
    return policy.visible(project, person) and bool(policy.people[person]["manage"])


def effective(policy: Policy, row: RowMapping, day: date) -> bool:
    return bool(
        row["starts"] <= day <= row["ends"]
        and (not row["stop_date"] or day < row["stop_date"])
        and manager(policy, row["project_id"], row["lead_id"])
        and policy.visible(row["project_id"], row["delegate_id"])
    )


def view(policy: Policy, row: RowMapping, day: date) -> Delegation:
    return Delegation(
        task_id=row["task_id"],
        id=row["id"],
        project_id=row["project_id"],
        lead_id=row["lead_id"],
        delegate_id=row["delegate_id"],
        kinds=row["kinds"],
        starts=row["starts"],
        ends=row["ends"],
        stop_date=row["stop_date"],
        version=str(row["version"]),
        effective=effective(policy, row, day),
    )


async def reviewer(
    ctx: Context,
    policy: Policy,
    project: UUID,
    recipient: UUID,
    kind: str,
    expected: UUID | None = None,
    *,
    task: UUID | None = None,
) -> UUID | None:
    if not expected and manager(policy, project, recipient):
        return None
    grants = await ctx.db.all(
        """SELECT * FROM work.delegations WHERE project_id=:project AND delegate_id=:recipient
        AND (task_id IS NULL OR task_id=:task) AND :kind=ANY(kinds) ORDER BY starts,id""",
        task=task,
        project=project,
        recipient=recipient,
        kind=kind,
    )
    for row in grants:
        if (not expected or row["id"] == expected) and effective(policy, row, business_date()):
            return UUID(str(row["id"]))
    require(False, 403, "review_unavailable")
    return None


@router.get("/projects/{project}/delegations", operation_id="listDelegations")
async def list_grants(
    ctx: Ctx, project: Id, query: Annotated[DelegationList, Query()]
) -> Result[list[Delegation]]:
    policy = await load_policy(ctx)
    policy.project(ctx, project)
    require(ctx.user["manage"])
    rows = await ctx.db.all(
        "SELECT * FROM work.delegations WHERE project_id=:p ORDER BY starts DESC,id", p=project
    )
    return page(
        ctx,
        query,
        [
            view(policy, row, query.day or business_date())
            for row in rows
            if not query.day or effective(policy, row, query.day)
        ],
    )


async def get(ctx: Context, key: UUID) -> RowMapping:
    return await ctx.db.one("SELECT * FROM work.delegations WHERE id=:id FOR UPDATE", id=key)


@router.post("/projects/{project}/delegations", operation_id="createDelegation")
async def grant(ctx: Ctx, project: Id, body: DelegationInput) -> Result[Delegation]:
    policy = await load_policy(ctx)
    policy.project(ctx, project)
    require(ctx.user["manage"] and body.lead_id == ctx.person)
    inputs = (project, body.model_dump(mode="json", exclude={"current_password"}))
    receipt = await ctx.previous("createDelegation", inputs)
    if receipt and receipt.delegation_id:
        return ctx.result(
            view(policy, await get(ctx, receipt.delegation_id), business_date()), receipt
        )
    require(
        ctx.person != body.delegate_id
        and policy.visible(project, body.delegate_id)
        and business_date() <= body.starts <= body.ends
        and len(set(body.kinds)) == len(body.kinds),
        422,
        "invalid_delegation",
    )
    await reauth(ctx, body.current_password)
    conflict = await ctx.db.optional(
        """SELECT id FROM work.delegations WHERE project_id=:p AND task_id IS NULL AND lead_id=org.actor()
      AND delegate_id=:d AND kinds && CAST(:k AS text[]) AND starts<=:last AND least(ends,stop_date-1)>=:first
      AND (stop_date IS NULL OR starts<stop_date)""",
        p=project,
        d=body.delegate_id,
        k=body.kinds,
        last=body.ends,
        first=body.starts,
    )
    require(not conflict, 409, "overlapping_delegation")
    row = await ctx.db.one(
        """INSERT INTO work.delegations(workspace_id,project_id,lead_id,delegate_id,kinds,starts,ends)
       VALUES(org.scope(),:p,org.actor(),:d,:k,:first,:last) RETURNING *""",
        p=project,
        d=body.delegate_id,
        k=body.kinds,
        first=body.starts,
        last=body.ends,
    )
    receipt = await ctx.commit_record(
        "createDelegation",
        inputs,
        subject=row["id"],
        project_id=project,
        delegation_id=row["id"],
        version="1",
        policy=True,
        event="policy.changed",
    )
    return ctx.result(view(policy, row, business_date()), receipt)


@router.post("/delegations/{delegation}/end", operation_id="endDelegation")
async def end(ctx: Ctx, delegation: Id, body: EndDelegation) -> Result[Delegation]:
    policy = await load_policy(ctx)
    row = await get(ctx, delegation)
    require(ctx.user["manage"] and (ctx.admin or ctx.person == row["lead_id"]))
    inputs = (delegation, body.model_dump(mode="json", exclude={"current_password"}))
    receipt = await ctx.previous("endDelegation", inputs)
    if receipt:
        return ctx.result(view(policy, row, business_date()), receipt)
    check_version(row["version"], body.base_version)
    require(
        business_date() <= body.stop_date <= row["ends"]
        and (not row["stop_date"] or body.stop_date < row["stop_date"]),
        409,
        "invalid_stop_date",
    )
    await reauth(ctx, body.current_password)
    row = await ctx.db.one(
        """UPDATE work.delegations SET stop_date=:stop,ended_at=now(),ended_by=org.actor(),
        version=version+1 WHERE id=:id RETURNING *""",
        stop=body.stop_date,
        id=delegation,
    )
    if body.stop_date == business_date():
        await ctx.db.run(
            """UPDATE work.review_tickets SET state='revoked',decided_at=now(),version=version+1
          WHERE delegation_id=:id AND state='pending'""",
            id=delegation,
        )
    receipt = await ctx.commit_record(
        "endDelegation",
        inputs,
        subject=delegation,
        project_id=row["project_id"],
        delegation_id=delegation,
        version=str(row["version"]),
        policy=True,
        event="policy.changed",
    )
    return ctx.result(view(policy, row, business_date()), receipt)
