"""Private reviewed task capture. A batch has one receipt and one set of row identities."""

import json
from collections import Counter
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header
from pydantic import Field, TypeAdapter, ValidationError
from sqlalchemy import RowMapping

from .core import (
    Context,
    Ctx,
    Id,
    Model,
    Receipt,
    Result,
    Version,
    check_version,
    fingerprint,
    now,
    require,
)
from .policy import Policy, load_policy
from .tasks import CreateTask, command, find, insert_task, record_history

router = APIRouter(tags=["batches"])


class DraftRow(Model):
    row_id: Id
    title: str = Field(max_length=1000)
    owner_id: Id | None
    brief: str = Field(default="", max_length=8000)
    start_date: str | None = Field(default=None, max_length=30)
    due_date: str | None = Field(default=None, max_length=30)
    parent_row_id: Id | None = None
    parent_id: Id | None = None
    parent_version: Version | None = None


Rows = Annotated[list[DraftRow], Field(min_length=1, max_length=100)]
drafts = TypeAdapter(Rows)


class Capture(Model):
    kind: Literal["task_capture"]
    space_id: Id
    rows: Rows


class Correction(Model):
    base_version: Version
    rows: Rows


class Confirm(Model):
    base_version: Version
    digest: str = Field(pattern="^[a-f0-9]{64}$")


class RowReport(Model):
    row: DraftRow
    errors: list[str]
    task_id: UUID | None = None


class Batch(Model):
    id: UUID
    state: Literal["review", "committed", "discarded"]
    space_id: UUID
    version: str
    expires_at: datetime
    digest: str
    rows: list[RowReport]
    ready: bool
    request_id: UUID | None


async def destination(ctx: Context, policy: Policy, space: UUID) -> UUID | None:
    row = await ctx.db.one("SELECT person_id,project_id FROM space.spaces WHERE id=:s", s=space)
    project: UUID | None = row["project_id"]
    if project:
        policy.project(ctx, project)
    else:
        require(row["person_id"] == ctx.person, 404, "unavailable")
    return project


def as_task(row: DraftRow) -> CreateTask:
    return CreateTask.model_validate(
        row.model_dump(exclude={"row_id", "parent_row_id", "parent_version"})
    )


async def validate(
    ctx: Context, policy: Policy, space: UUID, project: UUID | None, rows: list[DraftRow]
) -> list[RowReport]:
    managed = project is not None and ctx.user["manage"]
    counts = Counter(r.row_id for r in rows)
    parents = {r.row_id: r.parent_row_id for r in rows}
    used = {
        item["row_id"]
        for item in await ctx.db.all(
            """SELECT row_id FROM ops.batch_items
       WHERE space_id=:s AND row_id=ANY(:ids)""",
            s=space,
            ids=list(counts),
        )
    }
    reports = []
    for row in rows:
        errors = []
        if counts[row.row_id] != 1 or row.row_id in used:
            errors.append("duplicate_source")
        try:
            task = as_task(row)
        except ValidationError as error:
            errors.extend("invalid_" + str(e["loc"][0]) for e in error.errors())
        else:
            if task.start_date and task.due_date and task.start_date > task.due_date:
                errors.append("invalid_dates")
        if project and not managed and (row.start_date or row.due_date):
            errors.append("schedule_forbidden")
        if not managed and row.owner_id != ctx.person:
            errors.append("assignment_forbidden")
        if project and row.owner_id and not policy.visible(project, row.owner_id):
            errors.append("ineligible_assignee")
        if (row.parent_id is None) != (row.parent_version is None) or (
            row.parent_row_id and row.parent_id
        ):
            errors.append("invalid_parent")
        elif row.parent_id:
            parent = await ctx.db.optional(
                "SELECT id FROM work.tasks WHERE id=:t AND space_id=:s AND recycled_at IS NULL",
                t=row.parent_id,
                s=space,
            )
            if not parent:
                errors.append("invalid_parent")
            else:
                current = await find(ctx, row.parent_id)
                if current.version != row.parent_version or not current.can_edit:
                    errors.append("parent_changed")
        seen = {row.row_id}
        link = row.parent_row_id
        while link:
            if link not in parents:
                errors.append("missing_parent")
                break
            if link in seen:
                errors.append("parent_cycle")
                break
            seen.add(link)
            link = parents[link]
        reports.append(RowReport(row=row, errors=errors))
    return reports


async def lookup(ctx: Context, batch: UUID, policy: Policy) -> tuple[RowMapping, UUID | None]:
    row = await ctx.db.one("SELECT * FROM ops.batches WHERE id=:id AND actor=org.actor()", id=batch)
    project = await destination(ctx, policy, row["space_id"])
    require(row["state"] != "review" or row["expires_at"] > now(), 410, "batch_expired")
    return row, project


async def project_view(
    ctx: Context, policy: Policy, record: RowMapping, project: UUID | None
) -> Batch:
    state = record["state"]
    source = record["draft"]
    reports = []
    ready = False
    if state == "review":
        reports = await validate(
            ctx, policy, record["space_id"], project, drafts.validate_python(source)
        )
        ready = record["policy"] == ctx.workspace["policy"] and not any(r.errors for r in reports)
    elif state == "committed":
        ids = {
            r["row_id"]: r["task_id"]
            for r in await ctx.db.all(
                "SELECT row_id,task_id FROM ops.batch_items WHERE batch_id=:b", b=record["id"]
            )
        }
        reports = [
            RowReport(row=r, errors=[], task_id=ids[r.row_id])
            for r in drafts.validate_python(source)
        ]
    return Batch(
        id=record["id"],
        state=state,
        space_id=record["space_id"],
        version=str(record["version"]),
        expires_at=record["expires_at"],
        digest=record["digest"].hex(),
        rows=reports,
        ready=ready,
        request_id=record["request_id"],
    )


