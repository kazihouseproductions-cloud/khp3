"""Dirty ordinary edits and exact-version transitions use the same task and history."""

import json
from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, TypeAdapter, model_validator

from .connection_pins import PinChanges, SourceEnd
from .core import Context, Ctx, Day, Id, Model, Problem, Result, Version, check_version, require
from .crews import assign_crew, prune_crew_tasks
from .policy import Policy, load_policy
from .reviews import Paging, Search, page

router = APIRouter(tags=["tasks"])
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
Priority = Literal["low", "normal", "high", "urgent"]


class Assignment(Model):
    owner_id: Id | None
    helper_ids: list[Id] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_roster(self) -> "Assignment":
        if (
            (not self.owner_id and self.helper_ids)
            or self.owner_id in self.helper_ids
            or len(set(self.helper_ids)) != len(self.helper_ids)
        ):
            raise ValueError("Invalid helpers")
        return self


class FileReference(Model):
    file_id: Id
    version_id: Id


class CreateTask(Assignment):
    crew_id: Id | None = None
    production_department: str | None = Field(default=None, max_length=65, min_length=1)
    creative_pins: list[SourceEnd] = Field(default_factory=list, max_length=100)
    review_supervisor_id: Id | None = None
    references: list[FileReference] = Field(default_factory=list, max_length=100)
    title: Title
    brief: str = Field(default="", max_length=8000)
    priority: Priority = "normal"
    phase_id: Id | None = None
    blocker: str = Field(default="", max_length=1000)
    checklist: list[
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    ] = Field(default_factory=list, max_length=1000)
    checked_positions: list[int] = Field(default_factory=list, max_length=1000)
    parent_id: Id | None = None
    start_date: Day | None = None
    due_date: Day | None = None


class TaskSubmission(CreateTask):
    cutroom_key: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class Reassign(Assignment):
    base_version: Version


class Changes(Model):
    title: Title | None = None
    brief: str | None = Field(default=None, max_length=8000)
    priority: Priority | None = None
    blocker: str | None = Field(default=None, max_length=1000)
    type: str | None = Field(default=None, max_length=80)
    level: str | None = Field(default=None, max_length=80)
    estimated_hours: float | None = Field(default=None, ge=0, le=100000)
    footage: float | None = Field(default=None, ge=0, le=10000000)
    progress_override: int | None = Field(default=None, ge=0, le=100)

    @model_validator(mode="after")
    def dirty(self) -> "Changes":
        if not self.model_fields_set or any(
            getattr(self, k) is None
            for k in self.model_fields_set & {"title", "brief", "priority", "blocker"}
        ):
            raise ValueError("No valid changes")
        return self


class ChecklistInput(Model):
    id: Id | None = None
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    checked: bool


class TaskPhase(Model):
    phase_id: Id
    workflow_version: Version


class TaskDates(Model):
    proposed_start: Day | None
    proposed_due: Day
    reason: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]
        | None
    ) = None


class EditTask(Model):
    crew_id: Id | None = None
    production_department: str | None = Field(default=None, max_length=65, min_length=1)
    creative_pins: PinChanges | None = None
    expected_cutroom_key: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    review_supervisor_id: Id | None = None
    base_version: Version
    changes: Changes | None = None
    references: list[FileReference] | None = Field(default=None, max_length=100)
    checklist: list[ChecklistInput] | None = Field(default=None, max_length=1000)
    assignment: Assignment | None = None
    phase: TaskPhase | None = None
    schedule: TaskDates | None = None

    @model_validator(mode="after")
    def nonempty(self) -> "EditTask":
        fields = self.model_fields_set - {"base_version", "expected_cutroom_key"}
        if not fields or any(
            getattr(self, k) is None
            for k in fields - {"review_supervisor_id", "crew_id", "production_department"}
        ):
            raise ValueError("Expected changed fields")
        return self


class ChecklistItem(Model):
    id: UUID
    label: str
    position: int
    checked_by: UUID | None
    checked_at: datetime | None
    version: str


class Extension(Model):
    id: UUID
    requester: UUID
    proposed_start: date | None
    proposed_due: date
    reason: str
    created_at: datetime
    version: str


class PinnedFile(Model):
    file_id: UUID
    version_id: UUID
    name: str
    number: int


items = TypeAdapter(list[ChecklistItem])
references = TypeAdapter(list[PinnedFile])


class StageOutput(Model):
    stage_number: int
    stage: str | None
    level: str | None
    people: list[UUID]
    hours: float | None
    footage: float | None
    cost: str | None
    actor: UUID
    created_at: datetime


