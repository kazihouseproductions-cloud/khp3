"""Append-only BDT posting journal. An outbox notice and command receipt share each transaction."""

from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, localcontext
from typing import Annotated, Any, Literal, TypedDict, Unpack
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator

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
from .cost_policy import scope
from .reviews import Page, Proposal, page

router = APIRouter(tags=["project costs"])
Quantity = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,11})(\.[0-9]{1,4})?$")]
Price = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$")]
Amount = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,15})(\.[0-9]{1,2})?$")]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
Unit = Literal["hour", "day"]


def settle(qty: str, price: str) -> Decimal:
    with localcontext() as decimal:
        decimal.prec = 40
        amount = (Decimal(qty) * Decimal(price)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)
    require(Decimal(qty) > 0 and amount < 10**16, 422, "invalid_amount")
    return amount


class Period(Model):
    start: Day | None = None
    end: Day | None = None

    @model_validator(mode="after")
    def calendar(self) -> "Period":
        if self.start and self.end and self.end < self.start:
            raise ValueError("Invalid date interval")
        return self


class Costs(Model):
    ceiling: str | None
    forecast: str
    pending: str
    posted: str
    unpriced: int


class JournalQuery(Page, Period):
    state: Literal["pending", "accepted", "declined", "posted", "reversed"] | None = None


class Region(Model):
    file_id: Id
    version_id: Id
    label: Name
    x: int = Field(ge=0, lt=10000)
    y: int = Field(ge=0, lt=10000)
    width: int = Field(gt=0, le=10000)
    height: int = Field(gt=0, le=10000)

    @model_validator(mode="after")
    def bounds(self) -> "Region":
        if self.x + self.width > 10000 or self.y + self.height > 10000:
            raise ValueError("Area extends outside the image")
        return self


class PictureArea(Region):
    id: Id


class Line(Model):
    id: UUID
    area: PictureArea | None = None
    revision: Version
    kind: Literal["claim", "labor", "reversal", "estimate", "budget"]
    state: Literal["pending", "accepted", "declined", "posted", "reversed"]
    day: date
    actor: UUID
    recorded_at: datetime
    label: str
    person_id: UUID | None
    task_id: UUID | None
    original_id: UUID | None
    rate_id: UUID | None
    unit: str | None
    quantity: str | None
    unit_price: str | None
    amount: str | None
    can_reverse: bool
    claim_id: UUID | None
    request_id: UUID | None


class Journal(Model):
    version: Version
    rows: list[Line]


async def lock(ctx: Context, project: UUID, expected: str | None = None) -> int:
    row = await ctx.db.one(
        "SELECT version FROM finance.project_ledgers WHERE project_id=:p FOR UPDATE", p=project
    )
    if expected is not None:
        check_version(row["version"], expected)
    return int(row["version"]) + 1


class References(TypedDict, total=False):
    claim_id: UUID
    budget_id: UUID
    budget_request_id: UUID
    entry_id: UUID
    rate_id: UUID
    estimate_id: UUID


async def ledger_event(
    ctx: Context, project: UUID, revision: int, operation: str, target: UUID
) -> None:
    await ctx.db.one(
        """UPDATE finance.project_ledgers SET version=:n WHERE project_id=:p
                       AND version=:n-1 RETURNING version""",
        p=project,
        n=revision,
    )
    await ctx.db.run(
        """INSERT INTO finance.ledger_events(workspace_id,project_id,revision,actor,request_id,operation,subject)
        VALUES(org.scope(),:p,:n,org.actor(),:id,:op,:target)""",
        p=project,
        n=revision,
        id=ctx.request_id,
        op=operation,
        target=target,
    )


async def record(
    ctx: Context,
    project: UUID,
    revision: int,
    operation: str,
    inputs: object,
    target: UUID,
    *,
    own: bool = False,
    **fields: Unpack[References],
) -> Result[Receipt]:
    await ledger_event(ctx, project, revision, operation, target)
    receipt = await ctx.commit_record(
        operation,
        inputs,
        subject=target,
        event="ledger.changed",
        project_id=project,
        version=None if own else str(revision),
        **fields,
    )
    return ctx.result(receipt, receipt)


