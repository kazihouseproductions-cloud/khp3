"""Participant submissions and independent claim and budget decisions."""

from datetime import date, datetime
from decimal import Decimal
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
    Name,
    Receipt,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .cost_policy import level, scope
from .ledger import Amount, Price, Quantity, Reason, References, command, lock, record, settle
from .policy import load_policy
from .reviews import Page, Proposal, page

router = APIRouter(tags=["expenses"])
Decision = Literal["accepted", "declined"]
State = Literal["pending", "accepted", "declined"]


class ClaimInput(Model):
    kind: Literal["item", "service"]
    item: Name
    day: Day
    quantity: Quantity
    unit_price: Price
    receipt_versions: list[Id] = Field(default_factory=list, max_length=10)


class Evidence(Model):
    file_id: UUID
    version_id: UUID
    name: str
    length: int


class Claim(Model):
    id: UUID
    project_id: UUID
    claimant: UUID
    kind: Literal["item", "service"]
    item: str
    day: date
    quantity: str
    unit_price: str
    amount: str
    version: Version
    state: State
    reason: str | None
    reviewer: UUID | None
    decided_at: datetime | None
    reversed: bool


class ClaimDetails(Claim):
    receipts: list[Evidence]
    ledger_version: str | None
    can_decide: bool


class ClaimQuery(Page):
    project_id: Id | None = None


class Decide(Proposal):
    ledger_version: Version
    decision: Decision
    reason: Reason


CLAIMS = """SELECT c.id,c.project_id,c.claimant,c.kind,c.item,c.day,c.quantity::text,c.unit_price::text,c.amount::text,
          c.version::text,c.state,d.reason,d.reviewer,d.decided_at,c.reversed
       FROM finance.claims c LEFT JOIN finance.claim_decisions d ON d.workspace_id=c.workspace_id AND d.claim_id=c.id """


@router.get("/me/expense-claims", operation_id="listOwnClaims")
async def own(ctx: Ctx, query: Annotated[ClaimQuery, Query()]) -> Result[list[Claim]]:
    policy = await load_policy(ctx)
    if query.project_id:
        policy.project(ctx, query.project_id)
    rows = await ctx.db.all(
        CLAIMS
        + """WHERE c.claimant=org.actor() AND (CAST(:p AS uuid) IS NULL OR c.project_id=:p)
        ORDER BY c.created_at DESC,c.id""",
        p=query.project_id,
    )
    return page(ctx, query, [Claim(**dict(r)) for r in rows])


@router.post("/projects/{project}/claims", operation_id="submitClaim", status_code=201)
async def submit(ctx: Ctx, project: Id, body: ClaimInput) -> Result[Receipt]:
    await scope(ctx, project)
    inputs = command(project, body)
    if old := await ctx.previous("submitClaim", inputs):
        return ctx.result(old, old)
    n = await lock(ctx, project)
    require(body.day <= business_date(), 422, "future_expense")
    require(len(set(body.receipt_versions)) == len(body.receipt_versions), 422, "duplicate_receipt")
    row = await ctx.db.one(
        """INSERT INTO finance.claims(workspace_id,project_id,claimant,kind,item,day,quantity,unit_price,amount,revision)
         VALUES(org.scope(),:p,org.actor(),:kind,:item,:day,:q,:price,:amount,:n) RETURNING id""",
        p=project,
        kind=body.kind,
        item=body.item,
        day=body.day,
        q=Decimal(body.quantity),
        price=Decimal(body.unit_price),
        amount=settle(body.quantity, body.unit_price),
        n=n,
    )
    for version in body.receipt_versions:
        await ctx.db.one(
            """UPDATE finance.receipt_objects SET claim_id=:claim
           WHERE version_id=:version AND owner_id=org.actor() AND project_id=:p AND claim_id IS NULL
           RETURNING version_id""",
            claim=row["id"],
            version=version,
            p=project,
        )
    return await record(
        ctx, project, n, "submitClaim", inputs, row["id"], own=True, claim_id=row["id"]
    )