outputs = TypeAdapter(list[StageOutput])


class TaskTicket(Model):
    request_type: Literal["teammate", "change"] | None
    teammate_id: UUID | None
    id: UUID
    kind: Literal["handoff", "brief", "stage", "review", "plan_final"]
    sender: UUID
    recipient: UUID
    proposed: str | None
    note: str
    version: str
    created_at: datetime


class CreativeSource(Model):
    document_id: UUID
    document_kind: Literal["story", "cut", "script", "mood"]
    source_id: UUID
    revision_id: UUID
    relation: Literal["primary", "related"]
    kind: Literal["shot", "panel", "scene", "card", "asset"]
    parent_id: UUID | None
    first_frame: int
    fps: int
    available: bool


creative_sources = TypeAdapter(list[CreativeSource])


class Task(Model):
    crew_id: UUID | None = None
    production_department: str | None = None
    creative_sources: list[CreativeSource]
    review_supervisor_id: UUID | None
    id: UUID
    cutroom_key: str | None
    source_message_id: UUID | None
    source_conversation_id: UUID | None
    discussion_ids: list[UUID]
    discussion_revision: str
    predecessor_ids: list[UUID]
    references: list[PinnedFile]
    title: str
    brief: str
    priority: str
    blocker: str
    type: str | None
    level: str | None
    estimated_hours: float | None
    footage: float | None
    progress_override: int | None
    project_id: UUID | None
    space_id: UUID
    parent_id: UUID | None
    phase_id: UUID | None
    stage: str | None
    stage_owner_id: UUID | None
    stage_number: int
    stage_color: str | None
    contributors: list[UUID]
    stage_outputs: list[StageOutput]
    estimate: str | None
    estimate_version: str | None
    plan_delegate: UUID | None
    plan_delegate_end: date | None
    plan_grant: UUID | None
    ticket: TaskTicket | None
    owner_id: UUID | None
    helper_ids: list[UUID]
    start_date: date | None
    due_date: date | None
    completed_at: datetime | None
    version: str
    can_edit: bool
    can_manage: bool
    round_id: UUID | None
    delivery: str | None
    checklist: list[ChecklistItem]
    checklist_version: str
    extension: Extension | None
    progress: int
    can_approve: bool


class ChecklistHistory(Model):
    id: Id
    label: str
    position: int
    checked_by: Id | None
    checked_at: str | None
    version: Version


HistoryField = (
    str
    | int
    | float
    | bool
    | None
    | list[str]
    | list[int]
    | list[FileReference]
    | list[ChecklistHistory]
)


class History(Model):
    undo_request_id: UUID | None = None
    id: str
    actor: UUID
    action: str
    created_at: datetime
    base_version: str
    version: str
    previous_version: str
    prior: dict[str, HistoryField]
    accepted: dict[str, HistoryField]


class Filters(Search):
    origin: Literal["cutroom"] | None = None
    project_id: Id | None = None
    space_id: Id | None = None
    owner_id: Id | None = None
    contributor_id: Id | None = None
    parent_id: Id | None = None
    phase_id: Id | None = None
    status: Literal["open", "completed"] | None = None
    priority: Priority | None = None


