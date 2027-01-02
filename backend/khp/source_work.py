"""Review creative work against the exact task, audience and saved source before committing."""

import json
from dataclasses import dataclass
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from . import pictures, reviews, tasks
from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Receipt,
    Result,
    Version,
    check_version,
    fingerprint,
    require,
)
from .feedback import locked_note
from .feedback_scope import access
from .policy import load_policy
from .reviews import Impact, Page, Proposal, Review, page
from .sources import Occurrence, occurrence
from .studio import read_doc
from .tool_access import matrix

router = APIRouter(tags=["source work"])
Relation = Literal["primary", "related"]


class Make(tasks.Assignment):
    intent: Literal["create"]
    relation: Relation
    title: tasks.Title | None = None
    phase_id: Id | None = None
    start_date: Day | None = None
    due_date: Day | None = None
    parent_id: Id | None = None
    parent_version: Version | None = None


class Link(Model):
    intent: Literal["link"]
    relation: Relation
    task_id: Id
    task_version: Version


class Existing(Model):
    intent: Literal["sync", "unlink"]
    task_id: Id
    task_version: Version
    link_id: Id
    link_version: Version


class WorkRequest(Proposal):
    estimated_hours: float | None = Field(default=None, ge=0, le=100000)
    department: str | None = Field(
        default=None, min_length=1, max_length=36, pattern=r"^[^\x00-\x1F]+$"
    )
    supervisor_id: Id | None = None
    feedback_id: Id | None = None
    feedback_version: Version | None = None
    document_id: Id
    revision_id: Id
    source_id: Id
    change: Annotated[Make | Link | Existing, Field(discriminator="intent")]


class Linked(Model):
    id: UUID
    feedback_id: UUID | None = None
    source_id: UUID
    revision_id: UUID
    task_id: UUID
    task_version: str
    title: str
    owner_id: UUID | None
    relation: Relation
    protected: list[str]
    version: str
    can_change: bool


class QueryWork(Page):
    source_id: Id | None = None
    revision_id: Id | None = None
    task_id: Id | None = None


class Projection(Model):
    title: str
    brief: str
    footage: float | None


def project(source: Occurrence) -> Projection:
    label = source.label.strip().splitlines()
    return Projection(
        title=label[0][:240].strip() if label else f"{source.kind.title()} {source.position + 1}",
        brief=source.label,
        footage=None
        if source.kind in ("scene", "card", "asset")
        else round((source.end_frame - source.first_frame) / source.fps, 3),
    )


async def manual(ctx: Context, row: RowMapping, task: tasks.Task) -> list[str]:
    edited = await ctx.db.all(
        """SELECT accepted FROM work.task_history
      WHERE task_id=:id AND version>:base AND action='editTask'""",
        id=task.id,
        base=row["task_version"],
    )
    flags = set(row["protected"])
    for name, value in row["projected"].items():
        if getattr(task, name) != value or any(name in edit["accepted"] for edit in edited):
            flags.add(name)
    return sorted(flags)


@router.get("/documents/{document}/work-links", operation_id="listSourceWork")
async def listing(
    ctx: Ctx, document: Id, query: Annotated[QueryWork, Query()]
) -> Result[list[Linked]]:
    doc = await read_doc(ctx, document)
    rows = await ctx.db.all(
        """SELECT links.*, (SELECT f.id FROM studio.feedback f WHERE f.id=links.feedback_id
          AND f.document_id=links.document_id AND f.removed_at IS NULL) AS visible_feedback
      FROM work.task_sources links WHERE NOT ended AND document_id=:d
      AND (CAST(:s AS uuid) IS NULL OR source_id=:s) AND (CAST(:r AS uuid) IS NULL OR revision_id=:r)
      AND (CAST(:t AS uuid) IS NULL OR task_id=:t) ORDER BY source_id,relation,id""",
        d=document,
        s=query.source_id,
        r=query.revision_id,
        t=query.task_id,
    )
    # Select the authorized page before resolving current task details.
    links = [
        Linked(
            id=row["id"],
            feedback_id=row["visible_feedback"],
            source_id=row["source_id"],
            revision_id=row["revision_id"],
            task_id=row["task_id"],
            task_version=str(row["task_version"]),
            title="",
            owner_id=None,
            relation=row["relation"],
            protected=row["protected"],
            version=str(row["version"]),
            can_change=False,
        )
        for row in rows
    ]
    result = page(ctx, query, links)
    by_id = {r["id"]: r for r in rows}
    for item in result.data:
        task = await tasks.find(ctx, item.task_id)
        item.title = task.title
        item.owner_id = task.owner_id
        item.task_version = task.version
        item.protected = await manual(ctx, by_id[item.id], task)
        item.can_change = doc["can_edit"] and task.can_edit
    return result


@dataclass
class Checked:
    impact: Impact
    task: tasks.Task | None
    desired: Projection
    protected: list[str]
    space: UUID
    fields: dict[str, Any]