@router.get("/claims/{claim}", operation_id="getClaim")
async def details(ctx: Ctx, claim: Id) -> Result[ClaimDetails]:
    await load_policy(ctx)
    row = await ctx.db.one(CLAIMS + "WHERE c.id=:claim", claim=claim)
    can_review = await level(ctx, row["project_id"]) in {"review", "manage"}
    ledger = await ctx.db.one(
        "SELECT version FROM finance.project_ledgers WHERE project_id=:p", p=row["project_id"]
    )
    receipts = await ctx.db.all(
        """SELECT upload_id AS file_id,version_id,name,byte_count AS length FROM finance.receipt_objects
        WHERE claim_id=:claim ORDER BY version_id""",
        claim=claim,
    )
    return ctx.result(
        ClaimDetails(
            **dict(row),
            receipts=[Evidence(**dict(r)) for r in receipts],
            ledger_version=str(ledger["version"]) if can_review else None,
            can_decide=can_review and row["claimant"] != ctx.person and row["state"] == "pending",
        )
    )


async def authorize_decision(ctx: Context, row: RowMapping, person: UUID, body: Decide) -> int:
    require(person != ctx.person)
    check_version(row["version"], body.base_version)
    require(row["state"] == "pending", 409, "decision_recorded")
    return await lock(ctx, row["project_id"], body.ledger_version)


@router.post("/claims/{claim}/decision", operation_id="decideClaim")
async def decision(ctx: Ctx, claim: Id, body: Decide) -> Result[Receipt]:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM finance.claims WHERE id=:id", id=claim)
    project = row["project_id"]
    await scope(ctx, project, "review")
    inputs = command(project, body, claim)
    if old := await ctx.previous("decideClaim", inputs):
        return ctx.result(old, old)
    n = await authorize_decision(ctx, row, row["claimant"], body)
    await ctx.db.run(
        """INSERT INTO finance.claim_decisions(workspace_id,project_id,claim_id,reviewer,claimant,decision,reason,revision)
        VALUES(org.scope(),:p,:id,org.actor(),:person,:state,:why,:n)""",
        p=project,
        id=claim,
        person=row["claimant"],
        state=body.decision,
        why=body.reason,
        n=n,
    )
    await ctx.db.one(
        """UPDATE finance.claims SET state=:state,version=version+1 WHERE id=:id
        AND state='pending' RETURNING id""",
        id=claim,
        state=body.decision,
    )
    refs: References = {"claim_id": claim}
    if body.decision == "accepted":
        posted = await ctx.db.one(
            """INSERT INTO finance.ledger_entries(workspace_id,project_id,revision,actor,kind,day,person_id,claim_id,
            quantity,unit_price,amount,request_id) VALUES(org.scope(),:p,:n,org.actor(),'claim',:day,:person,:id,:q,:price,:amt,:rid)
            RETURNING id""",
            p=project,
            n=n,
            day=row["day"],
            person=row["claimant"],
            id=claim,
            q=row["quantity"],
            price=row["unit_price"],
            amt=row["amount"],
            rid=ctx.request_id,
        )
        refs["entry_id"] = posted["id"]
    return await record(ctx, project, n, "decideClaim", inputs, claim, **refs)


class Ceiling(Proposal):
    ceiling: Amount
    effective: Day
    reason: Reason


class BudgetSubmission(Model):
    amount: Amount
    start: Day
    end: Day
    purpose: Reason


class RequestQuery(Page):
    state: State | None = None


class BudgetRequest(Model):
    id: UUID
    requester: UUID
    amount: str
    start: date
    end: date
    purpose: str
    version: Version
    state: State
    reviewer: UUID | None
    reason: str | None
    decided_at: datetime | None
    budget_revision: str | None


