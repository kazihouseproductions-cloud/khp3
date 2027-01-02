"""Private conversations and channel posts. The same audience controls reads, replies and receipts."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator
from sqlalchemy import RowMapping

from .connection_pins import SourceEnd
from .core import Context, Ctx, Id, Model, Result, Version, check_version, require
from .message_links import LinkedDocument, LinkedPost, PostedFile, enrich, link_post
from .policy import Policy, load_policy
from .reviews import Page, page
from .tasks import command

router = APIRouter(tags=["messages"])
Channel = Literal["direct", "project", "team"]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8000)]


class Conversation(Model):
    id: UUID
    kind: Channel
    name: str
    project_id: UUID | None
    team_id: UUID | None
    audience: list[UUID]
    can_send: bool
    unread: int
    through_id: UUID | None
    last_at: datetime | None
    favorite: bool


class Direct(Model):
    recipient_id: Id


class Message(Model):
    id: UUID
    sequence: str
    author: UUID
    text: str | None
    version: str
    reply_to: UUID | None
    thread_id: UUID | None
    created_at: datetime
    edited_at: datetime | None
    retracted: bool
    read: bool
    saved: bool
    link_count: int
    mentions: list[UUID] = Field(default_factory=list)
    documents: list[LinkedDocument] = Field(default_factory=list)
    document_pins: list[SourceEnd] = Field(default_factory=list)
    files: list[PostedFile] = Field(default_factory=list)
    reactions: dict[str, int] = Field(default_factory=dict)
    reaction: str | None = None
    task_ids: list[UUID] = Field(default_factory=list)


class SavedMessage(Model):
    id: Id
    base_version: Version


class Post(LinkedPost):
    draft: SavedMessage | None = None
    reply_to: Id | None = None
    thread_id: Id | None = None
    audience: list[Id] = Field(min_length=1, max_length=1000)


class Edit(Model):
    text: Text
    base_version: Version


class Retract(Model):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    base_version: Version


class Read(Model):
    visible_ids: list[Id] = Field(default_factory=list, max_length=250)
    through_id: Id | None = None

    @model_validator(mode="after")
    def one_mode(self) -> "Read":
        if bool(self.visible_ids) == bool(self.through_id) or len(self.visible_ids) != len(
            set(self.visible_ids)
        ):
            raise ValueError("Specify visible items or an observed boundary")
        return self


class Conversations(Page):
    favorites: bool = Field(default=False, strict=False)
    type: Channel | None = None
    project_id: Id | None = None


class Messages(Page):
    around: Id | None = None
    before: Id | None = None
    after: Id | None = None
    thread_id: Id | None = None
    search: str = Field(default="", max_length=240)


# All three joins are scoped by RLS. Contiguous receipt and out-of-order marks are independent.
SEEN = """ LEFT JOIN chat.read_cursors r ON r.workspace_id=m.workspace_id AND r.conversation_id=m.conversation_id
    AND r.person_id=org.actor()
    LEFT JOIN chat.read_marks k ON k.workspace_id=m.workspace_id AND k.conversation_id=m.conversation_id
    AND k.person_id=org.actor() AND k.sequence=m.sequence """
UNREAD = """m.author<>org.actor() AND m.retracted_at IS NULL AND m.sequence>coalesce(r.through,0) AND k.sequence IS NULL"""
CHANNELS = f"""SELECT c.*,g.name team_name,last.id through_id,last.created_at last_at,
    EXISTS(SELECT FROM chat.saved_items s WHERE s.conversation_id=c.id AND s.workspace_id=org.scope()) favorite,
    (SELECT count(*) FROM chat.messages m {SEEN} WHERE m.conversation_id=c.id AND {UNREAD}) unread
    FROM chat.conversations c LEFT JOIN org.teams g ON g.id=c.team_id
    LEFT JOIN chat.messages last ON last.conversation_id=c.id AND last.sequence=c.sequence"""
MESSAGES = f"""SELECT m.id,m.sequence::text,m.author,CASE WHEN m.retracted_at IS NULL THEN m.link_count ELSE 0 END link_count,
    CASE WHEN m.retracted_at IS NULL THEN m.body END AS text,
    EXISTS(SELECT FROM chat.saved_items s WHERE s.message_id=m.id AND s.workspace_id=org.scope()) saved,
    m.version::text,m.reply_to,m.thread_id,m.created_at,m.edited_at,m.retracted_at IS NOT NULL retracted,
    NOT ({UNREAD}) AS read FROM chat.messages m {SEEN}"""


def project(ctx: Context, policy: Policy, row: RowMapping) -> Conversation:
    project_id, team = row["project_id"], row["team_id"]
    kind: Channel
    if project_id:
        kind = "project"
        name = policy.path(project_id)
        audience = [p for p in policy.people if policy.visible(project_id, p)]
    elif team:
        kind = "team"
        name = row["team_name"]
        audience = [p for p in policy.people if team in policy.teams.get(p, set())]
    else:
        kind = "direct"
        audience = [row["first_id"], row["second_id"]]
        peer = next(p for p in audience if p != ctx.person)
        name = (
            policy.people[peer]["display_name"] if peer in policy.people else "Inactive colleague"
        )
    require(ctx.person in audience, 404, "unavailable")
    return Conversation(
        id=row["id"],
        project_id=project_id,
        team_id=team,
        kind=kind,
        name=name,
        favorite=row["favorite"],
        audience=sorted(audience),
        can_send=all(p in policy.people for p in audience),
        unread=row["unread"],
        through_id=row["through_id"],
        last_at=row["last_at"],
    )


async def room(ctx: Context, policy: Policy, conversation: UUID) -> Conversation:
    row = await ctx.db.one(CHANNELS + " WHERE c.id=:id", id=conversation)
    return project(ctx, policy, row)


@router.get("/conversations", operation_id="listConversations")
async def channels(
    ctx: Ctx, query: Annotated[Conversations, Query()]
) -> Result[list[Conversation]]:
    policy = await load_policy(ctx)
    if query.project_id:
        policy.project(ctx, query.project_id)
    rows = await ctx.db.all(CHANNELS + " ORDER BY last_at DESC NULLS LAST,c.id")
    result = [project(ctx, policy, r) for r in rows]
    return page(
        ctx,
        query,
        [
            c
            for c in result
            if (not query.type or c.kind == query.type)
            and (not query.favorites or c.favorite)
            and (not query.project_id or c.project_id == query.project_id)
        ],
    )


@router.get("/conversations/{conversation}", operation_id="getConversation")
async def detail(ctx: Ctx, conversation: Id) -> Result[Conversation]:
    return ctx.result(await room(ctx, await load_policy(ctx), conversation))


@router.post("/conversations/direct", operation_id="getOrCreateDirect")
async def direct(ctx: Ctx, body: Direct) -> Result[Conversation]:
    policy = await load_policy(ctx)
    require(
        body.recipient_id in policy.people and body.recipient_id != ctx.person,
        422,
        "invalid_recipient",
    )
    prior = await ctx.previous("getOrCreateDirect", body.recipient_id)
    if prior and prior.conversation_id:
        return ctx.result(await room(ctx, policy, prior.conversation_id), prior)
    first, second = sorted([ctx.person, body.recipient_id])
    row = await ctx.db.optional(
        "SELECT id FROM chat.conversations WHERE first_id=:a AND second_id=:b", a=first, b=second
    )
    if not row:
        row = await ctx.db.one(
            """INSERT INTO chat.conversations(workspace_id,first_id,second_id)
            VALUES(org.scope(),:a,:b) RETURNING id""",
            a=first,
            b=second,
        )
    receipt = await ctx.commit_record(
        "getOrCreateDirect", body.recipient_id, conversation_id=row["id"], subject=row["id"]
    )
    return ctx.result(await room(ctx, policy, row["id"]), receipt)


async def message(ctx: Context, item: UUID) -> Message:
    result = await ctx.db.one(MESSAGES + " WHERE m.id=:id", id=item)
    post = Message.model_validate(dict(result))
    await enrich(ctx, [post])
    return post


async def sequence(ctx: Context, conversation: UUID, item: UUID) -> int:
    return int(
        (
            await ctx.db.one(
                "SELECT sequence FROM chat.messages WHERE conversation_id=:c AND id=:id",
                c=conversation,
                id=item,
            )
        )["sequence"]
    )


@router.get("/conversations/{conversation}/messages", operation_id="listMessages")
async def messages(
    ctx: Ctx, conversation: Id, query: Annotated[Messages, Query()]
) -> Result[list[Message]]:
    await load_policy(ctx)
    await ctx.db.one("SELECT id FROM chat.conversations WHERE id=:c", c=conversation)
    require(
        sum(k is not None for k in (query.before, query.after, query.around)) <= 1,
        422,
        "invalid_boundary",
    )
    where = " WHERE m.conversation_id=:c"
    values: dict[str, object] = {"c": conversation}
    if query.around:
        values["limit_seq"] = await sequence(ctx, conversation, query.around) + query.limit // 2
        where += " AND m.sequence<=:limit_seq"
    if query.before or query.after:
        boundary = query.before or query.after
        assert boundary
        values["limit_seq"] = await sequence(ctx, conversation, boundary)
        where += " AND m.sequence" + ("<" if query.before else ">") + ":limit_seq"
    if query.thread_id:
        where += " AND (m.id=:thread OR m.thread_id=:thread)"
        values["thread"] = query.thread_id
    if query.search:
        where += " AND m.retracted_at IS NULL AND strpos(lower(m.body),lower(:query))>0"
        values["query"] = query.search
    # Open at the most recent messages. Follow an 'after' boundary forwards.
    order = " ASC" if query.after else " DESC"
    suffix = " ORDER BY m.sequence" + order
    if not query.cursor:
        suffix += " LIMIT :take"
        values["take"] = query.limit + 1
    rows = await ctx.db.all(MESSAGES + where + suffix, **values)
    result = page(ctx, query, [Message.model_validate(dict(r)) for r in rows])
    if not query.after:
        result.data.reverse()
    await enrich(ctx, result.data)
    return result


@router.post("/conversations/{conversation}/messages", operation_id="sendMessage", status_code=201)
async def send(ctx: Ctx, conversation: Id, body: Post) -> Result[Message]:
    policy = await load_policy(ctx)
    channel = await room(ctx, policy, conversation)
    inputs = command(conversation, body)
    prior = await ctx.previous("sendMessage", inputs)
    if prior and prior.message_id:
        return ctx.result(await message(ctx, prior.message_id), prior)
    key = await append_post(ctx, policy, channel, body)
    if body.reply_to:
        from .discussions import link_reply

        await link_reply(ctx, policy, channel, body.reply_to, key, body)
    receipt = await ctx.commit_record(
        "sendMessage",
        inputs,
        subject=conversation,
        conversation_id=conversation,
        message_id=key,
        event="message.created",
        version="1",
    )
    return ctx.result(await message(ctx, key), receipt)


async def append_post(ctx: Context, policy: Policy, channel: Conversation, body: Post) -> UUID:
    conversation = channel.id
    require(channel.can_send and sorted(body.audience) == channel.audience, 409, "audience_changed")
    thread = None
    if body.reply_to:
        parent = await ctx.db.one(
            """SELECT id,thread_id FROM chat.messages WHERE conversation_id=:c
            AND id=:id AND retracted_at IS NULL""",
            c=conversation,
            id=body.reply_to,
        )
        thread = parent["thread_id"] or parent["id"]
    require(not body.thread_id or body.thread_id == thread, 409, "thread_changed")
    row = await ctx.db.one(
        """WITH c AS (UPDATE chat.conversations SET sequence=sequence+1 WHERE id=:id
         RETURNING id,sequence)
         INSERT INTO chat.messages(workspace_id,conversation_id,sequence,author,body,reply_to,thread_id,link_count)
         SELECT org.scope(),id,sequence,org.actor(),:body,:reply,:thread,:link_count FROM c RETURNING id""",
        link_count=body.link_count,
        id=conversation,
        body=body.text,
        reply=body.reply_to,
        thread=thread,
    )
    await link_post(ctx, policy, row["id"], body, channel.audience)
    if body.draft:
        consumed = await ctx.db.optional(
            """UPDATE work.drafts SET state='consumed',body='',message_id=:m,
            version=version+1,updated_at=clock_timestamp() WHERE author=org.actor() AND conversation_id=:c
            AND id=:d AND state='private' AND version=:version AND reply_to IS NOT DISTINCT FROM CAST(:reply AS uuid)
            RETURNING id""",
            m=row["id"],
            c=conversation,
            d=body.draft.id,
            version=int(body.draft.base_version),
            reply=body.reply_to,
        )
        require(consumed, 409, "draft_changed")
    await ctx.db.run(
        """INSERT INTO chat.notifications(workspace_id,person_id,conversation_id,message_id)
         SELECT org.scope(),person,:c,:m FROM unnest(CAST(:people AS uuid[])) person WHERE person<>org.actor()""",
        people=channel.audience,
        c=conversation,
        m=row["id"],
    )
    return UUID(str(row["id"]))


async def revise(ctx: Context, item: UUID, body: Edit | Retract) -> Result[Message]:
    await load_policy(ctx)
    row = await ctx.db.one(
        "SELECT * FROM chat.messages WHERE id=:id AND author=org.actor() FOR UPDATE", id=item
    )
    operation = "editMessage" if isinstance(body, Edit) else "retractMessage"
    inputs = command(item, body)
    prior = await ctx.previous(operation, inputs)
    if prior:
        return ctx.result(await message(ctx, item), prior)
    check_version(row["version"], body.base_version)
    require(not row["retracted_at"], 409, "message_removed")
    await ctx.db.run(
        """INSERT INTO chat.message_revisions(workspace_id,conversation_id,message_id,version,previous_body,changed_by,reason)
         VALUES(org.scope(),:c,:id,:v,:text,org.actor(),:reason)""",
        c=row["conversation_id"],
        id=item,
        v=row["version"],
        text=row["body"],
        reason=body.reason if isinstance(body, Retract) else None,
    )
    if isinstance(body, Edit):
        await ctx.db.run(
            "UPDATE chat.messages SET body=:text,edited_at=now(),version=version+1 WHERE id=:id",
            text=body.text,
            id=item,
        )
    else:
        await ctx.db.run(
            "UPDATE chat.messages SET retracted_at=now(),version=version+1 WHERE id=:id", id=item
        )
    changed = await message(ctx, item)
    receipt = await ctx.commit_record(
        operation,
        inputs,
        subject=row["conversation_id"],
        conversation_id=row["conversation_id"],
        message_id=item,
        version=changed.version,
        event="message.retracted" if changed.retracted else "message.changed",
    )
    return ctx.result(changed, receipt)


@router.patch("/messages/{message}", operation_id="editMessage")
async def edit(ctx: Ctx, message: Id, body: Edit) -> Result[Message]:
    return await revise(ctx, message, body)


@router.post("/messages/{message}/retract", operation_id="retractMessage")
async def retract(ctx: Ctx, message: Id, body: Retract) -> Result[Message]:
    return await revise(ctx, message, body)


@router.post("/conversations/{conversation}/read", operation_id="readMessages")
async def mark(ctx: Ctx, conversation: Id, body: Read) -> Result[Conversation]:
    policy = await load_policy(ctx)
    channel = await room(ctx, policy, conversation)
    inputs = command(conversation, body)
    prior = await ctx.previous("readMessages", inputs)
    if prior:
        return ctx.result(channel, prior)
    through = await sequence(ctx, conversation, body.through_id) if body.through_id else 0
    if body.visible_ids:
        rows = await ctx.db.all(
            "SELECT sequence FROM chat.messages WHERE conversation_id=:c AND id=ANY(:ids)",
            c=conversation,
            ids=body.visible_ids,
        )
        require(len(rows) == len(body.visible_ids), 404, "unavailable")
        await ctx.db.run(
            """INSERT INTO chat.read_marks(workspace_id,conversation_id,person_id,sequence)
            SELECT org.scope(),:c,org.actor(),s FROM unnest(CAST(:numbers AS bigint[])) s ON CONFLICT DO NOTHING""",
            c=conversation,
            numbers=[r["sequence"] for r in rows],
        )
    cursor = await ctx.db.one(
        f"""SELECT coalesce(min(m.sequence)-1,(SELECT sequence FROM chat.conversations WHERE id=:c)) n
         FROM chat.messages m {SEEN} WHERE m.conversation_id=:c AND m.sequence>:through AND {UNREAD}""",
        c=conversation,
        through=through,
    )
    await ctx.db.run(
        """INSERT INTO chat.read_cursors(workspace_id,conversation_id,person_id,through)
        VALUES(org.scope(),:c,org.actor(),:n) ON CONFLICT(workspace_id,conversation_id,person_id)
        DO UPDATE SET through=greatest(chat.read_cursors.through,excluded.through)""",
        c=conversation,
        n=cursor["n"],
    )
    await ctx.db.run(
        "DELETE FROM chat.read_marks WHERE conversation_id=:c AND sequence<=:n",
        c=conversation,
        n=cursor["n"],
    )
    receipt = await ctx.commit_record(
        "readMessages",
        inputs,
        subject=conversation,
        conversation_id=conversation,
        event="conversation.read",
    )
    return ctx.result(await room(ctx, policy, conversation), receipt)
