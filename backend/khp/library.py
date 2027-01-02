"""Library items and version references retain the source space's read boundary."""

import json
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, HttpUrl
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Name, Result, Version, check_version, require
from .files import FileVersion, get_version
from .policy import load_policy
from .reviews import Page, Proposal, Search, page
from .tasks import command
from .uploads import authorize

router = APIRouter(tags=["library"])
Kind = Literal["note", "url", "file"]
Usage = Literal["reference", "use"]
CollectionKind = Literal["folder", "comparison", "pictures"]


class Pin(Model):
    file_id: Id
    version_id: Id


class Fields(Model):
    label: Name
    detail: str = Field(default="", max_length=4000)
    cover: Pin | None = None


class CreateItem(Fields):
    kind: Kind
    url: str | None = Field(default=None, max_length=2048)
    file: Pin | None = None


class EditItem(Fields, Proposal):
    pass


class LibraryItem(CreateItem):
    id: UUID
    space_id: UUID
    version: str
    author: UUID
    usage: Usage | None = None
    linked_version: str | None = None


class LibraryQuery(Search):
    space_id: Id
    collection_id: Id | None = None


async def library_space(ctx: Context, space: UUID, write: bool = False) -> UUID | None:
    project = await authorize(ctx, space, write)
    require(project is not None or ctx.user["key"] != "freelancer", 404, "unavailable")
    return project


async def history(ctx: Context, operation: str, subject: UUID, old: object, new: object) -> None:
    await ctx.db.run(
        """INSERT INTO media.library_history(workspace_id,actor,request_id,subject,action,changes)
        VALUES(org.scope(),org.actor(),:rid,:subject,:op,CAST(:data AS jsonb))""",
        rid=ctx.request_id,
        subject=subject,
        op=operation,
        data=json.dumps({"before": old, "after": new}, default=str),
    )


def item_model(r: RowMapping) -> LibraryItem:
    return LibraryItem(
        id=r["id"],
        space_id=r["space_id"],
        version=str(r["version"]),
        author=r["author"],
        kind=r["kind"],
        label=r["label"],
        detail=r["detail"],
        url=r["url"],
        usage=r.get("usage"),
        linked_version=r.get("linked_version"),
        file=Pin(file_id=r["file_id"], version_id=r["version_id"]) if r["file_id"] else None,
        cover=Pin(file_id=r["cover_file"], version_id=r["cover_version"])
        if r["cover_file"]
        else None,
    )


async def item_by_id(ctx: Context, item: UUID) -> LibraryItem:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM media.library_items WHERE id=:id", id=item)
    await library_space(ctx, row["space_id"])
    return item_model(row)


@router.get("/library", operation_id="listLibrary")
async def listing(ctx: Ctx, query: Annotated[LibraryQuery, Query()]) -> Result[list[LibraryItem]]:
    await library_space(ctx, query.space_id)
    if query.collection_id:
        await ctx.db.one(
            "SELECT 1 FROM media.collections WHERE id=:c AND space_id=:s",
            c=query.collection_id,
            s=query.space_id,
        )
    rows = await ctx.db.all(
        """SELECT i.*,l.usage,l.item_version::text linked_version FROM media.library_items i
         JOIN space.spaces s ON s.workspace_id=i.workspace_id AND s.id=i.space_id
         LEFT JOIN media.resource_links l ON l.workspace_id=i.workspace_id AND l.item_id=i.id AND l.space_id=:s
         LEFT JOIN media.collection_items c ON c.workspace_id=i.workspace_id AND c.collection_id=:c AND c.item_id=i.id
         WHERE (i.space_id=:s OR l.item_id IS NOT NULL) AND (NOT :limited OR s.project_id IS NOT NULL)
         AND (CAST(:c AS uuid) IS NULL OR c.item_id IS NOT NULL) ORDER BY c.position,i.created_at DESC,i.id""",
        s=query.space_id,
        c=query.collection_id,
        limited=ctx.user["key"] == "freelancer",
    )
    return page(
        ctx,
        query,
        [
            item_model(r)
            for r in rows
            if query.search.casefold() in (r["label"] + " " + r["detail"]).casefold()
        ],
    )


