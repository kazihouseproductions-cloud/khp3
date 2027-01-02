"""Deliberate server saves. A private draft has no assignment, alert or delivery."""

import json
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header, Query
from pydantic import Field, model_validator
from sqlalchemy import RowMapping

from .chat import Text, room
from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Problem,
    Receipt,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .delegations import effective, manager
from .policy import Policy, load_policy
from .projects import Phase, phases
from .reviews import Page, page
from .tasks import CreateTask, Task, command, find, insert_task, recorded

router = APIRouter(tags=["drafts"])
Kind = Literal["task", "capture", "message", "reply"]
Audience = Annotated[list[Id], Field(min_length=1, max_length=1000)]


class Destination(Model):
    space_id: Id | None = None
    conversation_id: Id | None = None


class DraftPlan(Model):
    type: str | None = Field(default=None, max_length=80)
    stage: Name | None = None
    level: str | None = Field(default=None, max_length=80)
    stage_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    estimated_hours: float | None = Field(default=None, ge=0, le=100000)
    footage: float | None = Field(default=None, ge=0, le=10000000)
    progress_override: int | None = Field(default=None, ge=0, le=100)
    contributors: list[Id] = Field(default_factory=list, max_length=50)
    parent_id: Id | None = None


class NewDraft(Destination):
    plan: DraftPlan | None = None
    transfer_key: str | None = Field(default=None, pattern="^[a-f0-9]{64}$")
    kind: Kind
    text: Text
    start_date: Day | None = None
    due_date: Day | None = None
    brief: str = Field(default="", max_length=8000)
    reply_to: Id | None = None

    @model_validator(mode="after")
    def shape(self) -> "NewDraft":
        work = self.kind in {"task", "capture"}
        if (
            (self.plan is not None) != bool(self.transfer_key)
            or (self.plan and self.kind != "task")
            or work != bool(self.space_id)
            or work == bool(self.conversation_id)
            or (self.kind == "reply") != bool(self.reply_to)
            or (work and len(self.text) > 240)
            or (self.kind != "task" and (self.start_date or self.due_date))
            or (self.start_date and self.due_date and self.start_date > self.due_date)
            or (not work and self.brief)
        ):
            raise ValueError("Invalid draft destination")
        return self


class Draft(NewDraft):
    id: UUID
    project_id: UUID | None
    author: UUID
    version: str
    state: Literal["private", "triage"]
    updated_at: datetime


class DraftList(Page):
    scope: Literal["mine", "triage"] = "mine"
    space_id: Id | None = None
    conversation_id: Id | None = None
    kind: Kind | None = None


class DraftEdit(Model):
    base_version: Version
    text: Text | None = None
    brief: str | None = Field(default=None, max_length=8000)

    @model_validator(mode="after")
    def dirty(self) -> "DraftEdit":
        keys = self.model_fields_set - {"base_version"}
        if not keys or any(getattr(self, k) is None for k in keys):
            raise ValueError("Specify edited fields")
        return self


class Share(Model):
    project_id: Id
    audience: Audience
    base_version: Version


class PublishDraft(Model):
    space_id: Id
    audience: Audience
    base_version: Version
    task: CreateTask


class OptionPerson(Model):
    id: UUID
    display_name: str


class TaskOptions(Model):
    space_id: UUID
    project_id: UUID | None
    name: str
    people: list[OptionPerson]
    audience: list[UUID]
    triage_audience: list[UUID]
    supervisors: list[UUID]
    reviewers: dict[str, list[UUID]]
    phases: list[Phase]
    can_schedule: bool


async def location(ctx: Context, policy: Policy, space: UUID) -> UUID | None:
    row = await ctx.db.one("SELECT project_id,person_id FROM space.spaces WHERE id=:s", s=space)
    project: UUID | None = row["project_id"]
    if project:
        policy.project(ctx, project)
    else:
        require(row["person_id"] == ctx.person, 404, "unavailable")
    return project


def recipients(
    ctx: Context, policy: Policy, project: UUID | None, triage: bool = False
) -> list[UUID]:
    if not project:
        return [ctx.person]
    return sorted(
        p
        for p, info in policy.people.items()
        if policy.visible(project, p) and (not triage or info["manage"] or p == ctx.person)
    )


