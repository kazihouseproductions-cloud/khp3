"""Resolve live links after the allowed message page is known. Never copy grants."""

from datetime import datetime
from typing import TYPE_CHECKING, Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator

from .connection_pins import SourceEnd
from .core import Context, Ctx, Id, Model, Result, Version, check_version, require
from .policy import Policy, load_policy
from .reviews import Page, Search, page
from .tasks import CreateTask, Task, command, find, insert_task, record_history
from .tool_access import matrix

if TYPE_CHECKING:
    from .chat import Message

router = APIRouter(tags=["message actions"])


class Attachment(Model):
    file_id: Id
    version_id: Id
    storage_audience: list[Id] = Field(min_length=1, max_length=1000)


class PostedFile(Model):
    id: UUID
    message_id: UUID
    name: str
    file_id: UUID
    version_id: UUID
    number: int
    byte_count: int


class Referenced(Model):
    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=8000)]
    files: list[Attachment] = Field(default_factory=list, max_length=12)
    task_ids: list[Id] = Field(default_factory=list, max_length=20)
    document_ids: list[Id] = Field(default_factory=list, max_length=12)
    document_pins: list[SourceEnd] = Field(default_factory=list, max_length=12)

    @property
    def link_count(self) -> int:
        return len(self.files) + len(self.task_ids) + len(self.document_ids)

    @model_validator(mode="after")
    def content(self) -> "Referenced":
        if not self.text and not self.link_count:
            raise ValueError("Write a message or attach a reference")
        return self


class LinkedPost(Referenced):
    mentions: list[Id] = Field(default_factory=list, max_length=100)


class LinkedDocument(Model):
    id: UUID
    kind: str


class FileFilter(Search):
    type: Literal["image", "video", "audio", "document"] | None = None


FILES = """SELECT l.id,l.message_id,f.name,f.id file_id,v.id version_id,v.number,v.byte_count
 FROM chat.message_media l JOIN media.files f ON f.workspace_id=l.workspace_id AND f.space_id=l.space_id AND f.id=l.file_id
 JOIN media.file_versions v ON v.workspace_id=f.workspace_id AND v.file_id=f.id AND v.id=l.version_id
 JOIN chat.messages m ON m.workspace_id=l.workspace_id AND m.id=l.message_id AND m.retracted_at IS NULL"""


async def enrich(ctx: Context, messages: list["Message"]) -> None:
    posts = {m.id: m for m in messages if not m.retracted}
    if not posts:
        return
    keys = list(posts)
    for row in await ctx.db.all(
        """SELECT l.message_id,d.id,d.kind,l.revision_id,l.source_id,l.frame FROM chat.message_documents l
        JOIN studio.documents d ON d.workspace_id=l.workspace_id AND d.id=l.document_id
        WHERE l.message_id=ANY(:keys) ORDER BY d.id""",
        keys=keys,
    ):
        message = posts[row["message_id"]]
        message.documents.append(LinkedDocument(id=row["id"], kind=row["kind"]))
        if row["source_id"]:
            message.document_pins.append(
                SourceEnd(
                    kind="source",
                    document_id=row["id"],
                    revision_id=row["revision_id"],
                    source_id=row["source_id"],
                    frame=row["frame"],
                )
            )
    for row in await ctx.db.all(FILES + " WHERE l.message_id=ANY(:keys) ORDER BY l.id", keys=keys):
        posts[row["message_id"]].files.append(PostedFile.model_validate(dict(row)))
    for row in await ctx.db.all(
        """SELECT message_id,choice,count(*) n,bool_or(person_id=org.actor()) mine
        FROM chat.reactions WHERE message_id=ANY(:keys) GROUP BY message_id,choice ORDER BY choice""",
        keys=keys,
    ):
        post = posts[row["message_id"]]
        post.reactions[row["choice"]] = row["n"]
        if row["mine"]:
            post.reaction = row["choice"]
    for row in await ctx.db.all(
        "SELECT message_id,person_id FROM chat.mentions WHERE message_id=ANY(:keys) ORDER BY person_id",
        keys=keys,
    ):
        posts[row["message_id"]].mentions.append(row["person_id"])
    for row in await ctx.db.all(
        "SELECT message_id,task_id FROM chat.message_tasks WHERE message_id=ANY(:keys) ORDER BY task_id",
        keys=keys,
    ):
        posts[row["message_id"]].task_ids.append(row["task_id"])