async def check_pin(ctx: Context, space: UUID, pin: Pin | None) -> None:
    if pin:
        await ctx.db.one(
            "SELECT 1 FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v",
            s=space,
            f=pin.file_id,
            v=pin.version_id,
        )


def outbound(value: str | None) -> str | None:
    if value is None:
        return None
    require(
        value.lower().startswith(("https://", "http://"))
        and "\\" not in value
        and all(c.isprintable() and not c.isspace() for c in value),
        422,
        "invalid_link",
    )
    try:
        parsed = HttpUrl(value)
    except ValueError:
        require(False, 422, "invalid_link")
        return None
    require(
        not parsed.username and not parsed.password and len(str(parsed)) <= 2048,
        422,
        "invalid_link",
    )
    return str(parsed)


async def save_item(
    ctx: Context, space: UUID, body: CreateItem | EditItem, old: LibraryItem | None
) -> Result[LibraryItem]:
    project = await library_space(ctx, space, True)
    require(not old or old.author == ctx.person or ctx.user["manage"])
    op = "editLibraryItem" if old else "createLibraryItem"
    inputs = command(old.id if old else space, body)
    if prior := await ctx.previous(op, inputs):
        assert prior.library_id
        return ctx.result(await item_by_id(ctx, prior.library_id), prior)
    await check_pin(ctx, space, body.cover)
    values = {
        "label": body.label,
        "detail": body.detail,
        "cf": body.cover.file_id if body.cover else None,
        "cv": body.cover.version_id if body.cover else None,
    }
    if isinstance(body, CreateItem):
        require(
            (body.kind == "url") == bool(body.url is not None)
            and (body.kind == "file") == bool(body.file)
            and (body.kind != "note" or body.detail.strip()),
            422,
            "invalid_resource",
        )
        await check_pin(ctx, space, body.file)
        row = await ctx.db.one(
            """INSERT INTO media.library_items(workspace_id,space_id,author,kind,label,detail,url,file_id,version_id,cover_file,cover_version)
            VALUES(org.scope(),:s,org.actor(),:k,:label,:detail,:url,:f,:v,:cf,:cv) RETURNING *""",
            s=space,
            k=body.kind,
            url=outbound(body.url),
            f=body.file.file_id if body.file else None,
            v=body.file.version_id if body.file else None,
            **values,
        )
    else:
        assert old
        check_version(old.version, body.base_version)
        require(old.kind != "note" or body.detail.strip(), 422, "invalid_resource")
        row = await ctx.db.one(
            """UPDATE media.library_items SET label=:label,detail=:detail,cover_file=:cf,cover_version=:cv,
            version=version+1 WHERE id=:i RETURNING *""",
            i=old.id,
            **values,
        )
    saved = item_model(row)
    await history(ctx, op, saved.id, old.model_dump() if old else None, saved.model_dump())
    receipt = await ctx.commit_record(
        op,
        inputs,
        subject=saved.id,
        library_id=saved.id,
        space_id=space,
        project_id=project,
        version=saved.version,
    )
    return ctx.result(saved, receipt)


@router.post("/spaces/{space}/library-items", operation_id="createLibraryItem", status_code=201)
async def create(ctx: Ctx, space: Id, body: CreateItem) -> Result[LibraryItem]:
    return await save_item(ctx, space, body, None)


@router.patch("/library-items/{item}", operation_id="editLibraryItem")
async def edit(ctx: Ctx, item: Id, body: EditItem) -> Result[LibraryItem]:
    old = await item_by_id(ctx, item)
    return await save_item(ctx, old.space_id, body, old)


class Link(Model):
    item_id: Id
    item_version: Version
    usage: Usage