@router.get("/spaces/{space}/task-options", operation_id="getTaskOptions")
async def options(
    ctx: Ctx,
    space: Id,
    parent_id: Id | None = None,
    task_id: Id | None = None,
    owner_id: Id | None = None,
    team_id: Id | None = None,
) -> Result[TaskOptions]:
    policy = await load_policy(ctx)
    project = await location(ctx, policy, space)
    for item in [parent_id, task_id]:
        if item:
            task = await find(ctx, item)
            require(task.space_id == space, 404, "unavailable")
            if item == parent_id:
                require(task.can_edit, 409, "invalid_parent")
    all_ids = recipients(ctx, policy, project)
    eligible = all_ids if project and ctx.user["manage"] else [ctx.person]
    if team_id:
        eligible = [p for p in eligible if team_id in policy.teams.get(p, set())]
    require(not owner_id or owner_id in eligible, 422, "ineligible_assignee")
    people = [OptionPerson(id=p, display_name=policy.people[p]["display_name"]) for p in eligible]
    reviewers: dict[str, list[UUID]] = {}
    if project:
        managers = [p for p in all_ids if manager(policy, project, p)]
        reviewers = {
            k: list(managers) for k in ("brief", "stage", "review", "plan_final", "teammate")
        }
        for row in await ctx.db.all(
            "SELECT * FROM work.delegations WHERE project_id=:p AND (task_id IS NULL OR task_id=:task)",
            p=project,
            task=task_id,
        ):
            if effective(policy, row, business_date()):
                for kind in row["kinds"]:
                    if row["delegate_id"] not in reviewers[kind]:
                        reviewers[kind].append(row["delegate_id"])
    return ctx.result(
        TaskOptions(
            space_id=space,
            project_id=project,
            name=policy.path(project) if project else "General",
            people=people,
            reviewers=reviewers,
            audience=all_ids,
            triage_audience=recipients(ctx, policy, project, True) if project else [],
            supervisors=[
                p
                for p in all_ids
                if policy.people[p]["supervise"]
                and (not owner_id or owner_id in policy.reports.get(p, set()))
            ],
            phases=await phases(ctx, project) if project else [],
            can_schedule=not project or bool(ctx.user["manage"]),
        )
    )


@router.get("/drafts", operation_id="listDrafts")
async def drafts(ctx: Ctx, query: Annotated[DraftList, Query()]) -> Result[list[Draft]]:
    policy = await load_policy(ctx)
    require(not (query.space_id and query.conversation_id), 422, "invalid_filter")
    if query.space_id:
        project = await location(ctx, policy, query.space_id)
        require(query.scope == "mine" or project, 422, "project_required")
    if query.conversation_id:
        await room(ctx, policy, query.conversation_id)
    require(query.scope == "mine" or query.space_id, 422, "project_required")
    rows = await ctx.db.all(
        """SELECT id,author,kind,project_id,space_id,conversation_id,reply_to,body AS text,brief,start_date,due_date,plan,transfer_key,
       state,version::text,updated_at FROM work.drafts WHERE state IN ('private','triage')
       AND (CASE WHEN :mine THEN author=org.actor() ELSE state='triage' END)
       AND (CAST(:space AS uuid) IS NULL OR space_id=:space)
       AND (CAST(:conversation AS uuid) IS NULL OR conversation_id=:conversation)
       AND (CAST(:kind AS text) IS NULL OR kind=:kind) ORDER BY updated_at DESC,id""",
        mine=query.scope == "mine",
        space=query.space_id,
        conversation=query.conversation_id,
        kind=query.kind,
    )
    return page(
        ctx,
        query,
        [
            Draft.model_validate(
                {
                    **r,
                    "plan": DraftPlan.model_validate_json(json.dumps(r["plan"]))
                    if r["plan"]
                    else None,
                }
            )
            for r in rows
        ],
    )


async def lock(ctx: Context, draft: UUID, version: str, *, owner: bool = True) -> RowMapping:
    row = await ctx.db.optional("SELECT * FROM work.drafts WHERE id=:d FOR UPDATE", d=draft)
    if row is None:
        # The UPDATE policy deliberately hides terminal rows from locking reads.
        # Only an actor still entitled to read the tombstone may learn it is closed.
        await ctx.db.one(
            "SELECT id FROM work.drafts WHERE id=:d AND state IN ('consumed','discarded')", d=draft
        )
        raise Problem(409, "draft_closed")
    require(not owner or row["author"] == ctx.person, 403)
    require(row["state"] in {"private", "triage"}, 409, "draft_closed")
    check_version(row["version"], version)
    return row