async def check(ctx: Context, body: WorkRequest, *, scene_only: bool = False) -> Checked:
    doc = await read_doc(ctx, body.document_id)
    require(doc["can_edit"] and doc["project_id"])
    check_version(doc["version"], body.base_version)
    policy = await load_policy(ctx)
    pid = doc["project_id"]
    require(not policy.project(ctx, pid)["archived"], 409, "archived")
    # Published feedback owns its historical pin. A later edit of the cut
    # must never redirect that note to a different occurrence or take.
    if not body.feedback_id:
        require(doc["head"] == body.revision_id, 409, "head_changed")
    saved = await ctx.db.one(
        "SELECT sequence FROM studio.document_revisions WHERE document_id=:d AND id=:r",
        d=body.document_id,
        r=body.revision_id,
    )
    if not body.feedback_id:
        require(saved["sequence"] == doc["sequence"], 409, "unsaved_edits")
    source = await occurrence(ctx, body.document_id, body.revision_id, body.source_id)
    if scene_only:
        require(source.kind in ("scene", "card", "asset"), 422, "invalid_scene")
    desired = project(source)
    change = body.change
    audience = sorted(p for p in policy.people if policy.visible(pid, p))
    rights = await matrix(ctx, policy, pid)
    if change.intent in {"create", "sync"}:
        shared = any(t.tab == doc["tab"] and t.share for t in rights.resolve(ctx.person))
        require(
            shared
            or all(
                any(t.tab == doc["tab"] and t.level != "off" for t in rights.resolve(p))
                for p in audience
            )
        )
    effects = [f"{doc['title']} · {source.kind} {source.position + 1} · {source.label[:160]}"]
    require(bool(body.feedback_id) == bool(body.feedback_version), 422, "invalid_feedback")
    if body.feedback_id and body.feedback_version:
        require(not isinstance(change, Existing), 422, "invalid_feedback")
        note = await locked_note(ctx, body.feedback_id, author=False)
        require(
            note["document_id"] == body.document_id and note["clip_id"] == body.source_id,
            404,
            "unavailable",
        )
        check_version(note["version"], body.feedback_version)
        require(
            note["published_at"] and note["revision_id"] == body.revision_id,
            409,
            "feedback_changed",
        )
        review = await access(ctx, body.document_id, True)
        require(ctx.person == note["author"] or review.assign)
        require(
            review.project_delivery and all(p in note["audience"] for p in audience),
            409,
            "audience_changed",
        )
        require(
            not await ctx.db.optional(
                "SELECT 1 FROM work.task_sources WHERE NOT ended AND feedback_id=:f",
                f=body.feedback_id,
            ),
            409,
            "already_linked",
        )
        effects.append(f"Feedback · Frame {note['first_frame']} · {note['body'][:160]}")
    if body.supervisor_id:
        require(body.feedback_id and isinstance(change, Make), 422, "invalid_feedback")
    if body.department or body.estimated_hours is not None:
        require(
            isinstance(change, Make)
            and (
                source.kind in ("scene", "card", "asset")
                or body.feedback_id
                and body.estimated_hours is None
            ),
            422,
            "invalid_work_fields",
        )
    task = None
    protected: list[str] = []
    fields: dict[str, Any] = {}
    if isinstance(change, Make):
        require(bool(change.parent_id) == bool(change.parent_version), 422, "invalid_parent")
        if change.parent_id:
            parent = await tasks.find(ctx, change.parent_id)
            require(
                parent.space_id == doc["space_id"]
                and parent.can_edit
                and parent.version == change.parent_version,
                409,
                "parent_changed",
            )
            effects.append("Under · " + parent.title)
        if not ctx.user["manage"]:
            require(change.owner_id == ctx.person and not change.helper_ids)
        people = ([change.owner_id] if change.owner_id else []) + change.helper_ids
        require(all(p in audience for p in people), 422, "ineligible_assignee")
        if change.phase_id:
            phase = await ctx.db.one(
                """SELECT id,label FROM space.phases WHERE project_id=:p AND NOT finish ORDER BY position LIMIT 1""",
                p=pid,
            )
            if phase["id"] != change.phase_id:
                require(ctx.user["manage"])
                phase = await ctx.db.one(
                    "SELECT id,label FROM space.phases WHERE project_id=:p AND id=:k AND NOT finish",
                    p=pid,
                    k=change.phase_id,
                )
            effects.append("Stage · " + phase["label"])
        if change.start_date or change.due_date:
            require(ctx.user["manage"])
            require(
                not change.start_date
                or not change.due_date
                or change.start_date <= change.due_date,
                422,
                "invalid_dates",
            )
            effects.append(
                f"Schedule · {change.start_date or 'Unscheduled'} → {change.due_date or 'Unscheduled'}"
            )
        fields = desired.model_dump()
        if body.supervisor_id:
            require(ctx.user["manage"])
            tasks.validate_supervisor(policy, pid, change.owner_id, body.supervisor_id)
            effects.append("Supervisor · " + policy.people[body.supervisor_id]["display_name"])
        if body.department:
            fields["type"] = body.department
        if body.estimated_hours is not None:
            fields["estimated_hours"] = body.estimated_hours
        if change.title and change.title != desired.title:
            fields["title"] = change.title
            protected.append("title")
        effects.append("Create " + change.relation + " task · " + fields["title"])
        effects.append(
            "Assignment · "
            + (", ".join(policy.people[p]["display_name"] for p in people) or "Unassigned")
        )
    else:
        task = await tasks.find(ctx, change.task_id)
        require(task.space_id == doc["space_id"], 404, "unavailable")
        require(task.can_edit)
        check_version(task.version, change.task_version)
        effects.append(f"{change.intent.title()} task · {task.title}")
        effects.append("Preserve assignment, scheduling and approval state.")
        if isinstance(change, Link):
            protected = sorted(k for k, v in desired.model_dump().items() if getattr(task, k) != v)
            effects.append("Link only · " + change.relation)
        else:
            row = await ctx.db.one(
                """SELECT * FROM work.task_sources WHERE id=:id AND document_id=:d AND source_id=:s AND task_id=:t AND NOT ended""",
                id=change.link_id,
                d=body.document_id,
                s=body.source_id,
                t=task.id,
            )
            check_version(row["version"], change.link_version)
            protected = await manual(ctx, row, task)
            if change.intent == "sync":
                require(row["relation"] == "primary", 409, "not_controller")
                fields = {
                    k: v
                    for k, v in desired.model_dump().items()
                    if v is not None and k not in protected and getattr(task, k) != v
                }
            else:
                effects.append("Keep the task and remove only this link.")
    if not isinstance(change, Existing):
        existing = await ctx.db.optional(
            """SELECT 1 FROM work.task_sources WHERE NOT ended AND
          ((document_id=:d AND source_id=:s AND task_id=:t) OR (:primary AND relation='primary'
           AND ((document_id=:d AND source_id=:s) OR task_id=:t))) LIMIT 1""",
            d=body.document_id,
            s=body.source_id,
            t=task.id if task else None,
            primary=change.relation == "primary",
        )
        require(not existing, 409, "already_linked")
    effects.extend(
        k.replace("_", " ").capitalize() + " · " + str(v)
        for k, v in fields.items()
        if v is not None
    )
    if protected:
        effects.append("Keep manual fields · " + ", ".join(protected))
    effects.append(
        "Project task visible to · " + ", ".join(policy.people[p]["display_name"] for p in audience)
    )
    impact = Impact(
        title="Review source work",
        effects=effects,
        requires_password=False,
        change_token=fingerprint([audience, fields, protected]).hex(),
    )
    return Checked(impact, task, desired, protected, doc["space_id"], fields)


