"""Personal board mutations never write through a source link."""

import json
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import Context, Ctx, Day, Id, Model, Name, Result, check_version, require
from .locations import cards
from .policy import load_policy
from .reviews import Proposal, Search, page
from .tasks import command

router = APIRouter(tags=["personal boards"])
Kind = Literal[
    "note", "date", "folder", "task", "project", "division", "person", "artwork", "module"
]
Folder = Annotated[str, Field(max_length=120)]


class BoardName(Model):
    title: Name
    folder: Folder = ""


class BoardList(Search):
    include_removed: bool = Field(default=False, strict=False)
    folder: Folder | None = None


class BoardCard(BoardName):
    id: UUID
    version: str
    removed: bool
    changed_at: datetime | None
    undo_label: str | None
    redo_label: str | None


class Card(Model):
    id: Id
    kind: Kind
    parent_id: Id | None = None
    source_id: Id | None = None
    title: str = Field(default="", max_length=1000)
    day: Day | None = None
    x: int = Field(ge=0, le=1000)
    y: int = Field(ge=0, le=1800)


class OpenCard(Card):
    source_title: str | None
    file_version: UUID | None = None
    progress: int | None = None


class Edge(Model):
    a: Id
    b: Id


class Board(BoardCard):
    cards: list[OpenCard]
    edges: list[Edge]


class Rename(BoardName):
    action: Literal["rename"]


class SaveCard(Model):
    action: Literal["add", "edit"]
    card: Card


class RemoveCard(Model):
    action: Literal["remove"]
    card_id: Id


class Connect(Edge):
    action: Literal["connect", "disconnect"]


class Archive(Model):
    action: Literal["archive", "restore"]


class Reverse(Model):
    action: Literal["undo", "redo"]


Action = Rename | SaveCard | RemoveCard | Connect | Archive


class Inverse(Model):
    # Only the server can supply the old containment and edge information.
    change: Annotated[Action, Field(discriminator="action")]
    children: list[Id] = Field(default_factory=list)
    edges: list[Edge] = Field(default_factory=list)


class BoardEdit(Proposal):
    change: Annotated[Action | Reverse, Field(discriminator="action")]


COLUMNS = """SELECT id,title,folder,version::text,removed_at IS NOT NULL AS removed,changed_at,
    (SELECT label FROM work.board_changes WHERE board_id=p.id AND version=p.undo_head) AS undo_label,
    (SELECT label FROM work.board_changes WHERE board_id=p.id AND version=p.redo_head) AS redo_label
    FROM work.personal_boards p"""


@router.get("/me/boards", operation_id="listBoards")
async def listing(ctx: Ctx, query: Annotated[BoardList, Query()]) -> Result[list[BoardCard]]:
    rows = await ctx.db.all(
        COLUMNS + " WHERE (:removed OR removed_at IS NULL) ORDER BY lower(folder),lower(title),id",
        removed=query.include_removed,
    )
    return page(
        ctx,
        query,
        [
            BoardCard.model_validate(dict(r))
            for r in rows
            if (query.folder is None or query.folder == r["folder"])
            and query.search.casefold() in r["title"].casefold()
        ],
    )


async def sources(
    ctx: Context, items: list[Card]
) -> dict[tuple[str, UUID], tuple[str, UUID | None, int | None]]:
    policy = await load_policy(ctx)
    result: dict[tuple[str, UUID], tuple[str, UUID | None, int | None]] = {}
    by_kind: dict[str, set[UUID]] = {}
    for item in items:
        if item.source_id:
            by_kind.setdefault(item.kind, set()).add(item.source_id)
    for project in by_kind.get("project", set()):
        if policy.visible(project, ctx.person):
            result["project", project] = (policy.path(project), None, None)
    for person in by_kind.get("person", set()):
        if person in policy.people:
            result["person", person] = (policy.people[person]["display_name"], None, None)
    if "division" in by_kind:
        for view in await cards(ctx, policy):
            if view.division_id and view.division_id in by_kind["division"]:
                result["division", view.division_id] = (view.name, None, None)
    lookups = {
        "module": "SELECT id,title FROM studio.documents WHERE id=ANY(CAST(:ids AS uuid[]))",
        "artwork": "SELECT id,name title,head FROM media.files WHERE head IS NOT NULL AND id=ANY(CAST(:ids AS uuid[]))",
        "task": """SELECT t.id,t.title, CASE WHEN t.completed_at IS NOT NULL THEN 100 ELSE coalesce(t.progress_override,
        (SELECT round(100.0*count(checked_at)/nullif(count(*),0))::int FROM work.checklist_items i
         WHERE i.workspace_id=t.workspace_id AND i.task_id=t.id AND i.removed_at IS NULL),0) END progress
        FROM work.tasks t WHERE recycled_at IS NULL AND t.id=ANY(CAST(:ids AS uuid[]))""",
    }
    for kind, stmt in lookups.items():
        if kind in by_kind:
            for row in await ctx.db.all(stmt, ids=list(by_kind[kind])):
                result[kind, row["id"]] = (row["title"], row.get("head"), row.get("progress"))
    return result


