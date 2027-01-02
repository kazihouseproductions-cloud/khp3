"""Reviewed same-day changes to a current member. Department and division grants are separate."""

import json
from typing import Any, Literal

from pydantic import Field
from sqlalchemy import RowMapping

from .core import Context, Day, Id, business_date, require
from .policy import Policy
from .reviews import Proposal


class StaffEdit(Proposal):
    kind: Literal["account.edit"]
    person_id: Id
    title: str = Field(max_length=120, pattern=r"^[^\x00\r\n]*$")
    department_id: Id | None
    supervisor_id: Id | None
    work_mode: Literal["Studio", "Remote", "WFH"]
    effective_date: Day


async def routes(ctx: Context, edit: StaffEdit, *, apply: bool = False) -> RowMapping:
    result = await ctx.db.one(
        "SELECT * FROM staff.report_transfer(:p,:lead,:day,:apply)",
        p=edit.person_id,
        lead=edit.supervisor_id,
        day=edit.effective_date,
        apply=apply,
    )
    require(not result["blocked"], 409, "independent_reviewer_required")
    return result


async def describe_edit(
    ctx: Context, policy: Policy, edit: StaffEdit, old: dict[str, Any], effects: list[str]
) -> str | None:
    person = edit.person_id
    require(person in policy.people, 409, "inactive_member")
    require(edit.effective_date == business_date(), 409, "work_date_changed")
    require(edit.title.strip() == edit.title, 422, "invalid_title")
    require(old["work_mode"] is not None, 409, "not_yet_effective")
    prior = old["supervisor_id"]
    token = None
    if edit.title != old["title"]:
        effects.append("Job title · " + (old["title"] or "None") + " → " + (edit.title or "None"))
    if edit.department_id != old["department_id"]:
        label = "None"
        if edit.department_id:
            require(edit.department_id in policy.teams[person], 409, "join_department_first")
            label = (
                await ctx.db.one(
                    "SELECT name FROM org.teams WHERE id=:d AND kind='department' AND archived_at IS NULL",
                    d=edit.department_id,
                )
            )["name"]
        policy.people[person]["department_id"] = edit.department_id
        effects.extend(
            ["Primary department · " + label, "Existing team memberships stay in place."]
        )
    if edit.work_mode != old["work_mode"]:
        require(
            not await ctx.db.optional(
                "SELECT 1 FROM attendance.shifts WHERE person_id=:p AND NOT voided AND ended_at IS NULL",
                p=person,
            ),
            409,
            "active_shift",
        )
        effects.append(f"Work mode · {old['work_mode']} → {edit.work_mode}")
    if edit.supervisor_id != prior:
        lead = edit.supervisor_id
        if lead:
            require(
                lead in policy.people and policy.people[lead]["supervise"],
                422,
                "ineligible_supervisor",
            )
            pending = [person]
            seen = set()
            while pending:
                node = pending.pop()
                require(node != lead, 409, "reporting_cycle")
                if node not in seen:
                    pending.extend(policy.reports.get(node, set()))
                    seen.add(node)
        if prior:
            policy.reports[prior].discard(person)
        if lead:
            policy.reports.setdefault(lead, set()).add(person)
        transfer = await routes(ctx, edit)
        token = transfer["token"]
        effects.extend(
            [
                "Reports to " + (policy.people[lead]["display_name"] if lead else "no supervisor"),
                f"Open requests to transfer · {transfer['moved']}",
                "The previous reviewer loses those requests. Closed cases keep their history.",
            ]
        )
    require(len(effects) > 1, 409, "unchanged")
    effects.append("Effective in Dhaka · " + str(edit.effective_date))
    return token


async def apply_edit(ctx: Context, edit: StaffEdit, old: dict[str, Any]) -> None:
    db = ctx.db
    p, day = edit.person_id, edit.effective_date
    if edit.supervisor_id != old["supervisor_id"]:
        await routes(ctx, edit, apply=True)
    if edit.work_mode != old["work_mode"]:
        await db.run(
            """UPDATE org.work_modes SET effective=daterange(lower(effective),:day,'[)')
            WHERE person_id=:p AND effective @> :day AND lower(effective)<:day""",
            day=day,
            p=p,
        )
        same = await db.optional(
            """UPDATE org.work_modes SET mode=:mode
            WHERE person_id=:p AND lower(effective)=:day RETURNING mode""",
            day=day,
            p=p,
            mode=edit.work_mode,
        )
        if not same:
            await db.run(
                "INSERT INTO org.work_modes VALUES(org.scope(),:p,:mode,daterange(:day,NULL,'[)'))",
                day=day,
                p=p,
                mode=edit.work_mode,
            )
    await db.run(
        "UPDATE org.memberships SET title=:label,department_id=:dept WHERE person_id=:p",
        label=edit.title,
        dept=edit.department_id,
        p=p,
    )
    prior = {
        field: old[field] for field in ("title", "department_id", "supervisor_id", "work_mode")
    }
    await db.run(
        """INSERT INTO org.staff_changes(workspace_id,person_id,actor,request_id,effective_date,prior,replacement)
        VALUES(org.scope(),:p,org.actor(),:rid,:day,CAST(:prior AS jsonb),CAST(:edit AS jsonb))""",
        p=p,
        rid=ctx.request_id,
        day=day,
        prior=json.dumps(prior, default=str),
        edit=edit.model_dump_json(),
    )