@router.post("/documents/{document}/work-reviews", operation_id="previewSourceWork")
async def preview(ctx: Ctx, document: Id, body: WorkRequest) -> Result[Review]:
    require(body.document_id == document, 422, "wrong_document")
    checked = await check(ctx, body)
    return ctx.result(await reviews.review(ctx, "source_work", body, checked.impact))


@router.post("/work-reviews/{review}/confirm", operation_id="commitSourceWork")
async def commit(ctx: Ctx, review: Id, body: Proposal) -> Result[Receipt]:
    inputs = tasks.command(review, body)
    if prior := await ctx.previous("commitSourceWork", inputs):
        assert prior.document_id and prior.task_id
        await read_doc(ctx, prior.document_id)
        await tasks.find(ctx, prior.task_id)
        return ctx.result(prior, prior)
    row = await reviews.locked(
        ctx, "source_work", review, reviews.Confirmation(base_version=body.base_version)
    )
    require("items" not in row["proposal"], 409, "review_changed")
    request = WorkRequest.model_validate(row["proposal"])
    checked = await check(ctx, request)
    await reviews.consume(ctx, row, checked.impact)
    item = await apply_work(ctx, request, checked)
    change = request.change
    receipt = await ctx.commit_record(
        "commitSourceWork",
        inputs,
        subject=item.id,
        task_id=item.id,
        document_id=request.document_id,
        revision_id=request.revision_id,
        version=item.version,
        event="task.linked" if change.intent != "unlink" else "task.unlinked",
    )
    return ctx.result(receipt, receipt)


