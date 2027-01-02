"""Creative groups and their independently authorized editor slots."""

from typing import Annotated, Literal, get_args
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field

from .core import Context, Ctx, Id, Model, Name, Result, check_version, require
from .cuts import Cut
from .mood import Mood
from .policy import load_policy
from .reviews import Proposal, Search, page
from .story import Story
from .studio import COLUMNS, DocumentCard, card, empty, insert_document
from .studio_catalog import register_entry, rename_entry
from .tasks import command
from .tool_access import Access, Tab, Tool, matrix, permission
from .writing import new_writing

router = APIRouter(tags=["studio"])


class GroupQuery(Search):
    kind: Tool | None = None


class NewGroup(Model):
    parent_id: Id | None = None
    kind: Tool
    title: Name
    slots: list[Literal["sheets", "story", "edit", "mood", "write", "word", "slides"]] = Field(
        default_factory=list, max_length=5
    )


class GroupEdit(Proposal):
    title: Name


class Group(Model):
    id: UUID
    project_id: UUID | None
    space_id: UUID
    title: str
    kind: Tool
    version: str
    can_edit: bool
    tabs: list[Access]
    documents: list[DocumentCard]


class SelectTab(Model):
    tab: Tab | None = None


async def location(ctx: Context, space: UUID) -> UUID | None:
    policy = await load_policy(ctx)
    row = await ctx.db.one(
        """SELECT project_id FROM space.spaces WHERE id=:s
        AND (project_id IS NOT NULL OR person_id=org.actor())""",
        s=space,
    )
    project: UUID | None = row["project_id"]
    if project:
        policy.project(ctx, project)
    return project


async def group_access(ctx: Context, project: UUID | None) -> list[Access]:
    if project:
        return (await matrix(ctx, await load_policy(ctx), project)).resolve(ctx.person)
    # Only the owner can see a personal group. A grant to one document
    # does not grant a view of its siblings or access to this group.
    return [
        Access(tab=tab, level="edit", create_module=True, reason="assigned")
        for tab in get_args(Tab)
    ]


async def read(ctx: Context, key: UUID, tab: Tab | None = None) -> Group:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM studio.document_groups WHERE id=:id", id=key)
    require(row["project_id"] or row["owner_id"] == ctx.person, 404, "unavailable")
    rights = await group_access(ctx, row["project_id"])
    tabs = [t for t in rights if t.tab.startswith(row["kind"] + "/") and t.level != "off"]
    require(tabs and (not tab or any(t.tab == tab for t in tabs)), 404, "unavailable")
    docs = await ctx.db.all(
        COLUMNS
        + """ FROM studio.documents d WHERE group_id=:id AND
        (CAST(:tab AS text) IS NULL OR d.tab=:tab) ORDER BY d.slot,d.id""",
        id=key,
        tab=tab,
    )
    return Group(
        id=key,
        project_id=row["project_id"],
        space_id=row["space_id"],
        title=row["title"],
        kind=row["kind"],
        version=str(row["version"]),
        can_edit=any(t.level == "edit" and t.create_module for t in tabs),
        tabs=tabs,
        documents=[card(ctx, d) for d in docs],
    )


@router.get("/spaces/{space}/document-groups", operation_id="listGroups")
async def listing(
    ctx: Ctx, space: Id, query: Annotated[GroupQuery, Query()]
) -> Result[list[Group]]:
    project = await location(ctx, space)
    rights = await group_access(ctx, project)
    rows = await ctx.db.all(
        """SELECT * FROM studio.document_groups WHERE space_id=:s
        AND (CAST(:kind AS text) IS NULL OR kind=:kind) AND strpos(lower(title),lower(:text))>0 ORDER BY title,id""",
        s=space,
        kind=query.kind,
        text=query.search,
    )
    groups = []
    for row in rows:
        tabs = [t for t in rights if t.tab.startswith(row["kind"] + "/") and t.level != "off"]
        groups.append(
            Group(
                id=row["id"],
                project_id=project,
                space_id=space,
                title=row["title"],
                kind=row["kind"],
                version=str(row["version"]),
                can_edit=any(t.level == "edit" and t.create_module for t in tabs),
                tabs=tabs,
                documents=[],
            )
        )
    return page(ctx, query, groups)


@router.get("/document-groups/{group}", operation_id="getGroup")
async def group_info(ctx: Ctx, group: Id, query: Annotated[SelectTab, Query()]) -> Result[Group]:
    return ctx.result(await read(ctx, group, query.tab))


@router.post("/spaces/{space}/document-groups", operation_id="createGroup", status_code=201)
async def create(ctx: Ctx, space: Id, body: NewGroup) -> Result[Group]:
    project = await location(ctx, space)
    rights = await group_access(ctx, project)
    require(
        any(
            g.tab.startswith(body.kind + "/") and g.level == "edit" and g.create_module
            for g in rights
        )
    )
    inputs = command(space, body)
    if (prior := await ctx.previous("createGroup", inputs)) and prior.group_id:
        return ctx.result(await read(ctx, prior.group_id), prior)
    require(len(set(body.slots)) == len(body.slots), 422, "duplicate_slot")
    for slot in body.slots:
        require(
            (body.kind == "writer") == (slot in ("sheets", "mood", "write", "word", "slides")),
            422,
            "invalid_slot",
        )
        if not project:
            continue
        await permission(
            ctx,
            project,
            "writer/write"
            if slot == "write"
            else "writer/word"
            if slot == "word"
            else "writer/slides"
            if slot == "slides"
            else "writer/mood"
            if slot == "mood"
            else "writer/sheets"
            if body.kind == "writer"
            else "flow/edit"
            if slot == "edit"
            else "flow/story",
            create=True,
            edit=True,
        )
    row = await ctx.db.one(
        """INSERT INTO studio.document_groups(workspace_id,space_id,project_id,owner_id,title,kind)
         VALUES(org.scope(),:s,:p,org.actor(),:title,:kind) RETURNING id""",
        s=space,
        p=project,
        title=body.title,
        kind=body.kind,
    )
    key = row["id"]
    await register_entry(ctx, space, "group", key, body.title, body.parent_id)
    for slot in body.slots:
        await insert_document(
            ctx,
            space,
            project,
            key,
            body.title,
            Mood()
            if slot == "mood"
            else new_writing(slot)
            if slot in ("write", "word", "slides")
            else empty()
            if body.kind == "writer"
            else Cut()
            if slot == "edit"
            else Story(),
        )
    result = await read(ctx, key)
    receipt = await ctx.commit_record(
        "createGroup",
        inputs,
        subject=key,
        group_id=key,
        space_id=space,
        version=result.version,
        event="group.changed",
    )
    return ctx.result(result, receipt)


@router.patch("/document-groups/{group}", operation_id="editGroup")
async def edit(ctx: Ctx, group: Id, body: GroupEdit) -> Result[Group]:
    current = await read(ctx, group)
    require(current.can_edit)
    inputs = command(group, body)
    if prior := await ctx.previous("editGroup", inputs):
        return ctx.result(current, prior)
    check_version(current.version, body.base_version)
    await ctx.db.run(
        "UPDATE studio.document_groups SET title=:t,version=version+1 WHERE id=:g",
        t=body.title,
        g=group,
    )
    await rename_entry(ctx, "group", group, body.title)
    result = await read(ctx, group)
    receipt = await ctx.commit_record(
        "editGroup",
        inputs,
        subject=group,
        group_id=group,
        version=result.version,
        event="group.changed",
    )
    return ctx.result(result, receipt)