async def load(ctx: Context, board: UUID, allow_removed: bool = False) -> Board:
    info = await ctx.db.one(COLUMNS + " WHERE id=:b", b=board)
    if info["removed"]:
        require(allow_removed, 404, "unavailable")
        return Board(**dict(info), cards=[], edges=[])
    rows = await ctx.db.all(
        """SELECT id,kind,parent_id,source_id,title,day,x,y FROM work.cards
        WHERE board_id=:b ORDER BY y,x,id""",
        b=board,
    )
    entries = [Card.model_validate(dict(r)) for r in rows]
    visible = await sources(ctx, entries)
    result = []
    for card in entries:
        source = visible.get((card.kind, card.source_id)) if card.source_id else None
        fields = card.model_dump(exclude={"source_id"})
        result.append(
            OpenCard(
                **fields,
                source_id=card.source_id if source else None,
                source_title=source[0] if source else None,
                file_version=source[1] if source else None,
                progress=source[2] if source else None,
            )
        )
    edges = await ctx.db.all(
        "SELECT a,b FROM work.card_edges WHERE board_id=:b ORDER BY a,b", b=board
    )
    return Board(**dict(info), cards=result, edges=[Edge.model_validate(dict(e)) for e in edges])


@router.get("/me/boards/{board}", operation_id="getBoard")
async def get(ctx: Ctx, board: Id) -> Result[Board]:
    return ctx.result(await load(ctx, board))


async def finish(
    ctx: Context,
    board: UUID,
    body: BoardEdit | BoardName,
    op: str,
    inputs: object,
    inverse: Inverse,
    label: str,
    prior: int | None = None,
) -> Result[Board]:
    await ctx.db.run(
        """INSERT INTO work.board_changes(workspace_id,owner_id,board_id,version,request_id,changes,
       inverse,label,prior)
       SELECT org.scope(),org.actor(),id,version,:rid,CAST(:data AS jsonb),CAST(:inverse AS jsonb),
       :label,:prior FROM work.personal_boards WHERE id=:b""",
        b=board,
        rid=ctx.request_id,
        data=body.model_dump_json(),
        inverse=inverse.model_dump_json(),
        label=label,
        prior=prior,
    )
    saved = await load(ctx, board, True)
    receipt = await ctx.commit_record(
        op, inputs, subject=board, board_id=board, version=saved.version
    )
    return ctx.result(saved, receipt)


class BoardSeed(BoardName):
    cards: list[Card] = Field(default_factory=list, max_length=2000)
    edges: list[Edge] = Field(default_factory=list, max_length=10000)


async def restore_cards(ctx: Context, board: UUID, body: BoardSeed) -> None:
    by_id = {c.id: c for c in body.cards}
    require(len(by_id) == len(body.cards), 422, "duplicate_card")
    visible = await sources(ctx, body.cards)
    for card in body.cards:
        if card.kind in ("note", "folder", "date"):
            require(card.title.strip() and not card.source_id, 422, "invalid_card")
            require(card.kind != "date" or card.day is not None, 422, "date_required")
        else:
            require(card.source_id and (card.kind, card.source_id) in visible, 404, "unavailable")
        parent = card.parent_id
        seen = {card.id}
        while parent:
            require(
                parent not in seen and parent in by_id and by_id[parent].kind == "folder",
                422,
                "invalid_parent",
            )
            seen.add(parent)
            parent = by_id[parent].parent_id
    links = {tuple(sorted((e.a, e.b))) for e in body.edges}
    require(
        len(links) == len(body.edges)
        and all(a != b and a in by_id and b in by_id for a, b in links),
        422,
        "invalid_edge",
    )
    await ctx.db.run(
        """INSERT INTO work.cards(workspace_id,owner_id,board_id,id,parent_id,source_id,title,kind,day,x,y)
       SELECT org.scope(),org.actor(),:board,id,parent_id,source_id,title,kind,day,x,y
       FROM jsonb_to_recordset(CAST(:cards AS jsonb)) AS c(id uuid,parent_id uuid,source_id uuid,title text,kind text,day date,x int,y int)""",
        board=board,
        cards=json.dumps([card.model_dump(mode="json") for card in body.cards]),
    )
    if links:
        await ctx.db.run(
            """INSERT INTO work.card_edges(workspace_id,owner_id,board_id,a,b)
            SELECT org.scope(),org.actor(),:board,a,b FROM jsonb_to_recordset(CAST(:links AS jsonb)) AS pair(a uuid,b uuid)""",
            board=board,
            links=json.dumps([{"a": str(a), "b": str(b)} for a, b in links]),
        )