async def apply_work(ctx: Context, request: WorkRequest, checked: Checked) -> tasks.Task:
    item = checked.task
    change = request.change
    if isinstance(change, Make):
        creation = tasks.CreateTask(
            title=checked.fields["title"],
            brief=checked.fields["brief"],
            review_supervisor_id=request.supervisor_id,
            owner_id=change.owner_id,
            helper_ids=change.helper_ids,
            parent_id=change.parent_id,
            phase_id=change.phase_id,
            start_date=change.start_date,
            due_date=change.due_date,
        )
        item = await tasks.insert_task(ctx, await load_policy(ctx), checked.space, creation)
        await tasks.record_history(
            ctx, item, "createTask", "0", {}, creation.model_dump(mode="json")
        )
        additions = {
            key: checked.fields[key]
            for key in ("footage", "type", "estimated_hours")
            if checked.fields.get(key) is not None
        }
        if additions:
            before = item
            item = await tasks.update(ctx, item.id, additions)
            await tasks.record_history(
                ctx,
                item,
                "sourceWork",
                before.version,
                {key: None for key in additions},
                additions,
            )
    elif checked.fields:
        assert item
        before = item
        item = await tasks.update(ctx, item.id, checked.fields)
        await tasks.record_history(
            ctx,
            item,
            "sourceWork",
            before.version,
            before.model_dump(include=set(checked.fields)),
            checked.fields,
        )
    assert item
    if isinstance(change, Existing):
        saved = await ctx.db.one(
            """UPDATE work.task_sources SET version=version+1,ended=:ended,
            revision_id=CASE WHEN :ended THEN revision_id ELSE :r END,projected=CAST(:data AS jsonb),protected=:flags,
            task_version=:v WHERE id=:id RETURNING *""",
            id=change.link_id,
            r=request.revision_id,
            ended=change.intent == "unlink",
            data=checked.desired.model_dump_json(),
            flags=checked.protected,
            v=int(item.version),
        )
    else:
        added = await ctx.db.optional(
            """INSERT INTO work.task_sources(workspace_id,space_id,document_id,source_id,revision_id,
            task_id,relation,projected,protected,task_version,actor,feedback_id,feedback_version)
            VALUES(org.scope(),:space,:d,:s,:r,:t,:rel,CAST(:data AS jsonb),:flags,:v,org.actor(),:feedback,:fv)
            ON CONFLICT DO NOTHING RETURNING *""",
            space=checked.space,
            feedback=request.feedback_id,
            fv=int(request.feedback_version) if request.feedback_version else None,
            d=request.document_id,
            s=request.source_id,
            r=request.revision_id,
            t=item.id,
            rel=change.relation,
            data=checked.desired.model_dump_json(),
            flags=checked.protected,
            v=int(item.version),
        )
        require(added, 409, "already_linked")
        assert added
        saved = added
    await ctx.db.run(
        """INSERT INTO work.source_history(workspace_id,id,version,actor,request_id,snapshot)
      VALUES(org.scope(),:key,:v,org.actor(),:rid,CAST(:data AS jsonb))""",
        key=saved["id"],
        v=saved["version"],
        rid=ctx.request_id,
        data=json.dumps(dict(saved), default=str),
    )
    return item


class PictureRequest(Proposal):
    file_id: Id
    version_id: Id
    area_id: Id
    change: Annotated[Make | Link, Field(discriminator="intent")]


async def check_picture(ctx: Context, request: PictureRequest) -> Checked:
    policy = await load_policy(ctx)
    row = await ctx.db.one(
        """SELECT b.space_id,b.project_id,b.revision,v.number,f.name,
         (SELECT item FROM jsonb_array_elements(b.items) item WHERE item->>'id'=:area) area
       FROM work.picture_breakdowns b JOIN media.file_versions v ON b.workspace_id=v.workspace_id
       AND v.file_id=b.file_id AND v.id=b.version_id JOIN media.files f ON f.workspace_id=b.workspace_id
       AND f.id=b.file_id WHERE b.file_id=:file AND b.version_id=:v ORDER BY b.revision DESC LIMIT 1""",
        area=str(request.area_id),
        file=request.file_id,
        v=request.version_id,
    )
    pid = row["project_id"]
    policy.destination(ctx, pid)
    check_version(row["revision"], request.base_version)
    area = row["area"]
    require(area, 404, "unavailable")
    require(not area.get("task"), 409, "already_linked")
    desired = Projection(title=area["title"], brief=area["note"], footage=None)
    picture = f"{row['name']} · v{row['number']}"
    effects = [picture + " · " + area["title"]]
    task = None
    change = request.change
    audience = sorted(p for p in policy.people if policy.visible(pid, p))
    if isinstance(change, Make):
        require(not change.parent_id and not change.parent_version, 422, "invalid_parent")
        people = ([change.owner_id] if change.owner_id else []) + change.helper_ids
        require(all(p in audience for p in people), 422, "ineligible_assignee")
        require(
            not change.start_date or not change.due_date or change.start_date <= change.due_date,
            422,
            "invalid_dates",
        )
        phase = await ctx.db.one(
            """SELECT label FROM space.phases WHERE project_id=:p AND NOT finish
           AND (CAST(:phase AS uuid) IS NULL OR id=:phase) ORDER BY position LIMIT 1""",
            p=pid,
            phase=change.phase_id,
        )
        effects.extend(
            [
                "Create task · " + (change.title or desired.title),
                "Stage · " + phase["label"],
                "Assignment · "
                + (", ".join(policy.people[p]["display_name"] for p in people) or "Unassigned"),
                f"Schedule · {change.start_date or 'Unscheduled'} → {change.due_date or 'Unscheduled'}",
            ]
        )
    else:
        task = await tasks.find(ctx, change.task_id)
        require(task.space_id == row["space_id"], 404, "unavailable")
        require(task.can_edit)
        check_version(task.version, change.task_version)
        effects.extend(
            ["Link task · " + task.title, "Preserve assignment, scheduling and approval state."]
        )
    effects.append(
        "Project task visible to · " + ", ".join(policy.people[p]["display_name"] for p in audience)
    )
    impact = Impact(
        title="Review picture work",
        effects=effects,
        requires_password=False,
        change_token=fingerprint(
            [audience, request.model_dump(mode="json"), desired.model_dump()]
        ).hex(),
    )
    return Checked(impact, task, desired, [], row["space_id"], {"picture": picture})