def audience(policy: Policy, project: UUID) -> list[UUID]:
    return sorted(p for p in policy.people if policy.visible(project, p))


async def link_post(
    ctx: Context,
    policy: Policy,
    key: UUID,
    body: Referenced,
    people: list[UUID],
    *,
    comment: bool = False,
    project: UUID | None = None,
) -> None:
    pins = {pin.document_id: pin for pin in body.document_pins}
    require(
        len(pins) == len(body.document_pins)
        and set(pins) <= set(body.document_ids)
        and all(p.source_id for p in pins.values()),
        422,
        "invalid_links",
    )
    mentions = body.mentions if isinstance(body, LinkedPost) and not comment else []
    require(
        len(mentions) == len(set(mentions))
        and set(mentions) <= set(people)
        and len(set(body.document_ids)) == len(body.document_ids)
        and len(body.task_ids) == len(set(body.task_ids))
        and len({(f.file_id, f.version_id) for f in body.files}) == len(body.files),
        422,
        "invalid_links",
    )
    if body.document_ids:
        documents = await ctx.db.all(
            """SELECT id,project_id,tab FROM studio.documents
            WHERE id=ANY(:ids) AND project_id IS NOT NULL""",
            ids=body.document_ids,
        )
        require(len(documents) == len(body.document_ids), 404, "unavailable")
        for group in {r["project_id"] for r in documents}:
            require(
                (not project or project == group) and set(people) <= set(audience(policy, group)),
                409,
                "restricted_document",
            )
            grants = await matrix(ctx, policy, group)
            tabs = {r["tab"] for r in documents if r["project_id"] == group}
            require(
                all(
                    tabs <= {g.tab for g in grants.resolve(person) if g.level != "off"}
                    for person in people
                ),
                409,
                "restricted_document",
            )
        parent = "comment" if comment else "message"
        if pins:
            from .connections import source_check

            for document in documents:
                if pin := pins.get(document["id"]):
                    await source_check(ctx, document["project_id"], pin, False)
        await ctx.db.run(
            f"""INSERT INTO chat.{parent}_documents(workspace_id,{parent}_id,document_id,revision_id,source_id,frame)
            SELECT org.scope(),:key,d,r,s,f FROM unnest(CAST(:ids AS uuid[]),CAST(:revisions AS uuid[]),
              CAST(:sources AS uuid[]),CAST(:frames AS integer[])) AS chosen(d,r,s,f)""",
            key=key,
            ids=body.document_ids,
            revisions=[pins[d].revision_id if d in pins else None for d in body.document_ids],
            sources=[pins[d].source_id if d in pins else None for d in body.document_ids],
            frames=[pins[d].frame if d in pins else None for d in body.document_ids],
        )
    for person in mentions:
        await ctx.db.run(
            "INSERT INTO chat.mentions(workspace_id,message_id,person_id) VALUES(org.scope(),:m,:p)",
            m=key,
            p=person,
        )
    for task_id in body.task_ids:
        task = await find(ctx, task_id)
        require(
            task.project_id
            and (not project or project == task.project_id)
            and set(people) <= set(audience(policy, task.project_id)),
            409,
            "restricted_task",
        )
        if comment:
            await ctx.db.run(
                """INSERT INTO chat.comment_tasks(workspace_id,comment_id,task_id)
                VALUES(org.scope(),:key,:t)""",
                key=key,
                t=task_id,
            )
            continue
        await ctx.db.run(
            """INSERT INTO chat.message_tasks(workspace_id,message_id,task_id,source_version,converted,creator)
            VALUES(org.scope(),:m,:t,1,false,org.actor())""",
            m=key,
            t=task_id,
        )
    for file in body.files:
        data = await ctx.db.one(
            """SELECT v.space_id,s.project_id FROM media.file_versions v
            JOIN space.spaces s ON s.id=v.space_id AND s.workspace_id=v.workspace_id
            WHERE v.id=:v AND v.file_id=:f AND s.project_id IS NOT NULL""",
            v=file.version_id,
            f=file.file_id,
        )
        current = audience(policy, data["project_id"])
        require(
            (not project or project == data["project_id"])
            and sorted(file.storage_audience) == current
            and set(people) <= set(current),
            409,
            "audience_changed",
        )
        parent = "comment" if comment else "message"
        await ctx.db.run(
            f"""INSERT INTO chat.{parent}_media(workspace_id,space_id,{parent}_id,file_id,version_id)
            VALUES(org.scope(),:space,:m,:f,:v)""",
            space=data["space_id"],
            m=key,
            f=file.file_id,
            v=file.version_id,
        )