async def acknowledge(
    ctx: Context, operation: str, inputs: object, row: RowMapping
) -> Result[Receipt]:
    receipt = await ctx.commit_record(
        operation,
        inputs,
        draft_id=row["id"],
        version=str(row["version"]),
        subject=row["id"],
        project_id=row["project_id"],
        conversation_id=row["conversation_id"],
    )
    return ctx.result(receipt, receipt)


@router.post("/drafts", operation_id="createDraft", status_code=201)
async def save(ctx: Ctx, body: NewDraft) -> Result[Receipt]:
    policy = await load_policy(ctx)
    project = None
    if body.space_id:
        project = await location(ctx, policy, body.space_id)
    if body.conversation_id:
        channel = await room(ctx, policy, body.conversation_id)
        require(channel.can_send)
        if body.reply_to:
            await ctx.db.one(
                "SELECT id FROM chat.messages WHERE id=:id AND conversation_id=:c AND retracted_at IS NULL",
                id=body.reply_to,
                c=channel.id,
            )
    inputs = body.model_dump(mode="json")
    if body.plan is not None:
        if project is None:
            raise Problem(422, "project_required")
        require(ctx.user["manage"])
        require(
            len(set(body.plan.contributors)) == len(body.plan.contributors)
            and all(policy.visible(project, k) for k in body.plan.contributors),
            422,
            "ineligible_contributor",
        )
        if body.plan.parent_id:
            parent = await find(ctx, body.plan.parent_id)
            require(parent.project_id == project and parent.can_edit, 409, "invalid_parent")
    else:
        inputs.pop("plan")
        inputs.pop("transfer_key")
    if not body.start_date and not body.due_date:
        # Preserve the receipt fingerprint of existing clients.
        inputs.pop("start_date")
        inputs.pop("due_date")
    prior = await ctx.previous("createDraft", inputs)
    if prior:
        return ctx.result(prior, prior)
    row = await ctx.db.optional(
        """INSERT INTO work.drafts(workspace_id,author,kind,space_id,project_id,conversation_id,reply_to,body,brief,start_date,due_date,transfer_key,plan)
       VALUES(org.scope(),org.actor(),:kind,:space_id,:p,:conversation_id,:reply_to,:text,:brief,:start_date,:due_date,:transfer_key,CAST(:plan AS jsonb))
       ON CONFLICT (workspace_id,author,project_id,transfer_key) WHERE transfer_key IS NOT NULL AND state<>'discarded'
       DO NOTHING RETURNING *""",
        p=project,
        plan=body.plan.model_dump_json() if body.plan else None,
        **body.model_dump(exclude={"plan"}),
    )
    if row is None:
        raise Problem(409, "already_linked")
    return await acknowledge(ctx, "createDraft", inputs, row)


@router.patch("/drafts/{draft}", operation_id="editDraft")
async def edit(ctx: Ctx, draft: Id, body: DraftEdit) -> Result[Receipt]:
    await load_policy(ctx)
    inputs = command(draft, body)
    prior = await ctx.previous("editDraft", inputs)
    if prior:
        await ctx.db.one("SELECT id FROM work.drafts WHERE id=:id", id=draft)
        return ctx.result(prior, prior)
    current = await lock(ctx, draft, body.base_version)
    require(current["state"] == "private", 409, "draft_shared")
    require(
        (current["space_id"] and len(body.text or "") <= 240)
        or (current["conversation_id"] and body.brief is None),
        422,
        "invalid_draft",
    )
    row = await ctx.db.one(
        """UPDATE work.drafts SET body=coalesce(:text,body),brief=coalesce(:brief,brief),
        updated_at=clock_timestamp(),version=version+1 WHERE id=:d RETURNING *""",
        text=body.text,
        brief=body.brief,
        d=draft,
    )
    return await acknowledge(ctx, "editDraft", inputs, row)


