"""Versioned publication and board changes. Only completion moves work to the finish phase."""

from collections import Counter
from datetime import datetime
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator

from .core import (
    Context,
    Ctx,
    Id,
    Model,
    Name,
    Result,
    Version,
    check_version,
    fingerprint,
    require,
)
from .policy import load_policy
from .projects import Phase, phases
from .security import normalize
from .tasks import Task, TaskPhase, command, find, recorded, update, validate_active_phase

router = APIRouter(tags=["projects"])


class BriefQuery(Model):
    version: Version | None = None


class Publish(Model):
    base_version: Version | None
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30000)]


class Brief(Model):
    version: str
    text: str
    author: UUID
    published_at: datetime


async def read_brief(ctx: Context, project: UUID, version: str | None) -> Brief | None:
    row = await ctx.db.optional(
        """SELECT revision::text AS version,body AS text,author,published_at
        FROM space.project_briefs WHERE project_id=:p AND (CAST(:v AS bigint) IS NULL OR revision=:v)
        ORDER BY revision DESC LIMIT 1""",
        p=project,
        v=int(version) if version else None,
    )
    require(row or not version, 404, "unavailable")
    return Brief(**dict(row)) if row else None


@router.get("/projects/{project}/brief", operation_id="getBrief")
async def brief(
    ctx: Ctx, project: Id, query: Annotated[BriefQuery, Query()]
) -> Result[Brief | None]:
    (await load_policy(ctx)).project(ctx, project)
    return ctx.result(await read_brief(ctx, project, query.version))


@router.post("/projects/{project}/brief/versions", operation_id="publishBrief", status_code=201)
async def publish(ctx: Ctx, project: Id, body: Publish) -> Result[Brief]:
    (await load_policy(ctx)).project(ctx, project)
    require(ctx.user["manage"])
    inputs = command(project, body)
    receipt = await ctx.previous("publishBrief", inputs)
    if not receipt:
        old = await read_brief(ctx, project, None)
        require(body.base_version == (old.version if old else None), 409, "version_changed")
        revision = int(body.base_version or 0) + 1
        await ctx.db.run(
            """INSERT INTO space.project_briefs(workspace_id,project_id,revision,author,body)
            VALUES(org.scope(),:p,:v,org.actor(),:text)""",
            p=project,
            v=revision,
            text=body.text,
        )
        receipt = await ctx.commit_record(
            "publishBrief",
            inputs,
            subject=project,
            project_id=project,
            event="brief.published",
            previous_version=body.base_version,
            version=str(revision),
        )
    saved = await read_brief(ctx, project, receipt.version)
    assert saved
    return ctx.result(saved, receipt)


class Column(Phase):
    tasks: int


class Board(Model):
    version: str
    occupancy: str
    phases: list[Column]


class PhaseEdit(Model):
    id: Id | None
    label: Name
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    finish: bool


class Remap(Model):
    source: Id
    destination_index: int = Field(ge=0, lt=64)


class Configure(Model):
    base_version: Version
    occupancy: str = Field(pattern="^[a-f0-9]{64}$")
    phases: list[PhaseEdit] = Field(min_length=2, max_length=64)
    remap: list[Remap] = Field(max_length=64)

    @model_validator(mode="after")
    def validate_columns(self) -> "Configure":
        ids = [p.id for p in self.phases if p.id]
        if len(ids) != len(set(ids)) or len({normalize(p.label) for p in self.phases}) != len(
            self.phases
        ):
            raise ValueError("Repeated phase")
        if sum(p.finish for p in self.phases) != 1:
            raise ValueError("One finish phase required")
        if len({m.source for m in self.remap}) != len(self.remap) or any(
            m.destination_index >= len(self.phases) for m in self.remap
        ):
            raise ValueError("Invalid phase destination")
        return self


async def board(ctx: Context, p: UUID, version: int) -> Board:
    rows = await ctx.db.all(
        "SELECT id,phase_id,version FROM work.tasks WHERE project_id=:p ORDER BY id", p=p
    )
    counts = Counter(r["phase_id"] for r in rows)
    token = fingerprint([tuple(row.values()) for row in rows]).hex()
    return Board(
        version=str(version),
        occupancy=token,
        phases=[
            Column(**item.model_dump(), tasks=counts[item.id]) for item in await phases(ctx, p)
        ],
    )


@router.get("/projects/{project}/workflow", operation_id="getWorkflow")
async def workflow(ctx: Ctx, project: Id) -> Result[Board]:
    node = (await load_policy(ctx)).project(ctx, project)
    return ctx.result(await board(ctx, project, node["workflow_version"]))


