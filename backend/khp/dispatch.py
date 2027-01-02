"""One authorized transaction for immediate, automatic and manual review delivery."""

import asyncio
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Request
from pydantic import Field
from sqlalchemy import RowMapping
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from . import chat, source_work, tasks
from .core import DB, Context, Ctx, Id, Model, Problem, Result, Version, check_version, require
from .feedback import locked_note, recheck, save_version
from .feedback_scope import Mode, access
from .policy import load_policy
from .reviews import Page, page

router = APIRouter(tags=["dispatch"])


class Publish(Model):
    base_version: Version
    mode: Mode
    intent: Literal["note", "task", "message"]
    audience: list[Id] = Field(min_length=1, max_length=1000)
    assignee: Id | None = None
    conversation_id: Id | None = None


class Decision(Model):
    base_version: Version
    job_id: Id


class Delivery(Model):
    id: UUID
    version: str
    job_id: UUID | None = None
    state: Literal["draft", "published", "manual", "pending", "delivered", "blocked", "canceled"]
    intent: Literal["note", "message", "task"] | None = None
    mode: Mode | None = None
    due: datetime | None = None
    task_id: UUID | None = None
    message_id: UUID | None = None
    conversation_id: UUID | None = None
    assignee: UUID | None = None


async def result(ctx: Context, key: UUID) -> Delivery:
    row = await ctx.db.one(
        "SELECT version,published_at FROM studio.feedback WHERE id=:f AND author=org.actor()", f=key
    )
    job = await ctx.db.optional("SELECT * FROM studio.dispatch_jobs WHERE feedback_id=:f", f=key)
    if not job:
        return Delivery(
            id=key,
            version=str(row["version"]),
            state="published" if row["published_at"] else "draft",
            intent="note" if row["published_at"] else None,
        )
    data = Delivery(
        id=key,
        job_id=job["id"],
        version=str(row["version"]),
        state=job["state"],
        due=job["due"],
        mode=job["mode"],
        intent=job["intent"],
    )
    if job["task_id"] and await ctx.db.optional(
        "SELECT 1 FROM work.tasks WHERE id=:t AND recycled_at IS NULL", t=job["task_id"]
    ):
        data.task_id = job["task_id"]
    if job["assignee"] and job["assignee"] in (await load_policy(ctx)).people:
        data.assignee = job["assignee"]
    if job["conversation_id"] and await ctx.db.optional(
        "SELECT 1 FROM chat.conversations WHERE id=:id", id=job["conversation_id"]
    ):
        data.conversation_id = job["conversation_id"]
        if await ctx.db.optional(
            "SELECT 1 FROM chat.messages WHERE id=:m AND retracted_at IS NULL", m=job["message_id"]
        ):
            data.message_id = job["message_id"]
    return data


@router.get("/feedback/{feedback}/dispatch", operation_id="getDispatch")
async def status(ctx: Ctx, feedback: Id) -> Result[Delivery]:
    await locked_note(ctx, feedback, write=False)
    return ctx.result(await result(ctx, feedback))


class PendingCorrection(Model):
    id: UUID
    job_id: UUID
    version: str
    first: int
    body: str
    due: datetime


@router.get("/documents/{document}/pending-corrections", operation_id="listPendingCorrections")
async def pending_corrections(
    ctx: Ctx, document: Id, query: Annotated[Page, Query()]
) -> Result[list[PendingCorrection]]:
    await access(ctx, document)
    rows = await ctx.db.all(
        """SELECT f.id,j.id job_id,f.version::text,f.first_frame AS first,f.body,j.due
           FROM studio.dispatch_jobs j JOIN studio.feedback f ON f.id=j.feedback_id
           AND f.workspace_id=j.workspace_id AND f.document_id=j.document_id
           WHERE j.document_id=:d AND j.actor=org.actor() AND f.author=org.actor()
           AND j.intent='task' AND j.state='pending' AND f.removed_at IS NULL
           ORDER BY j.due,f.id""",
        d=document,
    )
    return page(ctx, query, [PendingCorrection.model_validate(dict(r)) for r in rows])


async def validate(ctx: Context, row: RowMapping, body: Publish) -> chat.Conversation | None:
    await recheck(ctx, row)
    rights = await access(ctx, row["document_id"], True)
    current = {p.id for p in rights.members}
    selected = set(body.audience)
    require(not row["assignee_id"] or row["assignee_id"] in selected, 409, "assignee_changed")
    require(
        len(body.audience) == len(selected) and ctx.person in selected and selected <= current,
        409,
        "audience_changed",
    )
    require(
        (body.intent == "message") == bool(body.conversation_id)
        and (body.intent == "task" or not body.assignee),
        422,
        "intent_mismatch",
    )
    if body.intent == "message":
        require(rights.share)
        assert body.conversation_id
        channel = await chat.room(ctx, await load_policy(ctx), body.conversation_id)
        require(channel.can_send and channel.audience == sorted(selected), 409, "audience_changed")
        return channel
    if body.intent == "task":
        require(row["category"] == "correction", 422, "correction_required")
        require(rights.project_delivery and current == selected, 409, "audience_changed")
        require(rights.assign or body.assignee == ctx.person)
        require(not body.assignee or body.assignee in selected, 409, "assignee_changed")
    return None