SELECT = """SELECT t.*,(SELECT x.crew_id FROM work.crew_assignments x WHERE x.workspace_id=t.workspace_id AND x.task_id=t.id) crew_id,a.owner_id,a.helper_ids,d.id round_id,d.state delivery,
 (SELECT coalesce(json_agg(json_build_object('stage_number',o.stage_number,'stage',o.stage,
    'level',o.level,'hours',o.hours,'footage',o.footage,'people',o.people,
    'actor',o.actor,'created_at',o.created_at,'cost',(SELECT CASE WHEN NOT e.cleared THEN e.amount::text END FROM finance.estimates e
      WHERE e.workspace_id=t.workspace_id AND e.project_id=t.project_id AND e.task_id=t.id
      AND (e.created_at<o.created_at OR (e.created_at=o.created_at AND NOT o.closing)) ORDER BY e.revision DESC LIMIT 1))
    ORDER BY o.stage_number),'[]')::text FROM work.stage_outputs o
    WHERE o.workspace_id=t.workspace_id AND o.task_id=t.id) stage_outputs,
 (SELECT CASE WHEN NOT e.cleared THEN e.amount::text END FROM finance.estimates e WHERE e.workspace_id=t.workspace_id AND e.project_id=t.project_id
   AND e.task_id=t.id ORDER BY e.revision DESC LIMIT 1) estimate,
 (SELECT l.version::text FROM finance.project_ledgers l WHERE l.workspace_id=t.workspace_id
    AND l.project_id=t.project_id AND finance.cost_level(l.project_id)=3) estimate_version,
 grant_plan.delegate_id plan_delegate,grant_plan.id plan_grant,grant_plan.ends plan_delegate_end,
 src.message_id source_message_id,src.conversation_id source_conversation_id,
 (SELECT coalesce(sum(c.version+coalesce(m.version,0)),0)::text FROM chat.discussions h
   JOIN chat.comments c ON c.workspace_id=h.workspace_id AND c.discussion_id=h.id
   LEFT JOIN chat.discussion_deliveries x ON x.workspace_id=c.workspace_id AND x.comment_id=c.id
   LEFT JOIN chat.messages m ON m.workspace_id=x.workspace_id AND m.id=x.message_id
   WHERE h.workspace_id=t.workspace_id AND h.task_id=t.id) discussion_revision,
 (SELECT coalesce(json_agg(json_build_object('document_id',l.document_id,'document_kind',doc.kind,
    'source_id',l.source_id,'revision_id',l.revision_id,'relation',l.relation,'kind',pin.kind,
    'parent_id',CASE WHEN cur.source_id IS NULL THEN pin.parent_id ELSE cur.parent_id END,
    'first_frame',coalesce(cur.first_frame,pin.first_frame),'fps',coalesce(cur.fps,pin.fps),
    'available',cur.source_id IS NOT NULL) ORDER BY l.relation,l.id),'[]')::text
    FROM work.task_sources l
    JOIN studio.documents doc ON doc.workspace_id=l.workspace_id AND doc.id=l.document_id
    JOIN studio.source_versions pin ON pin.workspace_id=l.workspace_id AND pin.document_id=l.document_id
      AND pin.revision_id=l.revision_id AND pin.source_id=l.source_id
    LEFT JOIN studio.source_versions cur ON cur.workspace_id=l.workspace_id AND cur.document_id=l.document_id
      AND cur.revision_id=doc.head AND cur.source_id=l.source_id
    WHERE l.workspace_id=t.workspace_id AND l.task_id=t.id AND NOT l.ended) creative_sources,
 ARRAY(SELECT x.id FROM chat.discussions x WHERE x.workspace_id=t.workspace_id AND x.task_id=t.id ORDER BY x.created_at,x.id) discussion_ids,
 (SELECT json_build_object('id',q.id,'kind',q.kind,'sender',q.sender,'recipient',q.recipient,
    'request_type',q.request_type,'teammate_id',q.teammate_id,'proposed',q.proposed,'note',q.note,'version',q.version::text,'created_at',q.created_at)::text
  FROM work.review_tickets q LEFT JOIN work.delegations g ON g.workspace_id=q.workspace_id AND g.id=q.delegation_id
  WHERE q.workspace_id=t.workspace_id AND q.task_id=t.id AND q.state='pending' AND q.target_version=t.version
   AND (q.delegation_id IS NULL OR ((now() AT TIME ZONE 'Asia/Dhaka')::date
    BETWEEN g.starts AND least(g.ends,g.stop_date-1)))) ticket,
 ARRAY(SELECT predecessor_id FROM work.dependencies edge WHERE edge.workspace_id=t.workspace_id
   AND edge.task_id=t.id ORDER BY predecessor_id) AS predecessor_ids,
 (SELECT coalesce(json_agg(json_build_object('file_id',f.id,'version_id',v.id,'name',f.name,'number',v.number)
    ORDER BY f.id,v.number),'[]')::text FROM work.task_references ref
    JOIN media.files f ON f.workspace_id=ref.workspace_id AND f.id=ref.file_id
    JOIN media.file_versions v ON v.workspace_id=ref.workspace_id AND v.file_id=f.id AND v.id=ref.version_id
    WHERE ref.workspace_id=t.workspace_id AND ref.task_id=t.id) AS "references",
 (SELECT coalesce(json_agg(json_build_object('id',i.id,'label',i.label,'position',i.position,
   'checked_by',i.checked_by,'checked_at',i.checked_at,'version',i.version::text) ORDER BY i.position),'[]')::text
   FROM work.checklist_items i WHERE i.workspace_id=t.workspace_id AND i.task_id=t.id AND i.removed_at IS NULL) checklist,
 (SELECT json_build_object('id',e.id,'requester',e.requester,'proposed_start',e.proposed_start,
   'proposed_due',e.proposed_due,'reason',e.reason,'created_at',e.created_at,'version',e.version::text)::text
   FROM work.extensions e WHERE e.workspace_id=t.workspace_id AND e.task_id=t.id AND e.state='pending') extension
 FROM work.tasks t
 LEFT JOIN work.delegations grant_plan ON grant_plan.workspace_id=t.workspace_id AND grant_plan.task_id=t.id
    AND grant_plan.ended_at IS NULL AND (now() AT TIME ZONE 'Asia/Dhaka')::date BETWEEN grant_plan.starts AND grant_plan.ends
 LEFT JOIN LATERAL (SELECT l.message_id,m.conversation_id FROM chat.message_tasks l JOIN chat.messages m
    ON m.workspace_id=l.workspace_id AND m.id=l.message_id AND m.retracted_at IS NULL
    WHERE l.workspace_id=t.workspace_id AND l.task_id=t.id AND l.converted) src ON true
 LEFT JOIN LATERAL (SELECT (array_agg(person_id) FILTER(WHERE primary_owner))[1] owner_id,
  array_agg(person_id ORDER BY person_id) FILTER(WHERE NOT primary_owner) helper_ids FROM work.task_assignees
  WHERE task_id=t.id AND workspace_id=t.workspace_id AND ended_at IS NULL) a ON true
 LEFT JOIN LATERAL (SELECT id,state FROM work.delivery_rounds WHERE task_id=t.id AND workspace_id=t.workspace_id
  AND number>t.delivery_floor ORDER BY number DESC LIMIT 1) d ON true WHERE t.workspace_id=org.scope() AND t.recycled_at IS NULL"""


