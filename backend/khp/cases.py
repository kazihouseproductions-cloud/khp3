"""Private, reviewed staff requests. Never use a case outcome as a punch or a work approval."""

import json
from datetime import datetime
from typing import Annotated, Literal, get_args
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, TypeAdapter, model_validator
from sqlalchemy import RowMapping

from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Receipt,
    Result,
    Version,
    check_version,
    require,
)
from .policy import load_policy
from .reviews import Confirmation, Impact, Page, Proposal, Review, consume, locked, page, review

router = APIRouter(tags=["reports"])
CaseText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
Kind = Literal["Leave", "Early leave", "Equipment", "Bug report", "Attendance correction"]
Stage = Literal[
    "Submitted",
    "Pending",
    "Needs information",
    "In review",
    "Approved",
    "Declined",
    "Withdrawn",
    "Resolved",
]
Decision = Literal["start", "approve", "decline", "escalate", "withdraw", "resolve", "reopen"]
OPEN = {"Submitted", "Pending", "Needs information", "In review"}


class RequestInfo(Model):
    date: Day
    reason: CaseText
    evidence_versions: list[Id] = Field(default_factory=list, max_length=10)


class Leave(RequestInfo):
    kind: Literal["Leave"]
    leave_type: Literal["Casual", "Sick", "Unpaid"]
    end: Day

    @model_validator(mode="after")
    def dates(self) -> "Leave":
        if self.end < self.date:
            raise ValueError("Leave ends before it starts")
        return self


class Early(RequestInfo):
    kind: Literal["Early leave"]
    time: str = Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")


class Equipment(RequestInfo):
    kind: Literal["Equipment"]
    equipment: Name
    task_id: Id | None = None


class Bug(RequestInfo):
    kind: Literal["Bug report"]
    system: Name
    summary: Name
    task_id: Id | None = None


class AttendanceCorrection(RequestInfo):
    kind: Literal["Attendance correction"]


Details = Annotated[
    Leave | Early | Equipment | Bug | AttendanceCorrection, Field(discriminator="kind")
]


class CaseDraft(Proposal):
    details: Details
    reviewer_id: Id


class CaseFilter(Page):
    view: Literal["mine", "assigned", "needs_me", "closed"] = "mine"
    kind: Kind | None = None
    state: Stage | None = None


class CaseItem(Model):
    id: UUID
    requester_id: UUID
    requester: str
    reviewer_id: UUID
    reviewer: str
    kind: Kind
    version: str
    changed_at: datetime
    state: Stage
    escalated: bool
    date: Day
    end: Day | None = None
    subject: str | None = None


class CaseEvent(Model):
    actor_id: UUID
    reviewer_id: UUID
    version: str
    action: str
    previous: Stage | None
    state: Stage
    actor: str
    reviewer: str
    explanation: str | None
    created_at: datetime


class Attachment(Model):
    file_id: UUID
    version_id: UUID
    name: str
    length: int


class LinkedTask(Model):
    id: UUID
    project_id: UUID
    title: str


class CaseDetail(CaseItem):
    linked_task: LinkedTask | None
    details: Details
    evidence: list[Attachment]
    history: list[CaseEvent]
    actions: list[str]


class Reply(Model):
    base_version: Version
    action: Literal["ask", "answer"]
    text: CaseText
    evidence_versions: list[Id] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def attachments(self) -> "Reply":
        if self.action != "answer" and self.evidence_versions:
            raise ValueError("Only requester answers can provide evidence")
        if len(set(self.evidence_versions)) != len(self.evidence_versions):
            raise ValueError("Duplicate evidence")
        return self


class Transition(Model):
    base_version: Version
    action: Decision
    reason: CaseText | None = None


READ = """SELECT r.id,r.requester AS requester_id,p.display_name AS requester,r.reviewer AS reviewer_id,
 u.display_name AS reviewer,r.kind,r.version::text,r.changed_at,r.state,r.escalated,r.details,r.resume,
 staff.recipient(r.requester,r.kind,true) AS escalation
 FROM staff.requests r JOIN org.people p ON p.id=r.requester JOIN org.people u ON u.id=r.reviewer"""


def item(row: RowMapping) -> CaseItem:
    values = {k: row[k] for k in CaseItem.model_fields if k in row}
    details = row["details"]
    values["date"] = details["date"]
    values["end"] = details.get("end")
    values["subject"] = details.get("summary") or details.get("equipment")
    if details.get("leave_type"):
        values["subject"] = details["leave_type"] + " leave"
    return CaseItem.model_validate(values)


def actions(ctx: Context, r: RowMapping) -> list[str]:
    stage = r["state"]
    if r["requester_id"] == ctx.person:
        if stage == "Resolved":
            return ["reopen"]
        if stage == "Needs information":
            return ["answer", "withdraw"]
        return ["withdraw"] if stage in ("Pending", "Submitted") else []
    if stage not in OPEN or stage == "Needs information":
        return []
    choices = ["ask"]
    if (
        not r["escalated"]
        and r["kind"] in ("Leave", "Equipment", "Early leave")
        and r["escalation"]
        and r["escalation"] != ctx.person
    ):
        choices.append("escalate")
    if stage == "Submitted":
        return choices + ["start"]
    if stage == "In review":
        return choices + ["resolve"]
    return choices + ["approve", "decline"]