@router.get("/projects/{project}/cost-summary", operation_id="getCostSummary")
async def totals(ctx: Ctx, project: Id, query: Annotated[Period, Query()]) -> Result[Costs]:
    await scope(ctx, project, "summary")
    row = await ctx.db.one(
        "SELECT * FROM finance.totals(:p,:a,:b,:today)",
        p=project,
        a=query.start or date.min,
        b=query.end or date.max,
        today=query.end or business_date(),
    )
    return ctx.result(Costs(**dict(row)))


@router.get("/projects/{project}/ledger", operation_id="getProjectLedger")
async def journal(
    ctx: Ctx, project: Id, query: Annotated[JournalQuery, Query()]
) -> Result[Journal]:
    await scope(ctx, project, "review")
    head = (
        await ctx.db.one(
            "SELECT version FROM finance.project_ledgers WHERE project_id=:p", p=project
        )
    )["version"]
    rows = await ctx.db.all(
        """SELECT id,revision::text,kind,state,day,actor,recorded_at,label,person_id,task_id,original_id,
       rate_id,unit,quantity::text,unit_price::text,amount::text,claim_id,
       (SELECT jsonb_build_object('id',a.id,'label',a.label,'file_id',a.file_id,'version_id',a.version_id,
       'x',a.x,'y',a.y,'width',a.width,'height',a.height) FROM finance.picture_areas a
       JOIN finance.estimates e ON e.project_id=a.project_id AND e.area_id=a.id AND e.workspace_id=a.workspace_id
       WHERE e.id=j.id AND e.project_id=j.project_id AND j.kind='estimate') area,
       CASE WHEN actor=org.actor() THEN request_id END AS request_id,
       (revision=:v AND actor=org.actor() AND kind IN ('claim','labor') AND state IN ('accepted','posted')) can_reverse
       FROM finance.journal j WHERE project_id=:project AND day BETWEEN :start AND :end
         AND (CAST(:state AS text) IS NULL OR state=:state) ORDER BY revision::bigint DESC,id""",
        project=project,
        v=head,
        start=query.start or date.min,
        end=query.end or date.max,
        state=query.state,
    )
    selected = page(ctx, query, [Line(**dict(r)) for r in rows])
    return ctx.result(
        Journal(version=str(head), rows=selected.data), cursor=selected.meta.next_cursor
    )


class RateQuery(Page):
    person_id: Id | None = None
    effective: Day | None = None


class Rate(Model):
    id: UUID
    person_id: UUID
    unit: Unit
    unit_price: str
    start: date
    end: date | None
    revision: Version


class AddRate(Proposal):
    person_id: Id
    unit: Unit
    unit_price: Price
    start: Day
    end: Day | None = None


@router.get("/projects/{project}/rates", operation_id="getLaborRates")
async def rates(ctx: Ctx, project: Id, query: Annotated[RateQuery, Query()]) -> Result[list[Rate]]:
    await scope(ctx, project, "review")
    rows = await ctx.db.all(
        """SELECT id,person_id,unit,unit_price::text,lower(valid) AS start,upper(valid) AS "end",revision::text
         FROM finance.labor_rates WHERE project_id=:project AND (CAST(:p AS uuid) IS NULL OR person_id=:p)
         AND (CAST(:day AS date) IS NULL OR valid @> CAST(:day AS date)) ORDER BY lower(valid) DESC,id""",
        p=query.person_id,
        project=project,
        day=query.effective,
    )
    return page(ctx, query, [Rate(**dict(r)) for r in rows])


def command(project: UUID, body: Model, *ids: UUID) -> tuple[Any, ...]:
    return (project, *ids, body.model_dump(mode="json"))


@router.post("/projects/{project}/rates", operation_id="addLaborRate", status_code=201)
async def add_rate(ctx: Ctx, project: Id, body: AddRate) -> Result[Receipt]:
    policy = await scope(ctx, project, "manage")
    inputs = command(project, body)
    if old := await ctx.previous("addLaborRate", inputs):
        return ctx.result(old, old)
    require(policy.visible(project, body.person_id), 422, "ineligible_member")
    require(not body.end or body.start < body.end, 422, "invalid_range")
    n = await lock(ctx, project, body.base_version)
    row = await ctx.db.one(
        """INSERT INTO finance.labor_rates(workspace_id,project_id,person_id,actor,unit,unit_price,valid,revision)
        VALUES(org.scope(),:project,:p,org.actor(),:unit,:price,daterange(:a,:b,'[)'),:n) RETURNING id""",
        project=project,
        p=body.person_id,
        unit=body.unit,
        price=Decimal(body.unit_price),
        a=body.start,
        b=body.end,
        n=n,
    )
    return await record(ctx, project, n, "addLaborRate", inputs, row["id"], rate_id=row["id"])