def task_view(ctx: Context, r: dict[str, Any]) -> Task:
    data = {k: r[k] for k in Task.model_fields if k in r}
    manage = bool(ctx.user["manage"] and r["project_id"])
    checklist = items.validate_json(r["checklist"])
    progress = r["progress_override"]
    if progress is None:
        progress = round(
            100 * sum(i.checked_at is not None for i in checklist) / max(1, len(checklist))
        )
    data.update(
        creative_sources=creative_sources.validate_json(r["creative_sources"]),
        stage_outputs=outputs.validate_json(r["stage_outputs"]),
        ticket=TaskTicket.model_validate_json(r["ticket"]) if r["ticket"] else None,
        references=references.validate_json(r["references"]),
        checklist=checklist,
        checklist_version=str(r["checklist_version"]),
        extension=Extension.model_validate_json(r["extension"]) if r["extension"] else None,
        progress=100 if r["completed_at"] else progress,
        can_approve=manage and ctx.user["approve"],
        version=str(r["version"]),
        helper_ids=r["helper_ids"] or [],
        can_manage=manage,
        can_edit=not r["completed_at"]
        and (manage or ctx.person == r["owner_id"] or ctx.person in (r["helper_ids"] or [])),
    )
    return Task.model_validate(data)


async def find(ctx: Context, task: UUID, lock: bool = False) -> Task:
    row = await ctx.db.one(SELECT + " AND t.id=:id" + (" FOR UPDATE OF t" if lock else ""), id=task)
    return task_view(ctx, dict(row))


@router.get("/tasks", operation_id="listTasks")
async def tasks(ctx: Ctx, query: Annotated[Filters, Query()]) -> Result[list[Task]]:
    return await filtered_tasks(ctx, query)


async def filtered_tasks(
    ctx: Context, query: Filters, project_only: bool = False
) -> Result[list[Task]]:
    policy = await load_policy(ctx)
    if query.project_id:
        policy.project(ctx, query.project_id)
    args = query.model_dump(
        include={"space_id", "project_id", "owner_id", "parent_id", "phase_id", "priority"},
        exclude_none=True,
    )
    where = "".join(f" AND {'a' if k == 'owner_id' else 't'}.{k}=:{k}" for k in args)
    if project_only:
        where += " AND t.project_id IS NOT NULL"
    if query.origin == "cutroom":
        where += " AND t.cutroom_key IS NOT NULL"
    if query.contributor_id:
        where += (
            " AND (a.owner_id=:person OR t.stage_owner_id=:person OR :person=ANY(a.helper_ids)"
            " OR :person=ANY(t.contributors))"
        )
        args["person"] = query.contributor_id
    if query.status:
        where += (
            " AND t.completed_at IS NULL"
            if query.status == "open"
            else " AND t.completed_at IS NOT NULL"
        )
    if query.search:
        where += " AND strpos(lower(t.title),lower(:search))>0"
        args["search"] = query.search
    rows = await ctx.db.all(SELECT + where + " ORDER BY t.due_date NULLS LAST,t.id", **args)
    return page(ctx, query, [task_view(ctx, dict(r)) for r in rows])


