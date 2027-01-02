"""Workspace directory. Only aliases live here, never the underlying task, document or bytes."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Name, Receipt, Result, Version, check_version, require
from .library import outbound
from .locations import resolve
from .policy import load_policy
from .reviews import Impact, Page, Proposal, Search, page
from .security import normalize
from .tasks import command

router = APIRouter(tags=["directory"])
Kind = Literal["folder", "note", "url", "task", "file", "document", "group"]


class EntryFields(Model):
    name: Name
    body: str | None = Field(default=None, max_length=8000)
    url: str | None = Field(default=None, max_length=2048)


class NewEntry(EntryFields):
    parent_id: Id | None = None
    kind: Kind
    target_id: Id | None = None


class PatchEntry(Proposal):
    name: Name | None = None
    body: str | None = Field(default=None, max_length=8000)
    url: str | None = Field(default=None, max_length=2048)


class Crumb(Model):
    id: UUID
    name: str


class DirectoryGrant(Model):
    person_id: Id
    level: Literal["viewer", "commenter", "editor", "inherit"]
    upload: bool = False
    create_module: bool = False


class DirectoryRule(DirectoryGrant, Proposal):
    kind: Literal["directory.grant"]
    space_id: Id
    entry_id: Id
    entry_version: Version


class CommentBody(Model):
    text: str = Field(min_length=1, max_length=4000)


class EntryComment(CommentBody):
    id: UUID
    author: UUID
    created_at: datetime


class Actions(Model):
    edit: bool = False
    comment: bool = False
    upload: bool = False
    create_module: bool = False
    share: bool = False


class Entry(NewEntry):
    permissions: Actions = Field(default_factory=Actions)
    policy_version: str | None = None
    grants: list[DirectoryGrant] = Field(default_factory=list)
    comments: list[EntryComment] = Field(default_factory=list)
    id: UUID
    space_id: UUID
    position: int
    version: str
    target_version: str | None
    creator: UUID | None
    created_at: datetime | None
    updated_at: datetime
    available: bool
    can_edit: bool
    path: list[Crumb]
    recycled_at: datetime | None


class EntryQuery(Search):
    parent_id: Id | None = None
    kind: Kind | None = None
    scope: Literal["folder", "tree"] = "folder"
    sort: Literal["position", "name", "recent"] = "position"


class BinQuery(Page):
    kind: Kind | None = None


class Selection(Proposal):
    id: Id
    parent_id: Id | None
    fields: EntryFields | None = None


class Move(Model):
    entries: list[Selection] = Field(min_length=1, max_length=100)
    destination: Id | None
    after: Id | None
    before: Id | None


class Recycle(Proposal):
    kind: Kind
    id: Id
    reason: str = Field(min_length=1, max_length=500)


class Restore(Proposal):
    parent_id: Id | None
    name: Name


async def workspace(ctx: Context, space: UUID, *, write: bool = False) -> bool:
    card = await resolve(ctx, await load_policy(ctx), space=space)
    editor = card.kind == "general" or card.can_order
    if write:
        require(editor)
        await ctx.db.run(
            "SELECT set_config('khp.directory_command',:rid,true)", rid=str(ctx.request_id)
        )
    return editor


async def tree(ctx: Context, space: UUID) -> dict[UUID, RowMapping]:
    await load_policy(ctx)
    return {
        r["id"]: r
        for r in await ctx.db.all(
            """
      SELECT e.*,h.actor creator,h.recorded_at created_at,coalesce(t.id,f.id,d.id,g.id) target,coalesce(t.version::text,f.head::text,d.head::text,g.version::text) pin
      FROM space.entries e LEFT JOIN space.entry_history h ON h.workspace_id=e.workspace_id AND h.entry_id=e.id AND h.version=1
      LEFT JOIN work.tasks t ON t.workspace_id=e.workspace_id AND t.id=e.task_id AND t.recycled_at IS NULL
      LEFT JOIN media.files f ON f.workspace_id=e.workspace_id AND f.id=e.file_id AND f.head IS NOT NULL
      LEFT JOIN studio.documents d ON d.workspace_id=e.workspace_id AND d.id=e.document_id
      LEFT JOIN studio.document_groups g ON g.workspace_id=e.workspace_id AND g.id=e.group_id
      WHERE e.space_id=:s ORDER BY e.position,e.id""",
            s=space,
        )
    }


def ancestry(rows: dict[UUID, RowMapping], parent: UUID | None) -> list[Crumb]:
    path = []
    seen: set[UUID] = set()
    while parent:
        require(
            parent in rows and rows[parent]["kind"] == "folder" and not rows[parent]["recycled_at"],
            404,
            "unavailable",
        )
        require(parent not in seen, 409, "folder_cycle")
        seen.add(parent)
        path.append(Crumb(id=parent, name=rows[parent]["name"]))
        parent = rows[parent]["parent_id"]
    return list(reversed(path))


async def direct_grants(
    ctx: Context, space: UUID, manager: bool
) -> dict[UUID, list[DirectoryGrant]]:
    rules: dict[UUID, list[DirectoryGrant]] = {}
    policy = await load_policy(ctx)
    card = await resolve(ctx, policy, space=space)
    for row in await ctx.db.all(
        """SELECT entry_id,person_id,level,upload,create_module FROM space.entry_grants
        WHERE space_id=:s AND level<>'inherit' AND (:manager OR person_id=org.actor())""",
        s=space,
        manager=manager,
    ):
        person = row["person_id"]
        if person not in policy.people:
            continue
        if card.project_id and not policy.visible(card.project_id, person):
            continue
        if card.division_id and card.division_id not in policy.teams.get(person, set()):
            continue
        rules.setdefault(row["entry_id"], []).append(
            DirectoryGrant(
                person_id=person,
                level=row["level"],
                upload=row["upload"],
                create_module=row["create_module"],
            )
        )
    return rules


def permission(
    rows: dict[UUID, RowMapping],
    grants: dict[UUID, list[DirectoryGrant]],
    key: UUID | None,
    manager: bool,
) -> Actions:
    if manager:
        return Actions(edit=True, comment=True, upload=True, create_module=True, share=True)
    if not key:
        return Actions()
    for item in [key, *[r.id for r in reversed(ancestry(rows, rows[key]["parent_id"]))]]:
        if item in grants:
            rule = grants[item][0]
            return Actions(
                edit=rule.level == "editor",
                comment=rule.level != "viewer",
                upload=rule.upload,
                create_module=rule.create_module,
            )
    return Actions()


async def authorize_entry(
    ctx: Context, space: UUID, rows: dict[UUID, RowMapping], key: UUID | None, kind: str = "edit"
) -> None:
    manager = await workspace(ctx, space)
    if key:
        require(key in rows and not rows[key]["recycled_at"], 404, "unavailable")
    rights = permission(
        rows, {} if manager else await direct_grants(ctx, space, False), key, manager
    )
    require(
        rights.comment
        if kind == "comment"
        else rights.upload
        if kind == "file"
        else rights.create_module
        if kind in {"group", "document"}
        else rights.edit
    )
    await ctx.db.run(
        "SELECT set_config('khp.directory_command',:rid,true)", rid=str(ctx.request_id)
    )


async def grant_impact(ctx: Context, body: DirectoryRule) -> Impact:
    policy = await load_policy(ctx)
    card = await resolve(ctx, policy, space=body.space_id)
    require(card.can_order and body.person_id != ctx.person)
    valid = (
        policy.visible(card.project_id, body.person_id)
        if card.project_id
        else bool(card.division_id and card.division_id in policy.teams.get(body.person_id, set()))
    )
    require(valid and body.person_id in policy.people, 422, "ineligible_member")
    rows = await tree(ctx, card.id)
    current = rows.get(body.entry_id)
    require(current and not current["recycled_at"], 404, "unavailable")
    assert current
    check_version(current["version"], body.entry_version)
    require(current["target"] or current["kind"] in {"folder", "note", "url"}, 404, "unavailable")
    folder = current["kind"] == "folder"
    require(
        (folder and body.level != "inherit") or not (body.upload or body.create_module),
        422,
        "invalid_folder_rule",
    )
    effects = [policy.people[body.person_id]["display_name"] + " · " + body.level.title()]
    if folder:
        effects.append("Applies to descendants without a closer rule.")
        if body.upload:
            effects.append("Place approved uploads in this folder.")
        if body.create_module:
            effects.append("Place permitted creative files in this folder.")
    effects.append("Existing workspace, file and creative tool permissions still apply.")
    return Impact(title=card.name + " / " + current["name"], effects=effects)


async def apply_grant(ctx: Context, body: DirectoryRule) -> None:
    await workspace(ctx, body.space_id, write=True)
    await ctx.db.run(
        """INSERT INTO space.entry_grants(workspace_id,space_id,entry_id,person_id,issuer,level,upload,create_module)
        VALUES(org.scope(),:s,:e,:p,org.actor(),:l,:u,:c)
        ON CONFLICT(workspace_id,entry_id,person_id) DO UPDATE SET issuer=org.actor(),level=excluded.level,
        upload=excluded.upload,create_module=excluded.create_module""",
        s=body.space_id,
        e=body.entry_id,
        p=body.person_id,
        l=body.level,
        u=body.upload,
        c=body.create_module,
    )
    await ctx.db.one(
        """UPDATE space.entries SET version=version+1,updated_at=now()
        WHERE space_id=:s AND id=:e AND version=:v RETURNING id""",
        s=body.space_id,
        e=body.entry_id,
        v=int(body.entry_version),
    )


def entry(rows: dict[UUID, RowMapping], r: RowMapping, editor: bool) -> Entry:
    active = not r["recycled_at"]
    available = bool(r["target"] or r["kind"] in {"note", "folder", "url"})
    return Entry(
        id=r["id"],
        space_id=r["space_id"],
        kind=r["kind"],
        position=r["position"],
        parent_id=r["parent_id"],
        version=str(r["version"]),
        name=r["name"],
        can_edit=editor and not r["canonical"],
        target_id=r["target"],
        target_version=r["pin"],
        creator=r["creator"] if available else None,
        created_at=r["created_at"] if available else None,
        updated_at=r["updated_at"],
        available=available,
        body=r["body"],
        url=r["url"],
        recycled_at=r["recycled_at"],
        path=ancestry(rows, r["parent_id"]) if active else [],
    )


@router.get("/spaces/{space}/entries", operation_id="listEntries")
async def listing(
    ctx: Ctx, space: Id, query: Annotated[EntryQuery, Query()]
) -> Result[list[Entry]]:
    editor = await workspace(ctx, space)
    rows = await tree(ctx, space)
    ancestry(rows, query.parent_id)
    require(query.scope == "folder" or query.parent_id is None, 422, "invalid_scope")
    items = [
        r
        for r in rows.values()
        if not r["recycled_at"]
        and (query.scope == "tree" or query.parent_id == r["parent_id"])
        and (not query.kind or r["kind"] == query.kind)
        and query.search.casefold() in r["name"].casefold()
    ]
    if query.sort == "name":
        items.sort(key=lambda row: row["name_key"])
    if query.sort == "recent":
        items.sort(key=lambda row: row["updated_at"], reverse=True)
    response = page(ctx, query, [entry(rows, r, editor) for r in items])
    grants = await direct_grants(ctx, space, editor)
    by_id = {row.id: row for row in response.data if row.available}
    can_share = editor and (await resolve(ctx, await load_policy(ctx), space=space)).can_order
    for result in by_id.values():
        rights = permission(rows, grants, result.id, editor)
        rights.edit = rights.edit and not rows[result.id]["canonical"]
        rights.share = can_share
        result.can_edit = rights.edit
        result.permissions = rights
        if editor:
            result.policy_version = str(ctx.workspace["policy"])
            result.grants = grants.get(result.id, [])
    if by_id:
        comments = await ctx.db.all(
            """SELECT id,entry_id,author,body,created_at FROM space.entry_comments
            WHERE space_id=:s AND entry_id=ANY(CAST(:ids AS uuid[])) ORDER BY created_at,id""",
            s=space,
            ids=list(by_id),
        )
        for c in comments:
            by_id[c["entry_id"]].comments.append(
                EntryComment(
                    id=c["id"], author=c["author"], text=c["body"], created_at=c["created_at"]
                )
            )
    return response


@router.get("/spaces/{space}/recycle-bin", operation_id="listRecycled")
async def recycled(ctx: Ctx, space: Id, query: Annotated[BinQuery, Query()]) -> Result[list[Entry]]:
    require(await workspace(ctx, space))
    rows = await tree(ctx, space)
    items = [
        entry(rows, r, True)
        for r in rows.values()
        if r["recycled_at"] and (not query.kind or query.kind == r["kind"])
    ]
    items.sort(key=lambda x: str(x.recycled_at), reverse=True)
    return page(ctx, query, items)


def validate_name(name: str) -> str:
    key = normalize(name)
    require(
        key not in {"", ".", ".."} and name.isprintable() and "/" not in name and "\\" not in name,
        422,
        "invalid_name",
    )
    return key


def siblings(
    rows: dict[UUID, RowMapping], parent: UUID | None, skip: set[UUID]
) -> list[RowMapping]:
    path = ancestry(rows, parent)
    require(not any(c.id in skip for c in path), 409, "folder_cycle")
    return [
        r
        for k, r in rows.items()
        if k not in skip and not r["recycled_at"] and r["parent_id"] == parent
    ]


def check_names(existing: list[RowMapping], keys: list[str]) -> int:
    names = {row["name_key"] for row in existing}
    require(len(set(keys)) == len(keys) and not names.intersection(keys), 409, "name_conflict")
    return max((int(row["position"]) for row in existing), default=0) + 1


async def target_check(ctx: Context, space: UUID, kind: Kind, target: UUID | None) -> None:
    queries = {
        "task": "SELECT 1 FROM work.tasks WHERE space_id=:s AND id=:id AND recycled_at IS NULL",
        "file": "SELECT 1 FROM media.files WHERE space_id=:s AND id=:id AND head IS NOT NULL",
        "document": "SELECT 1 FROM studio.documents WHERE space_id=:s AND id=:id",
        "group": "SELECT 1 FROM studio.document_groups WHERE space_id=:s AND id=:id",
    }
    require((kind in queries) == bool(target), 422, "invalid_reference")
    if target:
        await ctx.db.one(queries[kind], s=space, id=target)


async def record(
    ctx: Context,
    op: str,
    space: UUID,
    subject: UUID,
    body: Model,
    source: UUID,
    reason: str | None = None,
) -> Result[Receipt]:
    receipt = await ctx.commit_record(
        op,
        command(source, body),
        subject=subject,
        space_id=space,
        directory_id=subject,
        reason=reason,
        event="directory.changed",
    )
    return ctx.result(receipt, receipt)


@router.post("/entries/{entry}/comments", operation_id="commentOnEntry", status_code=201)
async def comment(ctx: Ctx, entry: Id, body: CommentBody) -> Result[Receipt]:
    await load_policy(ctx)
    space = (await ctx.db.one("SELECT space_id FROM space.entries WHERE id=:e", e=entry))[
        "space_id"
    ]
    rows = await tree(ctx, space)
    await authorize_entry(ctx, space, rows, entry, "comment")
    row = rows[entry]
    require(row["target"] or row["kind"] in {"folder", "note", "url"}, 404, "unavailable")
    if prior := await ctx.previous("commentOnEntry", command(entry, body)):
        return ctx.result(prior, prior)
    require(body.text.strip(), 422, "empty_comment")
    await ctx.db.run(
        """INSERT INTO space.entry_comments(workspace_id,space_id,entry_id,author,request_id,body)
        VALUES(org.scope(),:s,:e,org.actor(),:rid,:text)""",
        s=space,
        e=entry,
        rid=ctx.request_id,
        text=body.text.strip(),
    )
    return await record(ctx, "commentOnEntry", space, entry, body, entry)


def check_fields(kind: str, body: EntryFields) -> None:
    require(
        (kind == "note") == (body.body is not None) and (kind == "url") == (body.url is not None),
        422,
        "invalid_fields",
    )


@router.post("/spaces/{space}/entries", operation_id="createEntry", status_code=201)
async def create(ctx: Ctx, space: Id, body: NewEntry) -> Result[Receipt]:
    rows = await tree(ctx, space)
    await authorize_entry(ctx, space, rows, body.parent_id, body.kind)
    if prior := await ctx.previous("createEntry", command(space, body)):
        return ctx.result(prior, prior)
    check_fields(body.kind, body)
    await target_check(ctx, space, body.kind, body.target_id)
    key = validate_name(body.name)
    pos = check_names(siblings(rows, body.parent_id, set()), [key])
    row = await ctx.db.one(
        """INSERT INTO space.entries(workspace_id,space_id,parent_id,kind,name,name_key,position,body,url,
    task_id,file_id,document_id,group_id) VALUES(org.scope(),:s,:parent,:kind,:name,:key,:pos,:body,:url,:task,:file,:doc,:group) RETURNING id""",
        s=space,
        parent=body.parent_id,
        kind=body.kind,
        name=body.name,
        key=key,
        pos=pos,
        body=body.body,
        url=outbound(body.url),
        task=body.target_id if body.kind == "task" else None,
        file=body.target_id if body.kind == "file" else None,
        doc=body.target_id if body.kind == "document" else None,
        group=body.target_id if body.kind == "group" else None,
    )
    return await record(ctx, "createEntry", space, row["id"], body, space)


def selected(
    rows: dict[UUID, RowMapping], key: UUID, body: Proposal, *, removed: bool = False
) -> RowMapping:
    require(key in rows and bool(rows[key]["recycled_at"]) == removed, 404, "unavailable")
    row = rows[key]
    check_version(row["version"], body.base_version)
    return row


@router.patch("/entries/{entry}", operation_id="editEntry")
async def edit(ctx: Ctx, entry: Id, body: PatchEntry) -> Result[Receipt]:
    await load_policy(ctx)
    space = (await ctx.db.one("SELECT space_id FROM space.entries WHERE id=:id", id=entry))[
        "space_id"
    ]
    rows = await tree(ctx, space)
    await authorize_entry(ctx, space, rows, entry)
    if prior := await ctx.previous("editEntry", command(entry, body)):
        return ctx.result(prior, prior)
    r = selected(rows, entry, body)
    require(not r["canonical"], 409, "use_document_settings")
    await target_check(ctx, space, r["kind"], r["target"])
    require(
        body.model_fields_set - {"base_version"}
        and None not in body.model_dump(exclude_unset=True).values()
        and (body.body is None or r["kind"] == "note")
        and (body.url is None or r["kind"] == "url"),
        422,
        "invalid_fields",
    )
    name = body.name or r["name"]
    key = validate_name(name)
    check_names(siblings(rows, r["parent_id"], {entry}), [key])
    await ctx.db.run(
        """UPDATE space.entries SET name=:n,name_key=:key,body=coalesce(:body,body),url=coalesce(:url,url),
                      version=version+1,updated_at=clock_timestamp() WHERE id=:id""",
        id=entry,
        n=name,
        key=key,
        body=body.body,
        url=outbound(body.url),
    )
    return await record(ctx, "editEntry", space, entry, body, entry)


async def place(
    ctx: Context,
    row: RowMapping,
    destination: UUID | None,
    pos: int,
    fields: EntryFields | None = None,
) -> None:
    if fields:
        await ctx.db.run(
            """UPDATE space.entries SET parent_id=:dest,position=:pos,name=:name,name_key=:key,body=:body,url=:url,
                     version=version+1,updated_at=clock_timestamp() WHERE id=:id""",
            dest=destination,
            pos=pos,
            id=row["id"],
            name=fields.name,
            key=validate_name(fields.name),
            body=fields.body,
            url=outbound(fields.url),
        )
    elif (row["parent_id"], row["position"]) != (destination, pos):
        await ctx.db.run(
            """UPDATE space.entries SET parent_id=:dest,position=:pos,version=version+1,
                       updated_at=clock_timestamp() WHERE id=:id""",
            dest=destination,
            pos=pos,
            id=row["id"],
        )


@router.post("/spaces/{space}/entry-moves", operation_id="moveEntries")
async def move(ctx: Ctx, space: Id, body: Move) -> Result[Receipt]:
    rows = await tree(ctx, space)
    await authorize_entry(ctx, space, rows, body.destination)
    if prior := await ctx.previous("moveEntries", command(space, body)):
        return ctx.result(prior, prior)
    moving = [selected(rows, item.id, item) for item in body.entries]
    require(not any(r["canonical"] for r in moving), 409, "use_document_settings")
    ids = {r["id"] for r in moving}
    require(len(ids) == len(moving), 422, "duplicate_selection")
    if not await workspace(ctx, space):
        grants = await direct_grants(ctx, space, False)
        dest_rights = permission(rows, grants, body.destination, False)
        for row in rows.values():
            if row["recycled_at"]:
                continue
            if row["id"] in ids or any(
                parent.id in ids for parent in ancestry(rows, row["parent_id"])
            ):
                require(permission(rows, grants, row["id"], False).edit)
                if row["kind"] in ("document", "group"):
                    require(dest_rights.create_module)
                if row["kind"] == "file":
                    require(dest_rights.upload)
    for item, r in zip(body.entries, moving, strict=True):
        require(r["parent_id"] == item.parent_id, 409, "parent_changed")
        require(
            not any(c.id in ids for c in ancestry(rows, item.parent_id)), 422, "nested_selection"
        )
        await target_check(ctx, space, r["kind"], r["target"])
    dest = siblings(rows, body.destination, ids)
    changes = {item.id: item.fields for item in body.entries if item.fields}
    keys = []
    for r in moving:
        if fields := changes.get(r["id"]):
            check_fields(r["kind"], fields)
            keys.append(validate_name(fields.name))
        else:
            keys.append(r["name_key"])
    check_names(dest, keys)
    order = [r["id"] for r in dest]
    require(body.after is None or body.after in order, 409, "order_changed")
    index = order.index(body.after) + 1 if body.after else 0
    require((order[index] if index < len(order) else None) == body.before, 409, "order_changed")
    for pos, row in enumerate(dest[:index] + moving + dest[index:], 1):
        await place(ctx, row, body.destination, pos, changes.get(row["id"]))
    return await record(ctx, "moveEntries", space, moving[0]["id"], body, space)


@router.post("/spaces/{space}/recycle-bin", operation_id="recycleItem")
async def recycle(ctx: Ctx, space: Id, body: Recycle) -> Result[Receipt]:
    rows = await tree(ctx, space)
    if prior := await ctx.previous("recycleItem", command(space, body)):
        await workspace(ctx, space)
        return ctx.result(prior, prior)
    await authorize_entry(ctx, space, rows, body.id)
    r = selected(rows, body.id, body)
    require(not r["canonical"], 409, "use_document_settings")
    require(r["kind"] == body.kind and body.reason.strip(), 422, "invalid_removal")
    if not await workspace(ctx, space):
        await target_check(ctx, space, r["kind"], r["target"])
    children = siblings(rows, body.id, set()) if body.kind == "folder" else []
    if children and not await workspace(ctx, space):
        grants = await direct_grants(ctx, space, False)
        dest_rights = permission(rows, grants, r["parent_id"], False)
        require(dest_rights.edit)
        for child in children:
            require(permission(rows, grants, child["id"], False).edit)
            require(not child["canonical"], 409, "use_document_settings")
            if child["kind"] in ("document", "group"):
                require(dest_rights.create_module)
            if child["kind"] == "file":
                require(dest_rights.upload)
    pos = check_names(siblings(rows, r["parent_id"], {body.id}), [c["name_key"] for c in children])
    await ctx.db.run(
        """UPDATE space.entries SET recycled_at=clock_timestamp(),version=version+1,
                      updated_at=clock_timestamp() WHERE id=:id""",
        id=body.id,
    )
    for i, child in enumerate(children, pos):
        await place(ctx, child, r["parent_id"], i)
    return await record(ctx, "recycleItem", space, body.id, body, space, body.reason)


@router.post("/spaces/{space}/recycle-bin/{item}/restore", operation_id="restoreItem")
async def restore(ctx: Ctx, space: Id, item: Id, body: Restore) -> Result[Receipt]:
    await workspace(ctx, space, write=True)
    inputs = (space, item, body.model_dump(mode="json"))
    if prior := await ctx.previous("restoreItem", inputs):
        return ctx.result(prior, prior)
    rows = await tree(ctx, space)
    r = selected(rows, item, body, removed=True)
    await target_check(ctx, space, r["kind"], r["target"])
    key = validate_name(body.name)
    pos = check_names(siblings(rows, body.parent_id, {item}), [key])
    await ctx.db.run(
        """UPDATE space.entries SET parent_id=:dest,position=:pos,name=:name,name_key=:key,recycled_at=NULL,
                       version=version+1,updated_at=clock_timestamp() WHERE id=:id""",
        id=item,
        dest=body.parent_id,
        pos=pos,
        name=body.name,
        key=key,
    )
    receipt = await ctx.commit_record(
        "restoreItem",
        inputs,
        subject=item,
        space_id=space,
        directory_id=item,
        event="directory.changed",
    )
    return ctx.result(receipt, receipt)