class Pricing(Proposal):
    quantity: Quantity
    unit: Literal["hour", "day", "item", "service"]
    unit_price: Price
    reason: Reason


class Estimate(Pricing):
    task_version: Version


class ImageEstimate(Pricing):
    area: Region


async def bind_area(ctx: Context, project: UUID, subject: UUID, area: Region) -> None:
    source = await ctx.db.one(
        """SELECT v.space_id FROM media.file_versions v
      JOIN space.spaces s ON s.id=v.space_id AND s.workspace_id=v.workspace_id
      WHERE v.id=:v AND v.file_id=:f AND s.project_id=:p AND v.still IS NOT NULL""",
        v=area.version_id,
        f=area.file_id,
        p=project,
    )
    previous = await ctx.db.optional(
        """SELECT label,file_id,version_id,x,y,width,height FROM finance.picture_areas
       WHERE project_id=:p AND id=:id""",
        p=project,
        id=subject,
    )
    if previous:
        require(dict(previous) == area.model_dump(), 409, "area_changed")
        return
    await ctx.db.run(
        """INSERT INTO finance.picture_areas(workspace_id,project_id,space_id,id,actor,label,file_id,version_id,x,y,width,height)
      VALUES(org.scope(),:p,:s,:id,org.actor(),:label,:file_id,:version_id,:x,:y,:width,:height)""",
        p=project,
        s=source["space_id"],
        id=subject,
        **area.model_dump(),
    )


async def append_estimate(
    ctx: Context,
    project: UUID,
    subject: UUID,
    body: Estimate | ImageEstimate,
    n: int,
    *,
    cleared: bool = False,
) -> UUID:
    row = await ctx.db.one(
        """INSERT INTO finance.estimates(workspace_id,project_id,task_id,area_id,quantity,unit,unit_price,amount,reason,actor,revision,cleared)
        VALUES(org.scope(),:p,:task,:area,:q,:u,:price,:amount,:reason,org.actor(),:n,:cleared) RETURNING id""",
        p=project,
        task=subject if isinstance(body, Estimate) else None,
        area=subject if isinstance(body, ImageEstimate) else None,
        q=Decimal(body.quantity),
        u=body.unit,
        price=Decimal(body.unit_price),
        amount=settle(body.quantity, body.unit_price),
        reason=body.reason,
        n=n,
        cleared=cleared,
    )
    return UUID(str(row["id"]))


@router.put("/projects/{project}/estimates/{subject}", operation_id="setEstimate")
async def estimate(
    ctx: Ctx, project: Id, subject: Id, body: Estimate | ImageEstimate
) -> Result[Receipt]:
    await scope(ctx, project, "manage")
    inputs = command(project, body, subject)
    if old := await ctx.previous("setEstimate", inputs):
        return ctx.result(old, old)
    n = await lock(ctx, project, body.base_version)
    if isinstance(body, ImageEstimate):
        await bind_area(ctx, project, subject, body.area)
    else:
        task = await ctx.db.one(
            "SELECT version FROM work.tasks WHERE id=:task AND project_id=:p AND recycled_at IS NULL",
            task=subject,
            p=project,
        )
        check_version(task["version"], body.task_version)
    key = await append_estimate(ctx, project, subject, body, n)
    return await record(ctx, project, n, "setEstimate", inputs, key, estimate_id=key)


class Labor(Proposal):
    task_id: Id
    task_version: Version
    person_id: Id
    day: Day
    quantity: Quantity
    unit: Unit
    rate_revision: Version | None