async def deliver_correction(ctx: Context, note: RowMapping, job: RowMapping) -> UUID:
    # Manual linking and the timer serialize on the note. A reviewed link always
    # wins over a queued suggestion, even if its task has since been reassigned.
    existing = await ctx.db.optional(
        "SELECT task_id FROM work.task_sources WHERE feedback_id=:f AND NOT ended",
        f=note["id"],
    )
    if existing:
        return (await tasks.find(ctx, existing["task_id"])).id
    doc = await ctx.db.one(
        "SELECT space_id,version FROM studio.documents WHERE id=:d", d=note["document_id"]
    )
    title = f"Frame {note['first_frame']} · Correction"
    if note["clip_id"]:
        parent = await ctx.db.optional(
            """SELECT task_id FROM work.task_sources WHERE document_id=:d AND source_id=:s
            AND relation='primary' AND NOT ended AND feedback_id IS NULL""",
            d=note["document_id"],
            s=note["clip_id"],
        )
        linked = await tasks.find(ctx, parent["task_id"]) if parent else None
        if linked and not linked.can_edit:
            linked = None
        request = source_work.WorkRequest(
            base_version=str(doc["version"]),
            document_id=note["document_id"],
            revision_id=note["revision_id"],
            source_id=note["clip_id"],
            feedback_id=note["id"],
            feedback_version=str(note["version"]),
            department=note["department"],
            change=source_work.Make(
                intent="create",
                relation="related",
                title=title,
                owner_id=job["assignee"],
                parent_id=linked.id if linked else None,
                parent_version=linked.version if linked else None,
            ),
        )
        plan = await source_work.check(ctx, request)
        plan.fields["brief"] = note["body"]
        plan.protected.append("brief")
        item = await source_work.apply_work(ctx, request, plan)
        await ctx.event("task.linked", item.id)
    else:
        creation = tasks.CreateTask(owner_id=job["assignee"], title=title, brief=note["body"])
        item = await tasks.insert_task(ctx, await load_policy(ctx), doc["space_id"], creation)
        await tasks.record_history(
            ctx, item, "createTask", "0", {}, creation.model_dump(mode="json")
        )
    await ctx.event("createTask", item.id)
    return item.id


async def deliver(ctx: Context, note: RowMapping, job: RowMapping) -> None:
    require(
        job["state"] in ("pending", "manual")
        and job["version"] == note["version"]
        and note["author"] == ctx.person,
        409,
        "dispatch_changed",
    )
    selected = Publish(
        base_version=str(note["version"]),
        intent=job["intent"],
        mode=job["mode"],
        audience=note["audience"],
        assignee=job["assignee"],
        conversation_id=job["conversation_id"],
    )
    channel = await validate(ctx, note, selected)
    policy = await load_policy(ctx)
    message = task = None
    if channel:
        message = await chat.append_post(
            ctx,
            policy,
            channel,
            chat.Post(
                text=f"Frame {note['first_frame']} · {note['body']}", audience=selected.audience
            ),
        )
        await ctx.event("message.created", channel.id)
    else:
        task = await deliver_correction(ctx, note, job)
    await ctx.db.one(
        """UPDATE studio.dispatch_jobs SET state='delivered',task_id=:task,message_id=:message,completed_at=now()
      WHERE feedback_id=:f AND state IN ('pending','manual') AND version=:v RETURNING id""",
        task=task,
        message=message,
        f=note["id"],
        v=note["version"],
    )
    await ctx.audit("feedback.delivered", job["id"])