@router.get("/cases", operation_id="listCases")
async def cases(ctx: Ctx, query: Annotated[CaseFilter, Query()]) -> Result[list[CaseItem]]:
    rows = await ctx.db.all(READ + " ORDER BY r.changed_at DESC,r.id")
    listing = []
    for row in rows:
        mine = row["requester_id"] == ctx.person
        stage = row["state"]
        if query.kind and query.kind != row["kind"] or query.state and query.state != stage:
            continue
        if {
            "mine": mine,
            "assigned": not mine,
            "closed": stage not in OPEN,
            "needs_me": stage in OPEN and mine == (stage == "Needs information"),
        }[query.view]:
            listing.append(item(row))
    return page(ctx, query, listing)


class CaseRoute(Model):
    kind: Kind
    reviewer_id: UUID
    reviewer: str
    supervisor: bool


@router.get("/me/request-routes", operation_id="getRequestRoutes")
async def request_routes(ctx: Ctx) -> Result[list[CaseRoute]]:
    rows = await ctx.db.all(
        """SELECT k.kind, p.id AS reviewer_id,p.display_name AS reviewer,
          k.kind IN ('Leave','Early leave','Equipment') AND EXISTS(
          SELECT FROM org.reporting_lines l WHERE l.workspace_id=org.scope()
            AND l.person_id=org.actor() AND l.supervisor_id=p.id
            AND l.effective @> (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date
          ) AS supervisor
        FROM unnest(CAST(:kinds AS text[])) k(kind)
        JOIN org.people p ON p.id=staff.recipient(org.actor(),k.kind,false)""",
        kinds=list(get_args(Kind)),
    )
    return ctx.result([CaseRoute(**dict(r)) for r in rows])


async def linked_task(ctx: Context, details: Details) -> LinkedTask | None:
    if not isinstance(details, Equipment | Bug) or not details.task_id:
        return None
    await load_policy(ctx)
    # Case access never confers project access. The task policy is evaluated
    # under the current reader at preview, confirmation and every detail read.
    row = await ctx.db.optional(
        """SELECT id,project_id,title FROM work.tasks WHERE id=:task AND workspace_id=org.scope()
          AND project_id IS NOT NULL AND recycled_at IS NULL""",
        task=details.task_id,
    )
    return LinkedTask(**dict(row)) if row else None


async def destination(ctx: Context, kind: Kind) -> RowMapping:
    target = await ctx.db.optional(
        """SELECT id,display_name FROM org.people
      WHERE id=staff.recipient(org.actor(),:kind,false)""",
        kind=kind,
    )
    if target is None:
        from .core import Problem

        raise Problem(409, "reviewer_unavailable")
    return target


async def describe(ctx: Context, target: RowMapping, details: Details) -> Impact:
    task = await linked_task(ctx, details)
    if isinstance(details, Equipment | Bug) and details.task_id:
        require(task, 404, "unavailable")
    refs = details.evidence_versions
    require(len(set(refs)) == len(refs), 422, "duplicate_evidence")
    files = (
        await ctx.db.all(
            """SELECT name FROM staff.request_evidence
       WHERE owner_id=org.actor() AND version_id=ANY(:refs) AND case_id IS NULL ORDER BY version_id""",
            refs=refs,
        )
        if refs
        else []
    )
    require(len(files) == len(refs), 404, "unavailable")
    return Impact(
        title="Send to " + target["display_name"],
        effects=[
            details.kind,
            str(details.date),
            "Visible only to you and the assigned reviewer.",
            *(["Link " + task.title + " for readers with project access."] if task else []),
            *["Attach " + f["name"] for f in files],
        ],
        requires_password=False,
    )


async def attach(ctx: Context, case: UUID, versions: list[UUID]) -> None:
    """Run after insertion or a version-checked advance has locked this case."""
    if not versions:
        return
    current = await ctx.db.one(
        "SELECT count(*) n FROM staff.request_evidence WHERE case_id=:case", case=case
    )
    require(current["n"] + len(versions) <= 10, 422, "evidence_limit")
    linked = await ctx.db.all(
        """UPDATE staff.request_evidence SET case_id=:case
        WHERE owner_id=org.actor() AND case_id IS NULL AND version_id=ANY(:refs) RETURNING version_id""",
        case=case,
        refs=versions,
    )
    require(len(linked) == len(versions), 409, "evidence_changed")


@router.post("/case-reviews", operation_id="previewCase")
async def preview(ctx: Ctx, body: Details) -> Result[Review]:
    target = await destination(ctx, body.kind)
    draft = CaseDraft(
        base_version=str(ctx.workspace["policy"]), details=body, reviewer_id=target["id"]
    )
    return ctx.result(await review(ctx, "case", draft, await describe(ctx, target, body)))