async def plan_picture(ctx: Context, request: PictureRequest, checked: Checked) -> tasks.Task:
    change = request.change
    if isinstance(change, Link):
        assert checked.task
        return checked.task
    creation = tasks.CreateTask(
        title=change.title or checked.desired.title,
        brief=checked.desired.brief,
        owner_id=change.owner_id,
        helper_ids=change.helper_ids,
        phase_id=change.phase_id,
        start_date=change.start_date,
        due_date=change.due_date,
    )
    item = await tasks.insert_task(ctx, await load_policy(ctx), checked.space, creation)
    await tasks.record_history(
        ctx, item, "createTask", "0", {}, {**creation.model_dump(mode="json"), **checked.fields}
    )
    return item


async def attach_areas(
    ctx: Context, version: UUID, links: dict[UUID, UUID], created: set[UUID]
) -> None:
    # The workspace transaction locks out concurrent saves. Write one new
    # revision per still and preserve every private pin without reading prices.
    old = await ctx.db.one(
        """SELECT b.*,v.number,f.name FROM work.picture_breakdowns b
       JOIN media.file_versions v ON v.workspace_id=b.workspace_id AND v.file_id=b.file_id AND v.id=b.version_id
       JOIN media.files f ON f.workspace_id=b.workspace_id AND f.id=b.file_id
       WHERE b.version_id=:v ORDER BY b.revision DESC LIMIT 1""",
        v=version,
    )
    items = [
        {**i, "task": str(links[UUID(i["id"])])} if UUID(i["id"]) in links else i
        for i in old["items"]
    ]
    label = f"{old['name']} · v{old['number']}"
    await pictures.link_activity(ctx, old["project_id"], old["items"], items, created, label)
    await ctx.db.run(
        """INSERT INTO work.picture_breakdowns(workspace_id,project_id,space_id,file_id,version_id,
       revision,actor,request_id,items) VALUES(org.scope(),:p,:s,:f,:v,:n,org.actor(),:r,CAST(:items AS jsonb))""",
        p=old["project_id"],
        s=old["space_id"],
        f=old["file_id"],
        v=version,
        n=old["revision"] + 1,
        r=ctx.request_id,
        items=json.dumps(items),
    )


class FeedbackGroup(Model):
    label: tasks.Title
    owner_id: Id | None
    feedback_ids: list[Id] = Field(min_length=1, max_length=100)


class ScenePlan(Model):
    parent_title: tasks.Title | None = None
    picture: bool = False
    parent_owner_id: Id | None = None
    parent_due: Day | None = None
    parent_department: str | None = Field(
        default=None, min_length=1, max_length=36, pattern=r"^[^\x00-\x1F]+$"
    )


class ProductionBatch(Proposal):
    scene_plan: ScenePlan | None = None
    feedback_groups: list[FeedbackGroup] = Field(default_factory=list, max_length=100)
    items: list[WorkRequest | PictureRequest] = Field(min_length=1, max_length=100)


