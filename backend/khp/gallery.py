"""Pinned gallery entries use the same authorization as the original attachment."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field

from .core import Context, Ctx, Id, Model, Result, Version, check_version, require
from .policy import load_policy
from .production import history
from .reviews import Page, Proposal, page
from .tasks import command

router = APIRouter(tags=["gallery"])
Category = Literal["gallery", "behind_the_scenes", "player"]


class GalleryFields(Model):
    category: Category
    caption: str = Field(max_length=1000)
    position: int = Field(ge=0, le=1000000)
    cover: bool


class GalleryAdd(GalleryFields):
    file_id: Id
    version_id: Id
    previous_cover: Id | None = None
    previous_version: Version | None = None


class GalleryEdit(GalleryFields, Proposal):
    previous_cover: Id | None = None
    previous_version: Version | None = None


class GalleryItem(GalleryFields):
    id: UUID
    version: str
    file_id: UUID
    version_id: UUID
    file_name: str
    number: int


class GalleryQuery(Page):
    category: Category | None = None
    version_id: Id | None = None
    sort: Literal["position", "latest"] = "position"


SELECT = """SELECT g.id,g.version::text AS version,g.category,g.caption,g.position,g.cover,g.file_id,g.version_id,
 f.name file_name,v.number FROM media.gallery_items g
 JOIN media.file_versions v ON g.workspace_id=v.workspace_id AND g.space_id=v.space_id AND v.file_id=g.file_id AND v.id=g.version_id
 JOIN media.files f ON f.workspace_id=v.workspace_id AND f.space_id=v.space_id AND f.id=v.file_id
 WHERE g.project_id=:p"""


async def get(ctx: Context, project: UUID, item: UUID) -> GalleryItem:
    return GalleryItem.model_validate(
        dict(await ctx.db.one(SELECT + " AND g.id=:i", p=project, i=item))
    )


@router.get("/projects/{project}/gallery", operation_id="getGallery")
async def gallery(
    ctx: Ctx, project: Id, query: Annotated[GalleryQuery, Query()]
) -> Result[list[GalleryItem]]:
    (await load_policy(ctx)).project(ctx, project)
    order = "g.position,g.id" if query.sort == "position" else "g.created_at DESC,g.id"
    rows = await ctx.db.all(SELECT + " ORDER BY " + order, p=project)
    return page(
        ctx,
        query,
        [
            GalleryItem.model_validate(dict(r))
            for r in rows
            if (not query.category or r["category"] == query.category)
            and (not query.version_id or r["version_id"] == query.version_id)
        ],
    )


async def change(
    ctx: Context, project: UUID, item: UUID | None, body: GalleryAdd | GalleryEdit
) -> Result[GalleryItem]:
    node = (await load_policy(ctx)).project(ctx, project)
    require(ctx.user["manage"])
    op = "addGalleryItem" if isinstance(body, GalleryAdd) else "editGalleryItem"
    inputs = (project, command(item or project, body))
    prior = await ctx.previous(op, inputs)
    if prior and prior.gallery_id:
        return ctx.result(await get(ctx, project, prior.gallery_id), prior)
    old = await get(ctx, project, item) if item else None
    if isinstance(body, GalleryEdit):
        assert old
        check_version(old.version, body.base_version)
    else:
        await ctx.db.one(
            """SELECT 1 FROM media.file_versions WHERE id=:v AND file_id=:f AND space_id=:s""",
            v=body.version_id,
            f=body.file_id,
            s=node["space_id"],
        )
        require(
            not await ctx.db.optional(
                "SELECT id FROM media.gallery_items WHERE project_id=:p AND version_id=:v",
                p=project,
                v=body.version_id,
            ),
            409,
            "already_in_gallery",
        )
    previous = None
    if body.cover and not (old and old.cover):
        cover = await ctx.db.optional(
            "SELECT id,version FROM media.gallery_items WHERE project_id=:p AND cover", p=project
        )
        previous = (cover["id"], str(cover["version"])) if cover else None
        require(
            (body.previous_cover, body.previous_version) == (previous or (None, None)),
            409,
            "cover_changed",
        )
        if cover:
            await ctx.db.run(
                "UPDATE media.gallery_items SET cover=false,version=version+1 WHERE id=:id",
                id=cover["id"],
            )
    values = body.model_dump(include=set(GalleryFields.model_fields))
    if isinstance(body, GalleryAdd):
        row = await ctx.db.one(
            """INSERT INTO media.gallery_items(workspace_id,project_id,space_id,file_id,version_id,
            category,caption,position,cover,author) VALUES(org.scope(),:p,:s,:f,:v,:category,:caption,:position,:cover,org.actor())
            RETURNING id""",
            p=project,
            s=node["space_id"],
            f=body.file_id,
            v=body.version_id,
            **values,
        )
        item = row["id"]
    else:
        await ctx.db.run(
            """UPDATE media.gallery_items SET version=version+1,category=:category,caption=:caption,
           position=:position,cover=:cover WHERE id=:i AND project_id=:p""",
            p=project,
            i=item,
            **values,
        )
    assert item
    saved = await get(ctx, project, item)
    await history(
        ctx,
        project,
        op,
        {
            "previous_cover": previous,
            "from": old.model_dump() if old else None,
            "to": saved.model_dump(),
        },
    )
    receipt = await ctx.commit_record(
        op, inputs, subject=item, project_id=project, gallery_id=item, version=saved.version
    )
    return ctx.result(saved, receipt)


@router.post("/projects/{project}/gallery", operation_id="addGalleryItem", status_code=201)
async def add(ctx: Ctx, project: Id, body: GalleryAdd) -> Result[GalleryItem]:
    return await change(ctx, project, None, body)


@router.patch("/projects/{project}/gallery/{item}", operation_id="editGalleryItem")
async def edit(ctx: Ctx, project: Id, item: Id, body: GalleryEdit) -> Result[GalleryItem]:
    return await change(ctx, project, item, body)