@router.post("/case-reviews/{review}/confirm", operation_id="submitCase", status_code=201)
async def submit(ctx: Ctx, review: Id, body: Confirmation) -> Result[Receipt]:
    require(body.current_password is None, 422, "invalid_input")
    data = (review, body.base_version)
    old = await ctx.previous("submitCase", data)
    if old:
        await ctx.db.one("SELECT id FROM staff.requests WHERE id=:id", id=old.case_id)
        return ctx.result(old, old)
    row = await locked(ctx, "case", review, body)
    proposal = CaseDraft.model_validate_json(json.dumps(row["proposal"]))
    details = proposal.details
    target = await destination(ctx, details.kind)
    require(target["id"] == proposal.reviewer_id, 409, "review_changed")
    await consume(ctx, row, await describe(ctx, target, details))
    case = await ctx.db.one(
        """INSERT INTO staff.requests(workspace_id,requester,reviewer,kind,details,state)
       VALUES(org.scope(),org.actor(),:reviewer,:kind,CAST(:details AS jsonb),:state) RETURNING id""",
        reviewer=target["id"],
        kind=details.kind,
        details=details.model_dump_json(),
        state="Submitted" if isinstance(details, Equipment | Bug) else "Pending",
    )
    await attach(ctx, case["id"], details.evidence_versions)
    result = await ctx.commit_record(
        "submitCase",
        data,
        subject=case["id"],
        case_id=case["id"],
        version="1",
        event="case.changed",
    )
    return ctx.result(result, result)


@router.get("/cases/{case}", operation_id="getCase")
async def detail(ctx: Ctx, case: Id) -> Result[CaseDetail]:
    row = await ctx.db.one(READ + " WHERE r.id=:id", id=case)
    history = await ctx.db.all(
        """SELECT e.version::text,e.action,e.previous,e.state,e.explanation,
        e.actor AS actor_id,e.reviewer AS reviewer_id,
        a.display_name AS actor,u.display_name AS reviewer,e.created_at FROM staff.request_events e
        JOIN org.people a ON a.id=e.actor JOIN org.people u ON u.id=e.reviewer
        WHERE e.case_id=:id ORDER BY e.version""",
        id=case,
    )
    details = TypeAdapter(Details).validate_json(json.dumps(row["details"]))
    task = await linked_task(ctx, details)
    if not task and isinstance(details, Equipment | Bug):
        details.task_id = None
    return ctx.result(
        CaseDetail(
            linked_task=task,
            evidence=[
                Attachment(**r)
                for r in await ctx.db.all(
                    """SELECT upload_id AS file_id,version_id,name,byte_count AS length
             FROM staff.request_evidence WHERE case_id=:id ORDER BY version_id""",
                    id=case,
                )
            ],
            **item(row).model_dump(),
            actions=actions(ctx, row),
            details=details,
            history=[CaseEvent.model_validate(dict(r)) for r in history],
        )
    )


async def change(ctx: Context, case: UUID, body: Reply | Transition) -> Result[Receipt]:
    row = await ctx.db.one(READ + " WHERE r.id=:id", id=case)
    op = "replyToCase" if isinstance(body, Reply) else "transitionCase"
    payload = body.model_dump(mode="json")
    # Preserve receipt matching for text-only replies made before attachments were available.
    if isinstance(body, Reply) and not body.evidence_versions:
        payload.pop("evidence_versions", None)
    data = (case, payload)
    old = await ctx.previous(op, data)
    if old:
        return ctx.result(old, old)
    check_version(row["version"], body.base_version)
    action = body.action
    require(action in actions(ctx, row))
    note = body.text if isinstance(body, Reply) else body.reason
    require(
        action not in ("resolve", "decline", "escalate", "reopen") or note, 422, "reason_required"
    )
    result = {
        "answer": row["resume"],
        "ask": "Needs information",
        "withdraw": "Withdrawn",
        "start": "In review",
        "escalate": row["state"],
        "reopen": "Submitted",
        "resolve": "Resolved",
        "approve": "Approved",
        "decline": "Declined",
    }[action]
    changed = await ctx.db.one(
        """SELECT staff.advance(:id,:expected,:action,:result,:resume,:note) AS ok""",
        id=case,
        expected=int(row["version"]),
        action=action,
        result=result,
        resume=row["state"] if action == "ask" else None,
        note=note,
    )
    require(changed["ok"], 409, "version_changed")
    if isinstance(body, Reply):
        await attach(ctx, case, body.evidence_versions)
    receipt = await ctx.commit_record(
        op,
        data,
        subject=case,
        event="case.changed",
        case_id=case if action != "escalate" else None,
        version=str(int(row["version"]) + 1),
    )
    return ctx.result(receipt, receipt)


@router.post("/cases/{case}/replies", operation_id="replyToCase")
async def reply(ctx: Ctx, case: Id, body: Reply) -> Result[Receipt]:
    return await change(ctx, case, body)


@router.post("/cases/{case}/transitions", operation_id="transitionCase")
async def transition(ctx: Ctx, case: Id, body: Transition) -> Result[Receipt]:
    return await change(ctx, case, body)