async def remap_tasks(ctx: Context, project: UUID, source: UUID, destination: UUID) -> None:
    await ctx.db.run(
        """WITH moved AS (
        UPDATE work.tasks SET phase_id=:dst,version=version+1,updated_at=now(),updated_by=org.actor()
        WHERE project_id=:p AND phase_id=:src RETURNING id,version
    )
    INSERT INTO work.task_history(workspace_id,task_id,version,base_version,request_id,actor,action,prior,accepted)
        SELECT org.scope(),id,version,version-1,:rid,org.actor(),'saveWorkflow',
        jsonb_build_object('phase_id',CAST(:src AS uuid)),jsonb_build_object('phase_id',CAST(:dst AS uuid))
        FROM moved""",
        p=project,
        src=source,
        dst=destination,
        rid=ctx.request_id,
    )


@router.put("/projects/{project}/workflow", operation_id="saveWorkflow")
async def configure(ctx: Ctx, project: Id, body: Configure) -> Result[Board]:
    node = (await load_policy(ctx)).project(ctx, project)
    require(ctx.user["manage"])
    inputs = command(project, body)
    previous = await ctx.previous("saveWorkflow", inputs)
    before = await board(ctx, project, node["workflow_version"])
    if previous:
        return ctx.result(before, previous)
    check_version(before.version, body.base_version)
    require(before.occupancy == body.occupancy, 409, "tasks_changed")
    original = {p.id: p for p in before.phases}
    retained = {p.id for p in body.phases if p.id}
    require(retained <= original.keys(), 422, "invalid_phase")
    after_ids = [p.id or uuid4() for p in body.phases]
    removed = original.keys() - retained
    mappings = {m.source: m.destination_index for m in body.remap}
    require(
        mappings.keys() == {s for s in removed if original[s].tasks}, 422, "destination_required"
    )
    for col in body.phases:
        if col.id and original[col.id].tasks:
            require(original[col.id].finish == col.finish, 409, "completion_mismatch")
    for source, index in mappings.items():
        require(original[source].finish == body.phases[index].finish, 409, "completion_mismatch")
    # Vacate the positive positions and unique finish before applying the full ordered set.
    await ctx.db.run(
        "UPDATE space.phases SET position=-position,finish=false WHERE project_id=:p", p=project
    )
    for index, item in enumerate(body.phases):
        if item.id:
            sql = """UPDATE space.phases SET position=:pos,label=:label,color=:color,finish=:finish
                WHERE project_id=:p AND id=:key"""
        else:
            sql = """INSERT INTO space.phases(workspace_id,project_id,id,position,label,color,finish)
                VALUES(org.scope(),:p,:key,:pos,:label,:color,:finish)"""
        await ctx.db.run(
            sql,
            p=project,
            key=after_ids[index],
            pos=index + 1,
            label=item.label,
            color=item.color,
            finish=item.finish,
        )
    for source, index in mappings.items():
        await remap_tasks(ctx, project, source, after_ids[index])
    await ctx.db.run("DELETE FROM space.phases WHERE project_id=:p AND position<0", p=project)
    await ctx.db.run(
        "UPDATE space.projects SET workflow_version=workflow_version+1 WHERE id=:p", p=project
    )
    accepted = await board(ctx, project, node["workflow_version"] + 1)
    await ctx.db.run(
        """INSERT INTO space.workflow_history(workspace_id,project_id,version,actor,request_id,prior,accepted)
        VALUES(org.scope(),:p,:v,org.actor(),:rid,CAST(:old AS jsonb),CAST(:new AS jsonb))""",
        p=project,
        v=int(accepted.version),
        rid=ctx.request_id,
        old=before.model_dump_json(),
        new=accepted.model_dump_json(),
    )
    receipt = await ctx.commit_record(
        "saveWorkflow",
        inputs,
        subject=project,
        project_id=project,
        version=accepted.version,
        previous_version=before.version,
    )
    return ctx.result(accepted, receipt)


class Move(TaskPhase):
    base_version: Version


@router.post("/tasks/{task}/moves", operation_id="moveTask")
async def move(ctx: Ctx, task: Id, body: Move) -> Result[Task]:
    policy = await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.can_manage)
    assert current.project_id
    inputs = command(task, body)
    receipt = await ctx.previous("moveTask", inputs)
    if receipt:
        return ctx.result(current, receipt)
    check_version(current.version, body.base_version)
    await validate_active_phase(ctx, policy, current, body)
    changed = await update(ctx, task, {"phase_id": body.phase_id})
    return await recorded(
        ctx,
        changed,
        "moveTask",
        inputs,
        body.base_version,
        {"phase_id": current.phase_id},
        {"phase_id": body.phase_id},
    )