@router.get("/tasks/{task}", operation_id="getTask")
async def get_task(ctx: Ctx, task: Id) -> Result[Task]:
    await load_policy(ctx)
    return ctx.result(await find(ctx, task))


@router.get("/tasks/{task}/history", operation_id="getTaskHistory")
async def history(ctx: Ctx, task: Id, query: Paging) -> Result[list[History]]:
    await load_policy(ctx)
    await find(ctx, task)
    rows = await ctx.db.all(
        "SELECT * FROM work.task_history WHERE task_id=:id ORDER BY version DESC", id=task
    )
    return page(
        ctx,
        query,
        [
            History(
                undo_request_id=r["request_id"]
                if r["actor"] == ctx.person
                and r["action"] == "editTask"
                and set(r["prior"]) <= Changes.model_fields.keys()
                and r["prior"] != r["accepted"]
                and r["version"] == rows[0]["version"]
                else None,
                id=str(r["version"]),
                version=str(r["version"]),
                previous_version=str(r["version"] - 1),
                base_version=str(r["base_version"]),
                actor=r["actor"],
                created_at=r["created_at"],
                action=r["action"],
                prior=r["prior"],
                accepted=r["accepted"],
            )
            for r in rows
        ],
    )


async def record_history(
    ctx: Context,
    node: Task,
    operation: str,
    base: str,
    prior: dict[str, Any],
    accepted: dict[str, Any],
) -> None:
    # Connection IDs and source labels are only exposed through a fresh, authorized lookup.
    if "creative_pins" in accepted:
        accepted = {key: value for key, value in accepted.items() if key != "creative_pins"}
    await ctx.db.run(
        """INSERT INTO work.task_history(workspace_id,task_id,version,base_version,request_id,actor,action,prior,accepted)
        VALUES(org.scope(),:id,:version,:base,:rid,org.actor(),:op,CAST(:old AS jsonb),CAST(:new AS jsonb))""",
        id=node.id,
        version=int(node.version),
        base=int(base),
        rid=ctx.request_id,
        op=operation,
        old=json.dumps(prior, default=str),
        new=json.dumps(accepted, default=str),
    )


async def recorded(
    ctx: Context,
    node: Task,
    operation: str,
    inputs: object,
    base: str,
    prior: dict[str, Any],
    accepted: dict[str, Any],
    overwritten: list[str] | None = None,
) -> Result[Task]:
    await record_history(ctx, node, operation, base, prior, accepted)
    receipt = await ctx.commit_record(
        operation,
        inputs,
        task_id=node.id,
        subject=node.id,
        project_id=node.project_id,
        space_id=node.space_id,
        version=node.version,
        previous_version=str(int(node.version) - 1),
        overwritten_fields=overwritten or [],
    )
    return ctx.result(node, receipt)


def command(subject: UUID, body: Model) -> tuple[UUID, dict[str, Any]]:
    return subject, body.model_dump(mode="json", exclude_unset=True)


async def assign(
    ctx: Context, policy: Policy, project: UUID | None, task: UUID, body: Assignment
) -> None:
    if not project or not ctx.user["manage"]:
        require(body.owner_id == ctx.person and not body.helper_ids)
    if body.owner_id:
        for p in [body.owner_id, *body.helper_ids]:
            require(not project or policy.visible(project, p), 422, "ineligible_assignee")
            await ctx.db.run(
                """INSERT INTO work.task_assignees(workspace_id,task_id,person_id,primary_owner,assigned_by)
                  VALUES(org.scope(),:t,:p,:b,org.actor())""",
                t=task,
                p=p,
                b=p == body.owner_id,
            )


@router.post("/spaces/{space}/tasks", operation_id="createTask", status_code=201)
async def create(ctx: Ctx, space: Id, body: TaskSubmission) -> Result[Task]:
    policy = await load_policy(ctx)
    inputs = command(space, body)
    prior = await ctx.previous("createTask", inputs)
    if prior and prior.task_id:
        return ctx.result(await find(ctx, prior.task_id), prior)
    node = await insert_task(ctx, policy, space, body, cutroom_key=body.cutroom_key)
    return await recorded(ctx, node, "createTask", inputs, "0", {}, body.model_dump(mode="json"))


