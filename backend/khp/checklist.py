"""Task checklist. Item edits merge dirty fields, structural changes check exact versions."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Header
from pydantic import Field, StringConstraints, model_validator

from .core import Context, Ctx, Id, Model, Problem, Result, Version, check_version, now, require
from .policy import load_policy
from .tasks import ChecklistInput, ChecklistItem, Task, command, find, recorded, update

router = APIRouter(tags=["checklist"])
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class Add(Model):
    label: Label
    position: int | None = Field(default=None, ge=0)
    base_version: Version


class EditItem(Model):
    base_version: Version
    label: Label | None = None
    checked: bool | None = None

    @model_validator(mode="after")
    def dirty(self) -> "EditItem":
        fields = self.model_fields_set - {"base_version"}
        if not fields or any(getattr(self, k) is None for k in fields):
            raise ValueError("Expected changed fields")
        return self


class Order(Model):
    base_version: Version
    item_ids: list[Id] = Field(max_length=1000)


async def apply_checklist(ctx: Context, task: Task, entries: list[ChecklistInput]) -> bool:
    """Reconcile the submitted form under the task lock. Keep surviving IDs and check attribution."""
    old = {entry.id: entry for entry in task.checklist}
    keep = [entry.id for entry in entries if entry.id is not None]
    require(len(keep) == len(set(keep)) and all(key in old for key in keep), 409, "list_changed")
    if len(keep) != len(old):
        await ctx.db.run(
            """UPDATE work.checklist_items SET position=NULL, removed_at=now(),version=version+1
               WHERE task_id=:t AND removed_at IS NULL AND NOT (id=ANY(CAST(:ids AS uuid[])))""",
            t=task.id,
            ids=keep,
        )
    # Positions are covered by the same deferred unique constraint as orderChecklist.
    if keep:
        updated = [(i, e) for i, e in enumerate(entries) if e.id is not None]
        await ctx.db.run(
            """UPDATE work.checklist_items c SET position=v.pos,label=v.label,
            checked_by=CASE WHEN v.done AND c.checked_at IS NULL THEN org.actor()
                            WHEN v.done THEN c.checked_by END,
            checked_at=CASE WHEN v.done THEN COALESCE(c.checked_at,now()) END,
            version=c.version+1
            FROM unnest(CAST(:ids AS uuid[]), CAST(:positions AS integer[]),
                        CAST(:labels AS text[]), CAST(:done AS boolean[])) AS v(id,pos,label,done)
            WHERE c.task_id=:t AND c.id=v.id AND c.removed_at IS NULL AND
              (c.position<>v.pos OR c.label<>v.label OR (c.checked_at IS NOT NULL)<>v.done)""",
            t=task.id,
            ids=keep,
            positions=[i for i, _ in updated],
            labels=[e.label for _, e in updated],
            done=[e.checked for _, e in updated],
        )
    added = [(i, e) for i, e in enumerate(entries) if e.id is None]
    if added:
        await ctx.db.run(
            """INSERT INTO work.checklist_items(workspace_id,task_id,position,label,checked_by,checked_at)
            SELECT org.scope(),:t,pos,label,CASE WHEN done THEN org.actor() END,CASE WHEN done THEN now() END
            FROM unnest(CAST(:positions AS integer[]),CAST(:labels AS text[]),CAST(:done AS boolean[])) AS v(pos,label,done)""",
            t=task.id,
            positions=[i for i, _ in added],
            labels=[e.label for _, e in added],
            done=[e.checked for _, e in added],
        )
    return bool(added) or keep != list(old)


async def prepare(
    ctx: Context, task: UUID, operation: str, inputs: object
) -> tuple[Task, Result[Task] | None]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    previous = await ctx.previous(operation, inputs)
    if previous:
        return current, ctx.result(current, previous)
    require(current.can_edit)
    return current, None


def lookup(current: Task, item: UUID) -> ChecklistItem:
    for row in current.checklist:
        if row.id == item:
            return row
    raise Problem(404, "unavailable")


async def structural(ctx: Context, task: Task) -> Task:
    return await update(ctx, task.id, {"checklist_version": int(task.checklist_version) + 1})


@router.post("/tasks/{task}/checklist", operation_id="addChecklistItem", status_code=201)
async def add(ctx: Ctx, task: Id, body: Add) -> Result[Task]:
    inputs = command(task, body)
    current, prior = await prepare(ctx, task, "addChecklistItem", inputs)
    if prior:
        return prior
    check_version(current.checklist_version, body.base_version)
    count = len(current.checklist)
    position = body.position if body.position is not None else count
    require(position <= count < 1000, 422, "invalid_position")
    await ctx.db.run(
        "UPDATE work.checklist_items SET position=position+1 WHERE task_id=:t AND position>=:p",
        t=task,
        p=position,
    )
    created = await ctx.db.one(
        """INSERT INTO work.checklist_items(workspace_id,task_id,position,label)
        VALUES(org.scope(),:t,:p,:label) RETURNING id""",
        t=task,
        p=position,
        label=body.label,
    )
    return await recorded(
        ctx,
        await structural(ctx, current),
        "addChecklistItem",
        inputs,
        current.version,
        {},
        {"item_id": created["id"], "label": body.label, "position": position},
    )


@router.patch("/tasks/{task}/checklist/{item}", operation_id="editChecklistItem")
async def edit(ctx: Ctx, task: Id, item: Id, body: EditItem) -> Result[Task]:
    inputs = (task, command(item, body))
    current, prior = await prepare(ctx, task, "editChecklistItem", inputs)
    if prior:
        return prior
    row = lookup(current, item)
    require(int(body.base_version) <= int(row.version), 409, "version_changed")
    before: dict[str, Any] = {"item_id": item, "item_version": row.version}
    after: dict[str, Any] = {"item_id": item, "item_version": str(int(row.version) + 1)}
    who = row.checked_by
    timestamp = row.checked_at
    if body.checked is not None:
        before.update(checked=bool(who), checked_by=who, checked_at=timestamp)
        if body.checked != bool(who):
            who = ctx.person if body.checked else None
            timestamp = now() if who else None
        after.update(checked=body.checked, checked_by=who, checked_at=timestamp)
    if body.label is not None:
        before["label"], after["label"] = row.label, body.label
    conflicts: set[str] = set()
    if row.version != body.base_version:
        past = await ctx.db.all(
            """SELECT accepted FROM work.task_history WHERE task_id=:t AND action='editChecklistItem'
           AND accepted->>'item_id'=:i AND CAST(accepted->>'item_version' AS bigint)>:v""",
            t=task,
            i=str(item),
            v=int(body.base_version),
        )
        for h in past:
            conflicts.update({"label", "checked"} & h["accepted"].keys() & after.keys())
    after["item_base"] = body.base_version
    await ctx.db.run(
        """UPDATE work.checklist_items SET label=:label,checked_by=:who,checked_at=:checked,version=version+1
       WHERE id=:i AND task_id=:t""",
        label=body.label or row.label,
        who=who,
        checked=timestamp,
        i=item,
        t=task,
    )
    return await recorded(
        ctx,
        await update(ctx, task, {}),
        "editChecklistItem",
        inputs,
        current.version,
        before,
        after,
        sorted(conflicts),
    )


@router.put("/tasks/{task}/checklist-order", operation_id="orderChecklist")
async def reorder(ctx: Ctx, task: Id, body: Order) -> Result[Task]:
    inputs = command(task, body)
    current, prior = await prepare(ctx, task, "orderChecklist", inputs)
    if prior:
        return prior
    check_version(current.checklist_version, body.base_version)
    before = [i.id for i in current.checklist]
    require(sorted(before) == sorted(body.item_ids), 409, "list_changed")
    await ctx.db.run(
        """UPDATE work.checklist_items c SET position=ordered.n-1
        FROM unnest(CAST(:ids AS uuid[])) WITH ORDINALITY AS ordered(id,n)
        WHERE c.task_id=:t AND c.id=ordered.id""",
        t=task,
        ids=body.item_ids,
    )
    return await recorded(
        ctx,
        await structural(ctx, current),
        "orderChecklist",
        inputs,
        current.version,
        {"item_ids": before},
        {"item_ids": body.item_ids},
    )


@router.delete("/tasks/{task}/checklist/{item}", operation_id="removeChecklistItem")
async def remove(
    ctx: Ctx, task: Id, item: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Task]:
    inputs = (task, item, x_base_version)
    current, prior = await prepare(ctx, task, "removeChecklistItem", inputs)
    if prior:
        return prior
    row = lookup(current, item)
    check_version(row.version, x_base_version)
    await ctx.db.run(
        "UPDATE work.checklist_items SET position=NULL,removed_at=now(),version=version+1 WHERE task_id=:t AND id=:i",
        t=task,
        i=item,
    )
    await ctx.db.run(
        "UPDATE work.checklist_items SET position=position-1 WHERE task_id=:t AND position>:n",
        t=task,
        n=row.position,
    )
    return await recorded(
        ctx,
        await structural(ctx, current),
        "removeChecklistItem",
        inputs,
        current.version,
        row.model_dump(mode="json"),
        {"item_id": item, "removed": True},
    )