@router.post("/me/boards", operation_id="createBoard", status_code=201)
async def create(ctx: Ctx, body: BoardSeed) -> Result[Board]:
    op = "createBoard"
    inputs = command(ctx.person, body)
    if prior := await ctx.previous(op, inputs):
        assert prior.board_id
        return ctx.result(await load(ctx, prior.board_id, True), prior)
    row = await ctx.db.one(
        """INSERT INTO work.personal_boards(workspace_id,owner_id,title,folder,undo_head,changed_at)
       VALUES(org.scope(),org.actor(),:title,:folder,1,clock_timestamp()) RETURNING id""",
        title=body.title,
        folder=body.folder,
    )
    if body.cards or body.edges:
        await restore_cards(ctx, row["id"], body)
    return await finish(
        ctx,
        row["id"],
        BoardName(title=body.title, folder=body.folder),
        op,
        inputs,
        Inverse(change=Archive(action="archive")),
        "board edit",
    )


async def save_card(
    ctx: Context, board: UUID, change: SaveCard, items: dict[UUID, RowMapping]
) -> None:
    data = change.card
    old = items.get(data.id)
    if change.action == "add":
        require(old is None and len(items) < 2000, 409, "card_unavailable")
    else:
        require(old and old["kind"] == data.kind, 409, "card_changed")
    require(data.kind != "date" or data.day is not None, 422, "date_required")
    if data.kind in ("note", "folder", "date"):
        require(data.title.strip() and not data.source_id, 422, "invalid_card")
    else:
        require(
            data.source_id and (data.kind, data.source_id) in await sources(ctx, [data]),
            404,
            "unavailable",
        )
    parent = data.parent_id
    seen = {data.id}
    while parent:
        require(
            parent in items and items[parent]["kind"] == "folder" and parent not in seen,
            422,
            "invalid_parent",
        )
        seen.add(parent)
        parent = items[parent]["parent_id"]
    if old:
        await ctx.db.run(
            """UPDATE work.cards SET parent_id=:parent_id,source_id=:source_id,title=:title,day=:day,x=:x,y=:y
              WHERE board_id=:board AND id=:id""",
            board=board,
            **data.model_dump(exclude={"kind"}),
        )
    else:
        await ctx.db.run(
            """INSERT INTO work.cards(workspace_id,owner_id,board_id,id,parent_id,source_id,title,kind,day,x,y)
             VALUES(org.scope(),org.actor(),:board,:id,:parent_id,:source_id,:title,:kind,:day,:x,:y)""",
            board=board,
            **data.model_dump(),
        )