async def check_batch(ctx: Context, body: ProductionBatch) -> tuple[Impact, list[Checked]]:
    check_version(ctx.workspace["policy"], body.base_version)
    if body.scene_plan:
        first_item = body.items[0]
        require(
            isinstance(first_item, WorkRequest) and not body.feedback_groups, 422, "invalid_scene"
        )
        assert isinstance(first_item, WorkRequest)
        sources: set[UUID] = set()
        picture = body.scene_plan.picture
        for i, entry in enumerate(body.items):
            require(
                isinstance(entry, WorkRequest)
                and not entry.feedback_id
                and entry.document_id == first_item.document_id
                and (picture or entry.source_id == first_item.source_id)
                and entry.revision_id == first_item.revision_id
                and isinstance(entry.change, Make)
                and not entry.change.parent_id
                and (entry.source_id not in sources or entry.change.relation == "related"),
                422,
                "invalid_scene",
            )
            assert isinstance(entry, WorkRequest)
            sources.add(entry.source_id)
        if picture:
            script = await read_doc(ctx, first_item.document_id)
            require(script["kind"] == "script", 422, "invalid_picture")
        else:
            require(
                not (
                    body.scene_plan.parent_owner_id
                    or body.scene_plan.parent_due
                    or body.scene_plan.parent_department
                ),
                422,
                "invalid_scene",
            )
    require(
        body.scene_plan is not None
        or len(
            {
                (
                    "feedback" if r.feedback_id else "document",
                    r.document_id,
                    r.feedback_id or r.source_id,
                )
                if isinstance(r, WorkRequest)
                else ("picture", r.version_id, r.area_id)
                for r in body.items
            }
        )
        == len(body.items),
        422,
        "duplicate_source",
    )
    checked: list[Checked] = []
    effects: list[str] = []
    # Acquire in document order across projects. Keep the original selection
    # order in the preview and in each task's history.
    for doc in sorted({r.document_id for r in body.items if isinstance(r, WorkRequest)}):
        await read_doc(ctx, doc, edit=True)
    for request in body.items:
        if isinstance(request, PictureRequest):
            item = await check_picture(ctx, request)
            checked.append(item)
            effects.extend(item.impact.effects)
            continue
        require(isinstance(request.change, (Link, Make)), 422, "invalid_intent")
        item = await check(ctx, request, scene_only=body.scene_plan is not None)
        require(
            body.scene_plan is not None
            or request.feedback_id
            or not await ctx.db.optional(
                """SELECT 1 FROM work.task_sources WHERE document_id=:doc AND source_id=:source AND NOT ended LIMIT 1""",
                doc=request.document_id,
                source=request.source_id,
            ),
            409,
            "already_linked",
        )
        checked.append(item)
        effects.extend(item.impact.effects)
    if body.scene_plan and body.scene_plan.parent_title:
        effects.append(f"Group · {body.scene_plan.parent_title} · {len(body.items)} linked tasks")
        if body.scene_plan.picture:
            scene = body.scene_plan
            policy = await load_policy(ctx)
            request0 = body.items[0]
            assert isinstance(request0, WorkRequest)
            script = await read_doc(ctx, request0.document_id)
            if not ctx.user["manage"]:
                require(scene.parent_owner_id == ctx.person and not scene.parent_due)
            if scene.parent_owner_id:
                require(
                    scene.parent_owner_id in policy.people
                    and policy.visible(script["project_id"], scene.parent_owner_id),
                    422,
                    "ineligible_assignee",
                )
            owner_name = (
                policy.people[scene.parent_owner_id]["display_name"]
                if scene.parent_owner_id
                else "Unassigned"
            )
            effects.append(
                f"Parent · {owner_name} · {scene.parent_department or 'No department'} · {scene.parent_due or 'Unscheduled'}"
            )
    if body.feedback_groups:
        policy = await load_policy(ctx)
        children = {
            r.feedback_id: r for r in body.items if isinstance(r, WorkRequest) and r.feedback_id
        }
        grouped: set[UUID] = set()
        for group in body.feedback_groups:
            document = None
            for key in group.feedback_ids:
                child = children.get(key)
                require(child and key not in grouped, 422, "invalid_feedback_group")
                assert child
                require(
                    (not document or child.document_id == document)
                    and isinstance(child.change, Make)
                    and child.change.relation == "related"
                    and not child.change.parent_id,
                    422,
                    "invalid_feedback_group",
                )
                grouped.add(key)
                document = child.document_id
            assert document
            group_doc = await read_doc(ctx, document)
            if not ctx.user["manage"]:
                require(group.owner_id == ctx.person)
            if group.owner_id:
                require(
                    group.owner_id in policy.people
                    and policy.visible(group_doc["project_id"], group.owner_id),
                    422,
                    "ineligible_assignee",
                )
            owner = (
                policy.people[group.owner_id]["display_name"] if group.owner_id else "Unassigned"
            )
            effects.append(
                f"Group · {group.label} · {owner} · {len(group.feedback_ids)} feedback tasks"
            )
    return Impact(
        title="Plan production tasks",
        effects=effects,
        requires_password=False,
        change_token=fingerprint([c.impact.change_token for c in checked]).hex(),
    ), checked


@router.post("/production/work-reviews", operation_id="previewProductionWork")
async def preview_batch(ctx: Ctx, body: ProductionBatch) -> Result[Review]:
    impact, _ = await check_batch(ctx, body)
    return ctx.result(await reviews.review(ctx, "source_work", body, impact))


