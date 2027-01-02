"""Notes on exact saved cut intervals. Publication and delivery each require explicit intent."""

import json
from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Result, Version, check_version, require
from .cuts import Cut, Frame
from .feedback_scope import Mode, PolicySetting, access
from .policy import load_policy
from .render import recipes
from .reviews import Page, page
from .studio import read_snapshot
from .tasks import command

router = APIRouter(tags=["feedback"])
Category = Literal["note", "question", "correction"]
Body = Annotated[str, StringConstraints(min_length=1, max_length=4000, strip_whitespace=True)]


class Filter(Page):
    revision_id: Id | None = None
    clip_id: Id | None = None
    take_id: Id | None = None
    author: Id | None = None
    assignee_id: Id | None = None
    category: Category | None = None
    state: Literal["draft", "published"] | None = None
    first: int = Field(default=0, ge=0, strict=False)
    end: int = Field(default=86400, le=86400, strict=False)


Position = Annotated[float, Field(ge=0, le=1)]
Point = Annotated[list[Position], Field(min_length=2, max_length=2)]
Key = Annotated[str, StringConstraints(min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]


class Tag(Model):
    id: Key | None = None
    label: Label
    x: Position
    y: Position
    sourcePixelsPerUnit: float = Field(gt=0, le=1000000)


class Stroke(Model):
    id: Key
    points: list[Point] = Field(min_length=1, max_length=8192)
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    width: float | None = Field(default=None, ge=0.001, le=0.03)
    shape: Literal["freehand", "line", "arrow", "rectangle", "ellipse", "text"] | None = None
    text: str | None = Field(default=None, max_length=240)


class ReviewMedia(Model):
    file_id: Id
    version_id: Id


class Markup(Model):
    kind: Literal["text", "voice", "drawing"]
    image: ReviewMedia | None = None
    frame_image: ReviewMedia | None = None
    audio: ReviewMedia | None = None
    strokes: list[Stroke] = Field(default_factory=list, max_length=256)
    tags: list[Tag] = Field(default_factory=list, max_length=128)
    labels: list[Label] = Field(default_factory=list, max_length=128)
    colors: list[Label] = Field(default_factory=list, max_length=128)
    baked: bool = False
    captionless: bool = False

    @model_validator(mode="after")
    def bounds(self) -> Self:
        ids = [s.id for s in self.strokes] + [t.id for t in self.tags if t.id]
        if len(set(ids)) != len(ids) or sum(len(s.points) for s in self.strokes) > 16384:
            raise ValueError("Check the annotation ids and number of points")
        if (
            self.kind == "drawing" or self.tags or self.strokes or self.frame_image or self.baked
        ) and not self.image:
            raise ValueError("Save the marked frame first")
        if self.kind == "voice" and not self.audio:
            raise ValueError("Save a recording first")
        if self.captionless and not (self.image or self.audio):
            raise ValueError("Enter text or attach media")
        return self


async def attach_media(ctx: Context, document: UUID, feedback: UUID, markup: Markup | None) -> None:
    if not markup:
        return
    for pin, kind in [
        (markup.image, "image"),
        (markup.frame_image, "image"),
        (markup.audio, "audio"),
    ]:
        if not pin:
            continue
        row = await ctx.db.one(
            """SELECT feedback_id,space_id FROM media.review_objects
          WHERE document_id=:d AND owner_id=org.actor() AND kind=:kind AND upload_id=:u AND version_id=:v""",
            d=document,
            kind=kind,
            u=pin.file_id,
            v=pin.version_id,
        )
        if row["feedback_id"] == feedback:
            continue
        require(not row["feedback_id"], 409, "media_in_use")
        from .uploads import authorize_review

        await authorize_review(ctx, row["space_id"], document)
        await ctx.db.one(
            """UPDATE media.review_objects SET feedback_id=:f
            WHERE upload_id=:u AND version_id=:v AND feedback_id IS NULL RETURNING feedback_id""",
            f=feedback,
            u=pin.file_id,
            v=pin.version_id,
        )


class Text(Model):
    category: Category
    body: Body
    markup: Markup | None = None
    department: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=36)] | None
    ) = None
    assignee_id: Id | None = None


class Draft(Text):
    revision_id: Id
    first: Frame
    end: Frame
    clip_id: Id | None = None
    take_id: Id | None = None


class Edit(Text):
    base_version: Version


class Reply(Model):
    base_version: Version
    parent_id: Id | None = None
    body: Body


class Response(Model):
    id: UUID
    author: UUID
    created_at: datetime
    parent_id: UUID | None
    body: str


