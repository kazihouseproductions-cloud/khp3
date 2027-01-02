"""Scoped Portal startup, choice lists and recovery of an uncertain command."""

import json
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query

from .core import Ctx, Id, Model, Receipt, Result, business_date, require
from .cost_policy import visible_receipt
from .locations import order_index, resolve
from .policy import Policy, load_policy
from .replay import bookmark
from .reviews import Paging, Search, page

router = APIRouter(tags=["directory"])


class Viewer(Model):
    id: UUID
    display_name: str
    title: str
    role: str
    admin: bool
    manage: bool
    share: bool
    approve: bool
    attendance: bool
    supervise: bool


class Bootstrap(Model):
    viewer: Viewer
    workspace: str
    business_date: date
    timezone: Literal["Asia/Dhaka"] = "Asia/Dhaka"
    policy_version: str
    event_cursor: UUID
    navigation: list[str]
    general_space_id: UUID
    supervisor_id: UUID | None
    supervisor_name: str | None


class Profile(Viewer):
    version: str
    username: str
    introduction: str


def viewer(ctx: Ctx) -> Viewer:
    return Viewer(
        id=ctx.person,
        display_name=ctx.user["display_name"],
        title=ctx.user["title"],
        role=ctx.user["label"],
        admin=ctx.admin,
        manage=ctx.user["manage"],
        share=ctx.user["share"],
        approve=ctx.user["approve"],
        attendance=ctx.user["attendance"],
        supervise=ctx.user["supervise"],
    )


@router.get("/bootstrap", operation_id="bootstrap")
async def bootstrap(ctx: Ctx) -> Result[Bootstrap]:
    space = await ctx.db.one(
        """SELECT s.id,l.supervisor_id,p.display_name AS supervisor_name FROM space.spaces s
        LEFT JOIN org.reporting_lines l ON l.workspace_id=s.workspace_id AND l.person_id=s.person_id
          AND l.effective @> :day
        LEFT JOIN org.people p ON p.id=l.supervisor_id
        WHERE s.person_id=org.actor()""",
        day=business_date(),
    )
    cash = await ctx.db.optional(
        "SELECT 1 FROM finance.cashbooks WHERE account_id=:a", a=ctx.user["account_id"]
    )
    return ctx.result(
        Bootstrap(
            viewer=viewer(ctx),
            workspace=ctx.workspace["label"],
            business_date=business_date(),
            policy_version=str(ctx.workspace["policy"]),
            event_cursor=await bookmark(ctx, ctx.workspace["event_no"], ctx.workspace["policy"]),
            general_space_id=space["id"],
            supervisor_id=space["supervisor_id"],
            supervisor_name=space["supervisor_name"],
            navigation=[
                "Home",
                "Sheets",
                "Attendance",
                "Reports",
                "My tasks",
                "Calendar",
                "Projects",
                "Divisions",
                "Files",
                "Messages",
                "Notifications",
                "Members",
                "Profile",
            ]
            + (["Accounts"] if cash else [])
            + (["Admin"] if ctx.admin else []),
        )
    )


@router.get("/me", operation_id="getProfile")
async def profile(ctx: Ctx) -> Result[Profile]:
    row = await ctx.db.one(
        "SELECT display_name,introduction,profile_version FROM org.people WHERE id=org.actor()"
    )
    return ctx.result(
        Profile(
            version=str(row["profile_version"]),
            display_name=row["display_name"],
            **viewer(ctx).model_dump(exclude={"display_name"}),
            username=ctx.user["username"],
            introduction=row["introduction"],
        )
    )