@router.post("/production/work-reviews/{review}/confirm", operation_id="commitProductionWork")
async def commit_batch(ctx: Ctx, review: Id, body: Proposal) -> Result[Receipt]:
    inputs = tasks.command(review, body)
    if prior := await ctx.previous("commitProductionWork", inputs):
        # The receipt only identifies the actor's command. The refreshed
        # directory reauthorizes each task and source individually.
        return ctx.result(prior, prior)
    row = await reviews.locked(
        ctx, "source_work", review, reviews.Confirmation(base_version=body.base_version)
    )
    require("items" in row["proposal"], 409, "review_changed")
    batch = ProductionBatch.model_validate(row["proposal"])
    impact, checked = await check_batch(ctx, batch)
    await reviews.consume(ctx, row, impact)
    assignments: dict[UUID, dict[UUID, UUID]] = {}
    created: set[UUID] = set()
    parents: dict[UUID, tasks.Task] = {}
    scene_parent = None
    if batch.scene_plan and batch.scene_plan.parent_title:
        start = batch.items[0].change
        assert isinstance(start, Make)
        scene_input = tasks.CreateTask(
            title=batch.scene_plan.parent_title,
            owner_id=batch.scene_plan.parent_owner_id
            if batch.scene_plan.picture
            else start.owner_id,
            start_date=None if batch.scene_plan.picture else start.start_date,
            due_date=batch.scene_plan.parent_due if batch.scene_plan.picture else start.due_date,
        )
        scene_parent = await tasks.insert_task(
            ctx, await load_policy(ctx), checked[0].space, scene_input
        )
        await tasks.record_history(
            ctx, scene_parent, "createTask", "0", {}, scene_input.model_dump(mode="json")
        )
        if batch.scene_plan.parent_department:
            before_parent = scene_parent
            dept = {"type": batch.scene_plan.parent_department}
            scene_parent = await tasks.update(ctx, scene_parent.id, dept)
            await tasks.record_history(
                ctx, scene_parent, "sourceWork", before_parent.version, {"type": None}, dept
            )
        await ctx.event("createTask", scene_parent.id)
        await ctx.audit("commitSourceWork", scene_parent.id)
    if batch.feedback_groups:
        policy = await load_policy(ctx)
        groups = {
            r.feedback_id: (r, c)
            for r, c in zip(batch.items, checked, strict=True)
            if isinstance(r, WorkRequest)
        }
        for group in batch.feedback_groups:
            first, choice = groups[group.feedback_ids[0]]
            assert isinstance(first.change, Make)
            task_input = tasks.CreateTask(
                title=group.label,
                owner_id=group.owner_id,
                start_date=first.change.start_date,
                due_date=first.change.due_date,
            )
            parent = await tasks.insert_task(ctx, policy, choice.space, task_input)
            await tasks.record_history(
                ctx, parent, "createTask", "0", {}, task_input.model_dump(mode="json")
            )
            await ctx.event("createTask", parent.id)
            await ctx.audit("commitSourceWork", parent.id)
            parents.update({key: parent for key in group.feedback_ids})
    for request, item in zip(batch.items, checked, strict=True):
        if isinstance(request, PictureRequest):
            task = await plan_picture(ctx, request, item)
            assignments.setdefault(request.version_id, {})[request.area_id] = task.id
            if isinstance(request.change, Make):
                created.add(task.id)
        else:
            parent_task = parents.get(request.feedback_id) if request.feedback_id else scene_parent
            if parent_task:
                assert isinstance(request.change, Make)
                parent = parent_task
                request = request.model_copy(
                    update={
                        "change": request.change.model_copy(
                            update={"parent_id": parent.id, "parent_version": parent.version}
                        )
                    }
                )
            task = await apply_work(ctx, request, item)
        await ctx.audit("commitSourceWork", task.id)
        await ctx.event("task.linked", task.id)
    for version, links in assignments.items():
        await attach_areas(ctx, version, links, created)
    receipt = await ctx.commit_record("commitProductionWork", inputs)
    return ctx.result(receipt, receipt)


class UndoPicture(Proposal):
    confirmation_id: Id


