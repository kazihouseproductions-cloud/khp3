"""Session-bound panels and exact, owner-reviewed presentation settings."""

from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Request
from pydantic import Field, model_validator

from . import dialogue
from .core import (
    Context,
    Ctx,
    Id,
    Model,
    Problem,
    Receipt,
    Result,
    Version,
    now,
    require,
    transaction,
)
from .policy import load_policy
from .tasks import find

router = APIRouter(prefix="/ai", tags=["assistant"])
Setting = Literal["first", "length"]
Value = Literal["owner", "deadline", "status", "concise", "detailed"]
Action = Literal["save", "edit", "disable", "forget"]


class Preference(Model):
    id: UUID
    setting: Setting
    value: Value
    enabled: bool
    version: str


class Proposal(Model):
    panel_id: Id
    action: Action
    setting: Setting
    value: Value | None = None
    preference_id: Id | None = None
    base_version: Version | None = None

    @model_validator(mode="after")
    def check(self) -> "Proposal":
        if (self.action == "save") != (self.preference_id is None) or bool(
            self.preference_id
        ) != bool(self.base_version):
            raise ValueError("Inconsistent setting reference")
        if (self.action in {"save", "edit"}) != bool(self.value):
            raise ValueError("Inconsistent preference action")
        if self.value and ((self.setting == "length") != (self.value in ("concise", "detailed"))):
            raise ValueError("Incompatible value")
        return self


class Preview(Model):
    id: UUID
    expires_at: datetime
    action: Action
    before: Preference | None
    after: Preference | None
    purpose: Literal["tasks"] = "tasks"
    audience: Literal["only_me"] = "only_me"


class Confirm(Model):
    panel_id: Id
    base_version: Version | None


class Scope(Model):
    id: UUID
    path: str


class Capabilities(Model):
    version: Literal[1] = 1
    panel_id: UUID
    projects: list[Scope]
    project_id: UUID | None
    task_id: UUID | None
    exact: bool
    sources: list[Literal["project_tasks", "checklists"]]
    personal_preferences: Literal[True] = True
    actions: list[
        Literal["preference.save", "preference.edit", "preference.disable", "preference.forget"]
    ]
    semantic: Literal["not_configured", "task_titles"] = "not_configured"
    summaries: Literal["not_qualified"] = "not_qualified"
    chat_models: list[dialogue.Provider] = Field(default_factory=list)
    text_images: Literal["not_qualified", "configured"] = "not_qualified"
    reference_images: Literal["not_qualified", "configured"] = "not_qualified"


@dataclass
class Panel:
    session: UUID
    actor: UUID
    policy: int
    project: UUID | None
    task: UUID | None
    until: datetime
    preview: Preview | None = None


class Panels:
    """One bounded registry for the single API process. Nothing to restore on restart."""

    def __init__(self) -> None:
        self.entries: dict[UUID, Panel] = {}

    def expire(self) -> None:
        clock = now()
        for key, item in list(self.entries.items()):
            if item.until <= clock:
                del self.entries[key]
            elif item.preview and item.preview.expires_at <= clock:
                item.preview = None

    def open(self, ctx: Context, project: UUID | None, task: UUID | None) -> UUID:
        self.expire()
        sid = ctx.user["session_id"]
        active = [key for key, value in self.entries.items() if value.session == sid]
        if len(active) >= 8:
            del self.entries[active[0]]
        require(len(self.entries) < 256, 429, "panel_limit")
        key = uuid4()
        self.entries[key] = Panel(
            sid, ctx.person, ctx.workspace["policy"], project, task, now() + timedelta(minutes=15)
        )
        return key

    def active(self, ctx: Context, key: UUID) -> Panel:
        self.expire()
        panel = self.entries.get(key)
        if not panel or panel.session != ctx.user["session_id"] or panel.actor != ctx.person:
            raise Problem(410, "panel_closed")
        if panel.policy != ctx.workspace["policy"]:
            del self.entries[key]
            raise Problem(410, "panel_closed")
        panel.until = now() + timedelta(minutes=15)
        return panel


def registry(ctx: Context) -> Panels:
    panels: Panels = ctx.request.app.state.panels
    return panels


class ChatRequest(dialogue.Input):
    panel_id: Id
    provider: dialogue.Provider
    external_consent: bool = False


class ChatReply(dialogue.Output):
    request_id: UUID
    provider: dialogue.Provider


@router.post("/chat", operation_id="askGeneralChat")
async def general_chat(request: Request, body: ChatRequest) -> Result[ChatReply]:
    scope = asynccontextmanager(transaction)
    async with scope(request) as ctx:
        panel = registry(ctx).active(ctx, body.panel_id)
        require(body.provider in dialogue.available(ctx))
        require(body.external_consent == (body.provider == "openai"), 422, "chat_consent")
        require(dialogue.safe(body.prompt), 422, "sensitive_query")
        require(panel.preview is None, 409, "review_pending")
        rid = ctx.request_id
    gate: dialogue.Gate = request.app.state.chat_gate
    async with gate.admit(body.provider, rid):
        result = await dialogue.generate(body.provider, dialogue.Input(prompt=body.prompt))
    async with scope(request) as ctx:
        require(registry(ctx).active(ctx, body.panel_id) is panel, 410, "panel_closed")
        require(body.provider in dialogue.available(ctx))
        return ctx.result(ChatReply(request_id=rid, provider=body.provider, answer=result.answer))


