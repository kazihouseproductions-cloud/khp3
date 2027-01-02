"""Production views group authorized work only. Credits preserve historical names."""

import json
from collections import defaultdict
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import Context, Ctx, Day, Id, Model, Name, Result, Version, check_version, require
from .policy import load_policy
from .reviews import Proposal
from .tasks import command, find

router = APIRouter(tags=["production"])


class ProductionFilter(Model):
    view: Literal["progress", "breakdown", "episode", "member", "shot"] = "progress"
    project_id: Id | None = None
    person_id: Id | None = None
    team_id: Id | None = None
    episode_id: Id | None = None
    start: Day | None = None
    end: Day | None = None


class Totals(Model):
    label: str
    count: int
    completed: int
    delivered: int
    progress: int
    footage: float


class Production(Model):
    total: Totals
    groups: list[Totals]


def totals(label: str, rows: list[RowMapping]) -> Totals:
    return Totals(
        label=label,
        count=len(rows),
        completed=sum(r["done"] for r in rows),
        delivered=sum(r["approved"] for r in rows),
        progress=round(sum(r["progress"] for r in rows) / max(1, len(rows))),
        footage=float(sum(r["footage"] for r in rows if r["approved"])),
    )


@router.get("/spaces/{space}/production", operation_id="getProduction")
async def production(
    ctx: Ctx, space: Id, query: Annotated[ProductionFilter, Query()]
) -> Result[Production]:
    policy = await load_policy(ctx)
    row = await ctx.db.one(
        "SELECT project_id FROM space.spaces WHERE id=:s AND project_id IS NOT NULL", s=space
    )
    root = row["project_id"]
    require(not query.start or not query.end or query.start <= query.end, 422, "invalid_dates")
    policy.project(ctx, root)
    visible = {
        k for k in policy.projects if policy.visible(k, ctx.person) and root in policy.trail(k)
    }
    if query.project_id:
        require(query.project_id in visible, 404, "unavailable")
        visible = {query.project_id}
    if query.episode_id:
        require(
            query.episode_id in visible and policy.projects[query.episode_id]["kind"] == "Episode",
            404,
            "unavailable",
        )
        visible = {k for k in visible if query.episode_id in policy.trail(k)}
    rows = await ctx.db.all(
        """SELECT t.project_id,t.type,t.due_date,t.completed_at IS NOT NULL done,
       coalesce(t.footage,0) footage,coalesce(d.state='approved',false) approved,
       CASE WHEN t.completed_at IS NOT NULL THEN 100 ELSE coalesce(t.progress_override,c.pc,0) END progress,
       ARRAY(SELECT person_id FROM work.task_assignees a WHERE a.workspace_id=t.workspace_id AND a.task_id=t.id AND ended_at IS NULL) people,
       t.stage_owner_id
       FROM work.tasks t
       LEFT JOIN LATERAL (SELECT state FROM work.delivery_rounds r WHERE r.workspace_id=t.workspace_id AND r.task_id=t.id
          AND r.number>t.delivery_floor ORDER BY r.number DESC LIMIT 1) d ON true
       LEFT JOIN LATERAL (SELECT round(100.0*count(checked_at)/nullif(count(*),0))::int pc FROM work.checklist_items i
         WHERE i.workspace_id=t.workspace_id AND i.task_id=t.id AND removed_at IS NULL) c ON true
       WHERE t.project_id=ANY(CAST(:projects AS uuid[])) AND t.recycled_at IS NULL
         AND NOT EXISTS(SELECT FROM work.tasks child WHERE child.workspace_id=t.workspace_id
           AND child.parent_id=t.id AND child.recycled_at IS NULL)""",
        projects=list(visible),
    )
    groups: dict[str, list[RowMapping]] = defaultdict(list)
    selected = []
    for task in rows:
        project = task["project_id"]
        people = set(task["people"])
        if task["stage_owner_id"]:
            people.add(task["stage_owner_id"])
        if query.person_id and query.person_id not in people:
            continue
        if query.team_id and not any(query.team_id in policy.teams.get(p, set()) for p in people):
            continue
        if query.start and (not task["due_date"] or task["due_date"] < query.start):
            continue
        if query.end and (not task["due_date"] or task["due_date"] > query.end):
            continue
        selected.append(task)
        if query.view == "member":
            for person in people:
                groups[str(person)].append(task)
            if not people:
                groups["Unassigned"].append(task)
        elif query.view == "breakdown":
            groups[task["type"] or "Unspecified"].append(task)
        elif query.view in ("episode", "shot"):
            ancestor = next(
                (
                    n
                    for n in policy.trail(project)
                    if n in visible and policy.projects[n]["kind"] == query.view.title()
                ),
                None,
            )
            groups[policy.path(ancestor) if ancestor else "Unspecified"].append(task)
        else:
            groups[policy.path(project)].append(task)
    labels = (
        {str(p): info["display_name"] for p, info in policy.people.items()}
        if query.view == "member"
        else {}
    )
    results = [
        totals(
            labels.get(k, k if query.view != "member" or k == "Unassigned" else "Former member"), v
        )
        for k, v in groups.items()
    ]
    return ctx.result(
        Production(
            total=totals("All visible work", selected),
            groups=sorted(results, key=lambda r: r.label),
        )
    )