@router.post("/spaces/{space}/resource-links", operation_id="linkResource", status_code=201)
async def link(ctx: Ctx, space: Id, body: Link) -> Result[LibraryItem]:
    project = await library_space(ctx, space, True)
    item = await item_by_id(ctx, body.item_id)
    require(space != item.space_id, 422, "already_in_space")
    op = "linkResource"
    inputs = command(space, body)
    receipt = await ctx.previous(op, inputs)
    if not receipt:
        check_version(item.version, body.item_version)
        row = await ctx.db.optional(
            """INSERT INTO media.resource_links(workspace_id,space_id,item_id,item_version,usage,author)
            VALUES(org.scope(),:s,:id,:v,:usage,org.actor()) ON CONFLICT DO NOTHING RETURNING item_id""",
            s=space,
            id=item.id,
            v=int(body.item_version),
            usage=body.usage,
        )
        require(row, 409, "already_linked")
        await history(ctx, op, item.id, None, {"space_id": space, **body.model_dump()})
        receipt = await ctx.commit_record(
            op,
            inputs,
            subject=item.id,
            space_id=space,
            project_id=project,
            library_id=item.id,
            version=item.version,
        )
    return ctx.result(
        item.model_copy(update={"usage": body.usage, "linked_version": body.item_version}), receipt
    )


class ItemRef(Model):
    item_id: Id


class CollectionFields(Model):
    title: Name
    caption: str = Field(default="", max_length=1000)
    items: list[ItemRef | Pin] = Field(max_length=200)


class CreateCollection(CollectionFields):
    kind: CollectionKind


class UpdateCollection(CollectionFields, Proposal):
    removed: list[ItemRef | Pin] = Field(max_length=200)


class Collection(CreateCollection):
    id: UUID
    space_id: UUID
    version: str
    author: UUID


class CollectionQuery(Page):
    kind: CollectionKind | None = None


COLLECTIONS = """SELECT c.id,c.space_id,c.author,c.title,c.kind,c.caption,c.version::text,
        coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item_id',i.item_id,'file_id',i.file_id,
        'version_id',i.version_id)) ORDER BY i.position) FROM media.collection_items i
        WHERE i.workspace_id=c.workspace_id AND i.collection_id=c.id),'[]'::jsonb) items FROM media.collections c"""


async def collection_by_id(ctx: Context, collection: UUID) -> Collection:
    row = await ctx.db.one(COLLECTIONS + " WHERE c.id=:id", id=collection)
    return Collection.model_validate(dict(row))


@router.get("/spaces/{space}/collections", operation_id="listCollections")
async def collections(
    ctx: Ctx, space: Id, query: Annotated[CollectionQuery, Query()]
) -> Result[list[Collection]]:
    await library_space(ctx, space)
    rows = await ctx.db.all(
        COLLECTIONS + " WHERE c.space_id=:s ORDER BY c.created_at,c.id", s=space
    )
    return page(
        ctx,
        query,
        [
            Collection.model_validate(dict(r))
            for r in rows
            if not query.kind or query.kind == r["kind"]
        ],
    )


def keys(items: list[ItemRef | Pin]) -> set[str]:
    values = {item.model_dump_json() for item in items}
    require(len(values) == len(items), 422, "duplicate_item")
    return values


