"""Independent, directional references. Every lookup goes through both endpoint policies."""

from decimal import Decimal, localcontext
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header, Query
from pydantic import Field, StringConstraints
from sqlalchemy import RowMapping

from .connection_pins import PinChanges, PinnedLink, SourceEnd
from .core import Context, Ctx, Id, Model, Receipt, Result, Version, check_version, require
from .policy import load_policy
from .reviews import Page, Proposal, page
from .sources import occurrence
from .studio import read_doc
from .tasks import command, find

router = APIRouter(tags=["connections"])


class TaskEnd(Model):
    kind: Literal["task"]
    task_id: Id
    version: Version


class FileEnd(Model):
    kind: Literal["file"]
    file_id: Id
    version_id: Id


Caption = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
End = Annotated[SourceEnd | TaskEnd | FileEnd, Field(discriminator="kind")]


class NewConnection(Model):
    start: SourceEnd
    end: End
    category: Literal[
        "reference", "continuity", "adaptation", "cast", "props", "locations", "artwork"
    ]
    caption: Caption = ""


class PanelStep(PinnedLink):
    step: Literal[-1, 1]


class Rename(Proposal):
    caption: Caption
    neighbor: PanelStep | None = None


class Reference(NewConnection):
    id: UUID
    version: str
    start_label: str
    end_label: str
    can_edit: bool
    removed: bool


class MediaPlacement(Model):
    id: Id
    file_id: Id
    version_id: Id
    position: int
    stage: str
    first: int
    end: int


class LinkSource(Model):
    id: str
    document_id: UUID
    revision_id: UUID
    source_id: UUID
    kind: str
    label: str
    first_frame: int
    end_frame: int
    fps: int
    file_id: UUID | None
    version_id: UUID | None
    active: UUID | None
    offset: int | None
    speed_quarters: int
    takes: list[MediaPlacement]


# Project links are anchored to immutable revisions. Include a historical
# placement only for the exact source still referenced by a readable link.
# Never serialize a whole document, a pending edit or a hidden media file.
LINK_SOURCES = """
WITH pinned AS (
  SELECT document_id,revision_id,source_id FROM studio.reference_links
    WHERE project_id=:p AND NOT removed AND source_id IS NOT NULL
  UNION
  SELECT target_document,target_revision,target_source FROM studio.reference_links
    WHERE project_id=:p AND NOT removed AND target_source IS NOT NULL
), revisions AS (
  SELECT id document_id,head revision_id FROM studio.documents
    WHERE project_id=:p AND kind IN ('mood','script','cut')
  UNION SELECT document_id,revision_id FROM pinned
), saved AS (
  SELECT d.space_id,d.id document_id,r.id revision_id,d.kind,d.head,
      r.content->'clips' clips,r.content->'nodes' nodes
  FROM revisions a JOIN studio.documents d ON d.id=a.document_id
  JOIN studio.document_revisions r ON r.workspace_id=d.workspace_id
    AND r.document_id=d.id AND r.id=a.revision_id
  WHERE d.project_id=:p AND d.kind IN ('mood','script','cut')
)
SELECT s.document_id,s.revision_id,s.source_id,r.kind,s.label,s.first_frame,s.end_frame,s.fps,
  v.file_id,v.id version_id,CAST(n->>'active' AS uuid) active,
  CASE WHEN n->'trim'->>'take_id'=n->>'active' THEN CAST(n->'trim'->>'first' AS int) END AS offset,
  coalesce(CAST(n->>'speed_quarters' AS int),4) speed_quarters,
  ARRAY(SELECT jsonb_build_object('file_id',m.file_id,'version_id',m.id,'id',t->>'id',
     'position',i,'stage',coalesce(t->>'stage','Not Set'),'first',t->'first','end',t->'end')
   FROM jsonb_array_elements(n->'takes') WITH ORDINALITY AS media_rows(t,i)
   JOIN media.file_versions m ON m.space_id=r.space_id AND m.workspace_id=org.scope()
     AND m.id=CAST(t->>'version_id' AS uuid) AND m.file_id=CAST(t->>'file_id' AS uuid)
   ORDER BY i) takes
FROM saved r
LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN r.kind='mood' THEN r.nodes
    WHEN r.kind='cut' THEN r.clips END) item(n) ON true
JOIN studio.source_versions s ON s.document_id=r.document_id AND s.revision_id=r.revision_id
  AND (CASE WHEN r.kind='script' THEN s.kind='scene' ELSE s.source_id=CAST(n->>'id' AS uuid) END)
LEFT JOIN media.file_versions v ON v.space_id=r.space_id AND v.workspace_id=org.scope()
  AND v.id=CAST(n->'image'->>'version_id' AS uuid) AND v.file_id=CAST(n->'image'->>'file_id' AS uuid)
WHERE (r.kind!='mood' OR (n->>'kind'='image' AND v.still IS NOT NULL))
AND (r.revision_id=r.head OR EXISTS(SELECT 1 FROM pinned p
  WHERE (p.document_id,p.revision_id,p.source_id)=(s.document_id,s.revision_id,s.source_id)))
ORDER BY s.document_id,s.revision_id,s.position,s.source_id"""