@router.post("/projects/{project}/labor", operation_id="postLabor", status_code=201)
async def labor(ctx: Ctx, project: Id, body: Labor) -> Result[Receipt]:
    policy = await scope(ctx, project, "manage")
    inputs = command(project, body)
    if old := await ctx.previous("postLabor", inputs):
        return ctx.result(old, old)
    n = await lock(ctx, project, body.base_version)
    require(policy.visible(project, body.person_id), 422, "ineligible_member")
    require(body.day <= business_date() and Decimal(body.quantity) > 0, 422, "invalid_labor")
    approved = await ctx.db.one(
        """SELECT t.version FROM work.tasks t
        JOIN work.task_assignees a ON a.workspace_id=t.workspace_id AND a.task_id=t.id AND a.ended_at IS NULL
        WHERE t.id=:task AND t.project_id=:p AND t.completed_at IS NOT NULL AND t.recycled_at IS NULL AND a.person_id=:person
        AND EXISTS(SELECT FROM work.delivery_rounds r WHERE r.task_id=t.id AND r.workspace_id=t.workspace_id
                AND r.number>t.delivery_floor AND r.state='approved')""",
        task=body.task_id,
        p=project,
        person=body.person_id,
    )
    check_version(approved["version"], body.task_version)
    rate = await ctx.db.optional(
        """SELECT id,revision,unit_price FROM finance.labor_rates WHERE project_id=:p
         AND person_id=:person AND unit=:u AND valid @> CAST(:day AS date)""",
        p=project,
        person=body.person_id,
        u=body.unit,
        day=body.day,
    )
    require((str(rate["revision"]) if rate else None) == body.rate_revision, 409, "rate_changed")
    row = await ctx.db.one(
        """INSERT INTO finance.ledger_entries(workspace_id,project_id,revision,actor,kind,day,person_id,task_id,unit,
        quantity,rate_id,unit_price,amount,request_id)
        VALUES(org.scope(),:p,:n,org.actor(),'labor',:d,:person,:task,:u,:q,:rate,:price,:amount,:rid) RETURNING id""",
        p=project,
        n=n,
        d=body.day,
        person=body.person_id,
        task=body.task_id,
        u=body.unit,
        q=Decimal(body.quantity),
        rate=rate["id"] if rate else None,
        price=rate["unit_price"] if rate else None,
        rid=ctx.request_id,
        amount=settle(body.quantity, str(rate["unit_price"])) if rate else None,
    )
    return await record(ctx, project, n, "postLabor", inputs, row["id"], entry_id=row["id"])


class Reversal(Proposal):
    request_id: Id
    reason: Reason


@router.post("/projects/{project}/ledger/{entry}/reversals", operation_id="reverseLedgerEntry")
async def reverse(ctx: Ctx, project: Id, entry: Id, body: Reversal) -> Result[Receipt]:
    await scope(ctx, project, "review")
    inputs = command(project, body, entry)
    if old := await ctx.previous("reverseLedgerEntry", inputs):
        return ctx.result(old, old)
    n = await lock(ctx, project, body.base_version)
    source = await ctx.db.one(
        """SELECT * FROM finance.ledger_entries WHERE id=:id AND project_id=:project
          AND actor=org.actor() AND request_id=:rid AND kind<>'reversal'""",
        id=entry,
        project=project,
        rid=body.request_id,
    )
    require(source["revision"] == n - 1, 409, "intervening_change")
    if source["kind"] == "labor":
        await scope(ctx, project, "manage")
    else:
        await ctx.db.one(
            """UPDATE finance.claims SET reversed=true,version=version+1
            WHERE id=:claim AND state='accepted' AND NOT reversed RETURNING id""",
            claim=source["claim_id"],
        )
    row = await ctx.db.one(
        """INSERT INTO finance.ledger_entries(workspace_id,project_id,revision,actor,kind,day,original_id,reason,amount,request_id)
        VALUES(org.scope(),:p,:n,org.actor(),'reversal',:d,:entry,:reason,:amount,:rid) RETURNING id""",
        p=project,
        n=n,
        d=source["day"],
        entry=entry,
        reason=body.reason,
        rid=ctx.request_id,
        amount=-source["amount"] if source["amount"] is not None else None,
    )
    return await record(
        ctx, project, n, "reverseLedgerEntry", inputs, row["id"], entry_id=row["id"]
    )