def file_kind(name: str) -> str:
    suffix = name.rsplit(".", 1)[-1].casefold()
    if suffix in {"png", "jpg", "jpeg", "webp", "gif", "tiff", "avif"}:
        return "image"
    if suffix in {"mov", "mp4", "webm", "mkv", "avi"}:
        return "video"
    if suffix in {"wav", "mp3", "aac", "ogg", "flac"}:
        return "audio"
    return "document"


@router.get("/conversations/{conversation}/files", operation_id="listConversationFiles")
async def files(
    ctx: Ctx, conversation: Id, query: Annotated[FileFilter, Query()]
) -> Result[list[PostedFile]]:
    await load_policy(ctx)
    await ctx.db.one("SELECT id FROM chat.conversations WHERE id=:c", c=conversation)
    rows = await ctx.db.all(
        FILES + " WHERE m.conversation_id=:c ORDER BY m.sequence DESC,l.id", c=conversation
    )
    return page(
        ctx,
        query,
        [
            PostedFile.model_validate(dict(r))
            for r in rows
            if query.search.casefold() in r["name"].casefold()
            and (not query.type or query.type == file_kind(r["name"]))
        ],
    )


class React(Model):
    choice: Literal["like", "love", "celebrate", "thanks", "question", "seen", "done"] | None


class Reaction(React):
    message_id: UUID


async def source(ctx: Context, key: UUID) -> UUID:
    row = await ctx.db.one(
        "SELECT conversation_id FROM chat.messages WHERE id=:id AND retracted_at IS NULL", id=key
    )
    return UUID(str(row["conversation_id"]))


@router.put("/messages/{message}/reaction", operation_id="reactToMessage")
async def react(ctx: Ctx, message: Id, body: React) -> Result[Reaction]:
    await load_policy(ctx)
    room = await source(ctx, message)
    inputs = command(message, body)
    receipt = await ctx.previous("reactToMessage", inputs)
    if not receipt:
        await ctx.db.run(
            "DELETE FROM chat.reactions WHERE message_id=:m AND person_id=org.actor()", m=message
        )
        if body.choice:
            await ctx.db.run(
                """INSERT INTO chat.reactions(workspace_id,message_id,person_id,choice)
                VALUES(org.scope(),:m,org.actor(),:choice)""",
                m=message,
                choice=body.choice,
            )
        receipt = await ctx.commit_record(
            "reactToMessage",
            inputs,
            subject=room,
            event="message.changed",
            conversation_id=room,
            message_id=message,
        )
    current = await ctx.db.optional(
        "SELECT choice FROM chat.reactions WHERE message_id=:m AND person_id=org.actor()", m=message
    )
    return ctx.result(
        Reaction(message_id=message, choice=current["choice"] if current else None), receipt
    )


Kind = Literal["message", "conversation", "task"]
COLUMNS = {"message": "message_id", "conversation": "conversation_id", "task": "task_id"}


class Favorite(Model):
    saved: bool


class SavedList(Page):
    kind: Kind | None = None


class Bookmark(Model):
    id: UUID
    kind: Kind
    item_id: UUID
    conversation_id: UUID | None
    saved_at: datetime
    title: str | None