class Status(Model):
    # The dispatch job pins the author's text version. A reviewer changing
    # progress must not change its recipients, content, due time or version.
    status: Literal["pending", "done", "approved", "complete"] = "pending"
    status_version: str = "1"
    revert_count: int = 0


class Checked(Model):
    base_version: Version
    base_status_version: Version


class Decision(Checked):
    status: Literal["pending", "done", "approved", "complete"]


class Removal(Model):
    id: UUID
    version: str


async def progress(ctx: Context, key: UUID) -> Status:
    state = await ctx.db.optional(
        """SELECT status,version::text status_version,revert_count FROM studio.feedback_status
        WHERE workspace_id=org.scope() AND feedback_id=:f ORDER BY version DESC LIMIT 1""",
        f=key,
    )
    return Status.model_validate(dict(state)) if state else Status()


class Note(Draft, Status):
    id: UUID
    author: UUID
    version: str
    created_at: datetime
    published_at: datetime | None
    audience: list[UUID]
    document_id: UUID
    source_first: int | None
    replies: list[Response]


class Setting(Model):
    base_version: Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,17})$")]
    mode: Mode


async def locked_note(
    ctx: Context, key: UUID, author: bool = True, write: bool = True, *, allow_removed: bool = False
) -> RowMapping:
    await load_policy(ctx)
    row = await ctx.db.one(
        "SELECT * FROM studio.feedback WHERE id=:id" + (" FOR UPDATE" if write else ""), id=key
    )
    require(allow_removed or not row["removed_at"], 404, "unavailable")
    require(not author or row["author"] == ctx.person)
    await access(ctx, row["document_id"], write)
    return row


async def validate_pin(
    ctx: Context,
    document: UUID,
    revision: UUID,
    first: int,
    end: int,
    clip: UUID | None,
    take: UUID | None,
) -> int | None:
    cut = (await read_snapshot(ctx, document, revision)).content
    require(isinstance(cut, Cut), 422, "not_a_cut")
    assert isinstance(cut, Cut)
    require(
        first < end <= recipes(cut)[-1].end and bool(clip) == bool(take), 422, "invalid_selection"
    )
    if not clip:
        return None
    c = next((c for c in cut.clips if c.id == clip and c.visible and c.active == take), None)
    require(c, 422, "take_mismatch")
    assert c
    t = c.selected()
    require(t and c.start <= first and end <= c.start + c.duration(t), 422, "outside_take")
    assert t
    return c.source_frame(t, first)


async def recheck(ctx: Context, row: RowMapping) -> None:
    require(
        row["source_first"]
        == await validate_pin(
            ctx,
            row["document_id"],
            row["revision_id"],
            row["first_frame"],
            row["end_frame"],
            row["clip_id"],
            row["take_id"],
        ),
        409,
        "source_changed",
    )


async def save_version(ctx: Context, key: UUID) -> None:
    await ctx.db.run(
        """INSERT INTO studio.feedback_versions(workspace_id,feedback_id,version,snapshot)
        SELECT org.scope(),id,version,to_jsonb(f) FROM studio.feedback f WHERE id=:key""",
        key=key,
    )


async def view(ctx: Context, row: RowMapping) -> Note:
    replies = await ctx.db.all(
        """SELECT id,author,created_at,body,parent_id FROM studio.feedback_replies
        WHERE feedback_id=:id ORDER BY created_at,id""",
        id=row["id"],
    )
    return Note(
        **{k: row[k] for k in Note.model_fields if k in row and k != "version"},
        **(await progress(ctx, row["id"])).model_dump(),
        first=row["first_frame"],
        end=row["end_frame"],
        version=str(row["version"]),
        replies=[Response.model_validate(dict(r)) for r in replies],
    )


@router.get("/documents/{document}/feedback", operation_id="listFeedback")
async def listing(ctx: Ctx, document: Id, query: Annotated[Filter, Query()]) -> Result[list[Note]]:
    await access(ctx, document)
    require(query.first < query.end, 422, "invalid_selection")
    values = query.model_dump(
        include={"revision_id", "author", "assignee_id", "clip_id", "take_id", "category"},
        exclude_none=True,
    )
    clause = "".join(f" AND {field}=:{field}" for field in values)
    if query.state:
        clause += " AND published_at IS " + ("NULL" if query.state == "draft" else "NOT NULL")
    rows = await ctx.db.all(
        """SELECT * FROM studio.feedback WHERE document_id=:d AND removed_at IS NULL AND end_frame>:first
      AND first_frame<:end"""
        + clause
        + " ORDER BY first_frame,created_at,id",
        d=document,
        first=query.first,
        end=query.end,
        **values,
    )
    return page(ctx, query, [await view(ctx, r) for r in rows])