async def replace_references(
    ctx: Context, task: UUID, space: UUID, files: list[FileReference]
) -> None:
    require(len({v.version_id for v in files}) == len(files), 422, "duplicate_file")
    for file in files:
        await ctx.db.one(
            """SELECT id FROM media.file_versions WHERE id=:v AND file_id=:f AND space_id=:space""",
            v=file.version_id,
            f=file.file_id,
            space=space,
        )
    await ctx.db.run("DELETE FROM work.task_references WHERE task_id=:t", t=task)
    for file in files:
        await ctx.db.run(
            """INSERT INTO work.task_references(workspace_id,space_id,task_id,file_id,version_id)
            VALUES(org.scope(),:s,:t,:f,:v)""",
            s=space,
            t=task,
            f=file.file_id,
            v=file.version_id,
        )


def validate_supervisor(
    policy: Policy, project: UUID | None, owner: UUID | None, lead: UUID | None
) -> None:
    if lead is not None:
        require(
            project
            and owner != lead
            and policy.visible(project, lead)
            and policy.people[lead]["manage"],
            422,
            "invalid_supervisor",
        )


async def insert_task(
    ctx: Context, policy: Policy, space: UUID, body: CreateTask, *, cutroom_key: str | None = None
) -> Task:
    location = await ctx.db.one(
        "SELECT project_id,person_id FROM space.spaces WHERE id=:s", s=space
    )
    project = location["project_id"]
    phase = None
    if project:
        policy.project(ctx, project)
        phase = (
            await ctx.db.one(
                "SELECT id FROM space.phases WHERE project_id=:p AND NOT finish ORDER BY position LIMIT 1",
                p=project,
            )
        )["id"]
        if body.phase_id and body.phase_id != phase:
            require(ctx.user["manage"])
            require(
                await ctx.db.optional(
                    "SELECT 1 FROM space.phases WHERE id=:id AND project_id=:p AND NOT finish",
                    id=body.phase_id,
                    p=project,
                ),
                422,
                "invalid_phase",
            )
            phase = body.phase_id
        if body.due_date or body.start_date:
            require(ctx.user["manage"])
    else:
        require(location["person_id"] == ctx.person)
        require(cutroom_key is None, 422, "project_required")
        require(body.phase_id is None, 422, "invalid_phase")
    if body.start_date and body.due_date:
        require(body.start_date <= body.due_date, 422, "invalid_dates")
    if body.production_department:
        require(
            project and body.production_department in policy.projects[project]["labels"],
            422,
            "invalid_department",
        )
    validate_supervisor(policy, project, body.owner_id, body.review_supervisor_id)
    if body.parent_id:
        parent = await find(ctx, body.parent_id, True)
        require(parent.space_id == space and parent.can_edit, 409, "invalid_parent")
    row = await ctx.db.optional(
        """INSERT INTO work.tasks(workspace_id,space_id,project_id,personal_id,phase_id,parent_id,title,brief,
          priority,blocker,start_date,due_date,created_by,updated_by,review_supervisor_id,cutroom_key,production_department)
       VALUES(org.scope(),:s,:p,:person,:phase,:parent,:title,:brief,:priority,:blocker,:start,:due,org.actor(),org.actor(),:lead,:cutroom_key,:department)
       ON CONFLICT (workspace_id,project_id,cutroom_key) WHERE cutroom_key IS NOT NULL
       DO NOTHING RETURNING id""",
        department=body.production_department,
        cutroom_key=cutroom_key,
        lead=body.review_supervisor_id,
        s=space,
        p=project,
        person=location["person_id"],
        phase=phase,
        parent=body.parent_id,
        title=body.title,
        brief=body.brief,
        priority=body.priority,
        blocker=body.blocker,
        start=body.start_date,
        due=body.due_date,
    )
    if row is None:
        raise Problem(409, "cutroom_already_linked")
    await assign(ctx, policy, project, row["id"], body)
    if body.crew_id:
        await assign_crew(ctx, row["id"], space, body.crew_id, body.owner_id)
    if body.references:
        await replace_references(ctx, row["id"], space, body.references)
    if body.creative_pins:
        from .connections import task_pins

        require(project, 422, "project_required")
        await task_pins(ctx, project, row["id"], "1", PinChanges(add=body.creative_pins))
    checked = body.checked_positions
    require(
        len(set(checked)) == len(checked) and all(0 <= i < len(body.checklist) for i in checked),
        422,
        "invalid_position",
    )
    if body.checklist:
        await ctx.db.run(
            """INSERT INTO work.checklist_items(workspace_id,task_id,position,label,checked_at,checked_by)
            SELECT org.scope(),:t,n-1,label,
                CASE WHEN n-1=ANY(CAST(:checked AS integer[])) THEN now() END,
                CASE WHEN n-1=ANY(CAST(:checked AS integer[])) THEN org.actor() END
            FROM unnest(CAST(:labels AS text[]))
            WITH ORDINALITY AS item(label,n)""",
            t=row["id"],
            labels=body.checklist,
            checked=checked,
        )
    return await find(ctx, row["id"])


