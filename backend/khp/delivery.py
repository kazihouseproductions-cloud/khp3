"""A delivery pins the owner, due date and submitted evidence. Approval is separate from completion."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, StringConstraints, model_validator

from .core import Ctx, Day, Id, Model, Result, Version, check_version, now, require
from .policy import load_policy
from .reviews import Paging, page
from .tasks import Task, close_extension, command, find, recorded, update

router = APIRouter(tags=["delivery"])


class Delivery(Model):
    id: UUID
    number: int
    submitter: UUID
    owner_id: UUID
    due_date: date
    note: str
    file_id: UUID | None
    version_id: UUID | None
    file_name: str | None
    file_number: int | None
    state: str
    submitted_at: datetime
    reviewer: UUID | None
    self_approval: bool | None
    feedback: str | None
    decided_at: datetime | None


class Expected(Model):
    base_version: Version
    owner_id: Id
    due_date: Day
    file_id: Id | None = None
    version_id: Id | None = None

    @model_validator(mode="after")
    def paired(self) -> "Expected":
        if (self.file_id is None) != (self.version_id is None):
            raise ValueError("An exact file and version are required together")
        return self


class Submission(Expected):
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)] = ""


class Decision(Expected):
    revised_due: Day | None = None
    decision: Literal["approve", "return"]
    feedback: str = Field(default="", max_length=4000)


class Completion(Model):
    base_version: Version
    round_id: Id | None
    child_ids: list[Id] = Field(max_length=1000)


def check_round(task: Task, body: Expected) -> None:
    check_version(task.version, body.base_version)
    require(
        task.project_id
        and task.owner_id == body.owner_id
        and task.due_date == body.due_date
        and not task.completed_at,
        409,
        "review_changed",
    )


@router.get("/tasks/{task}/deliveries", operation_id="listDeliveries")
async def deliveries(ctx: Ctx, task: Id, query: Paging) -> Result[list[Delivery]]:
    await load_policy(ctx)
    await find(ctx, task)
    rows = await ctx.db.all(
        """SELECT d.id,d.number,d.submitter,d.owner_id,d.due_date,d.note,d.state,d.submitted_at,
        d.file_id,d.version_id,f.name file_name,v.number file_number,
        x.reviewer,x.self_approval,x.feedback,x.decided_at FROM work.delivery_rounds d
        LEFT JOIN media.file_versions v ON v.workspace_id=d.workspace_id AND v.file_id=d.file_id AND v.id=d.version_id
        LEFT JOIN media.files f ON f.workspace_id=d.workspace_id AND f.id=v.file_id
        LEFT JOIN work.delivery_decisions x
        ON x.round_id=d.id AND x.workspace_id=d.workspace_id WHERE d.task_id=:id ORDER BY d.number DESC""",
        id=task,
    )
    return page(ctx, query, [Delivery.model_validate(dict(r)) for r in rows])


@router.post("/tasks/{task}/deliveries", operation_id="submitDelivery", status_code=201)
async def submit(ctx: Ctx, task: Id, body: Submission) -> Result[Task]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.can_manage or current.owner_id == ctx.person)
    inputs = command(task, body)
    prior = await ctx.previous("submitDelivery", inputs)
    if prior:
        return ctx.result(current, prior)
    check_round(current, body)
    require(current.delivery in (None, "returned"), 409, "review_changed")
    require(body.note or body.version_id, 422, "evidence_required")
    if body.version_id:
        await ctx.db.one(
            """SELECT id FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v""",
            s=current.space_id,
            f=body.file_id,
            v=body.version_id,
        )
    await ctx.db.run(
        """INSERT INTO work.delivery_rounds(workspace_id,task_id,number,submitter,owner_id,due_date,note,space_id,file_id,version_id)
        SELECT org.scope(),:task,coalesce(max(number),0)+1,org.actor(),:owner,:due,:note,:space,:file,:version
        FROM work.delivery_rounds WHERE task_id=:task""",
        task=task,
        owner=body.owner_id,
        due=body.due_date,
        note=body.note,
        space=current.space_id if body.version_id else None,
        file=body.file_id,
        version=body.version_id,
    )
    changed = await update(ctx, task, {})
    return await recorded(
        ctx,
        changed,
        "submitDelivery",
        inputs,
        body.base_version,
        {"delivery": current.delivery},
        {
            "round_id": changed.round_id,
            "delivery": "pending",
            "file_id": body.file_id,
            "version_id": body.version_id,
        },
    )


@router.post("/deliveries/{round}/decision", operation_id="decideDelivery")
async def decide(ctx: Ctx, round: Id, body: Decision) -> Result[Task]:
    await load_policy(ctx)
    delivery = await ctx.db.one(
        "SELECT * FROM work.delivery_rounds WHERE id=:r FOR UPDATE", r=round
    )
    current = await find(ctx, delivery["task_id"], True)
    approved = body.decision == "approve"
    require(current.can_manage and (not approved or ctx.user["approve"]))
    inputs = command(round, body)
    prior = await ctx.previous("decideDelivery", inputs)
    if prior:
        return ctx.result(current, prior)
    check_round(current, body)
    require(
        current.round_id == round
        and current.delivery == "pending"
        and delivery["owner_id"] == current.owner_id
        and delivery["file_id"] == body.file_id
        and delivery["version_id"] == body.version_id,
        409,
        "review_changed",
    )
    require(approved or body.feedback.strip(), 422, "feedback_required")
    new_dates = {}
    if body.revised_due is not None:
        from .schedule import Proposed, proposed

        require(not approved and body.revised_due > body.due_date, 422, "invalid_extension")
        new_dates = proposed(
            current,
            Proposed(
                base_version=body.base_version,
                start_date=current.start_date,
                due_date=body.due_date,
                proposed_due=body.revised_due,
                reason="Returned delivery",
            ),
        )
    own = approved and delivery["submitter"] == ctx.person
    if approved:
        await close_extension(ctx, current, "Delivery approved")
    await ctx.db.run(
        """INSERT INTO work.delivery_decisions(workspace_id,task_id,round_id,reviewer,approved,feedback,self_approval)
      VALUES(org.scope(),:t,:r,org.actor(),:approved,:feedback,:own)""",
        t=current.id,
        r=round,
        approved=approved,
        feedback=body.feedback,
        own=own,
    )
    await ctx.db.run(
        "UPDATE work.delivery_rounds SET state=:state WHERE id=:r",
        state="approved" if approved else "returned",
        r=round,
    )
    changed = await update(ctx, current.id, new_dates)
    return await recorded(
        ctx,
        changed,
        "decideDelivery",
        inputs,
        body.base_version,
        {"delivery": "pending", **({"due_date": current.due_date} if new_dates else {})},
        {
            "delivery": changed.delivery,
            "round_id": round,
            "self_approval": own,
            **({"due_date": changed.due_date} if new_dates else {}),
        },
    )


@router.post("/tasks/{task}/complete", operation_id="completeTask")
async def complete(ctx: Ctx, task: Id, body: Completion) -> Result[Task]:
    await load_policy(ctx)
    current = await find(ctx, task, True)
    require(current.can_manage or current.owner_id == ctx.person)
    inputs = command(task, body)
    prior = await ctx.previous("completeTask", inputs)
    if prior:
        return ctx.result(current, prior)
    check_version(current.version, body.base_version)
    require(not current.completed_at and current.round_id == body.round_id, 409, "review_changed")
    children = await ctx.db.all(
        "SELECT id,completed_at FROM work.tasks WHERE parent_id=:id AND recycled_at IS NULL FOR UPDATE",
        id=task,
    )
    require(
        sorted(body.child_ids) == sorted(c["id"] for c in children)
        and all(c["completed_at"] for c in children),
        409,
        "children_changed",
    )
    changes: dict[str, object] = {"completed_at": now()}
    if current.project_id:
        require(current.delivery == "approved", 409, "approval_required")
        changes["phase_id"] = (
            await ctx.db.one(
                "SELECT id FROM space.phases WHERE project_id=:p AND finish", p=current.project_id
            )
        )["id"]
    await close_extension(ctx, current, "Task completed")
    changed = await update(ctx, task, changes)
    return await recorded(
        ctx,
        changed,
        "completeTask",
        inputs,
        body.base_version,
        {"phase_id": current.phase_id},
        changes,
    )
