"""Change the complete set of edges under the workspace lock. One receipt per reviewed change."""

from graphlib import CycleError, TopologicalSorter
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, StringConstraints

from .core import Context, Ctx, Id, Model, Problem, Result, Version, check_version, require
from .policy import load_policy
from .reviews import Proposal
from .tasks import (
    FileReference,
    Task,
    command,
    find,
    record_history,
    recorded,
    replace_references,
    update,
)

router = APIRouter(tags=["task relationships"])


class ExpectedTask(Model):
    id: Id
    version: Version


class Links(Proposal):
    parent_id: Id | None
    predecessor_ids: list[Id] = Field(max_length=250)
    expected: list[ExpectedTask] = Field(max_length=502)


class References(Proposal):
    files: list[FileReference] = Field(max_length=100)


class Reopen(Proposal):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    ancestors: list[ExpectedTask] = Field(max_length=500)


async def validate_graph(ctx: Context, task: Task, body: Links) -> None:
    expected = {item.id: item.version for item in body.expected}
    related = set(task.predecessor_ids) | set(body.predecessor_ids)
    related.update(p for p in [task.parent_id, body.parent_id] if p)
    require(
        len(body.predecessor_ids) == len(set(body.predecessor_ids)), 422, "duplicate_predecessor"
    )
    require(task.id not in related, 422, "task_cycle")
    require(
        len(expected) == len(body.expected) and related == set(expected),
        409,
        "relationships_changed",
    )
    for key in sorted(related):
        node = await find(ctx, key)
        require(node.space_id == task.space_id, 404, "unavailable")
        check_version(node.version, expected[key])
        if key in (task.parent_id, body.parent_id):
            require(not node.completed_at, 409, "completed_parent")
            if task.parent_id != body.parent_id:
                require(node.can_edit)
                require(node.delivery not in ("pending", "approved"), 409, "review_changed")
    # Parent completion depends on all children. Dependencies follow the same direction.
    graph: TopologicalSorter[UUID] = TopologicalSorter()
    links = await ctx.db.all(
        """SELECT id,parent_id FROM work.tasks WHERE space_id=:s AND recycled_at IS NULL""",
        s=task.space_id,
    )
    for row in links:
        parent = body.parent_id if row["id"] == task.id else row["parent_id"]
        if parent:
            graph.add(parent, row["id"])
    for edge in await ctx.db.all(
        "SELECT task_id,predecessor_id FROM work.dependencies WHERE space_id=:s AND task_id<>:t",
        s=task.space_id,
        t=task.id,
    ):
        graph.add(edge["task_id"], edge["predecessor_id"])
    graph.add(task.id, *body.predecessor_ids)
    try:
        graph.prepare()
    except CycleError:
        raise Problem(422, "task_cycle") from None


@router.put("/tasks/{task}/relationships", operation_id="setTaskLinks")
async def set_links(ctx: Ctx, task: Id, body: Links) -> Result[Task]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    inputs = command(task, body)
    if prior := await ctx.previous("setTaskLinks", inputs):
        return ctx.result(current, prior)
    require(current.can_edit)
    check_version(current.version, body.base_version)
    require(current.delivery not in ("pending", "approved"), 409, "review_changed")
    await validate_graph(ctx, current, body)
    await ctx.db.run("DELETE FROM work.dependencies WHERE task_id=:t", t=task)
    await ctx.db.run(
        """INSERT INTO work.dependencies(workspace_id,space_id,task_id,predecessor_id)
       SELECT org.scope(),:s,:t,p FROM unnest(CAST(:ids AS uuid[])) p""",
        s=current.space_id,
        t=task,
        ids=body.predecessor_ids,
    )
    after = await update(ctx, task, {"parent_id": body.parent_id})
    fields = {"parent_id", "predecessor_ids"}
    return await recorded(
        ctx,
        after,
        "setTaskLinks",
        inputs,
        body.base_version,
        current.model_dump(mode="json", include=fields),
        after.model_dump(mode="json", include=fields),
    )


@router.put("/tasks/{task}/references", operation_id="setTaskReferences")
async def references(ctx: Ctx, task: Id, body: References) -> Result[Task]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    inputs = command(task, body)
    if prior := await ctx.previous("setTaskReferences", inputs):
        return ctx.result(current, prior)
    require(current.can_edit)
    check_version(current.version, body.base_version)
    await replace_references(ctx, task, current.space_id, body.files)
    after = await update(ctx, task, {})
    return await recorded(
        ctx,
        after,
        "setTaskReferences",
        inputs,
        body.base_version,
        {"file_versions": [v.version_id for v in current.references]},
        {"file_versions": [v.version_id for v in after.references]},
    )


async def reopen_one(ctx: Context, current: Task) -> Task:
    phase = None
    if current.project_id:
        phase = (
            await ctx.db.one(
                """SELECT id FROM space.phases WHERE project_id=:p AND NOT finish
                    ORDER BY position LIMIT 1""",
                p=current.project_id,
            )
        )["id"]
    floor = await ctx.db.one(
        """SELECT coalesce(max(number),0) AS last FROM work.delivery_rounds WHERE task_id=:t""",
        t=current.id,
    )
    return await update(
        ctx, current.id, {"phase_id": phase, "completed_at": None, "delivery_floor": floor["last"]}
    )


@router.post("/tasks/{task}/reopen", operation_id="reopenTask")
async def reopen(ctx: Ctx, task: Id, body: Reopen) -> Result[Task]:
    policy = await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.can_manage or current.owner_id == ctx.person)
    inputs = command(task, body)
    if prior := await ctx.previous("reopenTask", inputs):
        return ctx.result(current, prior)
    check_version(current.version, body.base_version)
    require(current.completed_at, 409, "not_completed")
    chain = [current]
    seen = {task}
    key = current.parent_id
    while key:
        require(key not in seen, 409, "task_cycle")
        seen.add(key)
        node = await find(ctx, key, True)
        if node.completed_at:
            require(node.can_manage or node.owner_id == ctx.person)
            chain.append(node)
        key = node.parent_id
    require(
        [ExpectedTask(id=item.id, version=item.version) for item in chain[1:]] == body.ancestors,
        409,
        "ancestors_changed",
    )
    for item in chain:
        if item.project_id:
            people = ([item.owner_id] if item.owner_id else []) + item.helper_ids
            require(
                all(policy.visible(item.project_id, p) for p in people), 409, "assignment_changed"
            )
    for item in reversed(chain):
        changed = await reopen_one(ctx, item)
        previous = item.model_dump(
            mode="json", include={"completed_at", "phase_id", "delivery", "round_id"}
        )
        effects = {
            "completed_at": None,
            "phase_id": changed.phase_id,
            "delivery": None,
            "reason": body.reason,
            "reopened_from": task,
        }
        if item.id != task:
            await record_history(ctx, changed, "reopenAncestor", item.version, previous, effects)
        else:
            return await recorded(
                ctx, changed, "reopenTask", inputs, body.base_version, previous, effects
            )
    raise RuntimeError("Missing task")
