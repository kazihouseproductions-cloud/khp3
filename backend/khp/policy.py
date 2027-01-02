"""Effective access is derived, never copied to supervisor grants."""

from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Protocol
from uuid import UUID

from .core import DB, Context, business_date, require


@dataclass
class Actor:
    db: DB
    person: UUID


class Principal(Protocol):
    db: DB

    @property
    def person(self) -> UUID: ...


@dataclass(frozen=True)
class Rule:
    allowed: bool
    branch: bool


@dataclass
class Policy:
    viewer: UUID
    projects: dict[UUID, dict[str, Any]]
    people: dict[UUID, dict[str, Any]]
    teams: dict[UUID, set[UUID]]
    reports: dict[UUID, set[UUID]]
    rules: dict[tuple[UUID, UUID], Rule]

    def trail(self, node: UUID) -> list[UUID]:
        path: list[UUID] = []
        current: UUID | None = node
        while current:
            require(current in self.projects and current not in path, 404, "unavailable")
            path.append(current)
            current = self.projects[current]["parent_id"]
        return path

    def path(self, node: UUID) -> str:
        return " / ".join(
            self.projects[k]["name"]
            for k in reversed(self.trail(node))
            if self.visible(k, self.viewer)
        )

    def nearest(self, node: UUID, subject: UUID, *, child: bool = False) -> bool | None:
        for depth, item in enumerate(self.trail(node)):
            rule = self.rules.get((item, subject))
            if rule and (rule.branch or (not child and depth == 0)):
                return rule.allowed
        return None

    def ordinary(self, node: UUID, person: UUID) -> bool:
        if person not in self.people or node not in self.projects:
            return False
        if self.people[person]["key"] == "admin":
            return True
        direct = self.nearest(node, person)
        if direct is not None:
            return direct
        return bool(self.people[person]["all_projects"]) or any(
            self.nearest(node, t) for t in self.teams.get(person, set())
        )

    def visible(self, node: UUID, person: UUID) -> bool:
        if self.ordinary(node, person):
            return True
        return (
            person in self.people
            and node in self.projects
            and self.nearest(node, person) is not False
            and any(self.ordinary(node, r) for r in self.reports.get(person, set()))
        )

    def project(self, ctx: Principal, node: UUID) -> dict[str, Any]:
        require(self.visible(node, ctx.person), 404, "unavailable")
        return self.projects[node]

    def destination(
        self, ctx: Context, parent: UUID | None, *, people: bool = False, departments: bool = False
    ) -> str:
        if parent is None:
            require(ctx.admin)
            return str(ctx.workspace["roots"])
        project = self.project(ctx, parent)
        require(not project["archived"], 409, "archived_destination")
        require(
            ctx.user["manage"]
            and (not people or ctx.user["share"])
            and (not departments or ctx.admin)
        )
        return str(project["version"])


async def load_policy(ctx: Principal) -> Policy:
    db = ctx.db
    projects = await db.all("""WITH RECURSIVE nodes AS (
       SELECT *,lifecycle='archived' archived FROM space.projects WHERE parent_id IS NULL AND lifecycle<>'recycled'
       UNION ALL SELECT c.*,n.archived OR c.lifecycle='archived' FROM space.projects c JOIN nodes n ON n.id=c.parent_id
       AND c.workspace_id=n.workspace_id WHERE c.lifecycle<>'recycled')
       SELECT n.*,s.id space_id FROM nodes n JOIN space.spaces s ON s.project_id=n.id AND s.workspace_id=n.workspace_id
       ORDER BY n.position,n.id""")
    people = await db.all("""SELECT m.person_id,m.title,m.department_id,p.display_name,r.key,r.supervise,r.all_projects,r.manage,r.approve
       FROM org.memberships m JOIN org.people p ON p.id=m.person_id JOIN auth.accounts a ON a.person_id=p.id
       JOIN org.roles r ON r.id=m.role_id AND r.workspace_id=m.workspace_id WHERE m.active AND NOT a.suspended
       ORDER BY p.display_name,p.id""")
    teams: dict[UUID, set[UUID]] = defaultdict(set)
    for member in await db.all("SELECT person_id,team_id FROM org.team_members"):
        teams[member["person_id"]].add(member["team_id"])
    reports: dict[UUID, set[UUID]] = defaultdict(set)
    for line in await db.all(
        "SELECT person_id,supervisor_id FROM org.reporting_lines WHERE effective @> :day",
        day=business_date(),
    ):
        reports[line["supervisor_id"]].add(line["person_id"])
    rules = await db.all(
        "SELECT project_id,coalesce(person_id,team_id) subject,allowed,branch FROM space.project_rules WHERE ended_at IS NULL"
    )
    policy = Policy(
        ctx.person,
        {r["id"]: dict(r) for r in projects},
        {r["person_id"]: dict(r) for r in people},
        teams,
        reports,
        {(r["project_id"], r["subject"]): Rule(r["allowed"], r["branch"]) for r in rules},
    )
    allowed = ",".join(str(n) for n in policy.projects if policy.visible(n, ctx.person))
    await db.run("SELECT set_config('khp.projects',:allowed,true)", allowed=allowed)
    return policy


async def add_rule(
    ctx: Context, project: UUID, person: UUID | None, team: UUID | None, rule: Rule
) -> None:
    await ctx.db.run(
        """INSERT INTO space.project_rules(workspace_id,project_id,person_id,team_id,issuer,allowed,branch)
              VALUES(org.scope(),:project,:person,:team,org.actor(),:allow,:branch)""",
        project=project,
        person=person,
        team=team,
        allow=rule.allowed,
        branch=rule.branch,
    )