@router.post("/drafts/{draft}/triage", operation_id="shareDraft")
async def triage(ctx: Ctx, draft: Id, body: Share) -> Result[Receipt]:
    policy = await load_policy(ctx)
    policy.project(ctx, body.project_id)
    inputs = command(draft, body)
    prior = await ctx.previous("shareDraft", inputs)
    if prior:
        return ctx.result(prior, prior)
    current = await lock(ctx, draft, body.base_version)
    require(
        current["project_id"] == body.project_id and current["state"] == "private",
        409,
        "invalid_destination",
    )
    require(
        sorted(body.audience) == recipients(ctx, policy, body.project_id, True),
        409,
        "audience_changed",
    )
    row = await ctx.db.one(
        """UPDATE work.drafts SET state='triage',audience=:a,version=version+1,
        updated_at=clock_timestamp() WHERE id=:d RETURNING *""",
        a=body.audience,
        d=draft,
    )
    return await acknowledge(ctx, "shareDraft", inputs, row)


@router.post("/drafts/{draft}/tasks", operation_id="consumeDraft", status_code=201)
async def consume(ctx: Ctx, draft: Id, body: PublishDraft) -> Result[Task]:
    policy = await load_policy(ctx)
    inputs = command(draft, body)
    prior = await ctx.previous("consumeDraft", inputs)
    if prior and prior.task_id:
        return ctx.result(await find(ctx, prior.task_id), prior)
    current = await lock(ctx, draft, body.base_version, owner=False)
    project = await location(ctx, policy, body.space_id)
    personal = (
        current["kind"] == "task"
        and current["project_id"] is None
        and current["author"] == ctx.person
        and current["state"] == "private"
        and project is not None
    )
    require(personal or current["space_id"] == body.space_id, 409, "invalid_destination")
    require(sorted(body.audience) == recipients(ctx, policy, project), 409, "audience_changed")
    require(
        current["author"] == ctx.person or (current["state"] == "triage" and ctx.user["manage"])
    )
    if project:
        require(policy.visible(project, current["author"]), 409, "author_unavailable")
    task_data = body.task
    plan = DraftPlan.model_validate_json(json.dumps(current["plan"])) if current["plan"] else None
    if plan:
        require(project and ctx.user["manage"])
        require(
            not body.task.parent_id or body.task.parent_id == plan.parent_id, 409, "invalid_parent"
        )
        task_data = body.task.model_copy(update={"parent_id": plan.parent_id})
    task = await insert_task(ctx, policy, body.space_id, task_data)
    accepted = task_data.model_dump(mode="json")
    if plan and project is not None:
        contributors = [p for p in plan.contributors if p not in (task.owner_id, *task.helper_ids)]
        require(all(policy.visible(project, k) for k in contributors), 409, "assignment_changed")
        await ctx.db.run(
            """UPDATE work.tasks SET type=:type,stage=:stage,stage_color=:stage_color,level=:level,
            estimated_hours=:estimated_hours,footage=:footage,progress_override=:progress_override,
            contributors=CAST(:contributors AS uuid[]) WHERE id=:id""",
            id=task.id,
            **plan.model_dump(exclude={"contributors", "parent_id"}),
            contributors=contributors,
        )
        task = await find(ctx, task.id)
        accepted.update(task.model_dump(mode="json", include=set(DraftPlan.model_fields)))
    await ctx.db.one(
        """UPDATE work.drafts SET state='consumed',task_id=:t,version=version+1,
        space_id=:space,project_id=:project,start_date=NULL,due_date=NULL,plan=NULL,
        body='',brief='',updated_at=clock_timestamp() WHERE id=:d RETURNING id""",
        space=body.space_id,
        project=project,
        t=task.id,
        d=draft,
    )
    return await recorded(ctx, task, "consumeDraft", inputs, "0", {}, accepted)


@router.delete("/drafts/{draft}", operation_id="discardDraft")
async def discard(
    ctx: Ctx, draft: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Receipt]:
    await load_policy(ctx)
    inputs = (draft, x_base_version)
    prior = await ctx.previous("discardDraft", inputs)
    if prior:
        await ctx.db.one("SELECT id FROM work.drafts WHERE id=:d", d=draft)
        return ctx.result(prior, prior)
    await lock(ctx, draft, x_base_version)
    row = await ctx.db.one(
        """UPDATE work.drafts SET state='discarded',body='',brief='',start_date=NULL,due_date=NULL,plan=NULL,audience='{}',
        updated_at=clock_timestamp(),version=version+1 WHERE id=:d RETURNING *""",
        d=draft,
    )
    return await acknowledge(ctx, "discardDraft", inputs, row)