@router.post("/production/work-reviews/{review}/undo", operation_id="undoPictureWork")
async def undo_picture_work(ctx: Ctx, review: Id, body: UndoPicture) -> Result[Receipt]:
    """Withdraw just the untouched tasks from one confirmed Writer picture."""
    inputs = tasks.command(review, body)
    if prior := await ctx.previous("undoPictureWork", inputs):
        return ctx.result(prior, prior)
    check_version(ctx.workspace["policy"], body.base_version)
    row = await ctx.db.one(
        """SELECT r.proposal,c.fingerprint FROM ops.command_reviews r
           JOIN ops.command_receipts c ON c.workspace_id=r.workspace_id AND c.actor=r.actor
           WHERE r.workspace_id=org.scope() AND r.actor=org.actor() AND r.id=:id AND r.kind='source_work'
             AND r.session_id=:session AND r.consumed_at IS NOT NULL
             AND c.request_id=:request AND c.operation='commitProductionWork' FOR UPDATE OF r""",
        id=review,
        request=body.confirmation_id,
        session=ctx.user["session_id"],
    )
    require(
        row["fingerprint"]
        == fingerprint(tasks.command(review, Proposal(base_version=body.base_version)))
        and "items" in row["proposal"],
        409,
        "review_changed",
    )
    plan = ProductionBatch.model_validate(row["proposal"])
    require(plan.scene_plan and plan.scene_plan.picture, 422, "invalid_picture")
    assert plan.scene_plan
    first = plan.items[0]
    assert isinstance(first, WorkRequest)
    doc = await read_doc(ctx, first.document_id, edit=True)
    require(
        doc["can_edit"] and doc["head"] == first.revision_id and doc["project_id"],
        409,
        "head_changed",
    )
    policy = await load_policy(ctx)
    require(not policy.project(ctx, doc["project_id"])["archived"], 409, "archived")
    created = await ctx.db.all(
        """SELECT task_id,max(version) version FROM work.task_history
           WHERE workspace_id=org.scope() AND request_id=:r AND actor=org.actor()
           GROUP BY task_id HAVING bool_or(action='createTask') ORDER BY task_id""",
        r=body.confirmation_id,
    )
    expected = len(plan.items) + int(bool(plan.scene_plan.parent_title))
    require(len(created) == expected, 409, "batch_changed")
    ids = [item["task_id"] for item in created]
    locked = []
    for item in created:
        current = await tasks.find(ctx, item["task_id"], True)
        require(
            current.can_edit
            and current.space_id == doc["space_id"]
            and int(current.version) == item["version"]
            and not current.references
            and not current.discussion_ids
            and not current.checklist
            and not current.ticket
            and not current.stage_outputs,
            409,
            "task_changed",
        )
        locked.append(current)
    # Dependent work may not have bumped the originating task's version.
    require(
        not await ctx.db.optional(
            """SELECT 1 WHERE EXISTS(SELECT 1 FROM work.tasks WHERE parent_id=ANY(:ids)
              AND id<>ALL(:ids) AND recycled_at IS NULL)
            OR EXISTS(SELECT 1 FROM work.dependencies WHERE task_id=ANY(:ids) OR predecessor_id=ANY(:ids))
            OR EXISTS(SELECT 1 FROM work.delivery_rounds WHERE task_id=ANY(:ids))
            OR EXISTS(SELECT 1 FROM chat.message_tasks WHERE task_id=ANY(:ids))
            OR EXISTS(SELECT 1 FROM finance.estimates WHERE task_id=ANY(:ids))
            OR EXISTS(SELECT 1 FROM finance.ledger_entries WHERE task_id=ANY(:ids))
            OR EXISTS(SELECT 1 FROM studio.reference_links WHERE task_id=ANY(:ids))""",
            ids=ids,
        ),
        409,
        "task_changed",
    )
    links = await ctx.db.all(
        "SELECT * FROM work.task_sources WHERE task_id=ANY(:ids) ORDER BY id FOR UPDATE", ids=ids
    )
    require(
        len(links) == len(plan.items) and len({link["task_id"] for link in links}) == len(links),
        409,
        "link_changed",
    )
    for link in links:
        require(
            link["actor"] == ctx.person
            and not link["ended"]
            and link["version"] == 1
            and link["document_id"] == first.document_id
            and link["revision_id"] == first.revision_id,
            409,
            "link_changed",
        )
        saved = await ctx.db.one(
            "UPDATE work.task_sources SET ended=true,version=version+1 WHERE id=:key RETURNING *",
            key=link["id"],
        )
        await ctx.db.run(
            """INSERT INTO work.source_history(workspace_id,id,version,actor,request_id,snapshot)
            VALUES(org.scope(),:key,:v,org.actor(),:rid,CAST(:data AS jsonb))""",
            key=saved["id"],
            v=saved["version"],
            rid=ctx.request_id,
            data=json.dumps(dict(saved), default=str),
        )
    for task in locked:
        await ctx.db.run(
            """UPDATE work.tasks SET recycled_at=clock_timestamp(), updated_at=clock_timestamp(),
            updated_by=org.actor(), version=version+1 WHERE id=:id""",
            id=task.id,
        )
        await tasks.record_history(
            ctx,
            task.model_copy(update={"version": str(int(task.version) + 1)}),
            "undoPictureWork",
            task.version,
            {"recycled": False},
            {"recycled": True},
        )
        await ctx.event("task.recycled", task.id)
    receipt = await ctx.commit_record("undoPictureWork", inputs, subject=first.document_id)
    return ctx.result(receipt, receipt)