@router.get("/receipts/{request_id}", operation_id="getReceipt")
async def receipt(ctx: Ctx, request_id: Id) -> Result[Receipt]:
    row = await ctx.db.one(
        """SELECT operation,result FROM ops.command_receipts
        WHERE request_id=:r AND actor=org.actor()""",
        r=request_id,
    )
    result = Receipt.model_validate_json(json.dumps(row["result"]))
    if result.connection_id:
        from .connections import read

        await read(ctx, result.connection_id)
    if result.image_sequence_id:
        from .image_sequences import read_sequence

        await read_sequence(ctx, result.image_sequence_id)
    if result.space_id and row["operation"] in {"saveLayout", "saveOrgChart"}:
        card = await resolve(ctx, await load_policy(ctx), space=result.space_id)
        if row["operation"] == "saveOrgChart":
            require(card.can_order, 404, "unavailable")
    if result.directory_id:
        card = await resolve(ctx, await load_policy(ctx), space=result.space_id)
        if card.kind != "general" and not card.can_order:
            from .entries import direct_grants, permission, tree

            rows = await tree(ctx, card.id)
            entry = rows.get(result.directory_id)
            require(
                entry and not entry["recycled_at"] and row["operation"] != "confirmAccess",
                404,
                "unavailable",
            )
            assert entry
            rules = await direct_grants(ctx, card.id, False)
            rights = permission(rows, rules, result.directory_id, False)
            allowed = rights.comment if row["operation"] == "commentOnEntry" else rights.edit
            if row["operation"] == "createEntry" and entry["kind"] in ("file", "document", "group"):
                allowed = rights.upload if entry["kind"] == "file" else rights.create_module
            require(allowed, 404, "unavailable")
        await ctx.db.one(
            "SELECT id FROM space.entries WHERE id=:id AND space_id=:s",
            id=result.directory_id,
            s=card.id,
        )
    if result.division_id:
        await ctx.db.one("SELECT 1 WHERE staff.leads(:team)", team=result.division_id)
    if result.board_id:
        await ctx.db.one("SELECT 1 FROM work.personal_boards WHERE id=:id", id=result.board_id)
    if result.calendar_id:
        from . import calendars

        calendar = await calendars.get(ctx, await calendars.scope(ctx), result.calendar_id)
        require(not calendar.archived or calendar.can_edit, 404, "unavailable")
    if result.delegation_id:
        require(ctx.user["manage"], 404, "unavailable")
    if result.plan_id:
        from .plans import visible

        await visible(ctx, await load_policy(ctx), result.plan_id)
    if result.library_id or result.collection_id:
        from .library import item_by_id, library_space

        assert result.space_id
        await library_space(ctx, result.space_id)
        if result.library_id:
            await item_by_id(ctx, result.library_id)
        if result.collection_id:
            await ctx.db.one(
                "SELECT 1 FROM media.collections WHERE id=:id AND space_id=:s",
                id=result.collection_id,
                s=result.space_id,
            )
    if result.note_id:
        await ctx.db.one("SELECT 1 FROM staff.notes WHERE id=:id", id=result.note_id)
    if result.sync_request_id or result.attendance_change_id:
        require(ctx.admin, 404, "unavailable")
    if row["operation"] == "retryJob":
        require(ctx.admin, 404, "unavailable")
    if result.draft_id:
        await load_policy(ctx)
        await ctx.db.one(
            "SELECT id FROM work.drafts WHERE id=:d AND author=org.actor()", d=result.draft_id
        )
    if result.case_id:
        await ctx.db.one("SELECT id FROM staff.requests WHERE id=:id", id=result.case_id)
    if row["operation"] in {"recordRating", "adjustScore", "adjustFinalScore"}:
        await ctx.db.one(
            "SELECT person_id FROM attendance.summary_scope WHERE person_id=:p", p=result.person_id
        )
    if result.export_id and row["operation"] == "createExport":
        from .exports import status as document_export

        require(await document_export(ctx, result.export_id), 404, "unavailable")
    if result.cash_entry_id or (result.export_id and row["operation"] == "exportCashbook"):
        await ctx.db.one(
            "SELECT 1 FROM finance.cashbooks WHERE account_id=:a", a=ctx.user["account_id"]
        )
    if result.export_id and row["operation"] == "exportCashbook":
        await ctx.db.one(
            "SELECT id FROM finance.cash_exports WHERE id=:id AND session_id=:sid",
            id=result.export_id,
            sid=ctx.user["session_id"],
        )
    if result.document_id or result.group_id:
        await load_policy(ctx)
    if result.group_id:
        await ctx.db.one("SELECT id FROM studio.document_groups WHERE id=:g", g=result.group_id)
    if result.document_id:
        await ctx.db.one("SELECT id FROM studio.documents WHERE id=:d", d=result.document_id)
        if result.playback_id:
            # Playback authorizes its full dependency set again on receipt lookup.
            from .playback import get_plan

            await get_plan(ctx, result.playback_id)
        if result.feedback_id:
            await ctx.db.one("SELECT 1 FROM studio.feedback WHERE id=:f", f=result.feedback_id)
        if result.task_id and row["operation"] == "commitSourceWork":
            await ctx.db.one(
                "SELECT id FROM work.tasks WHERE id=:t AND recycled_at IS NULL", t=result.task_id
            )
    elif result.space_id and row["operation"] in {"confirmAccess", "orderPeople"}:
        card = await resolve(ctx, await load_policy(ctx), space=result.space_id)
        require(
            card.can_list_projects if row["operation"] == "confirmAccess" else card.can_order,
            404,
            "unavailable",
        )
    elif row["operation"] == "confirmAccess" and result.project_id:
        require(ctx.user["manage"], 404, "unavailable")
    elif row["operation"] in {"confirmAccess", "issueTemporaryPassword"}:
        require(ctx.admin, 404, "unavailable")
    if result.upload_id:
        from .uploads import owned

        await owned(ctx, result.upload_id)
    if result.project_id:
        if row["operation"] == "confirmProject":
            from .branches import receipt_check

            await receipt_check(ctx, await load_policy(ctx), result.project_id)
        else:
            (await load_policy(ctx)).project(ctx, result.project_id)
        if result.gallery_id:
            await ctx.db.one(
                "SELECT 1 FROM media.gallery_items WHERE id=:i AND project_id=:p",
                i=result.gallery_id,
                p=result.project_id,
            )
        await visible_receipt(ctx, row["operation"], result)
    if result.conversation_id:
        await load_policy(ctx)
        await ctx.db.one(
            "SELECT id FROM chat.conversations WHERE id=:id", id=result.conversation_id
        )
    if result.discussion_id:
        await load_policy(ctx)
        await ctx.db.one("SELECT id FROM chat.discussions WHERE id=:id", id=result.discussion_id)
    return ctx.result(result)