async def history(ctx: Context, project: UUID, operation: str, changes: object) -> None:
    await ctx.db.run(
        """INSERT INTO work.production_history(workspace_id,project_id,request_id,actor,action,changes)
        VALUES(org.scope(),:p,:r,org.actor(),:op,CAST(:changes AS jsonb))""",
        p=project,
        r=ctx.request_id,
        op=operation,
        changes=json.dumps(changes, default=str),
    )


class CreditInput(Model):
    person_id: Id
    role_name: Name


class Credit(CreditInput):
    label: str


class SaveCredits(Proposal):
    task_id: Id | None = None
    task_version: Version | None = None
    credits: list[CreditInput] = Field(max_length=200)


class Credits(Model):
    project_id: UUID
    task_id: UUID | None
    version: str
    credits: list[Credit]


async def sheet(ctx: Context, project: UUID, task: UUID | None) -> Credits:
    version = await ctx.db.one("SELECT credits_version FROM space.projects WHERE id=:p", p=project)
    rows = await ctx.db.all(
        """SELECT person_id,role_name,label FROM work.credits WHERE project_id=:p
            AND task_id IS NOT DISTINCT FROM :t ORDER BY position""",
        p=project,
        t=task,
    )
    return Credits(
        project_id=project,
        task_id=task,
        version=str(version["credits_version"]),
        credits=[Credit.model_validate(dict(r)) for r in rows],
    )


@router.get("/projects/{project}/credits", operation_id="listCredits")
async def credits(ctx: Ctx, project: Id, task_id: Id | None = None) -> Result[Credits]:
    (await load_policy(ctx)).project(ctx, project)
    if task_id:
        require((await find(ctx, task_id)).project_id == project, 404, "unavailable")
    return ctx.result(await sheet(ctx, project, task_id))


@router.put("/projects/{project}/credits", operation_id="saveCredits")
async def save(ctx: Ctx, project: Id, body: SaveCredits) -> Result[Credits]:
    policy = await load_policy(ctx)
    policy.project(ctx, project)
    require(ctx.user["manage"])
    inputs = command(project, body)
    task = await find(ctx, body.task_id) if body.task_id else None
    require(not task or task.project_id == project, 404, "unavailable")
    old = await sheet(ctx, project, body.task_id)
    if prior := await ctx.previous("saveCredits", inputs):
        return ctx.result(old, prior)
    check_version(old.version, body.base_version)
    require((task.version if task else None) == body.task_version, 409, "subject_changed")
    labels = {(r.person_id, r.role_name.casefold()): r.label for r in old.credits}
    names: set[tuple[UUID, str]] = set()
    await ctx.db.run(
        "DELETE FROM work.credits WHERE project_id=:p AND task_id IS NOT DISTINCT FROM :t",
        p=project,
        t=body.task_id,
    )
    for i, item in enumerate(body.credits):
        key = (item.person_id, item.role_name.casefold())
        require(key not in names, 422, "duplicate_credit")
        names.add(key)
        require(key in labels or policy.visible(project, item.person_id), 422, "ineligible_credit")
        label = labels[key] if key in labels else policy.people[item.person_id]["display_name"]
        await ctx.db.run(
            """INSERT INTO work.credits(workspace_id,project_id,task_id,person_id,label,role_name,position)
          VALUES(org.scope(),:p,:t,:member,:label,:role,:i)""",
            p=project,
            t=body.task_id,
            member=item.person_id,
            label=label,
            role=item.role_name,
            i=i,
        )
    await ctx.db.run(
        "UPDATE space.projects SET credits_version=credits_version+1 WHERE id=:p", p=project
    )
    result = await sheet(ctx, project, body.task_id)
    await history(
        ctx, project, "saveCredits", {"from": old.model_dump(), "to": result.model_dump()}
    )
    receipt = await ctx.commit_record(
        "saveCredits",
        inputs,
        subject=project,
        project_id=project,
        task_id=body.task_id,
        version=result.version,
    )
    return ctx.result(result, receipt)
