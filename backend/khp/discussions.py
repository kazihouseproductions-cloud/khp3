"""Explicit task discussions. Store one message per selected comment and preserve both reply identities."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, TypeAdapter
from sqlalchemy import RowMapping

from .chat import Conversation, Post, append_post, room
from .connection_pins import SourceEnd
from .core import Context, Ctx, Id, Model, Result, Version, check_version, require
from .message_links import Attachment, LinkedDocument, Referenced, audience, link_post
from .policy import Policy, load_policy
from .reviews import Page, Proposal, page
from .tasks import PinnedFile, command, find

router = APIRouter(tags=["discussions"])


class Local(Referenced):
    audience: list[Id] = Field(min_length=1, max_length=1000)


class StartDiscussion(Local):
    kind: Literal["task"]
    task_id: Id
    task_version: Version


class AddComment(Local):
    reply_to: Id | None = None


class Resolution(Proposal):
    resolved: bool


class Selected(Proposal):
    conversation_id: Id
    audience: list[Id] = Field(min_length=1, max_length=1000)
    task_version: Version


class Comment(Model):
    files: list[PinnedFile]
    task_ids: list[UUID]
    documents: list[LinkedDocument]
    document_pins: list[SourceEnd]
    link_count: int
    id: UUID
    discussion_id: UUID
    task_id: UUID
    source_version: str
    reply_to: UUID | None
    author: UUID
    created_at: datetime
    text: str | None
    version: str
    resolved_by: UUID | None
    conversation_id: UUID | None
    message_id: UUID | None
    withdrawn: bool


class CommentList(Page):
    anchor: Id | None = None


SELECT = """SELECT c.id,c.discussion_id,d.task_id,d.task_version::text source_version,c.reply_to,c.author,c.created_at,
  CASE WHEN x.origin='message' THEN CASE WHEN m.retracted_at IS NULL THEN m.body END ELSE c.body END text,
  c.link_count,
  (SELECT coalesce(json_agg(json_build_object('file_id',f.id,'version_id',v.id,'name',f.name,
     'number',v.number) ORDER BY f.id,v.number),'[]')::text FROM chat.comment_media l
     JOIN media.files f ON f.workspace_id=l.workspace_id AND f.id=l.file_id
     JOIN media.file_versions v ON v.workspace_id=f.workspace_id AND v.file_id=f.id AND v.id=l.version_id
     WHERE l.workspace_id=c.workspace_id AND l.comment_id=c.id) files,
  ARRAY(SELECT task_id FROM chat.comment_tasks l WHERE l.workspace_id=c.workspace_id AND l.comment_id=c.id
     ORDER BY task_id) task_ids,
  (SELECT coalesce(json_agg(json_build_object('id',s.id,'kind',s.kind) ORDER BY s.id),'[]')::text
     FROM chat.comment_documents l JOIN studio.documents s ON s.workspace_id=l.workspace_id AND s.id=l.document_id
     WHERE l.workspace_id=c.workspace_id AND l.comment_id=c.id) documents,
  (SELECT coalesce(json_agg(json_build_object('kind','source','document_id',l.document_id,
     'revision_id',l.revision_id,'source_id',l.source_id,'frame',l.frame) ORDER BY l.document_id),'[]')::text
     FROM chat.comment_documents l JOIN studio.documents s ON s.workspace_id=l.workspace_id AND s.id=l.document_id
     WHERE l.workspace_id=c.workspace_id AND l.comment_id=c.id AND l.source_id IS NOT NULL) document_pins,
  c.version::text,c.resolved_by,x.conversation_id,x.message_id,m.retracted_at IS NOT NULL withdrawn
  FROM chat.comments c JOIN chat.discussions d ON d.workspace_id=c.workspace_id AND d.id=c.discussion_id
  LEFT JOIN chat.discussion_deliveries x ON x.workspace_id=c.workspace_id AND x.comment_id=c.id
  LEFT JOIN chat.messages m ON m.workspace_id=x.workspace_id AND m.id=x.message_id"""


file_list = TypeAdapter(list[PinnedFile])
document_list = TypeAdapter(list[LinkedDocument])
pin_list = TypeAdapter(list[SourceEnd])


def view(row: RowMapping) -> Comment:
    values = dict(row)
    if values["withdrawn"]:
        values.update(files=[], documents=[], document_pins=[], task_ids=[], link_count=0)
    else:
        values["files"] = file_list.validate_json(row["files"])
        values["documents"] = document_list.validate_json(row["documents"])
        values["document_pins"] = pin_list.validate_json(row["document_pins"])
    return Comment.model_validate(values)


async def read_comment(ctx: Context, key: UUID) -> Comment:
    return view(await ctx.db.one(SELECT + " WHERE c.id=:key", key=key))


async def subject(ctx: Context, key: UUID) -> RowMapping:
    return await ctx.db.one("SELECT * FROM chat.discussions WHERE id=:key", key=key)


async def insert(
    ctx: Context,
    policy: Policy,
    key: UUID,
    body: Local | Post,
    reply: UUID | None,
    project: UUID | None = None,
) -> UUID:
    row = await ctx.db.one(
        """INSERT INTO chat.comments(workspace_id,discussion_id,reply_to,author,body,link_count)
        VALUES(org.scope(),:d,:r,org.actor(),:text,:count) RETURNING id""",
        d=key,
        r=reply,
        text=body.text,
        count=body.link_count,
    )
    saved = UUID(str(row["id"]))
    if body.link_count:
        await link_post(ctx, policy, saved, body, body.audience, comment=True, project=project)
    return saved


async def finish(ctx: Context, key: UUID, op: str, inputs: object) -> Result[Comment]:
    current = await read_comment(ctx, key)
    receipt = await ctx.commit_record(
        op,
        inputs,
        subject=current.discussion_id,
        discussion_id=current.discussion_id,
        comment_id=key,
        task_id=current.task_id,
        version=current.version,
    )
    return ctx.result(current, receipt)


@router.get("/discussions/{discussion}", operation_id="getDiscussion")
async def comments(
    ctx: Ctx, discussion: Id, query: Annotated[CommentList, Query()]
) -> Result[list[Comment]]:
    await load_policy(ctx)
    await subject(ctx, discussion)
    rows = await ctx.db.all(
        SELECT + " WHERE c.discussion_id=:d ORDER BY c.created_at,c.id", d=discussion
    )
    if query.anchor:
        index = next((i for i, r in enumerate(rows) if r["id"] == query.anchor), -1)
        require(index >= 0, 404, "unavailable")
        rows = rows[max(0, index - query.limit // 2) :]
    return page(ctx, query, [view(r) for r in rows])


@router.post("/discussions", operation_id="startDiscussion", status_code=201)
async def start(ctx: Ctx, body: StartDiscussion) -> Result[Comment]:
    policy = await load_policy(ctx)
    task = await find(ctx, body.task_id)
    inputs = command(task.id, body)
    previous = await ctx.previous("startDiscussion", inputs)
    if previous and previous.comment_id:
        return ctx.result(await read_comment(ctx, previous.comment_id), previous)
    check_version(task.version, body.task_version)
    project = task.project_id
    require(project, 422, "project_required")
    assert project
    people = audience(policy, project)
    require(people == sorted(body.audience), 409, "audience_changed")
    row = await ctx.db.one(
        """INSERT INTO chat.discussions(workspace_id,project_id,task_id,task_version,audience,author)
       VALUES(org.scope(),:p,:t,:v,:a,org.actor()) RETURNING id""",
        p=project,
        t=task.id,
        v=int(task.version),
        a=people,
    )
    key = await insert(ctx, policy, row["id"], body, None, project)
    return await finish(ctx, key, "startDiscussion", inputs)


@router.post("/discussions/{discussion}/comments", operation_id="addComment", status_code=201)
async def add(ctx: Ctx, discussion: Id, body: AddComment) -> Result[Comment]:
    policy = await load_policy(ctx)
    thread = await subject(ctx, discussion)
    inputs = command(discussion, body)
    previous = await ctx.previous("addComment", inputs)
    if previous and previous.comment_id:
        return ctx.result(await read_comment(ctx, previous.comment_id), previous)
    current = audience(policy, thread["project_id"])
    require(sorted(body.audience) == current == thread["audience"], 409, "audience_changed")
    if body.reply_to:
        parent = await read_comment(ctx, body.reply_to)
        require(parent.discussion_id == discussion and not parent.withdrawn, 409, "reply_changed")
    key = await insert(ctx, policy, discussion, body, body.reply_to, thread["project_id"])
    return await finish(ctx, key, "addComment", inputs)


@router.post("/comments/{comment}/resolution", operation_id="resolveComment")
async def resolve(ctx: Ctx, comment: Id, body: Resolution) -> Result[Comment]:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM chat.comments WHERE id=:id FOR UPDATE", id=comment)
    inputs = command(comment, body)
    prior = await ctx.previous("resolveComment", inputs)
    if prior:
        return ctx.result(await read_comment(ctx, comment), prior)
    check_version(row["version"], body.base_version)
    require(ctx.person == row["author"] or ctx.user["manage"])
    await ctx.db.run(
        """UPDATE chat.comments SET version=version+1,resolved_by=CASE WHEN :flag THEN org.actor() END,
       resolved_at=CASE WHEN :flag THEN now() END WHERE id=:id""",
        flag=body.resolved,
        id=comment,
    )
    return await finish(ctx, comment, "resolveComment", inputs)


async def delivery(
    ctx: Context,
    discussion: UUID,
    comment_id: UUID,
    channel: UUID,
    message: UUID,
    root: UUID,
    origin: str,
) -> None:
    await ctx.db.run(
        """INSERT INTO chat.discussion_deliveries(workspace_id,discussion_id,comment_id,conversation_id,message_id,root_id,origin)
        VALUES(org.scope(),:d,:c,:channel,:message,:root,:origin)""",
        d=discussion,
        c=comment_id,
        channel=channel,
        message=message,
        root=root,
        origin=origin,
    )


async def link_reply(
    ctx: Context, policy: Policy, channel: Conversation, parent: UUID, message: UUID, body: Post
) -> None:
    source = await ctx.db.optional(
        """SELECT x.comment_id,x.discussion_id,x.root_id,d.audience,d.task_id
       FROM chat.discussion_deliveries x JOIN chat.discussions d ON d.workspace_id=x.workspace_id AND d.id=x.discussion_id
       WHERE x.message_id=:m AND x.conversation_id=:c""",
        m=parent,
        c=channel.id,
    )
    if not source or source["audience"] != channel.audience:
        return
    key = await insert(ctx, policy, source["discussion_id"], body, source["comment_id"])
    await delivery(
        ctx, source["discussion_id"], key, channel.id, message, source["root_id"], "message"
    )
    await ctx.db.run(
        """INSERT INTO chat.message_tasks(workspace_id,message_id,task_id,source_version,converted,creator)
        VALUES(org.scope(),:m,:t,1,false,org.actor()) ON CONFLICT DO NOTHING""",
        m=message,
        t=source["task_id"],
    )


@router.post("/comments/{comment}/deliveries", operation_id="publishComment")
async def publish(ctx: Ctx, comment: Id, body: Selected) -> Result[Comment]:
    policy = await load_policy(ctx)
    item = await read_comment(ctx, comment)
    thread = await subject(ctx, item.discussion_id)
    channel = await room(ctx, policy, body.conversation_id)
    require(ctx.person == item.author and channel.project_id == thread["project_id"])
    inputs = command(comment, body)
    prior = await ctx.previous("publishComment", inputs)
    if prior:
        return ctx.result(item, prior)
    check_version(item.version, body.base_version)
    task = await find(ctx, item.task_id)
    check_version(task.version, body.task_version)
    require(
        item.source_version == task.version and not item.message_id and item.text is not None,
        409,
        "comment_changed",
    )
    require(
        thread["audience"] == channel.audience == sorted(body.audience), 409, "audience_changed"
    )
    root = await ctx.db.optional(
        """SELECT root_id FROM chat.discussion_deliveries
        WHERE discussion_id=:d AND conversation_id=:c AND root_id=message_id""",
        d=item.discussion_id,
        c=channel.id,
    )
    reply = None
    if root:
        reply = root["root_id"]
        if item.reply_to:
            parent = await read_comment(ctx, item.reply_to)
            if parent.message_id:
                require(not parent.withdrawn, 409, "reply_changed")
                reply = parent.message_id
        await ctx.db.one(
            "SELECT id FROM chat.messages WHERE id=:m AND retracted_at IS NULL", m=root["root_id"]
        )
    assert item.text is not None
    require(
        len(item.files) + len(item.task_ids) + len(item.documents) == item.link_count,
        409,
        "links_changed",
    )
    post = Post(
        text=item.text,
        task_ids=list(dict.fromkeys([task.id, *item.task_ids])),
        document_ids=[d.id for d in item.documents],
        document_pins=item.document_pins,
        files=[
            Attachment(
                file_id=f.file_id, version_id=f.version_id, storage_audience=channel.audience
            )
            for f in item.files
        ],
        audience=channel.audience,
        reply_to=reply,
    )
    message = await append_post(ctx, policy, channel, post)
    await delivery(
        ctx,
        item.discussion_id,
        comment,
        channel.id,
        message,
        root["root_id"] if root else message,
        "comment",
    )
    receipt = await ctx.commit_record(
        "publishComment",
        inputs,
        subject=channel.id,
        conversation_id=channel.id,
        message_id=message,
        discussion_id=item.discussion_id,
        comment_id=comment,
        task_id=task.id,
        version=item.version,
        event="message.created",
    )
    return ctx.result(await read_comment(ctx, comment), receipt)