class StaffStatus(Model):
    contract: str | None
    mode: str | None
    state: str
    last_day: date | None
    days: int
    minutes: int


class Member(Model):
    department: str = ""
    direct_report: bool = False
    staff: StaffStatus | None = None
    id: UUID
    display_name: str
    title: str
    ongoing: int | None = None
    can_view_attendance: bool = False


class Division(Model):
    id: UUID
    name: str


class DirectoryProfile(Member):
    introduction: str
    visible_ongoing: int


@router.get("/members/{person}", operation_id="getMember")
async def directory_member(ctx: Ctx, person: Id) -> Result[DirectoryProfile]:
    policy = await load_policy(ctx)
    require(person in policy.people, 404, "unavailable")
    details = policy.people[person]
    row = await ctx.db.one(
        """SELECT p.introduction,coalesce(w.total,0) AS total,
        EXISTS(SELECT FROM attendance.summary_scope s WHERE s.person_id=p.id) AS allowed,
        (SELECT count(DISTINCT t.id) FROM work.tasks t JOIN work.task_assignees a ON a.workspace_id=t.workspace_id
          AND a.task_id=t.id WHERE a.person_id=p.id AND a.ended_at IS NULL AND t.completed_at IS NULL
          AND t.project_id IS NOT NULL AND t.recycled_at IS NULL) AS visible
        FROM org.people p LEFT JOIN work.workload() w ON w.person_id=p.id WHERE p.id=:p""",
        p=person,
    )
    return ctx.result(
        DirectoryProfile(
            id=person,
            display_name=details["display_name"],
            title=details["title"],
            can_view_attendance=row["allowed"],
            ongoing=row["total"],
            visible_ongoing=row["visible"],
            introduction=row["introduction"],
        )
    )


