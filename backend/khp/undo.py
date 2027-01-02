"""Reviewed compensation only for the author's most recent task field edit."""

from typing import Literal

from fastapi import APIRouter

from .core import Context, Ctx, Id, Result, check_version, require
from .policy import load_policy
from .reviews import Confirmation, Impact, Proposal, Review, consume, locked
from .reviews import review as propose
from .tasks import Changes, Task, find, recorded, update

router = APIRouter(tags=["undo"])


class Undo(Proposal):
    kind: Literal["task_fields"]
    task_id: Id
    original_request_id: Id


async def check(ctx: Context, body: Undo) -> tuple[Task, Changes, Impact]:
    await load_policy(ctx)
    item = await find(ctx, body.task_id, True)
    require(item.can_edit)
    change = await ctx.db.one(
        """SELECT h.prior,h.accepted,h.version FROM work.task_history h JOIN ops.command_receipts r
        ON r.workspace_id=h.workspace_id AND r.actor=h.actor AND r.request_id=h.request_id
        WHERE h.task_id=:t AND h.actor=org.actor() AND h.request_id=:rid
        AND h.action='editTask' AND r.operation='editTask'""",
        t=item.id,
        rid=body.original_request_id,
    )
    check_version(item.version, body.base_version)
    check_version(change["version"], body.base_version)
    require(set(change["prior"]) <= Changes.model_fields.keys(), 409, "undo_conflict")
    restore = Changes.model_validate(change["prior"])
    values = restore.model_dump(mode="json", exclude_unset=True)
    current = item.model_dump(mode="json", include=set(values))
    require(current == change["accepted"] and current != values, 409, "undo_conflict")
    impact = Impact(
        title="Undo the last edit to " + item.title,
        effects=[
            f"{k.replace('_', ' ')} · {current[k] if current[k] is not None else '(empty)'} → {v if v is not None else '(empty)'}"
            for k, v in sorted(values.items())
        ],
        requires_password=False,
    )
    return item, restore, impact


@router.post("/undo-reviews", operation_id="previewUndo")
async def preview(ctx: Ctx, body: Undo) -> Result[Review]:
    _, _, impact = await check(ctx, body)
    return ctx.result(await propose(ctx, "task.undo", body, impact))


@router.post("/undo-reviews/{review}/confirm", operation_id="confirmUndo")
async def confirm(ctx: Ctx, review: Id, body: Confirmation) -> Result[Task]:
    inputs = (review, body.base_version)
    if (prior := await ctx.previous("confirmUndo", inputs)) and prior.task_id:
        await load_policy(ctx)
        return ctx.result(await find(ctx, prior.task_id), prior)
    record = await locked(ctx, "task.undo", review, body)
    item, changes, impact = await check(ctx, Undo.model_validate(record["proposal"]))
    await consume(ctx, record, impact)
    values = changes.model_dump(exclude_unset=True)
    after = await update(ctx, item.id, values)
    return await recorded(
        ctx,
        after,
        "confirmUndo",
        inputs,
        item.version,
        item.model_dump(mode="json", include=set(values)),
        values,
    )