async def update(ctx: Context, task: UUID, fields: dict[str, Any]) -> Task:
    # Identifiers can only come from the closed Changes schema or the transition services.
    assert fields.keys() <= (
        Changes.model_fields.keys()
        | {
            "production_department",
            "completed_at",
            "phase_id",
            "due_date",
            "start_date",
            "checklist_version",
            "parent_id",
            "review_supervisor_id",
            "delivery_floor",
            "stage",
            "stage_owner_id",
            "stage_number",
            "stage_color",
            "contributors",
        }
    )
    assignments = "".join(f", {k}=:{k}" for k in fields)
    await ctx.db.run(
        "UPDATE work.tasks SET updated_at=now(),updated_by=org.actor(),version=version+1"
        + assignments
        + " WHERE id=:id",
        id=task,
        **fields,
    )
    return await find(ctx, task)


async def replace_assignment(ctx: Context, policy: Policy, current: Task, body: Assignment) -> None:
    require(current.can_manage)
    task = current.id
    require(
        not current.completed_at and current.delivery not in {"pending", "approved"},
        409,
        "review_changed",
    )
    await ctx.db.run(
        "UPDATE work.task_assignees SET ended_at=now() WHERE task_id=:t AND ended_at IS NULL",
        t=task,
    )
    await assign(ctx, policy, current.project_id, task, body)
    if current.owner_id != body.owner_id:
        if current.crew_id:
            await prune_crew_tasks(ctx, current.crew_id, current.id)
        await close_extension(ctx, current, "Owner changed")


async def validate_active_phase(
    ctx: Context, policy: Policy, current: Task, body: TaskPhase
) -> None:
    require(current.can_manage)
    assert current.project_id
    project = policy.project(ctx, current.project_id)
    check_version(project["workflow_version"], body.workflow_version)
    destination = await ctx.db.one(
        "SELECT finish FROM space.phases WHERE id=:id AND project_id=:p",
        id=body.phase_id,
        p=current.project_id,
    )
    require(not current.completed_at and not destination["finish"], 409, "completion_required")
    require(body.phase_id != current.phase_id, 422, "unchanged")