@router.post("/documents/{document}/feedback", operation_id="createFeedback", status_code=201)
async def create(ctx: Ctx, document: Id, body: Draft) -> Result[Note]:
    rights = await access(ctx, document, True)
    inputs = command(document, body)
    if (prior := await ctx.previous("createFeedback", inputs)) and prior.feedback_id:
        return ctx.result(await view(ctx, await locked_note(ctx, prior.feedback_id)), prior)
    require(
        not body.assignee_id or any(p.id == body.assignee_id for p in rights.members),
        409,
        "assignee_changed",
    )
    source = await validate_pin(
        ctx, document, body.revision_id, body.first, body.end, body.clip_id, body.take_id
    )
    require(not body.markup or body.clip_id, 422, "take_required")
    note = await ctx.db.one(
        """INSERT INTO studio.feedback(workspace_id,document_id,revision_id,author,category,body,
       first_frame,end_frame,clip_id,take_id,source_first,markup,department,assignee_id)
       VALUES(org.scope(),:d,:revision_id,org.actor(),:category,:body,:first,:end,:clip_id,:take_id, :source,CAST(:markup AS jsonb),:department,:assignee_id) RETURNING *""",
        d=document,
        source=source,
        **body.model_dump(exclude={"markup"}),
        markup=body.markup.model_dump_json(exclude_none=True) if body.markup else None,
    )
    await attach_media(ctx, document, note["id"], body.markup)
    await save_version(ctx, note["id"])
    receipt = await ctx.commit_record(
        "createFeedback", inputs, document_id=document, feedback_id=note["id"], version="1"
    )
    return ctx.result(await view(ctx, note), receipt)


@router.patch("/feedback/{feedback}", operation_id="editFeedback")
async def edit(ctx: Ctx, feedback: Id, body: Edit) -> Result[Note]:
    row = await locked_note(ctx, feedback)
    inputs = command(feedback, body)
    if prior := await ctx.previous("editFeedback", inputs):
        return ctx.result(await view(ctx, row), prior)
    check_version(row["version"], body.base_version)
    await recheck(ctx, row)
    require(not row["published_at"] or row["category"] == body.category, 409, "published_category")
    require(not body.markup or row["clip_id"], 422, "take_required")
    if "markup" in body.model_fields_set:
        await attach_media(ctx, row["document_id"], feedback, body.markup)
        markup = body.markup.model_dump_json(exclude_none=True) if body.markup else None
    else:
        markup = json.dumps(row["markup"]) if row["markup"] else None
    assigned = body.assignee_id if "assignee_id" in body.model_fields_set else row["assignee_id"]
    if assigned:
        rights = await access(ctx, row["document_id"], True)
        require(
            any(p.id == assigned for p in rights.members)
            and (not row["published_at"] or assigned in row["audience"]),
            409,
            "assignee_changed",
        )
    note = await ctx.db.one(
        """UPDATE studio.feedback SET body=:body,category=:category,markup=CAST(:markup AS jsonb),
        department=:department,assignee_id=:assigned,version=version+1 WHERE id=:f RETURNING *""",
        assigned=assigned,
        department=body.department if "department" in body.model_fields_set else row["department"],
        markup=markup,
        f=feedback,
        body=body.body,
        category=body.category,
    )
    await save_version(ctx, feedback)
    await ctx.db.run(
        """UPDATE studio.dispatch_jobs SET version=:v,
        state=CASE WHEN intent='task' AND :reassigned THEN 'canceled' ELSE state END
        WHERE feedback_id=:f AND state IN ('pending','manual')""",
        f=feedback,
        v=note["version"],
        reassigned=assigned != row["assignee_id"],
    )
    receipt = await ctx.commit_record(
        "editFeedback",
        inputs,
        document_id=row["document_id"],
        feedback_id=feedback,
        version=str(note["version"]),
    )
    return ctx.result(await view(ctx, note), receipt)


