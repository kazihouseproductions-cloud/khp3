"""Immutable occurrences and selection links. Resolve relative positions only on the same source."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field

from .core import Context, Ctx, Id, Model, Result, require
from .policy import load_policy
from .reviews import Search, page
from .studio import read_doc
from .tasks import command

router = APIRouter(tags=["sources"])
SourceKind = Literal["shot", "panel", "scene", "card", "asset"]


class Occurrence(Model):
    document_id: UUID
    revision_id: UUID
    id: UUID
    parent_id: UUID | None
    position: int
    label: str
    kind: SourceKind
    first_frame: int
    end_frame: int
    fps: int


class SourceQuery(Search):
    revision_id: Id
    kind: SourceKind | None = None
    parent_id: Id | None = None


class Pin(Model):
    revision_id: Id


class Span(Model):
    first_frame: int = Field(ge=0, le=2147483647)
    end_frame: int = Field(ge=1, le=2147483647)
    fps: int = Field(ge=1, le=120)


class Choose(Span):
    revision_id: Id
    source_id: Id
    kind: Literal["whole", "frame", "range"]
    loop: bool


class Selection(Choose):
    id: UUID
    original: Occurrence
    current: Occurrence | None
    current_range: Span | None
    pending_changes: bool


COLUMNS = """SELECT document_id,revision_id,source_id id,parent_id,position,label,kind,first_frame,end_frame,fps
 FROM studio.source_versions WHERE document_id=:d AND revision_id=:r"""


async def occurrence(ctx: Context, document: UUID, revision: UUID, source: UUID) -> Occurrence:
    row = await ctx.db.one(COLUMNS + " AND source_id=:s", d=document, r=revision, s=source)
    return Occurrence.model_validate(dict(row))


@router.get("/documents/{document}/sources", operation_id="listSources")
async def listing(
    ctx: Ctx, document: Id, query: Annotated[SourceQuery, Query()]
) -> Result[list[Occurrence]]:
    await load_policy(ctx)
    await ctx.db.one(
        "SELECT 1 FROM studio.document_revisions WHERE document_id=:d AND id=:r",
        d=document,
        r=query.revision_id,
    )
    rows = await ctx.db.all(
        COLUMNS
        + """
      AND (CAST(:kind AS text) IS NULL OR kind=:kind)
      AND (CAST(:parent AS uuid) IS NULL OR parent_id=:parent)
      AND strpos(lower(label),lower(:text))>0 ORDER BY first_frame,parent_id NULLS FIRST,position,source_id""",
        kind=query.kind,
        parent=query.parent_id,
        text=query.search,
        d=document,
        r=query.revision_id,
    )
    return page(ctx, query, [Occurrence.model_validate(dict(row)) for row in rows])


@router.get("/documents/{document}/sources/{source}", operation_id="getSource")
async def one(
    ctx: Ctx, document: Id, source: Id, query: Annotated[Pin, Query()]
) -> Result[Occurrence]:
    await load_policy(ctx)
    return ctx.result(await occurrence(ctx, document, query.revision_id, source))


def resolve(original: Occurrence, current: Occurrence | None, selection: Choose) -> Span | None:
    if not current or current.fps != selection.fps:
        return None
    offset = current.first_frame - original.first_frame
    first = selection.first_frame + offset
    end = selection.end_frame + offset
    if selection.kind == "whole":
        end = current.end_frame
    if end > current.end_frame:
        return None
    return Span(first_frame=first, end_frame=end, fps=current.fps)


async def read_selection(ctx: Context, key: UUID) -> Selection:
    await load_policy(ctx)
    saved = await ctx.db.one(
        """SELECT s.document_id,s.revision_id,s.source_id,s.first_frame,s.end_frame,s.fps,s.kind,s.loop,
       d.head,r.sequence<>d.sequence pending FROM studio.selections s JOIN studio.documents d ON d.id=s.document_id
       JOIN studio.document_revisions r ON r.document_id=d.id AND r.id=d.head WHERE s.id=:id""",
        id=key,
    )
    original = await occurrence(ctx, saved["document_id"], saved["revision_id"], saved["source_id"])
    row = await ctx.db.optional(
        COLUMNS + " AND source_id=:s", d=original.document_id, r=saved["head"], s=original.id
    )
    current = Occurrence.model_validate(dict(row)) if row else None
    pin = Choose.model_validate({k: saved[k] for k in Choose.model_fields})
    return Selection(
        **pin.model_dump(),
        id=key,
        original=original,
        current=current,
        current_range=resolve(original, current, pin),
        pending_changes=saved["pending"],
    )


@router.get("/selections/{selection}", operation_id="getSelection")
async def read(ctx: Ctx, selection: Id) -> Result[Selection]:
    return ctx.result(await read_selection(ctx, selection))


@router.post("/documents/{document}/selections", operation_id="createSelection", status_code=201)
async def create(ctx: Ctx, document: Id, body: Choose) -> Result[Selection]:
    await read_doc(ctx, document)
    item = await occurrence(ctx, document, body.revision_id, body.source_id)
    inputs = command(document, body)
    if (old := await ctx.previous("createSelection", inputs)) and old.selection_id:
        return ctx.result(await read_selection(ctx, old.selection_id), old)
    require(
        item.fps == body.fps
        and item.first_frame <= body.first_frame < body.end_frame <= item.end_frame,
        422,
        "invalid_range",
    )
    if body.kind == "whole":
        require(
            item.first_frame == body.first_frame and item.end_frame == body.end_frame,
            422,
            "invalid_range",
        )
    if body.kind == "frame":
        require(body.end_frame == body.first_frame + 1, 422, "invalid_range")
    saved = await ctx.db.one(
        """INSERT INTO studio.selections(workspace_id,actor,document_id,revision_id,source_id,first_frame,end_frame,fps,kind,loop)
      VALUES(org.scope(),org.actor(),:d,:revision_id,:source_id,:first_frame,:end_frame,:fps,:kind,:loop) RETURNING id""",
        d=document,
        **body.model_dump(),
    )
    receipt = await ctx.commit_record(
        "createSelection",
        inputs,
        subject=saved["id"],
        selection_id=saved["id"],
        document_id=document,
        revision_id=item.revision_id,
    )
    return ctx.result(await read_selection(ctx, saved["id"]), receipt)
