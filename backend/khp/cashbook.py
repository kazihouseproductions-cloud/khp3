"""The private studio journal is independent of all project and role entitlements."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import StringConstraints, model_validator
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
    now,
    require,
)
from .reviews import Page, page
from .security import reauth

router = APIRouter(tags=["cashbook"])
Kind = Literal["Income", "Expense"]
Category = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=52)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Bdt = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,10})(\.[0-9]{1,2})?$")]


class CashFilter(Model):
    start: Day | None = None
    end: Day | None = None
    kind: Kind | None = None
    category: Category | None = None

    @model_validator(mode="after")
    def interval(self) -> "CashFilter":
        if self.start and self.end and self.end < self.start:
            raise ValueError("Invalid date interval")
        return self


class CashQuery(Page, CashFilter):
    pass


class PostCash(Model):
    base_version: Version
    entry_date: Day
    kind: Kind
    category: Category
    note: Note
    amount: Bdt


class CashVoid(Model):
    base_version: Version
    current_password: Password
    reason: Note


class CashExport(CashFilter):
    base_version: Version
    current_password: Password
    format: Literal["csv"]


class Entry(Model):
    id: UUID
    number: int
    entry_date: date
    kind: Kind
    category: str
    note: str
    amount: str
    created_at: datetime
    voided_at: datetime | None
    reason: str | None


class Journal(Model):
    entries: list[Entry]
    business_date: date
    version: str
    income: str
    expenses: str
    balance: str


class ExportStatus(Model):
    id: UUID
    state: Literal["queued", "ready", "failed", "expired"]
    expires_at: datetime
    file_id: UUID | None
    version_id: UUID | None


async def owner(ctx: Context, lock: bool = False) -> RowMapping:
    return await ctx.db.one(
        "SELECT version,last_number FROM finance.cashbooks WHERE account_id=:account"
        + (" FOR UPDATE" if lock else ""),
        account=ctx.user["account_id"],
    )


FILTER = """ WHERE (CAST(:start AS date) IS NULL OR e.entry_date>=:start)
 AND (CAST(:end AS date) IS NULL OR e.entry_date<=:end)
 AND (CAST(:category AS text) IS NULL OR e.category=:category)
 AND (CAST(:kind AS text) IS NULL OR e.kind=:kind)"""
ENTRIES = """SELECT e.id,e.number,e.entry_date,e.kind,e.category,e.note,e.amount::text,
 e.created_at,v.voided_at,v.reason FROM finance.cash_entries e
 LEFT JOIN finance.cash_voids v ON e.workspace_id=v.workspace_id AND e.id=v.entry_id"""


def filters(query: CashFilter) -> dict[str, object]:
    return query.model_dump(include=set(CashFilter.model_fields))


@router.get("/cashbook", operation_id="getCashbook")
async def journal(ctx: Ctx, query: Annotated[CashQuery, Query()]) -> Result[Journal]:
    book = await owner(ctx)
    rows = await ctx.db.all(
        ENTRIES + FILTER + " ORDER BY e.entry_date DESC,e.number DESC", **filters(query)
    )
    items = [Entry.model_validate(dict(r)) for r in rows]
    part = page(ctx, query, items)

    def total(kind: Kind) -> Decimal:
        return sum(
            (Decimal(e.amount) for e in items if not e.voided_at and e.kind == kind),
            Decimal("0.00"),
        )

    income, expenses = total("Income"), total("Expense")
    return ctx.result(
        Journal(
            entries=part.data,
            business_date=business_date(),
            version=str(book["version"]),
            income=str(income),
            expenses=str(expenses),
            balance=str(income - expenses),
        ),
        cursor=part.meta.next_cursor,
    )


async def entry_by_id(ctx: Context, key: UUID | None) -> Entry:
    return Entry.model_validate(dict(await ctx.db.one(ENTRIES + " WHERE e.id=:key", key=key)))


@router.post("/cashbook/entries", operation_id="postCashEntry")
async def post_entry(ctx: Ctx, body: PostCash) -> Result[Entry]:
    book = await owner(ctx, True)
    inputs = body.model_dump(mode="json")
    prior = await ctx.previous("postCashEntry", inputs)
    if prior:
        return ctx.result(await entry_by_id(ctx, prior.cash_entry_id), prior)
    check_version(str(book["version"]), body.base_version)
    amount = Decimal(body.amount)
    require(
        0 < amount <= 10_000_000_000 and body.entry_date <= business_date(), 422, "invalid_entry"
    )
    head = await ctx.db.one("""UPDATE finance.cashbooks SET version=version+1,last_number=last_number+1
        WHERE workspace_id=org.scope() RETURNING version,last_number""")
    row = await ctx.db.one(
        """INSERT INTO finance.cash_entries(workspace_id,number,revision,entry_date,kind,category,note,amount,actor)
      VALUES(org.scope(),:n,:rev,:d,:k,:c,:note,:amount,org.actor()) RETURNING id""",
        n=head["last_number"],
        rev=head["version"],
        d=body.entry_date,
        k=body.kind,
        c=body.category,
        note=body.note,
        amount=amount,
    )
    receipt = await ctx.commit_record(
        "postCashEntry",
        inputs,
        subject=row["id"],
        cash_entry_id=row["id"],
        version=str(head["version"]),
        event="cashbook.changed",
    )
    return ctx.result(await entry_by_id(ctx, row["id"]), receipt)


@router.post("/cashbook/entries/{entry}/void", operation_id="voidCashEntry")
async def void_entry(ctx: Ctx, entry: Id, body: CashVoid) -> Result[Entry]:
    book = await owner(ctx, True)
    inputs = {"entry": str(entry), **body.model_dump(mode="json", exclude={"current_password"})}
    await reauth(ctx, body.current_password)
    prior = await ctx.previous("voidCashEntry", inputs)
    if prior:
        return ctx.result(await entry_by_id(ctx, entry), prior)
    check_version(str(book["version"]), body.base_version)
    require(not (await entry_by_id(ctx, entry)).voided_at, 409, "already_voided")
    head = await ctx.db.one("""UPDATE finance.cashbooks SET version=version+1
         WHERE workspace_id=org.scope() RETURNING version""")
    await ctx.db.run(
        """INSERT INTO finance.cash_voids(workspace_id,entry_id,actor,reason,revision)
         VALUES(org.scope(),:id,org.actor(),:reason,:rev)""",
        id=entry,
        reason=body.reason,
        rev=head["version"],
    )
    receipt = await ctx.commit_record(
        "voidCashEntry",
        inputs,
        subject=entry,
        cash_entry_id=entry,
        version=str(head["version"]),
        event="cashbook.changed",
    )
    return ctx.result(await entry_by_id(ctx, entry), receipt)


async def status(ctx: Context, key: UUID | None) -> ExportStatus:
    row = await ctx.db.one(
        """SELECT id,version_id,state,expires_at FROM finance.cash_exports
        WHERE id=:id AND session_id=:sid AND account_id=:a""",
        id=key,
        sid=ctx.user["session_id"],
        a=ctx.user["account_id"],
    )
    state: Literal["queued", "ready", "failed", "expired"] = (
        "expired" if row["expires_at"] <= now() else row["state"]
    )
    return ExportStatus(
        id=row["id"],
        state=state,
        expires_at=row["expires_at"],
        file_id=row["id"] if state == "ready" else None,
        version_id=row["version_id"] if state == "ready" else None,
    )


@router.get("/exports/{export}", operation_id="getExport")
async def get_export(ctx: Ctx, export: Id) -> Result[ExportStatus]:
    from .exports import status as document_export

    if result := await document_export(ctx, export):
        return ctx.result(result)
    await owner(ctx)
    return ctx.result(await status(ctx, export))


@router.post("/cashbook/exports", operation_id="exportCashbook")
async def export_cash(ctx: Ctx, body: CashExport) -> Result[ExportStatus]:
    book = await owner(ctx, True)
    inputs = body.model_dump(mode="json", exclude={"current_password"})
    await reauth(ctx, body.current_password)
    prior = await ctx.previous("exportCashbook", inputs)
    if prior:
        return ctx.result(await status(ctx, prior.export_id), prior)
    check_version(str(book["version"]), body.base_version)
    count = await ctx.db.one(
        "SELECT count(*) AS n FROM finance.cash_entries e" + FILTER, **filters(body)
    )
    require(0 < count["n"] <= 10000, 422, "narrow_export")
    row = await ctx.db.one(
        """INSERT INTO finance.cash_exports(workspace_id,account_id,session_id,revision,date_from,date_to,category,kind)
      VALUES(org.scope(),:a,:sid,:rev,:start,:end,:category,:kind) RETURNING id""",
        a=ctx.user["account_id"],
        sid=ctx.user["session_id"],
        rev=book["version"],
        **filters(body),
    )
    receipt = await ctx.commit_record(
        "exportCashbook",
        inputs,
        subject=row["id"],
        export_id=row["id"],
        event="cashbook.export_queued",
    )
    return ctx.result(await status(ctx, row["id"]), receipt)