@router.get("/projects/{project}/connection-sources", operation_id="listConnectionSources")
async def link_sources(
    ctx: Ctx, project: Id, query: Annotated[Page, Query()]
) -> Result[list[LinkSource]]:
    (await load_policy(ctx)).project(ctx, project)
    rows = await ctx.db.all(LINK_SOURCES, p=project)
    return page(
        ctx,
        query,
        [
            LinkSource(id=f"{r['document_id']}/{r['revision_id']}/{r['source_id']}", **dict(r))
            for r in rows
        ],
    )


class Filters(Page):
    document_id: Id | None = None
    source_id: Id | None = None
    task_id: Id | None = None
    file_id: Id | None = None


SELECT = """SELECT r.*,coalesce(a.label,d.title) start_label,coalesce(b.label,target.title,t.title,f.name) end_label,
    (r.actor=org.actor() OR :manager) AND space.tab_level(d.project_id,d.tab)=2 editable
    FROM studio.reference_links r
    JOIN studio.documents d ON d.id=r.document_id
    LEFT JOIN studio.documents target ON target.id=r.target_document
    LEFT JOIN studio.source_versions a ON (a.document_id,a.revision_id,a.source_id)=(r.document_id,r.revision_id,r.source_id)
    LEFT JOIN studio.source_versions b ON (b.document_id,b.revision_id,b.source_id)=(r.target_document,r.target_revision,r.target_source)
    LEFT JOIN work.tasks t ON t.id=r.task_id AND t.recycled_at IS NULL
    LEFT JOIN media.files f ON f.id=r.file_id
    WHERE coalesce(b.label,target.title,t.title,f.name) IS NOT NULL
      AND (r.source_id IS NULL OR a.source_id IS NOT NULL)
      AND (r.target_source IS NULL OR b.source_id IS NOT NULL)"""


def view(row: RowMapping) -> Reference:
    end: End
    if row["task_id"]:
        end = TaskEnd(kind="task", task_id=row["task_id"], version=str(row["task_version"]))
    elif row["file_id"]:
        end = FileEnd(kind="file", file_id=row["file_id"], version_id=row["file_version"])
    else:
        end = SourceEnd(
            kind="source",
            document_id=row["target_document"],
            revision_id=row["target_revision"],
            source_id=row["target_source"],
            frame=row["target_frame"],
        )
    return Reference(
        id=row["id"],
        version=str(row["version"]),
        category=row["category"],
        caption=row["caption"],
        start=SourceEnd(
            kind="source",
            document_id=row["document_id"],
            revision_id=row["revision_id"],
            source_id=row["source_id"],
            frame=row["start_frame"],
        ),
        end=end,
        start_label=row["start_label"],
        end_label=row["end_label"],
        can_edit=row["editable"] and not row["removed"],
        removed=row["removed"],
    )


async def read(ctx: Context, key: UUID) -> Reference:
    await load_policy(ctx)
    return view(await ctx.db.one(SELECT + " AND r.id=:id", manager=ctx.user["manage"], id=key))


@router.get("/projects/{project}/connections", operation_id="listConnections")
async def listing(
    ctx: Ctx, project: Id, query: Annotated[Filters, Query()]
) -> Result[list[Reference]]:
    (await load_policy(ctx)).project(ctx, project)
    rows = await ctx.db.all(
        SELECT
        + """ AND r.project_id=:p AND NOT r.removed
        AND (CAST(:task AS uuid) IS NULL OR r.task_id=:task)
        AND (CAST(:file AS uuid) IS NULL OR r.file_id=:file)
        AND (((CAST(:doc AS uuid) IS NULL OR r.document_id=:doc) AND (CAST(:s AS uuid) IS NULL OR r.source_id=:s))
         OR ((CAST(:doc AS uuid) IS NULL OR r.target_document=:doc) AND (CAST(:s AS uuid) IS NULL OR r.target_source=:s)))
        ORDER BY r.position,r.id""",
        manager=ctx.user["manage"],
        p=project,
        doc=query.document_id,
        s=query.source_id,
        file=query.file_id,
        task=query.task_id,
    )
    return page(ctx, query, [view(r) for r in rows])