@router.post("/feedback/{feedback}/publish", operation_id="publishFeedback")
async def publish(ctx: Ctx, feedback: Id, body: Publish) -> Result[Delivery]:
    row = await locked_note(ctx, feedback)
    inputs = tasks.command(feedback, body)
    if prior := await ctx.previous("publishFeedback", inputs):
        return ctx.result(await result(ctx, feedback), prior)
    check_version(row["version"], body.base_version)
    require(not row["published_at"], 409, "already_published")
    rights = await access(ctx, row["document_id"], True)
    require(rights.dispatch.mode == body.mode, 409, "mode_changed")
    await validate(ctx, row, body)
    note = await ctx.db.one(
        """UPDATE studio.feedback SET version=version+1,published_at=now(),audience=:members WHERE id=:f RETURNING *""",
        f=feedback,
        members=sorted(body.audience),
    )
    await save_version(ctx, feedback)
    if body.intent != "note":
        job = await ctx.db.one(
            """INSERT INTO studio.dispatch_jobs(workspace_id,feedback_id,document_id,actor,version,state,mode,due,intent,assignee,conversation_id)
             VALUES(org.scope(),:f,:d,org.actor(),:v,:state,:mode,CASE WHEN :mode='hour' THEN now()+interval '1 hour'
              WHEN :mode='immediate' THEN now() END,:intent,:assigned,:channel) RETURNING *""",
            f=feedback,
            d=row["document_id"],
            v=note["version"],
            state="manual" if body.mode == "manual" else "pending",
            mode=body.mode,
            intent=body.intent,
            assigned=body.assignee,
            channel=body.conversation_id,
        )
        if body.mode == "immediate":
            await deliver(ctx, note, job)
    receipt = await ctx.commit_record(
        "publishFeedback",
        inputs,
        feedback_id=feedback,
        document_id=row["document_id"],
        subject=row["document_id"],
        version=str(note["version"]),
    )
    return ctx.result(await result(ctx, feedback), receipt)


async def decide(ctx: Context, key: UUID, body: Decision, cancel: bool) -> Result[Delivery]:
    row = await locked_note(ctx, key, write=not cancel)
    op = "cancelDispatch" if cancel else "dispatchFeedback"
    inputs = tasks.command(key, body)
    if prior := await ctx.previous(op, inputs):
        return ctx.result(await result(ctx, key), prior)
    check_version(row["version"], body.base_version)
    job = await ctx.db.one(
        "SELECT * FROM studio.dispatch_jobs WHERE feedback_id=:f AND id=:j FOR UPDATE",
        f=key,
        j=body.job_id,
    )
    if cancel:
        require(job["state"] in ("manual", "pending"), 409, "not_pending")
        await ctx.db.run(
            "UPDATE studio.dispatch_jobs SET state='canceled' WHERE id=:j", j=body.job_id
        )
    elif job["state"] != "delivered":
        await deliver(ctx, row, job)
    receipt = await ctx.commit_record(
        op, inputs, feedback_id=key, document_id=row["document_id"], subject=row["document_id"]
    )
    return ctx.result(await result(ctx, key), receipt)


@router.post("/feedback/{feedback}/dispatch", operation_id="dispatchFeedback")
async def send(ctx: Ctx, feedback: Id, body: Decision) -> Result[Delivery]:
    return await decide(ctx, feedback, body, False)


@router.post("/feedback/{feedback}/cancel-dispatch", operation_id="cancelDispatch")
async def cancel(ctx: Ctx, feedback: Id, body: Decision) -> Result[Delivery]:
    return await decide(ctx, feedback, body, True)


async def run_due(engine: AsyncEngine) -> bool:
    # Short database-only job. A row lock covers the complete transaction. A lost process
    # rolls back both its claim and its effects. No session, browser callback or codec role.
    async with engine.begin() as conn:
        db = DB(conn)
        w = await db.optional("SELECT * FROM org.workspaces FOR UPDATE SKIP LOCKED")
        if not w:
            return False
        picked = await db.optional("SELECT * FROM studio.due_feedback(:w)", w=w["id"])
        if not picked:
            return False
        key, person, cause = picked["note_id"], picked["actor_id"], picked["cause_id"]
        await db.scope(w["id"], person)
        try:
            async with conn.begin_nested():
                user = await db.one("""SELECT m.person_id,r.* FROM org.memberships m JOIN org.roles r
                   ON r.id=m.role_id AND r.workspace_id=m.workspace_id JOIN auth.accounts a ON a.person_id=m.person_id
                   WHERE m.active AND NOT a.suspended AND m.person_id=org.actor()""")
                ctx = Context(
                    db,
                    Request({"type": "http", "method": "INTERNAL", "headers": []}),
                    dict(user),
                    dict(w),
                    cause,
                )
                note = await locked_note(ctx, key)
                job = await db.one(
                    "SELECT * FROM studio.dispatch_jobs WHERE id=:j AND state='pending' AND due<=now()",
                    j=cause,
                )
                await deliver(ctx, note, job)
                await ctx.commit_record(
                    "feedback.due",
                    cause,
                    subject=note["document_id"],
                    document_id=note["document_id"],
                    feedback_id=key,
                )
        except Problem:
            await db.run(
                "UPDATE studio.dispatch_jobs SET state='blocked' WHERE id=:j AND state='pending'",
                j=cause,
            )
            await db.audit(
                "feedback.due", "blocked", actor=person, w=w["id"], target=cause, rid=cause
            )
        return True


async def supervise(engine: AsyncEngine) -> None:
    while True:
        try:
            if not await run_due(engine):
                await asyncio.sleep(5)
        except SQLAlchemyError:
            print("Scheduled review unavailable", flush=True)
            await asyncio.sleep(15)
