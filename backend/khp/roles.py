"""Role reviews and project visibility explanations for administrators."""

import json
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import StringConstraints, model_validator

from .core import Context, Ctx, Id, Model, Result, require
from .policy import Policy, load_policy
from .reviews import Proposal
from .security import invalidate, normalize
from .tool_access import Access, matrix

router = APIRouter(tags=["access"])
CAPABILITIES = {
    "all_projects": "All projects",
    "manage": "Manage production",
    "share": "Share subprojects",
    "approve": "Final approval",
    "supervise": "Review staff requests",
    "attendance": "Studio attendance",
}


class Save(Proposal):
    kind: Literal["role.save"]
    role_id: Id | None = None
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
    all_projects: bool
    manage: bool
    share: bool
    approve: bool
    supervise: bool
    attendance: bool

    @model_validator(mode="after")
    def dependency(self) -> "Save":
        if self.approve and not self.manage:
            raise ValueError("Final approval requires management")
        return self


class Retire(Proposal):
    kind: Literal["role.retire"]
    role_id: Id


async def get_role(ctx: Context, role: UUID) -> dict[str, Any]:
    return dict(
        await ctx.db.one("SELECT * FROM org.roles WHERE id=:id AND retired_at IS NULL", id=role)
    )


async def check_routing(ctx: Context, person: UUID) -> None:
    require(
        not await ctx.db.optional(
            "SELECT 1 FROM org.routing_settings WHERE operations=:p OR substitute=:p", p=person
        ),
        409,
        "transfer_routing_first",
    )


async def describe(ctx: Context, policy: Policy, body: Save | Retire) -> tuple[str, list[str]]:
    old = await get_role(ctx, body.role_id) if body.role_id else None
    require(not old or old["key"] != "admin")
    members = await ctx.db.all(
        "SELECT person_id FROM org.memberships WHERE role_id=:role ORDER BY person_id",
        role=body.role_id,
    )
    if isinstance(body, Retire):
        assert old
        require(not members, 409, "reassign_members_first")
        return "Retire " + old["label"], [
            "Remove this role from new assignments. Preserve prior decisions."
        ]
    roles = await ctx.db.all("SELECT id,label FROM org.roles WHERE retired_at IS NULL")
    require(
        not any(
            r["id"] != body.role_id and normalize(r["label"]) == normalize(body.label)
            for r in roles
        ),
        409,
        "role_name_taken",
    )
    effects = []
    for capability, label in CAPABILITIES.items():
        before = bool(old and old[capability])
        after = getattr(body, capability)
        if before != after or not old:
            effects.append(label + " · " + ("Enabled" if after else "Disabled"))
    require(effects or old and old["label"] != body.label, 422, "unchanged")
    if old and old["label"] != body.label:
        effects.append(old["label"] + " → " + body.label)
    for row in members:
        p = row["person_id"]
        require(p != ctx.person)
        if p in policy.people:
            if not body.supervise:
                await check_routing(ctx, p)
            require(body.supervise or not policy.reports.get(p), 409, "transfer_reports_first")
            person = policy.people[p]
            person["all_projects"] = body.all_projects
            effects.append(person["display_name"] + " · Sign out existing sessions")
    return ("Edit " if old else "Create ") + body.label, effects


async def apply_role(ctx: Context, body: Save | Retire) -> None:
    old = await get_role(ctx, body.role_id) if body.role_id else None
    identity = body.role_id or uuid4()
    if isinstance(body, Retire):
        await ctx.db.run("UPDATE org.roles SET retired_at=now() WHERE id=:id", id=identity)
    elif not old:
        await ctx.db.run(
            """INSERT INTO org.roles(workspace_id,id,key,label,all_projects,manage,share,approve,supervise,attendance)
            VALUES(org.scope(),:id,:key,:label,:all_projects,:manage,:share,:approve,:supervise,:attendance)""",
            id=identity,
            key="custom-" + identity.hex,
            **body.model_dump(),
        )
    else:
        await ctx.db.run(
            """UPDATE org.roles SET label=:label,all_projects=:all_projects,manage=:manage,
            share=:share,approve=:approve,supervise=:supervise,attendance=:attendance WHERE id=:role_id""",
            **body.model_dump(),
        )
        accounts = await ctx.db.all(
            """SELECT a.id FROM auth.accounts a JOIN org.memberships m ON m.person_id=a.person_id
           WHERE m.role_id=:role ORDER BY a.id""",
            role=identity,
        )
        for account in accounts:
            await invalidate(ctx.db, account["id"])
    await ctx.db.run(
        """INSERT INTO org.role_history(workspace_id,role_id,actor,request_id,prior,accepted)
        VALUES(org.scope(),:id,org.actor(),:rid,CAST(:prior AS jsonb),CAST(:accepted AS jsonb))""",
        id=identity,
        rid=ctx.request_id,
        prior=json.dumps(old, default=str) if old else None,
        accepted=body.model_dump_json(),
    )


class Subject(Model):
    person_id: Id | None = None


class Reason(Model):
    tabs: list[Access]
    policy_version: str
    person_id: UUID
    display_name: str
    visible: bool
    upload: bool
    locked: bool
    reasons: list[str]
    cost_grant: str | None
    manages_costs: bool


def reasons(policy: Policy, node: UUID, p: UUID) -> list[str]:
    member = policy.people[p]
    if member["key"] == "admin":
        return ["Protected Admin"]
    direct = policy.nearest(node, p)
    if direct is False:
        return ["Personal exclusion"]
    evidence = []
    if direct:
        evidence.append("Personal grant")
    if member["all_projects"]:
        evidence.append("All projects")
    if any(policy.nearest(node, team) for team in policy.teams.get(p, set())):
        evidence.append("Team grant")
    reports = sum(policy.ordinary(node, other) for other in policy.reports.get(p, set()))
    if reports:
        evidence.append(f"Direct reports with ordinary access · {reports}")
    return evidence or ["No applicable grant"]


@router.get("/projects/{project}/access", operation_id="getProjectAccess")
async def access(ctx: Ctx, project: Id, query: Annotated[Subject, Query()]) -> Result[list[Reason]]:
    require(ctx.admin)
    policy = await load_policy(ctx)
    policy.project(ctx, project)
    require(not query.person_id or query.person_id in policy.people, 404, "unavailable")
    grants = await ctx.db.all(
        "SELECT person_id FROM space.upload_grants WHERE project_id=:project AND allowed",
        project=project,
    )
    enabled = {g["person_id"] for g in grants}
    cost_grants = {
        g["person_id"]: g["access"] + " " + str(g["valid"])
        for g in await ctx.db.all(
            "SELECT person_id,access,valid FROM finance.cost_grants WHERE project_id=:project AND revoked_at IS NULL",
            project=project,
        )
    }
    rights = await matrix(ctx, policy, project)
    result = []
    for p, member in policy.people.items():
        if query.person_id and query.person_id != p:
            continue
        visible = policy.visible(project, p)
        result.append(
            Reason(
                tabs=rights.resolve(p) if visible else [],
                policy_version=str(ctx.workspace["policy"]),
                person_id=p,
                display_name=member["display_name"],
                visible=visible,
                upload=visible and p in enabled,
                locked=member["key"] == "admin",
                cost_grant=cost_grants.get(p),
                manages_costs=visible and member["key"] in {"admin", "executive"},
                reasons=reasons(policy, project, p),
            )
        )
    return ctx.result(result)