async def source_check(ctx: Context, project: UUID, pin: SourceEnd, edit: bool) -> UUID:
    doc = await read_doc(ctx, pin.document_id)
    require(doc["project_id"] == project, 404, "unavailable")
    require(not edit or doc["can_edit"])
    if pin.source_id:
        source = await occurrence(ctx, pin.document_id, pin.revision_id, pin.source_id)
        if pin.frame is not None:
            require(
                doc["kind"] == "cut" and source.first_frame <= pin.frame < source.end_frame,
                422,
                "invalid_frame",
            )
    else:
        require(pin.frame is None, 422, "invalid_frame")
        await ctx.db.one(
            """SELECT id FROM studio.document_revisions
            WHERE document_id=:d AND id=:r""",
            d=pin.document_id,
            r=pin.revision_id,
        )
    space: UUID = doc["space_id"]
    return space


async def history(ctx: Context, item: Reference) -> None:
    await ctx.db.run(
        """INSERT INTO studio.reference_history(workspace_id,connection_id,version,actor,caption,removed,position)
         SELECT org.scope(),:key,:v,org.actor(),:caption,:removed,position
         FROM studio.reference_links WHERE id=:key""",
        key=item.id,
        v=int(item.version),
        caption=item.caption,
        removed=item.removed,
    )


async def record(ctx: Context, op: str, inputs: object, item: Reference) -> Receipt:
    await history(ctx, item)
    return await ctx.commit_record(
        op,
        inputs,
        subject=item.id,
        connection_id=item.id,
        document_id=item.start.document_id,
        revision_id=item.start.revision_id,
        version=item.version,
    )


@router.post("/projects/{project}/connections", operation_id="createConnection", status_code=201)
async def create(ctx: Ctx, project: Id, body: NewConnection) -> Result[Reference]:
    policy = await load_policy(ctx)
    require(not policy.project(ctx, project)["archived"], 409, "archived")
    start, end = body.start, body.end
    space = await source_check(ctx, project, start, True)
    inputs = command(project, body)
    if (old := await ctx.previous("createConnection", inputs)) and old.connection_id:
        return ctx.result(await read(ctx, old.connection_id), old)
    if isinstance(end, SourceEnd):
        require(start != end, 422, "same_endpoint")
        await source_check(ctx, project, end, False)
    elif isinstance(end, TaskEnd):
        task = await find(ctx, end.task_id)
        require(task.project_id == project, 404, "unavailable")
        check_version(task.version, end.version)
    else:
        await ctx.db.one(
            "SELECT 1 FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v",
            s=space,
            f=end.file_id,
            v=end.version_id,
        )
    saved = await insert_link(ctx, project, space, body)
    return ctx.result(saved, await record(ctx, "createConnection", inputs, saved))


async def insert_link(ctx: Context, project: UUID, space: UUID, body: NewConnection) -> Reference:
    start, end = body.start, body.end
    row = await ctx.db.optional(
        """INSERT INTO studio.reference_links(workspace_id,space_id,project_id,actor,document_id,revision_id,source_id,
        target_document,target_revision,target_source,task_id,task_version,file_id,file_version,category,caption,start_frame,target_frame)
        VALUES(org.scope(),:space,:p,org.actor(),:d,:r,:s,:td,:tr,:ts,:t,:tv,:f,:fv,:category,:caption,:sf,:ef)
        ON CONFLICT DO NOTHING RETURNING id""",
        space=space,
        p=project,
        d=start.document_id,
        sf=start.frame,
        ef=end.frame if isinstance(end, SourceEnd) else None,
        r=start.revision_id,
        s=start.source_id,
        td=end.document_id if isinstance(end, SourceEnd) else None,
        tr=end.revision_id if isinstance(end, SourceEnd) else None,
        ts=end.source_id if isinstance(end, SourceEnd) else None,
        t=end.task_id if isinstance(end, TaskEnd) else None,
        tv=int(end.version) if isinstance(end, TaskEnd) else None,
        f=end.file_id if isinstance(end, FileEnd) else None,
        fv=end.version_id if isinstance(end, FileEnd) else None,
        category=body.category,
        caption=body.caption,
    )
    require(row, 409, "duplicate_reference")
    assert row
    return await read(ctx, row["id"])