@router.patch("/tasks/{task}", operation_id="editTask")
async def edit(ctx: Ctx, task: Id, body: EditTask) -> Result[Task]:
    policy = await load_policy(ctx)
    current = await find(ctx, task, True)
    inputs = command(task, body)
    prior = await ctx.previous("editTask", inputs)
    if prior:
        return ctx.result(current, prior)
    require(current.can_edit)
    require(int(body.base_version) <= int(current.version), 409, "version_changed")
    fields = body.changes.model_dump(exclude_unset=True) if body.changes else {}
    audit_fields = set(fields)
    combined = body.model_fields_set - {"changes", "base_version", "expected_cutroom_key"}
    if body.expected_cutroom_key is not None:
        require(current.cutroom_key == body.expected_cutroom_key, 409, "cutroom_link_changed")
        check_version(current.version, body.base_version)
    if combined:
        # A form that changes relationships must describe the same task the author saw.
        check_version(current.version, body.base_version)
        if body.schedule:
            from .schedule import Proposed, proposed

            require(current.can_manage or not current.project_id and current.owner_id == ctx.person)
            dates = proposed(
                current,
                Proposed(
                    base_version=body.base_version,
                    start_date=current.start_date,
                    due_date=current.due_date,
                    proposed_start=body.schedule.proposed_start,
                    proposed_due=body.schedule.proposed_due,
                    reason=body.schedule.reason,
                ),
            )
            fields.update(dates)
            audit_fields.update(dates)
        if body.phase:
            await validate_active_phase(ctx, policy, current, body.phase)
            fields["phase_id"] = body.phase.phase_id
            audit_fields.add("phase_id")
        if body.references is not None:
            await replace_references(ctx, task, current.space_id, body.references)
        if body.checklist is not None:
            from .checklist import apply_checklist

            if await apply_checklist(ctx, current, body.checklist):
                fields["checklist_version"] = int(current.checklist_version) + 1
                audit_fields.add("checklist_version")
            audit_fields.add("checklist")
        if "review_supervisor_id" in combined:
            require(current.can_manage or current.owner_id == ctx.person)
            owner = body.assignment.owner_id if body.assignment else current.owner_id
            validate_supervisor(policy, current.project_id, owner, body.review_supervisor_id)
            fields["review_supervisor_id"] = body.review_supervisor_id
            audit_fields.add("review_supervisor_id")
        elif (
            body.assignment
            and current.review_supervisor_id
            and body.assignment.owner_id == current.review_supervisor_id
        ):
            fields["review_supervisor_id"] = None
            audit_fields.add("review_supervisor_id")
        if body.assignment:
            await replace_assignment(ctx, policy, current, body.assignment)
            audit_fields.update(("owner_id", "helper_ids"))
        if "production_department" in combined:
            require(
                current.project_id
                and (
                    not body.production_department
                    or body.production_department in policy.projects[current.project_id]["labels"]
                ),
                422,
                "invalid_department",
            )
            fields["production_department"] = body.production_department
            audit_fields.add("production_department")
        if "crew_id" in combined:
            owner = body.assignment.owner_id if body.assignment else current.owner_id
            require(current.can_manage or owner == ctx.person)
            await assign_crew(ctx, task, current.space_id, body.crew_id, owner)
            audit_fields.add("crew_id")
        elif body.assignment and current.crew_id:
            audit_fields.add("crew_id")
        after = await update(ctx, task, fields)
        accepted = after.model_dump(mode="json", include=audit_fields)
        previous = current.model_dump(mode="json", include=audit_fields)
        if body.references is not None:
            previous["file_versions"] = [str(v.version_id) for v in current.references]
            accepted["file_versions"] = [str(v.version_id) for v in after.references]
        if body.creative_pins:
            from .connections import task_pins

            require(body.creative_pins.add or body.creative_pins.remove, 422, "no_references")
            require(current.project_id, 422, "project_required")
            assert current.project_id
            await task_pins(ctx, current.project_id, task, after.version, body.creative_pins)
            previous["references_changed"] = False
            accepted["references_changed"] = True
        if body.schedule:
            accepted["reason"] = body.schedule.reason
        return await recorded(
            ctx,
            after,
            "editTask",
            inputs,
            body.base_version,
            previous,
            accepted,
        )
    before = current.model_dump(mode="json", include=set(fields))
    intervening = await ctx.db.all(
        "SELECT accepted FROM work.task_history WHERE task_id=:t AND version>:v",
        t=task,
        v=int(body.base_version),
    )
    overwritten = sorted({k for row in intervening for k in fields if k in row["accepted"]})
    changed = await update(ctx, task, fields)
    return await recorded(
        ctx,
        changed,
        "editTask",
        inputs,
        body.base_version,
        before,
        changed.model_dump(mode="json", include=set(fields)),
        overwritten,
    )


async def close_extension(ctx: Context, current: Task, reason: str) -> None:
    if current.extension:
        await ctx.db.run(
            """UPDATE work.extensions SET state='closed',decided_by=org.actor(),
            decided_at=now(),response=:reason,version=version+1 WHERE id=:e AND state='pending'""",
            e=current.extension.id,
            reason=reason,
        )


@router.put("/tasks/{task}/assignment", operation_id="setAssignment")
async def reassign(ctx: Ctx, task: Id, body: Reassign) -> Result[Task]:
    policy = await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.can_manage)
    inputs = command(task, body)
    prior = await ctx.previous("setAssignment", inputs)
    if prior:
        return ctx.result(current, prior)
    check_version(current.version, body.base_version)
    await replace_assignment(ctx, policy, current, body)
    reset = bool(current.review_supervisor_id and current.review_supervisor_id == body.owner_id)
    changed = await update(ctx, task, {"review_supervisor_id": None} if reset else {})
    fields = {"owner_id", "helper_ids"}
    if changed.crew_id != current.crew_id:
        fields.add("crew_id")
    if reset:
        fields.add("review_supervisor_id")
    return await recorded(
        ctx,
        changed,
        "setAssignment",
        inputs,
        body.base_version,
        current.model_dump(mode="json", include=fields),
        changed.model_dump(mode="json", include=fields),
    )