async def apply_change(
    ctx: Context, board: UUID, selected: Inverse, current: RowMapping
) -> tuple[Inverse, str]:
    change = selected.change
    if isinstance(change, Archive):
        return Inverse(
            change=Archive(action="restore" if change.action == "archive" else "archive")
        ), "board removal"
    if isinstance(change, Rename):
        return Inverse(
            change=Rename(action="rename", title=current["title"], folder=current["folder"])
        ), "board edit"
    items = {
        r["id"]: r
        for r in await ctx.db.all(
            "SELECT id,kind,parent_id,source_id,title,day,x,y FROM work.cards WHERE board_id=:b",
            b=board,
        )
    }
    if isinstance(change, SaveCard):
        card = change.card
        await save_card(ctx, board, change, items)
        if change.action == "edit":
            old = Card.model_validate(dict(items[card.id]))
            label = "card move" if (old.x, old.y) != (card.x, card.y) else "card edit"
            return Inverse(change=SaveCard(action="edit", card=old)), label
        if selected.children:
            await ctx.db.run(
                """UPDATE work.cards SET parent_id=:parent WHERE board_id=:b
                AND id=ANY(CAST(:children AS uuid[]))""",
                parent=card.id,
                b=board,
                children=selected.children,
            )
        if selected.edges:
            await ctx.db.run(
                """INSERT INTO work.card_edges(workspace_id,owner_id,board_id,a,b)
                SELECT org.scope(),org.actor(),:board,a,b FROM jsonb_to_recordset(CAST(:edges AS jsonb)) AS e(a uuid,b uuid)""",
                board=board,
                edges=json.dumps(selected.model_dump(mode="json")["edges"]),
            )
        return Inverse(change=RemoveCard(action="remove", card_id=card.id)), "card edit"
    if isinstance(change, RemoveCard):
        require(change.card_id in items, 404, "unavailable")
        deleted = Card.model_validate(dict(items[change.card_id]))
        children = [c["id"] for c in items.values() if c["parent_id"] == deleted.id]
        edges = await ctx.db.all(
            "SELECT a,b FROM work.card_edges WHERE board_id=:b AND (a=:i OR b=:i)",
            b=board,
            i=deleted.id,
        )
        await ctx.db.run(
            "UPDATE work.cards SET parent_id=:parent WHERE board_id=:b AND parent_id=:i",
            parent=deleted.parent_id,
            b=board,
            i=deleted.id,
        )
        await ctx.db.run(
            "DELETE FROM work.cards WHERE board_id=:b AND id=:i", b=board, i=deleted.id
        )
        return Inverse(
            change=SaveCard(action="add", card=deleted),
            children=children,
            edges=[Edge.model_validate(dict(e)) for e in edges],
        ), "card edit"
    a, b = sorted([change.a, change.b])
    require(a != b and a in items and b in items, 422, "invalid_edge")
    if change.action == "connect":
        total = await ctx.db.one(
            "SELECT count(*) n FROM work.card_edges WHERE board_id=:id", id=board
        )
        require(total["n"] < 10000, 409, "board_full")
        row = await ctx.db.optional(
            """INSERT INTO work.card_edges(workspace_id,owner_id,board_id,a,b)
            VALUES(org.scope(),org.actor(),:id,:a,:b) ON CONFLICT DO NOTHING RETURNING a""",
            id=board,
            a=a,
            b=b,
        )
    else:
        row = await ctx.db.optional(
            "DELETE FROM work.card_edges WHERE board_id=:id AND a=:a AND b=:b RETURNING a",
            id=board,
            a=a,
            b=b,
        )
    require(row, 409, "connection_changed")
    return Inverse(
        change=Connect(action="disconnect" if change.action == "connect" else "connect", a=a, b=b)
    ), "card connection"


@router.patch("/me/boards/{board}", operation_id="editBoard")
async def change_board(ctx: Ctx, board: Id, body: BoardEdit) -> Result[Board]:
    inputs = command(board, body)
    op = "editBoard"
    if prior := await ctx.previous(op, inputs):
        return ctx.result(await load(ctx, board, True), prior)
    current = await ctx.db.one(
        """SELECT title,folder,version::text,removed_at,undo_head,redo_head
        FROM work.personal_boards WHERE id=:b FOR UPDATE""",
        b=board,
    )
    check_version(current["version"], body.base_version)
    undo, redo = current["undo_head"], current["redo_head"]
    version = int(current["version"]) + 1
    label = ""
    if isinstance(body.change, Reverse):
        backward = body.change.action == "undo"
        head = undo if backward else redo
        require(head is not None, 409, "history_changed")
        step = await ctx.db.one(
            """SELECT inverse,prior,label FROM work.board_changes WHERE board_id=:b AND version=:v""",
            b=board,
            v=head,
        )
        selected = Inverse.model_validate(step["inverse"])
        label = step["label"]
        if backward:
            previous, undo, redo = redo, step["prior"], version
        else:
            previous, undo, redo = undo, version, step["prior"]
    else:
        selected = Inverse(change=body.change)
        previous, undo, redo = undo, version, None
    change = selected.change
    restore = isinstance(change, Archive) and change.action == "restore"
    require((current["removed_at"] is not None) == restore, 404, "unavailable")
    inverse, description = await apply_change(ctx, board, selected, current)
    await ctx.db.run(
        """UPDATE work.personal_boards SET version=version+1,title=:title,folder=:folder,
        changed_at=clock_timestamp(), removed_at=CASE WHEN :archive THEN now() END,
        undo_head=:undo,redo_head=:redo WHERE id=:b""",
        b=board,
        title=change.title if isinstance(change, Rename) else current["title"],
        folder=change.folder if isinstance(change, Rename) else current["folder"],
        archive=isinstance(change, Archive) and change.action == "archive",
        undo=undo,
        redo=redo,
    )
    return await finish(ctx, board, body, op, inputs, inverse, label or description, previous)