@router.get("/capabilities", operation_id="getAiCapabilities")
async def capabilities(
    ctx: Ctx, project_id: Id | None = None, task_id: Id | None = None, board_id: Id | None = None
) -> Result[Capabilities]:
    policy = await load_policy(ctx)
    if board_id:
        board = await ctx.db.one(
            "SELECT project_id FROM studio.documents WHERE id=:id AND kind='mood'", id=board_id
        )
        require(not project_id or project_id == board["project_id"], 404, "unavailable")
        project_id = board["project_id"]
    if task_id:
        task = await find(ctx, task_id)
        require(
            task.project_id and (not project_id or task.project_id == project_id),
            404,
            "unavailable",
        )
        project_id = task.project_id
    if project_id:
        policy.project(ctx, project_id)
    projects = [
        Scope(id=node, path=policy.path(node))
        for node in policy.projects
        if policy.visible(node, ctx.person)
    ]
    key = registry(ctx).open(ctx, project_id, task_id)
    return ctx.result(
        Capabilities(
            panel_id=key,
            projects=projects,
            project_id=project_id,
            task_id=task_id,
            exact=bool(projects),
            chat_models=dialogue.available(ctx),
            semantic="task_titles"
            if ctx.request.app.state.settings.embedding_profile
            else "not_configured",
            text_images="configured"
            if ctx.request.app.state.settings.text_image_profile
            else "not_qualified",
            reference_images="configured"
            if ctx.request.app.state.settings.reference_image_profile
            else "not_qualified",
            sources=["project_tasks", "checklists"] if projects else [],
            actions=[
                "preference.save",
                "preference.edit",
                "preference.disable",
                "preference.forget",
            ],
        )
    )


async def current(ctx: Context) -> list[Preference]:
    rows = await ctx.db.all("""SELECT id,setting,value,enabled,version::text FROM ai.response_preferences
        WHERE person_id=org.actor() AND forgotten_at IS NULL ORDER BY setting""")
    return [Preference.model_validate(dict(row)) for row in rows]


@router.get("/preferences", operation_id="getAiPreferences")
async def preferences(ctx: Ctx) -> Result[list[Preference]]:
    return ctx.result(await current(ctx))


@router.post("/proposals", operation_id="previewAiAction")
async def propose(ctx: Ctx, body: Proposal) -> Result[Preview]:
    panel = registry(ctx).active(ctx, body.panel_id)
    panel.preview = None
    before = next((p for p in await current(ctx) if p.setting == body.setting), None)
    require(
        (before.id if before else None) == body.preference_id
        and (before.version if before else None) == body.base_version,
        409,
        "preference_changed",
    )
    after = None
    if body.action == "disable":
        require(before and before.enabled, 409, "preference_changed")
    if body.action != "forget":
        value = body.value or (before.value if before else None)
        if value is None:
            raise Problem(422, "invalid_preference")
        after = Preference(
            id=before.id if before else uuid4(),
            setting=body.setting,
            value=value,
            enabled=body.action != "disable",
            version=str(int(body.base_version or "0") + 1),
        )
    review = Preview(
        id=uuid4(),
        expires_at=now() + timedelta(minutes=5),
        action=body.action,
        before=before,
        after=after,
    )
    panel.preview = review
    return ctx.result(review)


@router.post("/proposals/{id}/confirm", operation_id="confirmAiAction")
async def confirm(ctx: Ctx, id: Id, body: Confirm) -> Result[Receipt]:
    inputs = (id, body.model_dump(mode="json"))
    previous = await ctx.previous("confirmAiAction", inputs)
    if previous:
        return ctx.result(previous, previous)
    panel = registry(ctx).active(ctx, body.panel_id)
    review = panel.preview
    if not review or review.id != id or review.expires_at <= now():
        raise Problem(410, "review_expired")
    before, after = review.before, review.after
    require(body.base_version == (before.version if before else None), 409, "preference_changed")
    panel.preview = None
    if before:
        row = await ctx.db.optional(
            """UPDATE ai.response_preferences SET value=:value,enabled=:enabled,
             version=version+1,updated_at=clock_timestamp(),forgotten_at=CASE WHEN :forget THEN clock_timestamp() END
             WHERE id=:id AND person_id=org.actor() AND version=:version AND forgotten_at IS NULL RETURNING id,version""",
            value=after.value if after else None,
            enabled=bool(after and after.enabled),
            forget=after is None,
            id=before.id,
            version=int(before.version),
        )
    else:
        assert after
        row = await ctx.db.optional(
            """INSERT INTO ai.response_preferences(workspace_id,person_id,id,setting,value)
            VALUES(org.scope(),org.actor(),:id,:setting,:value)
            ON CONFLICT DO NOTHING RETURNING id,version""",
            id=after.id,
            setting=after.setting,
            value=after.value,
        )
    if not row:
        raise Problem(409, "preference_changed")
    receipt = await ctx.commit_record(
        "confirmAiAction",
        inputs,
        subject=row["id"],
        version=str(row["version"]),
        event="ai.preference.removed"
        if not after or not after.enabled
        else "ai.preference.changed",
    )
    return ctx.result(receipt, receipt)