class Choices(Search):
    include_staff: Literal["summary"] | None = None
    purpose: Literal["project_create"] | None = None
    parent_id: Id | None = None


def members(policy: Policy) -> list[Member]:
    return [
        Member(id=p, display_name=m["display_name"], title=m["title"])
        for p, m in policy.people.items()
    ]


@router.get("/members", operation_id="listMembers")
async def people(ctx: Ctx, query: Annotated[Choices, Query()]) -> Result[list[Member]]:
    policy = await load_policy(ctx)
    if query.purpose:
        policy.destination(ctx, query.parent_id, people=True)
    else:
        require(query.parent_id is None, 422, "invalid_scope")
    departments = {
        r["id"]: r["name"]
        for r in await ctx.db.all(
            "SELECT id,name FROM org.teams WHERE kind='department' AND archived_at IS NULL"
        )
    }
    staff = {}
    if query.include_staff and not query.purpose:
        for r in await ctx.db.all("SELECT * FROM attendance.staff_status(NULL)"):
            staff[r["person_id"]] = StaffStatus(**{k: r[k] for k in StaffStatus.model_fields})
    totals = (
        {}
        if query.purpose
        else {r["person_id"]: r["total"] for r in await ctx.db.all("SELECT * FROM work.workload()")}
    )
    permitted = (
        set()
        if query.purpose
        else {
            row["person_id"]
            for row in await ctx.db.all("SELECT person_id FROM attendance.summary_scope")
        }
    )
    return page(
        ctx,
        query,
        [
            m.model_copy(
                update={
                    "ongoing": None if query.purpose else totals.get(m.id, 0),
                    "department": departments.get(policy.people[m.id]["department_id"], "")
                    if not query.purpose
                    else "",
                    "direct_report": bool(
                        not query.purpose and m.id in policy.reports.get(ctx.person, set())
                    ),
                    "staff": staff.get(m.id),
                    "can_view_attendance": m.id in permitted,
                }
            )
            for m in members(policy)
            if query.search.casefold() in m.display_name.casefold()
            and not (
                query.parent_id
                and not ctx.admin
                and policy.nearest(query.parent_id, m.id, child=True) is False
            )
        ],
    )


@router.get("/divisions", operation_id="listDivisions")
async def divisions(ctx: Ctx, query: Annotated[Choices, Query()]) -> Result[list[Division]]:
    policy = await load_policy(ctx)
    if query.purpose:
        policy.destination(ctx, query.parent_id, departments=True)
    else:
        require(query.parent_id is None, 422, "invalid_scope")
    rows = await ctx.db.all(
        "SELECT id,name,kind FROM org.teams WHERE archived_at IS NULL ORDER BY name,id"
    )
    return page(
        ctx,
        query,
        [
            Division(id=r["id"], name=r["name"])
            for r in rows
            if (ctx.admin or r["id"] in policy.teams.get(ctx.person, set()))
            and (not query.purpose or r["kind"] == "department")
            and query.search.casefold() in r["name"].casefold()
        ],
    )


@router.get("/projects/{project}/people", operation_id="getProjectPeople")
async def participants(ctx: Ctx, project: Id, query: Paging) -> Result[list[Member]]:
    policy = await load_policy(ctx)
    node = policy.project(ctx, project)
    rank = await order_index(ctx, node["space_id"])
    visible = [m for m in members(policy) if policy.visible(project, m.id)]
    visible.sort(key=lambda m: rank.get(m.id, 2**31))
    return page(ctx, query, visible)