async def save_collection(
    ctx: Context, space: UUID, body: CreateCollection | UpdateCollection, old: Collection | None
) -> Result[Collection]:
    project = await library_space(ctx, space, True)
    require(not old or old.author == ctx.person or ctx.user["manage"])
    op = "updateCollection" if old else "createCollection"
    inputs = command(old.id if old else space, body)
    if prior := await ctx.previous(op, inputs):
        assert prior.collection_id
        return ctx.result(await collection_by_id(ctx, prior.collection_id), prior)
    wanted = keys(body.items)
    if isinstance(body, UpdateCollection):
        assert old
        check_version(old.version, body.base_version)
        require(keys(old.items) - wanted == keys(body.removed), 409, "confirm_removals")
        cid = old.id
        await ctx.db.run(
            "UPDATE media.collections SET title=:t,caption=:c,version=version+1 WHERE id=:id",
            t=body.title,
            c=body.caption,
            id=cid,
        )
        await ctx.db.run("DELETE FROM media.collection_items WHERE collection_id=:id", id=cid)
    else:
        row = await ctx.db.one(
            """INSERT INTO media.collections(workspace_id,space_id,author,kind,title,caption)
            VALUES(org.scope(),:s,org.actor(),:k,:t,:c) RETURNING id""",
            s=space,
            k=body.kind,
            t=body.title,
            c=body.caption,
        )
        cid = row["id"]
    for position, entry in enumerate(body.items):
        if isinstance(entry, ItemRef):
            await ctx.db.one(
                "SELECT 1 FROM media.library_items WHERE id=:i AND space_id=:s",
                i=entry.item_id,
                s=space,
            )
        else:
            await check_pin(ctx, space, entry)
        await ctx.db.run(
            """INSERT INTO media.collection_items(workspace_id,space_id,collection_id,position,item_id,file_id,version_id)
            VALUES(org.scope(),:s,:c,:position,:i,:f,:v)""",
            s=space,
            c=cid,
            position=position,
            i=entry.item_id if isinstance(entry, ItemRef) else None,
            f=entry.file_id if isinstance(entry, Pin) else None,
            v=entry.version_id if isinstance(entry, Pin) else None,
        )
    saved = await collection_by_id(ctx, cid)
    await history(ctx, op, cid, old.model_dump() if old else None, saved.model_dump())
    receipt = await ctx.commit_record(
        op,
        inputs,
        subject=cid,
        project_id=project,
        space_id=space,
        collection_id=cid,
        version=saved.version,
    )
    return ctx.result(saved, receipt)


@router.post("/spaces/{space}/collections", operation_id="createCollection", status_code=201)
async def add_collection(ctx: Ctx, space: Id, body: CreateCollection) -> Result[Collection]:
    return await save_collection(ctx, space, body, None)


@router.put("/collections/{collection}", operation_id="updateCollection")
async def update(ctx: Ctx, collection: Id, body: UpdateCollection) -> Result[Collection]:
    await load_policy(ctx)
    old = await collection_by_id(ctx, collection)
    return await save_collection(ctx, old.space_id, body, old)


class Vote(Model):
    choice: Literal["vote"] | None


@router.put("/files/{file}/versions/{version}/vote", operation_id="setFileVote")
async def vote(ctx: Ctx, file: Id, version: Id, body: Vote) -> Result[FileVersion]:
    old = await get_version(ctx, file, version)
    row = await ctx.db.one(
        "SELECT space_id FROM media.file_versions WHERE file_id=:f AND id=:v", f=file, v=version
    )
    project = await authorize(ctx, row["space_id"], False)
    inputs = (file, version, body.choice)
    op = "setFileVote"
    if receipt := await ctx.previous(op, inputs):
        return ctx.result(old.data, receipt)
    if body.choice:
        await ctx.db.run(
            """INSERT INTO chat.file_votes(workspace_id,space_id,file_id,version_id,person_id)
            VALUES(org.scope(),:s,:f,:v,org.actor()) ON CONFLICT DO NOTHING""",
            s=row["space_id"],
            f=file,
            v=version,
        )
    else:
        await ctx.db.run(
            "DELETE FROM chat.file_votes WHERE file_id=:f AND version_id=:v AND person_id=org.actor()",
            f=file,
            v=version,
        )
    await history(ctx, op, version, old.data.voted, bool(body.choice))
    receipt = await ctx.commit_record(op, inputs, subject=version, project_id=project)
    return ctx.result((await get_version(ctx, file, version)).data, receipt)