@router.post("/feedback/{feedback}/status", operation_id="setFeedbackStatus")
async def change_status(ctx: Ctx, feedback: Id, body: Decision) -> Result[Note]:
    row = await locked_note(ctx, feedback, author=False)
    require(row["published_at"], 409, "unpublished")
    inputs = command(feedback, body)
    if prior := await ctx.previous("setFeedbackStatus", inputs):
        return ctx.result(await view(ctx, row), prior)
    check_version(row["version"], body.base_version)
    current = await progress(ctx, feedback)
    check_version(current.status_version, body.base_status_version)
    await recheck(ctx, row)
    if "complete" in (current.status, body.status):
        require(ctx.admin)
    if "approved" in (current.status, body.status):
        require(ctx.user["key"] in {"admin", "executive"})
    require(
        current.status != body.status
        and (current.status != "complete" or body.status == "pending")
        and (current.status != "approved" or body.status in {"complete", "pending"}),
        409,
        "invalid_transition",
    )
    next_version = int(current.status_version) + 1
    await ctx.db.run(
        """INSERT INTO studio.feedback_status(workspace_id,feedback_id,actor,version,note_version,status,revert_count)
        VALUES(org.scope(),:f,org.actor(),:v,:base,:status,:count)""",
        f=feedback,
        v=next_version,
        base=row["version"],
        status=body.status,
        count=current.revert_count + int(body.status == "pending"),
    )
    receipt = await ctx.commit_record(
        "setFeedbackStatus",
        inputs,
        document_id=row["document_id"],
        feedback_id=feedback,
        subject=row["document_id"],
        version=str(next_version),
    )
    return ctx.result(await view(ctx, row), receipt)


@router.post("/feedback/{feedback}/remove", operation_id="removeFeedback")
async def remove(ctx: Ctx, feedback: Id, body: Checked) -> Result[Removal]:
    # Retain the author history. Never recall a delivered task or message.
    row = await locked_note(ctx, feedback, allow_removed=True)
    inputs = command(feedback, body)
    if prior := await ctx.previous("removeFeedback", inputs):
        return ctx.result(Removal(id=feedback, version=str(row["version"])), prior)
    require(not row["removed_at"], 404, "unavailable")
    check_version(row["version"], body.base_version)
    check_version((await progress(ctx, feedback)).status_version, body.base_status_version)
    result = await ctx.db.one(
        """UPDATE studio.feedback SET removed_at=now(),version=version+1
        WHERE id=:f RETURNING id,version::text""",
        f=feedback,
    )
    await save_version(ctx, feedback)
    await ctx.db.run(
        """UPDATE studio.dispatch_jobs SET state='canceled'
        WHERE feedback_id=:f AND state IN ('pending','manual')""",
        f=feedback,
    )
    receipt = await ctx.commit_record(
        "removeFeedback",
        inputs,
        document_id=row["document_id"],
        feedback_id=feedback,
        subject=row["document_id"],
        version=result["version"],
    )
    return ctx.result(Removal.model_validate(dict(result)), receipt)


@router.post("/feedback/{feedback}/replies", operation_id="replyFeedback", status_code=201)
async def reply(ctx: Ctx, feedback: Id, body: Reply) -> Result[Note]:
    row = await locked_note(ctx, feedback, False)
    require(row["published_at"], 409, "unpublished")
    inputs = command(feedback, body)
    if prior := await ctx.previous("replyFeedback", inputs):
        return ctx.result(await view(ctx, row), prior)
    check_version(row["version"], body.base_version)
    await recheck(ctx, row)
    if body.parent_id:
        await ctx.db.one(
            "SELECT 1 FROM studio.feedback_replies WHERE feedback_id=:f AND id=:p",
            f=feedback,
            p=body.parent_id,
        )
    await ctx.db.run(
        """INSERT INTO studio.feedback_replies(workspace_id,feedback_id,parent_id,author,body)
      VALUES(org.scope(),:f,:p,org.actor(),:body)""",
        f=feedback,
        p=body.parent_id,
        body=body.body,
    )
    receipt = await ctx.commit_record(
        "replyFeedback",
        inputs,
        document_id=row["document_id"],
        feedback_id=feedback,
        subject=row["document_id"],
    )
    return ctx.result(await view(ctx, row), receipt)


@router.put("/documents/{document}/dispatch-policy", operation_id="setDispatchPolicy")
async def set_policy(ctx: Ctx, document: Id, body: Setting) -> Result[PolicySetting]:
    current = (await access(ctx, document, True)).dispatch
    inputs = command(document, body)
    if prior := await ctx.previous("setDispatchPolicy", inputs):
        return ctx.result(current, prior)
    require(current.version == body.base_version, 409, "version_changed")
    await ctx.db.run(
        """INSERT INTO studio.dispatch_policies(workspace_id,document_id,actor,mode,version)
         VALUES(org.scope(),:d,org.actor(),:mode,1) ON CONFLICT(workspace_id,document_id,actor)
         DO UPDATE SET mode=excluded.mode,version=studio.dispatch_policies.version+1""",
        d=document,
        mode=body.mode,
    )
    result = PolicySetting(mode=body.mode, version=str(int(current.version) + 1))
    return ctx.result(
        result,
        await ctx.commit_record(
            "setDispatchPolicy", inputs, document_id=document, version=result.version
        ),
    )