async def budget(
    ctx: Context, project: UUID, n: int, amount: Decimal, effective: date, reason: str
) -> UUID:
    row = await ctx.db.one(
        """INSERT INTO finance.budgets(workspace_id,project_id,ceiling,effective,actor,reason,revision)
           VALUES(org.scope(),:p,:amount,:effective,org.actor(),:why,:n) RETURNING id""",
        p=project,
        amount=amount,
        effective=effective,
        why=reason,
        n=n,
    )
    return UUID(str(row["id"]))


@router.put("/projects/{project}/budget", operation_id="setBudget")
async def set_budget(ctx: Ctx, project: Id, body: Ceiling) -> Result[Receipt]:
    await scope(ctx, project, "manage")
    inputs = command(project, body)
    if old := await ctx.previous("setBudget", inputs):
        return ctx.result(old, old)
    n = await lock(ctx, project, body.base_version)
    key = await budget(ctx, project, n, Decimal(body.ceiling), body.effective, body.reason)
    return await record(ctx, project, n, "setBudget", inputs, key, budget_id=key)


@router.post("/projects/{project}/budget-requests", operation_id="requestBudget", status_code=201)
async def request_budget(ctx: Ctx, project: Id, body: BudgetSubmission) -> Result[Receipt]:
    await scope(ctx, project)
    inputs = command(project, body)
    if old := await ctx.previous("requestBudget", inputs):
        return ctx.result(old, old)
    require(body.start <= body.end and Decimal(body.amount) > 0, 422, "invalid_budget")
    n = await lock(ctx, project)
    row = await ctx.db.one(
        """INSERT INTO finance.budget_requests(workspace_id,project_id,requester,amount,starts,ends,purpose)
       VALUES(org.scope(),:p,org.actor(),:amount,:a,:b,:purpose) RETURNING id""",
        p=project,
        amount=Decimal(body.amount),
        a=body.start,
        b=body.end,
        purpose=body.purpose,
    )
    return await record(
        ctx, project, n, "requestBudget", inputs, row["id"], own=True, budget_request_id=row["id"]
    )


@router.get("/projects/{project}/budget-requests", operation_id="listBudgetRequests")
async def requests(
    ctx: Ctx, project: Id, query: Annotated[RequestQuery, Query()]
) -> Result[list[BudgetRequest]]:
    await scope(ctx, project)
    rows = await ctx.db.all(
        """SELECT id,requester,amount::text,starts AS start,ends AS "end",purpose,version::text,state,
         reviewer,reason,decided_at,budget_revision::text FROM finance.budget_requests
         WHERE project_id=:p AND (CAST(:state AS text) IS NULL OR state=:state) ORDER BY created_at DESC,id""",
        p=project,
        state=query.state,
    )
    return page(ctx, query, [BudgetRequest(**dict(r)) for r in rows])


@router.post("/budget-requests/{request}/decision", operation_id="decideBudget")
async def decide_budget(ctx: Ctx, request: Id, body: Decide) -> Result[Receipt]:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM finance.budget_requests WHERE id=:id", id=request)
    project = row["project_id"]
    await scope(ctx, project, "manage")
    inputs = command(project, body, request)
    if old := await ctx.previous("decideBudget", inputs):
        return ctx.result(old, old)
    n = await authorize_decision(ctx, row, row["requester"], body)
    refs: References = {"budget_request_id": request}
    accepted = body.decision == "accepted"
    if accepted:
        refs["budget_id"] = await budget(ctx, project, n, row["amount"], row["starts"], body.reason)
    await ctx.db.one(
        """UPDATE finance.budget_requests SET reviewer=org.actor(),state=:decision,
        decided_at=now(),reason=:why,version=version+1,budget_revision=:revision
        WHERE id=:id AND state='pending' RETURNING id""",
        decision=body.decision,
        why=body.reason,
        revision=n if accepted else None,
        id=request,
    )
    return await record(ctx, project, n, "decideBudget", inputs, request, **refs)
