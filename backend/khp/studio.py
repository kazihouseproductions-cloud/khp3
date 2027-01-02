"""Creative files. A checkpoint always comes from an authorized server head."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from . import publications
from .core import (
    DB,
    Context,
    Ctx,
    Id,
    Model,
    Name,
    Result,
    Version,
    check_version,
    fingerprint,
    require,
)
from .cuts import Clip, Cut, CutValue
from .feedback_scope import ReviewAccess, review_access
from .mood import Mood, MoodValue
from .policy import load_policy
from .reviews import Impact, Page, Proposal, Search, page
from .story import ImageValue, Story, StoryValue, index_sources, index_story
from .studio_catalog import register_entry, rename_entry
from .tool_access import Tab, matrix, permission
from .writer_catalog import ProductionItem
from .writing import Block, WriterSetting, Writing, WritingValue, new_writing

router = APIRouter(tags=["studio"])


class SheetValue(Model):
    value: str
    sequence: int


class SheetState(Model):
    format: Literal["sheet/1"] = "sheet/1"
    rows: list[Id]
    columns: list[Id]
    values: dict[str, SheetValue]


def empty() -> SheetState:
    return SheetState(
        rows=[uuid4() for _ in range(5)], columns=[uuid4() for _ in range(3)], values={}
    )


def clone(original: SheetState) -> SheetState:
    mapping = {str(old): uuid4() for old in original.rows + original.columns}
    return SheetState(
        rows=[mapping[str(r)] for r in original.rows],
        columns=[mapping[str(c)] for c in original.columns],
        values={
            "/".join(str(mapping.get(k, k)) for k in key.split("/")): SheetValue(
                value=",".join(str(mapping[col]) for col in item.value.split(","))
                if key == "column-order"
                else item.value,
                sequence=0,
            )
            for key, item in original.values.items()
        },
    )


class PersonalPlacement(Model):
    base_version: Version
    project_id: Id | None


class DocumentCard(Model):
    linked_project_id: UUID | None = None
    placement_project_ids: list[UUID] | None = None
    writing_recovery: bool = False
    image_jobs: dict[str, UUID] | None = None
    text_generation: bool = False
    reference_generation: bool = False
    can_export: bool = False
    review: ReviewAccess | None = None
    publication_id: UUID | None = None
    published_revision: UUID | None = None
    can_withdraw: bool = False
    can_schedule: bool = False
    can_bind: bool = False
    can_post: bool = False
    publish_to: list[publications.Recipient] | None = None
    project_id: UUID | None
    group_id: UUID | None
    slot: str | None
    id: UUID
    title: str
    kind: Literal["sheet", "story", "cut", "mood", "script", "word", "slides"]
    space_id: UUID
    owner_id: UUID
    version: str
    generation: int
    sequence: int
    checkpoint_id: UUID
    can_edit: bool
    can_share: bool
    policy_version: str
    engine: Literal["StructuredDocument", "SceneFlow", "MoodBoard"]


class DocumentQuery(Search):
    group_id: Id | None = None
    standalone: bool = Field(default=False, strict=False)
    space_id: Id | None = None
    kind: Literal["sheet", "story", "cut", "mood", "script", "word", "slides"] | None = None
    shared_with_me: bool = Field(default=False, strict=False)


class NewDocument(Model):
    parent_id: Id | None = None
    screenplay: Writing | None = None
    kind: Literal["sheet", "story", "cut", "mood", "script", "word", "slides"]
    title: Name
    group_id: Id | None = None


class DocumentInfo(Model):
    title: Name
    base_version: Version


class SaveRevision(Model):
    generation: int = Field(ge=1)
    sequence: int = Field(ge=0)
    label: Name | None = None


class CopyDocument(Model):
    title: Name
    revision_id: Id
    space_id: Id


class Revision(Model):
    publication_id: UUID | None = None
    id: UUID
    document_id: UUID
    number: int
    generation: int
    sequence: int
    author: UUID
    label: str | None
    created_at: datetime


class Snapshot(Revision):
    content: SheetState | Story | Cut | Mood | Writing


class DocumentContent(Model):
    document_id: UUID
    sequence: int
    generation: int
    content: SheetState | Story | Cut | Mood | Writing


class ValuesQuery(Page):
    target: str | None = Field(default=None, max_length=90)
    after: int = Field(default=0, ge=0, strict=False)


class RevisionQuery(Page):
    published_only: bool = Field(default=False, strict=False)


class ValueChange(Model):
    id: UUID
    actor: UUID
    operation: str
    sequence: int
    base_sequence: int
    target: str
    prior: SheetValue | StoryValue | ImageValue | CutValue | MoodValue | WritingValue | None
    accepted: SheetValue | StoryValue | ImageValue | CutValue | MoodValue | WritingValue
    created_at: datetime


COLUMNS = """SELECT d.id,d.space_id,d.owner_id,d.kind,d.tab,d.title,d.version,d.head,d.generation,d.sequence,
    CASE WHEN d.owner_id=org.actor() AND d.linked_project_id IS NOT NULL AND
        space.tab_level(d.linked_project_id,d.tab)>0 THEN d.linked_project_id END linked_project_id,
    d.project_id,d.group_id,d.slot,CASE WHEN d.project_id IS NOT NULL THEN space.tab_level(d.project_id,d.tab)=2 ELSE
    d.owner_id=org.actor() OR EXISTS(SELECT 1 FROM studio.document_grants g WHERE g.document_id=d.id
    AND g.person_id=org.actor() AND g.permission='edit') END can_edit"""
META = "id,document_id,number,generation,sequence,author,label,created_at"


async def document(db: DB, key: UUID, *, edit: bool = False, content: bool = False) -> RowMapping:
    extra = ", d.content" if content else ""
    lock = " FOR UPDATE OF d" if edit else ""
    row = await db.one(COLUMNS + extra + " FROM studio.documents d WHERE d.id=:key" + lock, key=key)
    require(not edit or row["can_edit"])
    return row


def card(ctx: Context, row: RowMapping) -> DocumentCard:
    return DocumentCard(
        id=row["id"],
        kind=row["kind"],
        writing_recovery=row["kind"] in ("script", "slides", "word"),
        engine="MoodBoard"
        if row["kind"] == "mood"
        else "SceneFlow"
        if row["kind"] in ("story", "cut")
        else "StructuredDocument",
        title=row["title"],
        owner_id=row["owner_id"],
        space_id=row["space_id"],
        generation=row["generation"],
        sequence=row["sequence"],
        checkpoint_id=row["head"],
        version=str(row["version"]),
        can_edit=row["can_edit"],
        can_share=not row["project_id"] and ctx.person == row["owner_id"],
        project_id=row["project_id"],
        linked_project_id=row["linked_project_id"],
        group_id=row["group_id"],
        slot=row["slot"],
        policy_version=str(ctx.workspace["policy"]),
    )


@router.get("/documents", operation_id="listDocuments")
async def listing(ctx: Ctx, query: Annotated[DocumentQuery, Query()]) -> Result[list[DocumentCard]]:
    await load_policy(ctx)
    require(not query.group_id or not query.standalone, 422, "group_not_standalone")
    rows = await ctx.db.all(
        COLUMNS
        + """ FROM studio.documents d WHERE
      (CAST(:space AS uuid) IS NULL OR d.space_id=:space) AND (NOT :shared OR (d.project_id IS NULL AND d.owner_id<>org.actor()))
      AND (CAST(:group AS uuid) IS NULL OR d.group_id=:group) AND (NOT :single OR d.group_id IS NULL)
      AND (CAST(:kind AS text) IS NULL OR d.kind=:kind)
      AND strpos(lower(d.title),lower(:search))>0 ORDER BY d.title,d.id""",
        kind=query.kind,
        space=query.space_id,
        group=query.group_id,
        single=query.standalone,
        shared=query.shared_with_me,
        search=query.search,
    )
    return page(ctx, query, [card(ctx, row) for row in rows])


@router.get("/documents/{document}", operation_id="getDocument")
async def open_document(ctx: Ctx, document: Id) -> Result[DocumentCard]:
    row = await read_doc(ctx, document)
    result = card(ctx, row)
    if result.can_share:
        policy = await load_policy(ctx)
        choices = await ctx.db.all(
            """SELECT id FROM space.projects WHERE workspace_id=org.scope() AND id=ANY(CAST(:ids AS uuid[]))
               AND space.tab_level(id,:tab)=2 ORDER BY id""",
            tab=row["tab"],
            ids=[
                k
                for k, p in policy.projects.items()
                if not p["archived"] and policy.visible(k, ctx.person)
            ],
        )
        result.placement_project_ids = [item["id"] for item in choices]
    result.can_export = (
        (await permission(ctx, result.project_id, row["tab"])).export
        if result.project_id
        else result.owner_id == ctx.person
    )
    if result.project_id and result.kind == "cut":
        result.review = await review_access(ctx, document, result.project_id)
    if result.project_id and result.kind in ("story", "script", "mood") and ctx.user["manage"]:
        result.can_schedule = not (await load_policy(ctx)).projects[result.project_id]["archived"]
    if result.kind == "mood":
        result.can_export = False
        result.image_jobs = {
            str(j["node_id"]): j["id"]
            for j in await ctx.db.all(
                """SELECT node_id,id FROM ai.image_jobs WHERE document_id=:doc AND state IN ('queued','running')""",
                doc=document,
            )
        }
        result.text_generation = bool(ctx.request.app.state.settings.text_image_profile)
        result.reference_generation = bool(ctx.request.app.state.settings.reference_image_profile)
    if not result.project_id and result.kind in ("story", "cut", "mood", "script"):
        result.can_bind = result.can_edit and result.owner_id == ctx.person
    if result.project_id and result.kind in ("story", "cut", "mood", "script") and result.can_edit:
        tab = (
            "writer/write"
            if result.kind == "script"
            else "writer/mood"
            if result.kind == "mood"
            else "flow/story"
            if result.kind == "story"
            else "flow/upload"
        )
        grants = (await matrix(ctx, await load_policy(ctx), result.project_id)).resolve(ctx.person)
        rights = next(g for g in grants if g.tab == tab)
        result.can_post = rights.share
        result.can_bind = rights.upload and bool(
            await ctx.db.optional(
                "SELECT 1 FROM space.upload_grants WHERE project_id=:p AND person_id=org.actor() AND allowed",
                p=result.project_id,
            )
        )
    if result.project_id and result.kind == "sheet":
        result.publish_to = await publications.audience(ctx, row)
        active = await publications.current(ctx, document)
        if active:
            result.publication_id = active["id"]
            result.published_revision = active["revision_id"]
            result.can_withdraw = ctx.person == active["actor"] or ctx.user["manage"]
            if not result.can_withdraw:
                result.publish_to = None
    return ctx.result(result)


async def read_doc(
    ctx: Context, key: UUID, edit: bool = False, content: bool = False
) -> RowMapping:
    await load_policy(ctx)
    return await document(ctx.db, key, edit=edit, content=content)


async def store_revision(
    ctx: Context,
    key: UUID,
    head: UUID,
    content: SheetState | Story | Cut | Mood | Writing,
    sequence: int,
    previous: UUID | None = None,
    label: str | None = None,
) -> Revision:
    row = await ctx.db.one(
        """INSERT INTO studio.document_revisions(workspace_id,document_id,id,previous,
        number,generation,sequence,author,label,content,digest)
        VALUES(org.scope(),:key,:head,:prev,coalesce((SELECT number+1 FROM studio.document_revisions
        WHERE document_id=:key AND id=:prev),0),1,:sequence,org.actor(),:label,CAST(:data AS jsonb),:digest)
        RETURNING """
        + META,
        key=key,
        head=head,
        prev=previous,
        sequence=sequence,
        label=label,
        data=content.model_dump_json(),
        digest=fingerprint(content.model_dump(mode="json")),
    )
    if isinstance(content, Writing) and content.format == "script/1":
        if await ctx.db.optional(
            "SELECT 1 FROM studio.documents WHERE id=:id AND project_id IS NOT NULL", id=key
        ):
            headings = [
                row
                for row in content.entries
                if isinstance(row, Block) and row.type == "Scene Heading"
            ]
            await index_sources(
                ctx,
                key,
                head,
                1,
                [
                    (scene.id, "scene", None, position, scene.text[:1000], 0, 0)
                    for position, scene in enumerate(headings)
                ]
                + [
                    (UUID(item_id), "asset", None, i, item.label[:1000], 0, 0)
                    for i, (item_id, item) in enumerate(content.materials.items())
                    if isinstance(item, ProductionItem)
                ],
            )
    elif isinstance(content, Mood):
        if await ctx.db.optional(
            "SELECT 1 FROM studio.documents WHERE id=:id AND project_id IS NOT NULL", id=key
        ):
            await index_sources(
                ctx,
                key,
                head,
                1,
                [
                    (n.id, "card", None, i, (n.text or f"Board card {i + 1}")[:1000], 0, 0)
                    for i, n in enumerate(content.nodes)
                ],
            )
    elif isinstance(content, Story):
        await index_story(ctx, key, head, content)
    elif isinstance(content, Cut):
        # SceneFlow's shot list includes placeholders and every video track.
        # Keep timeline positions separate from take-local frame offsets.
        shots: list[tuple[UUID, str, UUID | None, int, str, int, int]] = []
        # A duplicate shares shot IDs. Prefer the active placement for shared IDs,
        # and keep shots unique to another sequence available to existing tasks.
        placements: dict[UUID, Clip] = {}
        for timeline in [content, *content.inactive]:
            for placement in sorted(timeline.clips, key=lambda c: (c.start, c.track, c.id)):
                placements.setdefault(placement.id, placement)
        for position, clip in enumerate(placements.values()):
            take = clip.selected()
            length = clip.duration(take) if take else clip.details.length
            shots.append(
                (clip.id, "shot", None, position, clip.label, clip.start, clip.start + length)
            )
        await index_sources(ctx, key, head, content.fps, shots)
    return Revision.model_validate(dict(row))


def tab_for(state: SheetState | Story | Cut | Mood | Writing) -> Tab:
    if isinstance(state, Writing):
        return (
            "writer/write"
            if state.format == "script/1"
            else "writer/word"
            if state.format == "word/1"
            else "writer/slides"
        )
    if isinstance(state, Mood):
        return "writer/mood"
    if isinstance(state, Cut):
        return "flow/edit"
    return "flow/story" if isinstance(state, Story) else "writer/sheets"


async def insert_document(
    ctx: Context,
    space: UUID,
    project: UUID | None,
    group: UUID | None,
    title: str,
    state: SheetState | Story | Cut | Mood | Writing,
    source: UUID | None = None,
    revision: UUID | None = None,
    parent: UUID | None = None,
) -> UUID:
    key, head = uuid4(), uuid4()
    tab = tab_for(state)
    tool, slot = tab.split("/")
    if group:
        await ctx.db.one(
            "SELECT 1 FROM studio.document_groups WHERE space_id=:s AND id=:g AND kind=:kind",
            kind=tool,
            s=space,
            g=group,
        )
        require(
            not await ctx.db.optional(
                "SELECT 1 FROM studio.documents WHERE group_id=:g AND slot=:slot",
                g=group,
                slot=slot,
            ),
            409,
            "slot_occupied",
        )
    await ctx.db.run(
        """INSERT INTO studio.documents(workspace_id,id,space_id,owner_id,title,kind,head,content,
        source_document,source_revision,project_id,group_id,slot,tab)
        VALUES(org.scope(),:key,:space,org.actor(),:title,:kind,:head,CAST(:data AS jsonb),:source,:revision,:project,:group,:slot,:tab)""",
        kind=state.format.split("/")[0],
        tab=tab,
        key=key,
        space=space,
        title=title,
        head=head,
        data=state.model_dump_json(),
        source=source,
        revision=revision,
        project=project,
        group=group,
        slot=slot if group else None,
    )
    await store_revision(ctx, key, head, state, 0)
    if not group:
        await register_entry(ctx, space, "document", key, title, parent)
    else:
        await ctx.db.run("UPDATE studio.document_groups SET version=version+1 WHERE id=:g", g=group)
    return key


async def initialize(
    ctx: Context, space: UUID, body: NewDocument | CopyDocument, source: UUID | None = None
) -> Result[DocumentCard]:
    location = await ctx.db.one(
        "SELECT project_id FROM space.spaces WHERE id=:s AND (person_id=org.actor() OR project_id IS NOT NULL)",
        s=space,
    )
    project = location["project_id"]
    revision = None
    state: SheetState | Story | Cut | Mood | Writing
    if isinstance(body, CopyDocument):
        revision = body.revision_id
        assert source
        original = (await read_snapshot(ctx, source, revision)).content
        require(not isinstance(original, Mood), 422, "mood_copy_unsupported")
        assert not isinstance(original, Mood)
        require(not isinstance(original, Cut), 422, "cut_copy_unsupported")
        assert not isinstance(original, Cut)
        state = (
            original.copy_with_new_ids()
            if isinstance(original, (Story, Writing))
            else clone(original)
        )
    elif isinstance(body, NewDocument) and body.screenplay is not None:
        require(body.kind == "script" and body.screenplay.format == "script/1", 422, "wrong_editor")
        require(
            not any(isinstance(v, WriterSetting) for v in body.screenplay.materials.values()),
            422,
            "invalid_profile",
        )
        require(len(body.screenplay.model_dump_json().encode()) <= 1048576, 422, "checkpoint_limit")
        state = body.screenplay.copy_with_new_ids(imported=True)
    else:
        state = (
            Mood()
            if body.kind == "mood"
            else Cut()
            if body.kind == "cut"
            else Story()
            if body.kind == "story"
            else new_writing(body.kind)
            if body.kind in ("script", "word", "slides")
            else empty()
        )
    if source and not project:
        # Do not copy project-bound media pins into a private document.
        require(isinstance(state, (SheetState, Writing)), 422, "project_required")
    if project:
        await permission(
            ctx,
            project,
            tab_for(state),
            create=True,
            edit=True,
        )
    group = body.group_id if isinstance(body, NewDocument) else None
    parent = body.parent_id if isinstance(body, NewDocument) else None
    require(not group or not parent, 422, "invalid_group")
    operation = "copyDocument" if source else "createDocument"
    inputs = (
        source,
        space,
        body.model_dump(mode="json", exclude={"parent_id"} if not parent else set()),
    )
    receipt = await ctx.previous(operation, inputs)
    if receipt and receipt.document_id:
        return ctx.result(card(ctx, await read_doc(ctx, receipt.document_id)), receipt)
    key = await insert_document(
        ctx, space, project, group, body.title, state, source, revision, parent
    )
    receipt = await ctx.commit_record(
        operation, inputs, subject=key, document_id=key, space_id=space, version="1"
    )
    return ctx.result(card(ctx, await read_doc(ctx, key)), receipt)


@router.post("/spaces/{space}/documents", operation_id="createDocument", status_code=201)
async def create_document(ctx: Ctx, space: Id, body: NewDocument) -> Result[DocumentCard]:
    return await initialize(ctx, space, body)


@router.post("/documents/{document}/copies", operation_id="copyDocument", status_code=201)
async def copy(ctx: Ctx, document: Id, body: CopyDocument) -> Result[DocumentCard]:
    row = await read_doc(ctx, document)
    if row["project_id"]:
        require(row["space_id"] == body.space_id)
        require((await permission(ctx, row["project_id"], row["tab"])).export)
    else:
        require(row["owner_id"] == ctx.person and row["space_id"] == body.space_id)
    return await initialize(ctx, body.space_id, body, document)


@router.put("/documents/{document}/project", operation_id="setDocumentProject")
async def personal_placement(
    ctx: Ctx, document: Id, body: PersonalPlacement
) -> Result[DocumentCard]:
    row = await read_doc(ctx, document, True)
    require(row["owner_id"] == ctx.person and not row["project_id"])
    project = body.project_id
    if project:
        target = (await load_policy(ctx)).project(ctx, project)
        require(not target["archived"], 409, "archived_destination")
        await permission(ctx, project, row["tab"], edit=True)
    inputs = (document, body.model_dump(mode="json"))
    receipt = await ctx.previous("setDocumentProject", inputs)
    if not receipt:
        check_version(row["version"], body.base_version)
        await ctx.db.run(
            """UPDATE studio.documents SET linked_project_id=:project,version=version+1
            WHERE id=:document AND owner_id=org.actor() AND project_id IS NULL""",
            document=document,
            project=project,
        )
        receipt = await ctx.commit_record(
            "setDocumentProject",
            inputs,
            subject=document,
            document_id=document,
            version=str(row["version"] + 1),
        )
    return ctx.result(card(ctx, await read_doc(ctx, document)), receipt)


@router.patch("/documents/{document}", operation_id="editDocumentInfo")
async def rename(ctx: Ctx, document: Id, body: DocumentInfo) -> Result[DocumentCard]:
    row = await read_doc(ctx, document, True)
    inputs = (document, body.model_dump())
    receipt = await ctx.previous("editDocumentInfo", inputs)
    if not receipt:
        check_version(row["version"], body.base_version)
        await ctx.db.run(
            "UPDATE studio.documents SET title=:title,version=version+1 WHERE id=:key",
            title=body.title,
            key=document,
        )
        if not row["group_id"]:
            await rename_entry(ctx, "document", document, body.title)
        receipt = await ctx.commit_record(
            "editDocumentInfo",
            inputs,
            subject=document,
            document_id=document,
            version=str(row["version"] + 1),
        )
    return ctx.result(card(ctx, await read_doc(ctx, document)), receipt)


async def read_snapshot(ctx: Context, key: UUID, revision: UUID) -> Snapshot:
    await load_policy(ctx)
    row = await ctx.db.one(
        "SELECT "
        + META
        + """,content,digest,(SELECT p.id FROM studio.publications p WHERE p.document_id=:key
           AND p.revision_id=:r AND p.withdrawn_at IS NULL) publication_id
           FROM studio.document_revisions WHERE document_id=:key AND id=:r""",
        key=key,
        r=revision,
    )
    require(fingerprint(row["content"]) == row["digest"], 503, "checkpoint_unavailable")
    fields = dict(row)
    del fields["digest"]
    return Snapshot.model_validate(fields)


@router.get("/documents/{document_id}/content", operation_id="getDocumentContent")
async def current_content(ctx: Ctx, document_id: Id) -> Result[DocumentContent]:
    """Return one authorized working copy, without publishing a revision on read."""
    await load_policy(ctx)
    row = await document(ctx.db, document_id, content=True)
    return ctx.result(
        DocumentContent.model_validate(
            {
                "document_id": row["id"],
                "sequence": row["sequence"],
                "generation": row["generation"],
                "content": row["content"],
            }
        )
    )


@router.get("/documents/{document}/checkpoints/{checkpoint}", operation_id="getCheckpoint")
async def checkpoint(ctx: Ctx, document: Id, checkpoint: Id) -> Result[Snapshot]:
    return ctx.result(await read_snapshot(ctx, document, checkpoint))


@router.get("/documents/{document}/revisions/{revision}", operation_id="getRevision")
async def revision(ctx: Ctx, document: Id, revision: Id) -> Result[Snapshot]:
    return ctx.result(await read_snapshot(ctx, document, revision))


@router.get("/documents/{document}/revisions", operation_id="listRevisions")
async def revisions(
    ctx: Ctx, document: Id, query: Annotated[RevisionQuery, Query()]
) -> Result[list[Revision]]:
    await read_doc(ctx, document)
    rows = await ctx.db.all(
        "SELECT "
        + META
        + """,(SELECT p.id FROM studio.publications p WHERE p.document_id=:d AND p.revision_id=r.id AND p.withdrawn_at IS NULL) publication_id
        FROM studio.document_revisions r WHERE document_id=:d AND (NOT :published OR EXISTS(
        SELECT FROM studio.publications p WHERE p.document_id=:d AND p.revision_id=r.id AND p.withdrawn_at IS NULL))
        ORDER BY number DESC""",
        d=document,
        published=query.published_only,
    )
    return page(ctx, query, [Revision.model_validate(dict(r)) for r in rows])


@router.post("/documents/{document}/revisions", operation_id="saveRevision", status_code=201)
async def save(ctx: Ctx, document: Id, body: SaveRevision) -> Result[Revision]:
    row = await read_doc(ctx, document, True, True)
    inputs = (document, body.model_dump())
    prior = await ctx.previous("saveRevision", inputs)
    if prior and prior.revision_id:
        saved = await ctx.db.one(
            "SELECT " + META + " FROM studio.document_revisions WHERE document_id=:d AND id=:r",
            d=document,
            r=prior.revision_id,
        )
        return ctx.result(Revision.model_validate(dict(saved)), prior)
    require(
        row["generation"] == body.generation and row["sequence"] == body.sequence,
        409,
        "head_changed",
    )
    head = uuid4()
    result = await store_revision(
        ctx,
        document,
        head,
        Mood.model_validate(row["content"])
        if row["kind"] == "mood"
        else Cut.model_validate(row["content"])
        if row["kind"] == "cut"
        else Story.model_validate(row["content"])
        if row["kind"] == "story"
        else Writing.model_validate(row["content"])
        if row["kind"] in ("script", "word", "slides")
        else SheetState.model_validate(row["content"]),
        body.sequence,
        row["head"],
        body.label,
    )
    await ctx.db.run("UPDATE studio.documents SET head=:r WHERE id=:key", r=head, key=document)
    receipt = await ctx.commit_record(
        "saveRevision", inputs, subject=document, document_id=document, revision_id=head
    )
    return ctx.result(result, receipt)


@router.get("/documents/{document}/history", operation_id="getValueHistory")
async def history(
    ctx: Ctx, document: Id, query: Annotated[ValuesQuery, Query()]
) -> Result[list[ValueChange]]:
    await read_doc(ctx, document)
    rows = await ctx.db.all(
        """SELECT change_id id,actor,sequence,base_sequence,operation,target,prior,accepted,created_at
       FROM studio.changes WHERE document_id=:key AND sequence>:after AND
       (CAST(:target AS text) IS NULL OR target=:target) ORDER BY sequence DESC""",
        key=document,
        target=query.target,
        after=query.after,
    )
    return page(ctx, query, [ValueChange.model_validate(dict(r)) for r in rows])


class DocumentShare(Proposal):
    kind: Literal["document.share"]
    document_id: Id
    person_id: Id
    permission: Literal["view", "edit", "remove"]
    document_version: Version
    sequence: int = Field(ge=0)


async def share_impact(ctx: Context, body: DocumentShare) -> Impact:
    row = await read_doc(ctx, body.document_id)
    require(
        not row["project_id"] and row["owner_id"] == ctx.person and body.person_id != ctx.person
    )
    check_version(row["version"], body.document_version)
    require(row["sequence"] == body.sequence, 409, "head_changed")
    recipient = await ctx.db.one(
        """SELECT p.display_name FROM org.people p JOIN org.memberships m ON m.person_id=p.id
       JOIN auth.accounts a ON a.person_id=p.id WHERE m.active AND NOT a.suspended AND p.id=:p""",
        p=body.person_id,
    )
    old = await ctx.db.optional(
        "SELECT permission FROM studio.document_grants WHERE document_id=:key AND person_id=:p",
        key=body.document_id,
        p=body.person_id,
    )
    before = old["permission"] if old else "remove"
    require(before != body.permission, 422, "unchanged")
    labels = {"view": "View", "edit": "Edit", "remove": "No access"}
    return Impact(
        title="Share " + row["title"],
        effects=[
            recipient["display_name"] + " · " + labels[before] + " → " + labels[body.permission],
            "This document only, including its earlier revisions and edit history.",
            *(
                ["Attached file versions follow this access. Other General files stay private."]
                if row["kind"] in {"story", "cut", "mood", "script"}
                else []
            ),
        ],
    )


async def apply_share(ctx: Context, body: DocumentShare) -> None:
    await ctx.db.run(
        """INSERT INTO studio.document_grants(workspace_id,document_id,owner_id,person_id,permission)
         VALUES(org.scope(),:key,org.actor(),:p,:mode) ON CONFLICT(workspace_id,document_id,person_id)
         DO UPDATE SET permission=excluded.permission,version=studio.document_grants.version+1,updated_at=now()""",
        key=body.document_id,
        p=body.person_id,
        mode=body.permission,
    )
