"""A media placement is a single journal edit with independent source and upload checks."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Result, fingerprint, require
from .mood import still
from .policy import load_policy
from .private_media import bind_private
from .reviews import Page, page
from .sheet_live import journal
from .sources import occurrence
from .stills import Still
from .story import PASS_FIELDS, Artwork, ImageEdit, ImageValue, PanelImage, PassSlot, Story
from .studio import read_doc
from .tasks import command
from .tool_access import permission
from .uploads import authorize

router = APIRouter(tags=["bindings"])


class QueryPins(Page):
    revision_id: Id
    source_id: Id | None = None
    slot: PassSlot | None = None


class Binding(Model):
    id: UUID
    revision_id: UUID
    source_id: UUID
    slot: PassSlot
    file_id: UUID
    version_id: UUID
    name: str
    still: Still


class Bind(Model):
    artwork: Artwork | None = None
    revision_id: Id
    source_id: Id
    slot: PassSlot
    generation: int = Field(ge=1)
    sequence: int = Field(ge=0)
    change_id: Id
    file_id: Id
    version_id: Id


class Applied(Model):
    change_id: UUID
    sequence: int


@router.get("/documents/{document}/media", operation_id="listBindings")
async def listing(
    ctx: Ctx, document: Id, query: Annotated[QueryPins, Query()]
) -> Result[list[Binding]]:
    await load_policy(ctx)
    await ctx.db.one(
        "SELECT 1 FROM studio.document_revisions WHERE document_id=:d AND id=:r",
        d=document,
        r=query.revision_id,
    )
    rows = await ctx.db.all(
        """SELECT b.id,b.revision_id,b.source_id,b.slot,b.file_id,b.version_id,f.name,v.still
        FROM studio.media_bindings b JOIN media.files f ON f.id=b.file_id
        JOIN media.file_versions v ON v.file_id=b.file_id AND v.id=b.version_id
        WHERE b.document_id=:d AND b.revision_id=:r AND (CAST(:s AS uuid) IS NULL OR b.source_id=:s)
        AND (CAST(:slot AS text) IS NULL OR b.slot=:slot) ORDER BY b.source_id,b.id""",
        d=document,
        r=query.revision_id,
        s=query.source_id,
        slot=query.slot,
    )
    return page(ctx, query, [Binding.model_validate(dict(r)) for r in rows])


async def duplicate(ctx: Context, row: RowMapping, change: UUID, signature: bytes) -> int | None:
    old = await ctx.db.optional(
        """SELECT sequence,fingerprint,actor FROM studio.changes
        WHERE document_id=:d AND generation=:gen AND change_id=:id""",
        d=row["id"],
        gen=row["generation"],
        id=change,
    )
    if not old:
        return None
    require(old["actor"] == ctx.person and old["fingerprint"] == signature, 409, "change_id_reused")
    return int(old["sequence"])


@router.post("/documents/{document}/media-bindings", operation_id="bindMedia", status_code=201)
async def bind(ctx: Ctx, document: Id, body: Bind) -> Result[Applied]:
    row = await read_doc(ctx, document, True, True)
    require(row["kind"] == "story", 422, "wrong_editor")
    if project := row["project_id"]:
        require((await permission(ctx, project, "flow/story", edit=True)).upload)
        require(not (await load_policy(ctx)).project(ctx, project)["archived"], 409, "archived")
    else:
        require(row["owner_id"] == ctx.person, 404, "unavailable")
    await authorize(ctx, row["space_id"])
    version = await ctx.db.one(
        "SELECT still FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v",
        s=row["space_id"],
        f=body.file_id,
        v=body.version_id,
    )
    require(version["still"], 422, "unverified_still")
    if body.artwork:
        for layer in body.artwork.layers:
            if layer.image:
                await still(ctx.db, row["space_id"], layer.image)
    inputs = command(document, body)
    signature = fingerprint(inputs)
    prior = await ctx.previous("bindMedia", inputs)
    sequence = await duplicate(ctx, row, body.change_id, signature)
    if sequence is None:
        require(
            body.generation == row["generation"]
            and body.sequence == row["sequence"]
            and row["head"] == body.revision_id,
            409,
            "head_changed",
        )
        pin = await occurrence(ctx, document, body.revision_id, body.source_id)
        require(pin.kind == "panel", 422, "invalid_slot")
        state = Story.model_validate(row["content"])
        panel = next((p for s in state.shots for p in s.panels if p.id == pin.id), None)
        require(panel, 409, "missing_panel")
        assert panel

        def value(image: PanelImage) -> ImageValue:
            return ImageValue(
                value=ImageEdit(id=pin.id, slot=body.slot, **image.model_dump()),
                sequence=image.sequence,
            )

        field = PASS_FIELDS[body.slot]
        previous = getattr(panel, field)
        old = value(previous) if previous else None
        sequence = body.sequence + 1
        replacement = PanelImage(
            file_id=body.file_id,
            version_id=body.version_id,
            sequence=sequence,
            artwork=body.artwork,
        )
        setattr(panel, field, replacement)
        images = [(body.file_id, body.version_id)]
        if body.artwork:
            images.extend(
                (layer.image.file_id, layer.image.version_id)
                for layer in body.artwork.layers
                if layer.image
            )
        await bind_private(ctx.db, row, images)
        await journal(
            ctx.db,
            row,
            body.change_id,
            body.sequence,
            "panel.image",
            f"panel.image/{pin.id}" if field == "image" else f"panel.{field}/{pin.id}",
            old,
            value(replacement),
            state,
            signature,
        )
    receipt = prior or await ctx.commit_record(
        "bindMedia",
        inputs,
        document_id=document,
        subject=document,
        revision_id=body.revision_id,
        version=str(sequence),
    )
    return ctx.result(Applied(change_id=body.change_id, sequence=sequence), receipt)
