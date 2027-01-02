"""Personal watches and shared source matches. No rule republishes a message."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header
from pydantic import model_validator
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Name, Receipt, Result, Version, check_version, require
from .policy import load_policy
from .tasks import command

router = APIRouter(tags=["subscriptions"])
Mode = Literal["all", "mentions", "watched", "mute"]


class AlertChoice(Model):
    conversation_id: Id
    mode: Mode
    base_version: Version


class Setting(Model):
    conversation_id: UUID
    mode: Mode
    version: str


class WatchInput(Model):
    conversation_id: Id
    thread_id: Id | None = None
    phrase: Name | None = None
    all_messages: bool = False
    destination_id: Id | None = None
    base_version: Version | None = None

    @model_validator(mode="after")
    def target(self) -> "WatchInput":
        if (
            sum((bool(self.thread_id), self.all_messages, bool(self.phrase or self.destination_id)))
            != 1
            or self.conversation_id == self.destination_id
        ):
            raise ValueError("Choose a thread or a matching rule")
        return self


class Watch(Model):
    id: UUID
    version: str
    conversation_id: UUID
    thread_id: UUID | None
    phrase: str | None
    destination_id: UUID | None


class Received(Model):
    conversation_id: UUID
    message_id: UUID
    excerpt: str


class Subscriptions(Model):
    setting: Setting | None
    watches: list[Watch]
    received: list[Received]
    routes: list[Watch]


async def channel(ctx: Context, key: UUID) -> RowMapping:
    return await ctx.db.one("SELECT id,project_id FROM chat.conversations WHERE id=:k", k=key)


async def setting(ctx: Context, key: UUID) -> Setting:
    await channel(ctx, key)
    row = await ctx.db.optional(
        "SELECT version,mode FROM chat.alert_settings WHERE conversation_id=:k", k=key
    )
    return Setting(
        conversation_id=key,
        mode=row["mode"] if row else "all",
        version=str(row["version"]) if row else "1",
    )


def view(row: RowMapping) -> Watch:
    return Watch(
        id=row["id"],
        conversation_id=row["conversation_id"],
        destination_id=row["destination_id"],
        phrase=row["phrase"],
        thread_id=row["thread_id"],
        version=str(row["version"]),
    )


@router.get("/me/subscriptions", operation_id="getSubscriptions")
async def subscriptions(
    ctx: Ctx, conversation_id: Id | None = None, thread_id: Id | None = None
) -> Result[Subscriptions]:
    await load_policy(ctx)
    choice = await setting(ctx, conversation_id) if conversation_id else None
    rows = await ctx.db.all("""SELECT s.* FROM chat.subscriptions s LEFT JOIN chat.messages m ON m.workspace_id=s.workspace_id
        AND m.id=s.thread_id WHERE s.removed_at IS NULL AND (s.thread_id IS NULL OR (m.id IS NOT NULL AND m.retracted_at IS NULL))
        ORDER BY s.changed_at DESC,s.id""")
    watches = [
        view(r)
        for r in rows
        if (not thread_id or r["thread_id"] == thread_id)
        and (not conversation_id or conversation_id in (r["conversation_id"], r["destination_id"]))
    ]
    received = []
    routes = []
    if conversation_id and not thread_id:
        routes = [
            view(r)
            for r in await ctx.db.all(
                """SELECT *,NULL::uuid thread_id FROM chat.project_routes
            WHERE removed_at IS NULL AND :target IN(conversation_id,destination_id) ORDER BY changed_at DESC,id""",
                target=conversation_id,
            )
        ]
        matches = await ctx.db.all(
            """SELECT m.conversation_id,m.id message_id,coalesce(left(m.body,180),'') excerpt
            FROM chat.messages m WHERE m.retracted_at IS NULL AND (EXISTS(
             SELECT FROM chat.subscriptions s WHERE s.workspace_id=m.workspace_id AND s.conversation_id=m.conversation_id
             AND s.destination_id=:target AND s.removed_at IS NULL AND m.created_at>=s.changed_at
             AND (s.phrase IS NULL OR strpos(lower(m.body),lower(s.phrase))>0))
             OR EXISTS(SELECT FROM chat.project_routes r WHERE r.workspace_id=m.workspace_id
             AND r.conversation_id=m.conversation_id AND r.destination_id=:target AND r.removed_at IS NULL
             AND (r.phrase IS NULL OR strpos(lower(m.body),lower(r.phrase))>0)))
             ORDER BY m.created_at DESC,m.id DESC LIMIT 50""",
            target=conversation_id,
        )
        received = [Received.model_validate(dict(r)) for r in matches]
    return ctx.result(
        Subscriptions(setting=choice, watches=watches, received=received, routes=routes)
    )


@router.put("/me/subscriptions/{subscription}", operation_id="saveSubscription")
async def save(ctx: Ctx, subscription: Id, body: WatchInput) -> Result[Watch]:
    await load_policy(ctx)
    inputs = command(subscription, body)
    origin = await channel(ctx, body.conversation_id)
    if body.thread_id:
        await ctx.db.one(
            """SELECT id FROM chat.messages WHERE conversation_id=:c AND id=:t
            AND thread_id IS NULL AND retracted_at IS NULL""",
            c=body.conversation_id,
            t=body.thread_id,
        )
    if body.destination_id:
        target = await channel(ctx, body.destination_id)
        require(origin["project_id"] and target["project_id"], 422, "project_channel_required")
    old = await ctx.db.optional(
        "SELECT * FROM chat.subscriptions WHERE id=:id FOR UPDATE", id=subscription
    )
    prior = await ctx.previous("saveSubscription", inputs)
    if prior:
        if old and not old["removed_at"]:
            return ctx.result(view(old), prior)
        require(False, 409, "watch_removed")
    if old:
        require(
            not old["removed_at"]
            and str(old["version"]) == body.base_version
            and old["conversation_id"] == body.conversation_id
            and old["destination_id"] == body.destination_id,
            409,
            "watch_changed",
        )
        row = await ctx.db.one(
            """UPDATE chat.subscriptions SET version=version+1,changed_at=now(),thread_id=:t,phrase=:p
            WHERE id=:id RETURNING *""",
            t=body.thread_id,
            p=body.phrase,
            id=subscription,
        )
    else:
        require(body.base_version is None, 409, "watch_changed")
        row = await ctx.db.one(
            """INSERT INTO chat.subscriptions(workspace_id,person_id,id,conversation_id,thread_id,phrase,destination_id)
            VALUES(org.scope(),org.actor(),:id,:c,:t,:p,:d) RETURNING *""",
            id=subscription,
            c=body.conversation_id,
            t=body.thread_id,
            p=body.phrase,
            d=body.destination_id,
        )
    receipt = await ctx.commit_record(
        "saveSubscription",
        inputs,
        subject=subscription,
        conversation_id=body.conversation_id,
        version=str(row["version"]),
    )
    return ctx.result(view(row), receipt)


@router.delete("/me/subscriptions/{subscription}", operation_id="removeSubscription")
async def remove(
    ctx: Ctx, subscription: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Receipt]:
    await load_policy(ctx)
    row = await ctx.db.one(
        "SELECT * FROM chat.subscriptions WHERE id=:id FOR UPDATE", id=subscription
    )
    inputs = (subscription, x_base_version)
    prior = await ctx.previous("removeSubscription", inputs)
    if prior:
        return ctx.result(prior, prior)
    check_version(row["version"], x_base_version)
    require(not row["removed_at"], 409, "watch_removed")
    await ctx.db.run(
        "UPDATE chat.subscriptions SET version=version+1,removed_at=now() WHERE id=:id",
        id=subscription,
    )
    receipt = await ctx.commit_record(
        "removeSubscription",
        inputs,
        subject=subscription,
        conversation_id=row["conversation_id"],
        version=str(row["version"] + 1),
    )
    return ctx.result(receipt, receipt)


@router.put("/me/alert-settings", operation_id="saveAlertSettings")
async def save_settings(ctx: Ctx, body: AlertChoice) -> Result[Setting]:
    await load_policy(ctx)
    key = body.conversation_id
    current = await setting(ctx, key)
    inputs = body.model_dump(mode="json")
    if prior := await ctx.previous("saveAlertSettings", inputs):
        return ctx.result(current, prior)
    check_version(current.version, body.base_version)
    await ctx.db.run(
        """INSERT INTO chat.alert_settings(workspace_id,person_id,conversation_id,mode,version)
        VALUES(org.scope(),org.actor(),:c,:mode,2) ON CONFLICT(workspace_id,person_id,conversation_id)
        DO UPDATE SET mode=excluded.mode,version=chat.alert_settings.version+1""",
        c=key,
        mode=body.mode,
    )
    changed = await setting(ctx, key)
    receipt = await ctx.commit_record(
        "saveAlertSettings",
        inputs,
        subject=ctx.person,
        conversation_id=key,
        version=changed.version,
    )
    return ctx.result(changed, receipt)


class ProjectRoute(Model):
    conversation_id: Id
    destination_id: Id
    phrase: Name | None = None


async def route_access(ctx: Context, source: UUID, destination: UUID) -> None:
    policy = await load_policy(ctx)
    require(ctx.user["manage"])
    require(source != destination, 422, "project_channel_required")
    for key in (source, destination):
        row = await channel(ctx, key)
        require(row["project_id"], 422, "project_channel_required")
        project = policy.project(ctx, row["project_id"])
        require(not project["archived"], 409, "archived_destination")


@router.put("/project-routes/{route}", operation_id="createProjectRoute")
async def create_route(ctx: Ctx, route: Id, body: ProjectRoute) -> Result[Receipt]:
    await route_access(ctx, body.conversation_id, body.destination_id)
    inputs = command(route, body)
    prior = await ctx.previous("createProjectRoute", inputs)
    if prior:
        return ctx.result(prior, prior)
    saved = await ctx.db.optional(
        """INSERT INTO chat.project_routes(workspace_id,id,actor,conversation_id,destination_id,phrase)
      VALUES(org.scope(),:id,org.actor(),:source,:target,:phrase) ON CONFLICT DO NOTHING RETURNING id""",
        id=route,
        source=body.conversation_id,
        target=body.destination_id,
        phrase=body.phrase,
    )
    require(saved, 409, "duplicate_route")
    receipt = await ctx.commit_record(
        "createProjectRoute",
        inputs,
        subject=route,
        conversation_id=body.conversation_id,
        version="1",
    )
    return ctx.result(receipt, receipt)


@router.delete("/project-routes/{route}", operation_id="removeProjectRoute")
async def remove_route(
    ctx: Ctx, route: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Receipt]:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM chat.project_routes WHERE id=:id FOR UPDATE", id=route)
    await route_access(ctx, row["conversation_id"], row["destination_id"])
    inputs = (route, x_base_version)
    prior = await ctx.previous("removeProjectRoute", inputs)
    if prior:
        return ctx.result(prior, prior)
    check_version(row["version"], x_base_version)
    require(not row["removed_at"], 409, "route_removed")
    await ctx.db.run(
        "UPDATE chat.project_routes SET version=version+1,removed_at=now() WHERE id=:id", id=route
    )
    receipt = await ctx.commit_record(
        "removeProjectRoute",
        inputs,
        subject=route,
        conversation_id=row["conversation_id"],
        version=str(row["version"] + 1),
    )
    return ctx.result(receipt, receipt)