async def task_pins(
    ctx: Context, project: UUID, task: UUID, version: str, changes: PinChanges
) -> None:
    """Runs under the task create or edit transaction and receipt."""
    for existing in changes.remove:
        current = await read(ctx, existing.id)
        require(
            isinstance(current.end, TaskEnd)
            and current.end.task_id == task
            and not current.removed,
            404,
            "unavailable",
        )
        require(current.can_edit)
        check_version(current.version, existing.version)
        await ctx.db.one(
            """UPDATE studio.reference_links SET removed=true,version=version+1
            WHERE id=:id AND version=:v AND NOT removed RETURNING id""",
            id=current.id,
            v=int(existing.version),
        )
        await history(ctx, await read(ctx, current.id))
    for pin in changes.add:
        space = await source_check(ctx, project, pin, True)
        end = TaskEnd(kind="task", task_id=task, version=version)
        item = await insert_link(
            ctx, project, space, NewConnection(start=pin, end=end, category="reference")
        )
        await history(ctx, item)


async def panel_position(ctx: Context, project: UUID, key: UUID, neighbor: PanelStep) -> Decimal:
    # Lock the visible sequence in a fixed order. Move only the selected
    # panel, leaving the adjacent author's caption and version untouched.
    rows = await ctx.db.all(
        """SELECT r.id,r.version,r.position FROM studio.reference_links r
        JOIN studio.documents s ON s.id=r.document_id
        JOIN studio.documents e ON e.id=r.target_document
        WHERE r.project_id=:p AND NOT r.removed AND r.source_id IS NOT NULL
        AND r.target_source IS NOT NULL AND ((s.kind='mood' AND e.kind='cut')
          OR (s.kind='cut' AND e.kind='mood')) ORDER BY r.position,r.id FOR UPDATE OF r""",
        p=project,
    )
    index = next((i for i, row in enumerate(rows) if row["id"] == key), -1)
    dest = index + neighbor.step
    require(
        index >= 0 and 0 <= dest < len(rows) and rows[dest]["id"] == neighbor.id,
        409,
        "panel_order_changed",
    )
    check_version(str(rows[dest]["version"]), neighbor.version)
    pos: Decimal = rows[dest]["position"]
    nxt = dest + neighbor.step
    if not 0 <= nxt < len(rows):
        return pos + neighbor.step
    other: Decimal = rows[nxt]["position"]
    with localcontext() as context:
        context.prec = max(len(pos.as_tuple().digits), len(other.as_tuple().digits)) + 32
        midpoint = (pos + other) / 2
        require(midpoint not in (pos, other), 409, "panel_order_changed")
        return midpoint


async def change(ctx: Context, key: UUID, body: Rename | None, version: str) -> Result[Reference]:
    op = "editConnection" if body else "removeConnection"
    inputs = (
        command(key, body)
        if body and body.neighbor
        else (key, version, body.caption if body else None)
    )
    item = await read(ctx, key)
    doc = await read_doc(ctx, item.start.document_id)
    require(doc["can_edit"])
    require(
        not (await load_policy(ctx)).project(ctx, doc["project_id"])["archived"], 409, "archived"
    )
    if old := await ctx.previous(op, inputs):
        return ctx.result(item, old)
    require(not item.removed, 404, "unavailable")
    require(item.can_edit)
    check_version(item.version, version)
    position = None
    if body and body.neighbor:
        require(body.caption == item.caption, 422, "separate_caption_edit")
        position = await panel_position(ctx, doc["project_id"], key, body.neighbor)
    changed = await ctx.db.optional(
        """UPDATE studio.reference_links SET caption=:c,removed=:removed,version=version+1,
        position=coalesce(CAST(:position AS numeric),position) WHERE id=:id AND version=:v AND NOT removed RETURNING id""",
        position=position,
        v=int(version),
        c=body.caption if body else item.caption,
        removed=not body,
        id=key,
    )
    require(changed, 409, "version_changed")
    saved = await read(ctx, key)
    return ctx.result(saved, await record(ctx, op, inputs, saved))


@router.patch("/connections/{connection}", operation_id="editConnection")
async def edit(ctx: Ctx, connection: Id, body: Rename) -> Result[Reference]:
    return await change(ctx, connection, body, body.base_version)


@router.delete("/connections/{connection}", operation_id="removeConnection")
async def remove(
    ctx: Ctx, connection: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Reference]:
    return await change(ctx, connection, None, x_base_version)