async def read(ctx: Context, batch: UUID, receipt: Receipt | None = None) -> Result[Batch]:
    policy = await load_policy(ctx)
    row, project = await lookup(ctx, batch, policy)
    return ctx.result(await project_view(ctx, policy, row, project), receipt)


@router.get("/batches/{batch}", operation_id="getBatch")
async def get_batch(ctx: Ctx, batch: Id) -> Result[Batch]:
    return await read(ctx, batch)


@router.post("/batches", operation_id="previewBatch", status_code=201)
async def preview(ctx: Ctx, body: Capture) -> Result[Batch]:
    policy = await load_policy(ctx)
    project = await destination(ctx, policy, body.space_id)
    inputs = body.model_dump(mode="json")
    prior = await ctx.previous("previewBatch", inputs)
    if prior and prior.batch_id:
        return await read(ctx, prior.batch_id, prior)
    row = await ctx.db.one(
        """INSERT INTO ops.batches(workspace_id,actor,space_id,policy,draft,digest)
        VALUES(org.scope(),org.actor(),:s,:policy,CAST(:rows AS jsonb),:digest) RETURNING *""",
        s=body.space_id,
        policy=ctx.workspace["policy"],
        rows=json.dumps(inputs["rows"]),
        digest=fingerprint(inputs),
    )
    batch = await project_view(ctx, policy, row, project)
    receipt = await ctx.commit_record(
        "previewBatch",
        inputs,
        subject=batch.id,
        batch_id=batch.id,
        project_id=project,
        space_id=body.space_id,
        version=batch.version,
    )
    return ctx.result(batch, receipt)


async def stage(
    ctx: Context, batch: UUID, expected: str, change: Correction | None
) -> Result[Batch]:
    policy = await load_policy(ctx)
    row, project = await lookup(ctx, batch, policy)
    operation = "correctBatch" if change else "discardBatch"
    inputs = command(batch, change) if change else (batch, expected)
    prior = await ctx.previous(operation, inputs)
    if prior:
        return await read(ctx, batch, prior)
    check_version(row["version"], expected)
    require(row["state"] == "review", 409, "batch_closed")
    draft = change.model_dump(mode="json")["rows"] if change else []
    updated = await ctx.db.one(
        """UPDATE ops.batches SET draft=CAST(:rows AS jsonb),version=version+1,policy=:policy,
            digest=:digest,state=:state WHERE id=:id RETURNING *""",
        rows=json.dumps(draft),
        id=batch,
        policy=ctx.workspace["policy"],
        digest=fingerprint(
            {"kind": "task_capture", "space_id": str(row["space_id"]), "rows": draft}
        ),
        state="review" if change else "discarded",
    )
    result = await project_view(ctx, policy, updated, project)
    receipt = await ctx.commit_record(
        operation,
        inputs,
        subject=batch,
        batch_id=batch,
        project_id=project,
        space_id=row["space_id"],
        version=result.version,
    )
    return ctx.result(result, receipt)


@router.patch("/batches/{batch}", operation_id="correctBatch")
async def correct(ctx: Ctx, batch: Id, body: Correction) -> Result[Batch]:
    return await stage(ctx, batch, body.base_version, body)


@router.delete("/batches/{batch}", operation_id="discardBatch")
async def discard(
    ctx: Ctx, batch: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Batch]:
    return await stage(ctx, batch, x_base_version, None)


@router.post("/batches/{batch}/confirm", operation_id="commitBatch")
async def commit(ctx: Ctx, batch: Id, body: Confirm) -> Result[Batch]:
    policy = await load_policy(ctx)
    row, project = await lookup(ctx, batch, policy)
    inputs = command(batch, body)
    prior = await ctx.previous("commitBatch", inputs)
    if prior:
        return await read(ctx, batch, prior)
    check_version(row["version"], body.base_version)
    require(row["state"] == "review" and row["digest"].hex() == body.digest, 409, "batch_changed")
    checked = await project_view(ctx, policy, row, project)
    require(checked.ready, 409, "batch_changed")
    pending = {r.row.row_id: r.row for r in checked.rows}
    ids: dict[UUID, UUID] = {}
    while pending:
        eligible = [r for r in pending.values() if not r.parent_row_id or r.parent_row_id in ids]
        require(eligible, 409, "batch_changed")
        for source in eligible:
            proposal = as_task(source)
            if source.parent_row_id:
                proposal.parent_id = ids[source.parent_row_id]
            task = await insert_task(ctx, policy, checked.space_id, proposal)
            ids[source.row_id] = task.id
            await record_history(
                ctx, task, "commitBatch", "0", {}, proposal.model_dump(mode="json")
            )
            await ctx.db.run(
                """INSERT INTO ops.batch_items(workspace_id,actor,space_id,batch_id,row_id,task_id)
                VALUES(org.scope(),org.actor(),:s,:b,:r,:t)""",
                s=checked.space_id,
                b=batch,
                r=source.row_id,
                t=task.id,
            )
            del pending[source.row_id]
    saved = await ctx.db.one(
        """UPDATE ops.batches SET state='committed',request_id=:rid,version=version+1
        WHERE id=:b RETURNING *""",
        rid=ctx.request_id,
        b=batch,
    )
    receipt = await ctx.commit_record(
        "commitBatch",
        inputs,
        subject=batch,
        batch_id=batch,
        project_id=project,
        space_id=checked.space_id,
        version=str(saved["version"]),
    )
    return ctx.result(await project_view(ctx, policy, saved, project), receipt)
