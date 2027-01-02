"""Organization projections and reviewed changes. Only this module can issue web resets."""

import json
from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import Field, TypeAdapter, model_validator

from . import crews, entries, tool_access
from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Password,
    Receipt,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .cost_policy import CostGrant, apply_cost_grant, cost_impact
from .locations import Listing, apply_listing, listing_impact, resolve
from .policy import Policy, Rule, add_rule, load_policy
from .reviews import Confirmation, Impact, Proposal, Review, Search, consume, locked, page, review
from .roles import Retire, Save, apply_role, check_routing, describe, get_role
from .security import available, invalidate, reauth, register, temporary
from .staff_changes import StaffEdit, apply_edit, describe_edit
from .studio import DocumentShare, apply_share, share_impact
from .team_edit import TeamArchive, TeamEdit, apply_team, describe_team, save_position

router = APIRouter(tags=["access"])
Mode = Literal["Studio", "WFH", "Remote"]


class Role(Model):
    policy_version: Version
    id: UUID
    key: str
    label: str
    all_projects: bool
    manage: bool
    approve: bool
    supervise: bool
    share: bool
    attendance: bool
    members: int


class Organization(Model):
    label: str
    version: str
    business_date: date
    work_modes: list[Mode]
    departments: list[tuple[UUID, str]]
    supervisors: list[tuple[UUID, str]]
    operations: UUID | None
    substitute: UUID | None


class Account(Model):
    id: UUID
    title: str
    username: str
    display_name: str
    active: bool
    role_id: UUID
    role: str
    temporary: bool
    version: str
    recovery: Literal["admin", "operator", "unavailable"]
    department_id: UUID | None
    supervisor_id: UUID | None
    work_mode: str | None


