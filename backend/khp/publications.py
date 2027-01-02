"""A release pins an authorized server checkpoint and the reviewed project audience."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, StringConstraints
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Receipt, Result, Version, check_version, require
from .policy import load_policy
from .tasks import command
from .tool_access import matrix

router = APIRouter(tags=["publications"])


class Recipient(Model):
    id: UUID
    display_name: str


class Publish(Model):
    kind: Literal["project"]
    policy_version: Version
    revision_id: Id
    sequence: int = Field(ge=0)
    replaces: Id | None
    audience: list[Id] = Field(min_length=1, max_length=500)


class Withdraw(Model):
    revision_id: Id
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


async def audience(ctx: Context, row: RowMapping) -> list[Recipient] | None:
    project = row["project_id"]
    if not project or not row["can_edit"] or row["kind"] != "sheet":
        return None
    policy = await load_policy(ctx)
    rights = await matrix(ctx, policy, project)
    if policy.projects[project]["archived"] or not any(
        g.tab == row["tab"] and g.share and g.level == "edit" for g in rights.resolve(ctx.person)
    ):
        return None
    return [
        Recipient(id=p, display_name=m["display_name"])
        for p, m in policy.people.items()
        if policy.visible(project, p)
        and any(t.tab == row["tab"] and t.level != "off" for t in rights.resolve(p))
    ]


async def remove(ctx: Context, publication: UUID, reason: str) -> None:
    await ctx.db.run(
        """UPDATE studio.publications SET withdrawn_at=clock_timestamp(),withdrawn_by=org.actor(),reason=:r
                       WHERE id=:id AND withdrawn_at IS NULL""",
        r=reason,
        id=publication,
    )


@router.post("/documents/{document}/publications", operation_id="publishRevision", status_code=201)
async def publish(ctx: Ctx, document: Id, body: Publish) -> Result[Receipt]:
    from .studio import read_doc, read_snapshot

    row = await read_doc(ctx, document)
    recipients = await audience(ctx, row)
    require(recipients)
    inputs = command(document, body)
    if prior := await ctx.previous("publishRevision", inputs):
        return ctx.result(prior, prior)
    check_version(ctx.workspace["policy"], body.policy_version)
    require(
        recipients and sorted(r.id for r in recipients) == sorted(body.audience),
        409,
        "audience_changed",
    )
    require(
        row["head"] == body.revision_id and row["sequence"] == body.sequence, 409, "head_changed"
    )
    snapshot = await read_snapshot(ctx, document, body.revision_id)
    require(
        snapshot.sequence == body.sequence and snapshot.generation == row["generation"],
        409,
        "unsaved_edits",
    )
    active = await current(ctx, document)
    require(
        (active["id"] if active else None) == body.replaces
        and (not active or active["revision_id"] != body.revision_id),
        409,
        "release_changed",
    )
    if body.replaces and active:
        require(active["actor"] == ctx.person or ctx.user["manage"])
        await remove(ctx, body.replaces, "Superseded by a reviewed revision")
    saved = await ctx.db.one(
        """INSERT INTO studio.publications(workspace_id,document_id,revision_id,kind,actor,audience,policy,request_id)
      VALUES(org.scope(),:d,:r,'project',org.actor(),:people,:version,:rid) RETURNING id""",
        d=document,
        r=body.revision_id,
        people=sorted(body.audience),
        version=ctx.workspace["policy"],
        rid=ctx.request_id,
    )
    receipt = await ctx.commit_record(
        "publishRevision",
        inputs,
        subject=saved["id"],
        document_id=document,
        revision_id=body.revision_id,
        publication_id=saved["id"],
        event="revision.published",
    )
    return ctx.result(receipt, receipt)


async def current(ctx: Context, document: UUID) -> RowMapping | None:
    return await ctx.db.optional(
        "SELECT id,revision_id,actor FROM studio.publications WHERE document_id=:id AND withdrawn_at IS NULL",
        id=document,
    )


@router.post("/publications/{publication}/withdraw", operation_id="withdrawPublication")
async def withdraw(ctx: Ctx, publication: Id, body: Withdraw) -> Result[Receipt]:
    await load_policy(ctx)
    row = await ctx.db.one(
        "SELECT actor,document_id,revision_id,withdrawn_at FROM studio.publications WHERE id=:id",
        id=publication,
    )
    require(ctx.person == row["actor"] or ctx.user["manage"])
    inputs = command(publication, body)
    if prior := await ctx.previous("withdrawPublication", inputs):
        return ctx.result(prior, prior)
    require(
        row["withdrawn_at"] is None and row["revision_id"] == body.revision_id,
        409,
        "release_changed",
    )
    await remove(ctx, publication, body.reason)
    receipt = await ctx.commit_record(
        "withdrawPublication",
        inputs,
        subject=publication,
        document_id=row["document_id"],
        revision_id=body.revision_id,
        publication_id=publication,
        event="revision.withdrawn",
    )
    return ctx.result(receipt, receipt)