@router.get("/me/saved-items", operation_id="getSavedItems")
async def bookmarks(ctx: Ctx, query: Annotated[SavedList, Query()]) -> Result[list[Bookmark]]:
    await load_policy(ctx)
    rows = await ctx.db.all("""SELECT s.id,s.kind,coalesce(s.task_id,s.message_id,s.conversation_id) item_id,
        coalesce(m.conversation_id,s.conversation_id) conversation_id,s.saved_at,
        coalesce(t.title,left(m.body,120)) title FROM chat.saved_items s
        LEFT JOIN chat.messages m ON s.workspace_id=m.workspace_id AND s.message_id=m.id AND m.retracted_at IS NULL
        LEFT JOIN work.tasks t ON t.workspace_id=s.workspace_id AND t.id=s.task_id AND t.recycled_at IS NULL
        ORDER BY s.saved_at DESC,s.id""")
    return page(
        ctx,
        query,
        [
            Bookmark.model_validate(dict(r))
            for r in rows
            if not query.kind or r["kind"] == query.kind
        ],
    )


@router.put("/me/saved-items/{kind}/{item}", operation_id="setSavedItem")
async def bookmark(ctx: Ctx, kind: Kind, item: Id, body: Favorite) -> Result[Favorite]:
    await load_policy(ctx)
    room = None
    project = None
    if kind == "message":
        room = await source(ctx, item)
    elif kind == "conversation":
        await ctx.db.one("SELECT id FROM chat.conversations WHERE id=:id", id=item)
        room = item
    else:
        task = await find(ctx, item)
        project = task.project_id
    column = COLUMNS[kind]
    inputs = (kind, item, body.saved)
    receipt = await ctx.previous("setSavedItem", inputs)
    if not receipt:
        if body.saved:
            await ctx.db.run(
                f"""INSERT INTO chat.saved_items(workspace_id,person_id,kind,{column})
                VALUES(org.scope(),org.actor(),:kind,:id) ON CONFLICT DO NOTHING""",
                kind=kind,
                id=item,
            )
        else:
            await ctx.db.run(
                f"DELETE FROM chat.saved_items WHERE {column}=:id AND person_id=org.actor()",
                id=item,
            )
        receipt = await ctx.commit_record(
            "setSavedItem",
            inputs,
            subject=item,
            project_id=project,
            conversation_id=room,
            message_id=item if kind == "message" else None,
            task_id=item if kind == "task" else None,
        )
    current = await ctx.db.optional(
        f"SELECT id FROM chat.saved_items WHERE {column}=:id AND person_id=org.actor()", id=item
    )
    return ctx.result(Favorite(saved=bool(current)), receipt)


class Conversion(Model):
    base_version: Version
    space_id: Id
    audience: list[Id] = Field(min_length=1, max_length=1000)
    task: CreateTask


@router.post("/messages/{message}/tasks", operation_id="convertMessage", status_code=201)
async def convert(ctx: Ctx, message: Id, body: Conversion) -> Result[Task]:
    policy = await load_policy(ctx)
    channel = await source(ctx, message)
    inputs = command(message, body)
    prior = await ctx.previous("convertMessage", inputs)
    if prior and prior.task_id:
        return ctx.result(await find(ctx, prior.task_id), prior)
    row = await ctx.db.one("SELECT version FROM chat.messages WHERE id=:m FOR UPDATE", m=message)
    check_version(row["version"], body.base_version)
    target = await ctx.db.one(
        "SELECT project_id,person_id FROM space.spaces WHERE id=:s", s=body.space_id
    )
    project = target["project_id"]
    if project:
        policy.project(ctx, project)
        people = audience(policy, project)
    else:
        require(ctx.person == target["person_id"])
        people = [ctx.person]
    require(people == sorted(body.audience), 409, "audience_changed")
    task = await insert_task(ctx, policy, body.space_id, body.task)
    await ctx.db.run(
        """INSERT INTO chat.message_tasks(workspace_id,message_id,task_id,source_version,converted,creator)
        VALUES(org.scope(),:m,:t,:v,true,org.actor())""",
        m=message,
        t=task.id,
        v=row["version"],
    )
    await record_history(ctx, task, "convertMessage", "0", {}, body.task.model_dump(mode="json"))
    receipt = await ctx.commit_record(
        "convertMessage",
        inputs,
        subject=channel,
        conversation_id=channel,
        task_id=task.id,
        message_id=message,
        project_id=project,
        space_id=body.space_id,
        version=task.version,
        event="message.changed",
    )
    return ctx.result(await find(ctx, task.id), receipt)