class AccountCreate(Proposal):
    kind: Literal["account.create"]
    username: str = Field(min_length=1, max_length=120)
    display_name: Name
    email: str | None = Field(default=None, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    role_id: Id
    work_mode: Mode
    effective_date: Day
    department_id: Id | None
    supervisor_id: Id | None


class Assign(Proposal):
    kind: Literal["role.assign"]
    person_id: Id
    role_id: Id


class Status(Proposal):
    kind: Literal["account.status"]
    person_id: Id
    active: bool
    reason: Name


class TeamMember(Model):
    team_id: Id
    person_id: Id
    position: Literal["none", "member", "lead"]


class Team(Proposal):
    kind: Literal["team.save"]
    name: Name | None = None
    team_kind: Literal["department", "group"] | None = None
    membership: TeamMember | None = None

    @model_validator(mode="after")
    def variant(self) -> "Team":
        if self.membership:
            if self.name is not None or self.team_kind is not None:
                raise ValueError("Specify a single team change")
        elif self.name is None or self.team_kind is None:
            raise ValueError("Supply a name and kind")
        return self


class ProjectRule(Model):
    project_id: Id
    person_id: Id | None = None
    team_id: Id | None = None
    effect: Literal["allow", "exclude", "inherit"]
    scope: Literal["node", "branch"]

    @model_validator(mode="after")
    def one_subject(self) -> "ProjectRule":
        if bool(self.person_id) == bool(self.team_id):
            raise ValueError("Exactly one subject required")
        return self


class Grant(ProjectRule, Proposal):
    kind: Literal["project.rules"]


class RuleBatch(Proposal):
    kind: Literal["project.rule_set"]
    rules: list[ProjectRule] = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def distinct(self) -> "RuleBatch":
        if len({(row.project_id, row.person_id, row.team_id) for row in self.rules}) != len(
            self.rules
        ):
            raise ValueError("Specify each project and subject once")
        return self


class Reset(Model):
    base_version: Version
    identity_verified: bool
    reason: str = Field(min_length=1, max_length=500)
    current_password: Password


class Issued(Model):
    person_id: UUID
    username: str
    temporary_password: str = Field(repr=False)
    expires_at: str


class UploadGrant(Proposal):
    kind: Literal["entry.grants"]
    project_id: Id
    person_id: Id
    upload: bool


class Routing(Proposal):
    kind: Literal["routing.edit"]
    operations: Id
    substitute: Id | None


Change = Annotated[
    AccountCreate
    | StaffEdit
    | Assign
    | Status
    | Team
    | TeamEdit
    | TeamArchive
    | Listing
    | CostGrant
    | Grant
    | RuleBatch
    | UploadGrant
    | entries.DirectoryRule
    | Save
    | Retire
    | DocumentShare
    | tool_access.Change
    | crews.Change
    | Routing,
    Field(discriminator="kind"),
]


@router.get("/admin/roles", operation_id="listRoles")
async def roles(ctx: Ctx) -> Result[list[Role]]:
    require(ctx.admin)
    rows = await ctx.db.all("""SELECT r.id,r.key,r.label,r.all_projects,r.manage,r.approve,r.supervise,r.share,r.attendance,
        count(m.person_id) AS members FROM org.roles r LEFT JOIN org.memberships m
        ON m.workspace_id=r.workspace_id AND m.role_id=r.id WHERE r.retired_at IS NULL GROUP BY r.workspace_id,r.id ORDER BY r.label,r.id""")
    return ctx.result([Role(**dict(r), policy_version=str(ctx.workspace["policy"])) for r in rows])


@router.get("/admin/organization", operation_id="getOrganization")
async def organization(ctx: Ctx) -> Result[Organization]:
    require(ctx.admin)
    policy = await load_policy(ctx)
    routing = await ctx.db.optional("SELECT operations,substitute FROM org.routing_settings")
    teams = await ctx.db.all(
        "SELECT id,name FROM org.teams WHERE kind='department' AND archived_at IS NULL ORDER BY name,id"
    )
    return ctx.result(
        Organization(
            label=ctx.workspace["label"],
            version=str(ctx.workspace["policy"]),
            business_date=business_date(),
            work_modes=["Studio", "WFH", "Remote"],
            operations=routing["operations"] if routing else None,
            substitute=routing["substitute"] if routing else None,
            departments=[(r["id"], r["name"]) for r in teams],
            supervisors=[
                (p, m["display_name"]) for p, m in policy.people.items() if m["supervise"]
            ],
        )
    )


ACCOUNTS = """SELECT p.id,a.id account_id,a.version,a.suspended,a.protected,u.username,p.display_name,r.label AS role,
     r.key,m.role_id,c.temporary,m.title,m.department_id,l.supervisor_id,w.mode AS work_mode
     FROM org.memberships m JOIN org.people p ON p.id=m.person_id JOIN auth.accounts a ON a.person_id=p.id
     JOIN org.roles r ON m.role_id=r.id AND m.workspace_id=r.workspace_id
     JOIN auth.usernames u ON u.account_id=a.id AND u.retired_at IS NULL JOIN auth.credentials c ON c.account_id=a.id
     LEFT JOIN org.reporting_lines l ON l.workspace_id=m.workspace_id AND l.person_id=p.id AND l.effective @> :day
     LEFT JOIN org.work_modes w ON w.workspace_id=m.workspace_id AND w.person_id=p.id AND w.effective @> :day"""


async def lookup(ctx: Context, person: UUID) -> dict[str, Any]:
    require(ctx.admin)
    return dict(await ctx.db.one(ACCOUNTS + " WHERE p.id=:p", p=person, day=business_date()))


def project_account(r: dict[str, Any]) -> Account:
    return Account(
        title=r["title"],
        id=r["id"],
        version=str(r["version"]),
        username=r["username"],
        display_name=r["display_name"],
        role=r["role"],
        role_id=r["role_id"],
        active=not r["suspended"],
        temporary=r["temporary"],
        work_mode=r["work_mode"],
        supervisor_id=r["supervisor_id"],
        department_id=r["department_id"],
        recovery="unavailable"
        if r["suspended"]
        else "operator"
        if r["protected"] or r["key"] == "admin"
        else "admin",
    )


@router.get("/admin/accounts", operation_id="listAccounts")
async def accounts(ctx: Ctx, query: Annotated[Search, Query()]) -> Result[list[Account]]:
    require(ctx.admin)
    rows = await ctx.db.all(ACCOUNTS + " ORDER BY p.display_name,p.id", day=business_date())
    return page(
        ctx,
        query,
        [
            project_account(dict(r))
            for r in rows
            if query.search.casefold() in (r["display_name"] + " " + r["username"]).casefold()
        ],
    )


@router.get("/admin/accounts/{person}", operation_id="getAccount")
async def account(ctx: Ctx, person: Id) -> Result[Account]:
    return ctx.result(project_account(await lookup(ctx, person)))


def audience(policy: Policy) -> set[tuple[UUID, UUID]]:
    return {(p, n) for p in policy.people for n in policy.projects if policy.visible(n, p)}


async def impact(ctx: Context, body: Change) -> Impact:
    if isinstance(body, entries.DirectoryRule):
        check_version(ctx.workspace["policy"], body.base_version)
        return await entries.grant_impact(ctx, body)
    if isinstance(body, crews.Change):
        return await crews.impact(ctx, body)
    if isinstance(body, tool_access.Change):
        return await tool_access.impact(ctx, body)
    if isinstance(body, Listing):
        check_version(ctx.workspace["policy"], body.base_version)
        return await listing_impact(ctx, body)
    if isinstance(body, DocumentShare):
        check_version(ctx.workspace["policy"], body.base_version)
        return await share_impact(ctx, body)
    require(ctx.admin)
    check_version(ctx.workspace["policy"], body.base_version)
    policy = await load_policy(ctx)
    if isinstance(body, CostGrant):
        return await cost_impact(ctx, policy, body)
    if isinstance(body, Routing):
        require(body.operations != body.substitute, 422, "independent_reviewer_required")
        for reviewer in (body.operations, body.substitute):
            require(
                not reviewer
                or (reviewer in policy.people and policy.people[reviewer]["supervise"]),
                422,
                "ineligible_reviewer",
            )
        route = await ctx.db.one(
            "SELECT * FROM staff.plan_routes(:o,:s,false)", o=body.operations, s=body.substitute
        )
        require(not route["blocked"], 409, "independent_reviewer_required")
        return Impact(
            title="Change private report routing",
            effects=[
                "Operations · " + policy.people[body.operations]["display_name"],
                "Independent reviewer · "
                + (
                    policy.people[body.substitute]["display_name"]
                    if body.substitute
                    else "Unassigned"
                ),
                f"Open requests to transfer · {route['moved']}",
                "Hold any new request without an independent reviewer.",
            ],
            change_token=route["token"],
        )
    if isinstance(body, AccountCreate):
        await available(ctx.db, body.username)
        role = await get_role(ctx, body.role_id)
        effects = [
            body.display_name + " · " + role["label"],
            f"{body.work_mode} from {body.effective_date}",
            "All active projects" if role["all_projects"] else "Only eligible project grants",
            "Issue one temporary password. Replacement required.",
        ]
        if body.department_id:
            dept = await ctx.db.one(
                "SELECT name FROM org.teams WHERE kind='department' AND archived_at IS NULL AND id=:d",
                d=body.department_id,
            )
            effects.append("Department · " + dept["name"])
        if body.supervisor_id:
            sup = policy.people.get(body.supervisor_id)
            if not sup or not sup["supervise"]:
                require(False, 422, "ineligible_supervisor")
            effects.append("Reports to " + policy.people[body.supervisor_id]["display_name"])
        return Impact(title="Create " + body.username, effects=effects)
    if isinstance(body, Team) and not body.membership:
        assert body.name and body.team_kind
        require(
            not await ctx.db.optional("SELECT id FROM org.teams WHERE name=:n", n=body.name),
            409,
            "team_name_taken",
        )
        return Impact(
            title="Create " + body.name,
            effects=[body.team_kind.title(), "Create an empty division space."],
        )
    if isinstance(body, UploadGrant):
        node = policy.project(ctx, body.project_id)
        require(not body.upload or body.person_id != ctx.person)
        require(
            body.upload is False or policy.visible(body.project_id, body.person_id),
            422,
            "ineligible_member",
        )
        recipient = await lookup(ctx, body.person_id)
        return Impact(
            title="Project files · " + node["name"],
            effects=[
                ("Allow uploads by " if body.upload else "Remove uploads by ")
                + recipient["display_name"],
                "No change to creative editing rights.",
            ],
        )
    before = audience(policy)
    change_token = None
    names = {p: r["display_name"] for p, r in policy.people.items()}
    if isinstance(body, TeamEdit | TeamArchive):
        title, effects = await describe_team(ctx, policy, body)
    elif isinstance(body, Team):
        edit = body.membership
        assert edit
        team = await ctx.db.one(
            "SELECT name FROM org.teams WHERE id=:t AND archived_at IS NULL", t=edit.team_id
        )
        require(edit.person_id in policy.people, 422, "ineligible_member")
        previous = await current_position(ctx, edit)
        require(previous != edit.position, 409, "membership_changed")
        groups = policy.teams.setdefault(edit.person_id, set())
        if edit.position == "none":
            require(
                policy.people[edit.person_id]["department_id"] != edit.team_id,
                409,
                "home_department",
            )
            groups.discard(edit.team_id)
        else:
            groups.add(edit.team_id)
        title = "Change membership in " + team["name"]
        effects = [f"{names[edit.person_id]} · {previous} → {edit.position}"]
        if previous == "none":
            effects.append("Gain the division workspace and conversation history.")
        if edit.position == "none":
            effects.append("Lose the division workspace and conversation as a member.")
            effects.append("Clear current planning rows for this division. Retain shift history.")
        if "lead" in {previous, edit.position}:
            effects.append(
                ("Gain" if edit.position == "lead" else "Lose")
                + " division leadership and member summary rights through this division."
            )
    elif isinstance(body, Save | Retire):
        title, effects = await describe(ctx, policy, body)
    elif isinstance(body, Grant | RuleBatch):
        rules: list[ProjectRule] = body.rules if isinstance(body, RuleBatch) else [body]
        title = (
            "Review project access"
            if isinstance(body, RuleBatch)
            else "Access to " + policy.project(ctx, body.project_id)["name"]
        )
        effects = []
        team_ids = [rule.team_id for rule in rules if rule.team_id]
        teams = (
            {
                t["id"]: t["name"]
                for t in await ctx.db.all(
                    "SELECT id,name FROM org.teams WHERE id=ANY(CAST(:ids AS uuid[])) AND archived_at IS NULL",
                    ids=team_ids,
                )
            }
            if team_ids
            else {}
        )
        for rule in rules:
            node = policy.project(ctx, rule.project_id)
            if rule.person_id:
                member = policy.people.get(rule.person_id)
                require(member and member["key"] != "admin", 403)
                label = policy.people[rule.person_id]["display_name"]
                subject = rule.person_id
            else:
                assert rule.team_id
                require(rule.team_id in teams, 404, "unavailable")
                label = teams[rule.team_id]
                subject = rule.team_id
            key = (node["id"], subject)
            if rule.effect == "inherit":
                policy.rules.pop(key, None)
            else:
                policy.rules[key] = Rule(rule.effect == "allow", rule.scope == "branch")
            prefix = policy.path(node["id"]) + " · " if isinstance(body, RuleBatch) else ""
            effects.append(f"{prefix}{label} · {rule.effect} · {rule.scope}")
        # Check lost work against the final audience. A reviewed team rule
        # may safely replace a direct grant within the same transaction.
    else:
        target = await lookup(ctx, body.person_id)
        require(body.person_id != ctx.person)
        title = "Change " + target["username"]
        effects = ["Revoke existing sessions and pending confirmations."]
        if isinstance(body, StaffEdit):
            change_token = await describe_edit(ctx, policy, body, target, effects)
        elif isinstance(body, Assign):
            role = await get_role(ctx, body.role_id)
            require(
                not target["suspended"] and target["role_id"] != body.role_id, 409, "role_changed"
            )
            if not role["supervise"]:
                await check_routing(ctx, body.person_id)
                require(not policy.reports.get(body.person_id), 409, "transfer_reports_first")
            policy.people[body.person_id].update(key=role["key"], all_projects=role["all_projects"])
            effects.extend(
                [
                    target["role"] + " → " + role["label"],
                    "Delivery approval · " + ("yes" if role["approve"] else "no"),
                    "Role-based cost review · "
                    + ("yes" if role["key"] in {"admin", "executive"} else "no"),
                ]
            )
        else:
            require(body.active == target["suspended"], 409, "status_changed")
            effects.extend(
                ["Reactivate with fresh recovery" if body.active else "Suspend", body.reason]
            )
            if not body.active:
                await check_routing(ctx, body.person_id)
                require(not policy.reports.get(body.person_id), 409, "transfer_reports_first")
                del policy.people[body.person_id]
            else:
                current_role = await get_role(ctx, target["role_id"])
                policy.people[body.person_id] = {
                    **current_role,
                    "display_name": target["display_name"],
                }
    after = audience(policy)
    for person, project_id in before - after:
        assigned = await ctx.db.optional(
            """SELECT 1 FROM work.task_assignees a JOIN work.tasks t
           ON t.id=a.task_id AND t.workspace_id=a.workspace_id WHERE t.project_id=:project
           AND a.person_id=:p AND a.ended_at IS NULL AND t.completed_at IS NULL AND t.recycled_at IS NULL LIMIT 1""",
            project=project_id,
            p=person,
        )
        require(not assigned, 409, "transfer_assignments_first")
    for verb, delta in [("Gain", after - before), ("Lose", before - after)]:
        for person, node_id in sorted(delta):
            name = (
                policy.people[person]["display_name"] if person in policy.people else names[person]
            )
            effects.append(f"{verb} · {name} · {policy.path(node_id)}")
    return Impact(title=title, effects=effects, change_token=change_token)


@router.post("/access-reviews", operation_id="previewAccess")
async def preview(ctx: Ctx, body: Change) -> Result[Review]:
    return ctx.result(await review(ctx, "access", body, await impact(ctx, body)))


async def current_position(ctx: Context, edit: TeamMember) -> str:
    row = await ctx.db.optional(
        "SELECT lead FROM org.team_members WHERE team_id=:t AND person_id=:p",
        t=edit.team_id,
        p=edit.person_id,
    )
    return "none" if not row else ("lead" if row["lead"] else "member")


async def apply(ctx: Context, body: Change) -> tuple[UUID | None, Issued | None]:
    db = ctx.db
    if isinstance(body, entries.DirectoryRule):
        await entries.apply_grant(ctx, body)
        return None, None
    if isinstance(body, crews.Change):
        await crews.apply(ctx, body)
        return None, None
    if isinstance(body, tool_access.Change):
        await tool_access.apply(ctx, body)
        return None, None
    if isinstance(body, CostGrant):
        await apply_cost_grant(ctx, body)
        return body.person_id, None
    if isinstance(body, Listing):
        await apply_listing(ctx, body)
        return None, None
    if isinstance(body, DocumentShare):
        await apply_share(ctx, body)
        return None, None
    if isinstance(body, Routing):
        result = await db.one(
            "SELECT * FROM staff.plan_routes(:o,:s,true)", o=body.operations, s=body.substitute
        )
        require(not result["blocked"], 409, "review_changed")
        return None, None
    if isinstance(body, Save | Retire):
        await apply_role(ctx, body)
        return None, None
    if isinstance(body, AccountCreate):
        person = uuid4()
        role = await get_role(ctx, body.role_id)
        account_id = await register(
            db,
            person,
            body.username,
            body.display_name,
            body.role_id,
            role["key"] == "admin",
            body.department_id,
        )
        if body.email:
            await db.run(
                "INSERT INTO auth.contacts(person_id,email) VALUES(:p,:email)",
                p=person,
                email=body.email,
            )
        await db.run(
            """INSERT INTO org.work_modes VALUES(org.scope(),:p,:mode,daterange(:start,NULL,'[)'))""",
            p=person,
            mode=body.work_mode,
            start=body.effective_date,
        )
        if body.supervisor_id:
            await db.run(
                """INSERT INTO org.reporting_lines VALUES(org.scope(),:p,:s,daterange(:start,NULL,'[)'))""",
                p=person,
                s=body.supervisor_id,
                start=body.effective_date,
            )
        value, expiry = await temporary(db, account_id, ctx.person)
        return person, Issued(
            person_id=person, username=body.username, temporary_password=value, expires_at=expiry
        )
    if isinstance(body, TeamEdit | TeamArchive):
        await apply_team(ctx, body)
        return None, None
    if isinstance(body, Team):
        if edit := body.membership:
            old = await current_position(ctx, edit)
            await save_position(ctx, edit.team_id, edit.person_id, edit.position, old)
            return edit.person_id, None
        team = await db.one(
            "INSERT INTO org.teams(workspace_id,name,kind) VALUES(org.scope(),:n,:k) RETURNING id",
            n=body.name,
            k=body.team_kind,
        )
        await db.run(
            "INSERT INTO space.spaces(workspace_id,team_id) VALUES(org.scope(),:t)", t=team["id"]
        )
        return None, None
    if isinstance(body, UploadGrant):
        await db.run(
            """INSERT INTO space.upload_grants VALUES(org.scope(),:n,:p,org.actor(),:allow)
           ON CONFLICT(workspace_id,project_id,person_id) DO UPDATE SET allowed=excluded.allowed,issuer=excluded.issuer""",
            n=body.project_id,
            p=body.person_id,
            allow=body.upload,
        )
        return body.person_id, None
    if isinstance(body, Grant | RuleBatch):
        for rule in body.rules if isinstance(body, RuleBatch) else [body]:
            await db.run(
                """UPDATE space.project_rules SET ended_at=now() WHERE project_id=:n AND ended_at IS NULL
                   AND (person_id=:p OR team_id=:t)""",
                n=rule.project_id,
                p=rule.person_id,
                t=rule.team_id,
            )
            if rule.effect != "inherit":
                await add_rule(
                    ctx,
                    rule.project_id,
                    rule.person_id,
                    rule.team_id,
                    Rule(rule.effect == "allow", rule.scope == "branch"),
                )
        return (body.person_id if isinstance(body, Grant) else None), None
    target = await lookup(ctx, body.person_id)
    await invalidate(db, target["account_id"])
    if isinstance(body, StaffEdit):
        await apply_edit(ctx, body, target)
    elif isinstance(body, Assign):
        role = await get_role(ctx, body.role_id)
        await db.run(
            "UPDATE org.memberships SET role_id=:r WHERE person_id=:p",
            r=body.role_id,
            p=body.person_id,
        )
        if role["key"] == "admin":
            await db.run(
                "UPDATE auth.accounts SET protected=true WHERE person_id=:p", p=body.person_id
            )
    else:
        await db.run(
            "UPDATE org.memberships SET active=:active WHERE person_id=:p",
            active=body.active,
            p=body.person_id,
        )
        await db.run(
            "UPDATE auth.accounts SET suspended=:s WHERE person_id=:p",
            s=not body.active,
            p=body.person_id,
        )
        # No old credential can survive suspension or reactivation.
        await db.run(
            """UPDATE auth.credentials SET temporary=true,expires_at=now(),exchanged_at=now(),verifier=''
                   WHERE account_id=:a""",
            a=target["account_id"],
        )
    return body.person_id, None


@router.post("/access-reviews/{review}/confirm", operation_id="confirmAccess")
async def confirm(ctx: Ctx, review: Id, body: Confirmation) -> Result[Issued | Receipt]:
    inputs = (review, body.base_version)
    prior = await ctx.previous("confirmAccess", inputs)
    if prior:
        if prior.project_id:
            (await load_policy(ctx)).project(ctx, prior.project_id)
            require(ctx.user["manage"])
        elif prior.space_id and prior.directory_id:
            await entries.workspace(ctx, prior.space_id, write=True)
        elif prior.space_id:
            require(
                (await resolve(ctx, await load_policy(ctx), space=prior.space_id)).can_list_projects
            )
        elif prior.document_id:
            await ctx.db.one(
                "SELECT id FROM studio.documents WHERE id=:d AND owner_id=org.actor()",
                d=prior.document_id,
            )
        else:
            require(ctx.admin)
        return ctx.result(prior, prior)
    row = await locked(ctx, "access", review, body)
    change = TypeAdapter(Change).validate_json(json.dumps(row["proposal"]))
    require(
        ctx.admin
        or isinstance(
            change,
            DocumentShare | Listing | tool_access.Change | entries.DirectoryRule | crews.Change,
        )
    )
    await reauth(ctx, body.current_password)
    await consume(ctx, row, await impact(ctx, change))
    person, issued = await apply(ctx, change)
    space = (
        (await resolve(ctx, await load_policy(ctx), team=change.division_id)).id
        if isinstance(change, Listing)
        else None
    )
    project = change.project_id if isinstance(change, tool_access.Change) else None
    if isinstance(change, crews.Change):
        target = await resolve(ctx, await load_policy(ctx), space=change.space_id)
        project = target.project_id
        if target.division_id:
            space = target.id
    receipt = await ctx.commit_record(
        "confirmAccess",
        inputs,
        subject=person or review,
        project_id=project,
        space_id=change.space_id if isinstance(change, entries.DirectoryRule) else space,
        directory_id=change.entry_id if isinstance(change, entries.DirectoryRule) else None,
        person_id=person,
        document_id=change.document_id if isinstance(change, DocumentShare) else None,
        policy=True,
        event="policy.changed",
        reason=change.kind,
    )
    return ctx.result(issued or receipt, receipt)


@router.post("/admin/accounts/{person}/temporary-password", operation_id="issueTemporaryPassword")
async def reset(ctx: Ctx, person: Id, body: Reset) -> Result[Issued | Receipt]:
    target = await lookup(ctx, person)
    require(project_account(target).recovery == "admin")
    require(body.identity_verified and body.reason.strip(), 422, "verification_required")
    inputs = (person, body.base_version, body.reason, body.identity_verified)
    prior = await ctx.previous("issueTemporaryPassword", inputs)
    if prior:
        return ctx.result(prior, prior)
    check_version(target["version"], body.base_version)
    await reauth(ctx, body.current_password, "recovery")
    await invalidate(ctx.db, target["account_id"], True)
    value, expiry = await temporary(ctx.db, target["account_id"], ctx.person)
    receipt = await ctx.commit_record(
        "issueTemporaryPassword",
        inputs,
        subject=person,
        person_id=person,
        event="session.closed",
        reason=body.reason,
    )
    return ctx.result(
        Issued(
            person_id=person,
            username=target["username"],
            temporary_password=value,
            expires_at=expiry,
        ),
        receipt,
    )


class AuditEvent(Model):
    id: UUID
    actor: UUID | None
    action: str
    outcome: str
    target: UUID | None
    created_at: datetime


class AuditFilter(Search):
    subject: Id | None = None
    action: str | None = Field(default=None, max_length=80)
    start: Day | None = None
    end: Day | None = None


@router.get("/admin/audit", operation_id="listAudit")
async def audit_log(ctx: Ctx, query: Annotated[AuditFilter, Query()]) -> Result[list[AuditEvent]]:
    require(ctx.admin)
    if query.start and query.end:
        require(query.start <= query.end, 422, "invalid_dates")
    rows = await ctx.db.all(
        """SELECT id,actor,action,outcome,target,created_at FROM ops.audit_log
        WHERE workspace_id=org.scope()
        AND action IN ('signIn','signOut','issueTemporaryPassword','replaceInitialPassword',
          'changePassword','changeUsername','closeSession','closeOtherSessions',
          'previewAccess','confirmAccess','previewProject','confirmProject')
        AND (CAST(:subject AS uuid) IS NULL OR target=:subject OR actor=:subject)
        AND (CAST(:action AS text) IS NULL OR action=:action)
        AND (CAST(:start AS date) IS NULL OR created_at >= CAST(:start AS date)::timestamp AT TIME ZONE 'Asia/Dhaka')
        AND (CAST(:end AS date) IS NULL OR created_at < (CAST(:end AS date)+1)::timestamp AT TIME ZONE 'Asia/Dhaka')
        ORDER BY created_at DESC,id""",
        subject=query.subject,
        action=query.action,
        start=query.start,
        end=query.end,
    )
    return page(
        ctx,
        query,
        [AuditEvent.model_validate(dict(r)) for r in rows if query.search in r["action"]],
    )
