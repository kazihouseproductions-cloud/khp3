"""Project and subproject creation share one reviewed, atomic operation."""

import json
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import Field, TypeAdapter, model_validator

from . import branches, crews
from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Problem,
    Receipt,
    Result,
    check_version,
    require,
)
from .cost_policy import Level, level
from .policy import Policy, Rule, add_rule, load_policy
from .reviews import Confirmation, Impact, Proposal, Review, Search, consume, locked, page, review
from .security import normalize, reauth

router = APIRouter(tags=["projects"])
PHASES = ["To do", "In progress", "Completed"]
NEXT = {"Series": "Season", "Season": "Episode", "Episode": "Shot"}


class Phase(Model):
    id: UUID
    label: str
    finish: bool
    color: str


class Location(Model):
    id: UUID | None
    path: str
    base_version: str
    can_assign_people: bool
    can_assign_departments: bool


class Summary(Model):
    id: UUID
    name: str
    path: str
    space_id: UUID
    version: str
    structure: str
    can_create_child: bool
    can_generate_series: bool
    archived: bool
    archive_root: bool
    parent_id: UUID | None


class DirectoryPerson(Model):
    planning_lead: bool
    delivery_approver: bool
    id: UUID
    display_name: str
    title: str


class DirectRule(Model):
    person_id: UUID | None
    team_id: UUID | None
    allowed: bool
    branch: bool


class ProjectDetails(Model):
    symbol: str = Field(max_length=8)
    color: str | None = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    stage: str = Field(max_length=120)
    start_date: Day | None
    due_date: Day | None
    supervisor_id: Id | None
    cover_id: Id | None
    season: int | None = Field(ge=1, le=2147483647)
    episode: int | None = Field(ge=1, le=2147483647)

    @model_validator(mode="after")
    def dates(self) -> "ProjectDetails":
        if self.start_date and self.due_date and self.due_date < self.start_date:
            raise ValueError("Due date precedes start date")
        self.symbol = self.symbol.strip()
        self.stage = self.stage.strip()
        return self


def supervisor(policy: Policy, node: UUID) -> UUID | None:
    person = policy.projects[node]["supervisor_id"]
    return person if person in policy.people and policy.visible(node, person) else None


async def cover(ctx: Context, space: UUID, file: UUID) -> str | None:
    # The cover picker references an admitted still in this project's files.
    # Never infer eligibility from the filename or a supplied media type.
    row = await ctx.db.optional(
        """SELECT f.name FROM media.files f JOIN media.file_versions v
        ON v.workspace_id=f.workspace_id AND v.space_id=f.space_id AND v.file_id=f.id AND v.id=f.head
        WHERE f.space_id=:s AND f.id=:id AND v.still IS NOT NULL""",
        s=space,
        id=file,
    )
    return str(row["name"]) if row else None


async def project_details(ctx: Context, policy: Policy, node: UUID) -> ProjectDetails:
    row = policy.projects[node]
    fields = {key: row[key] for key in ProjectDetails.model_fields}
    fields["supervisor_id"] = supervisor(policy, node)
    if row["cover_id"] and not await cover(ctx, row["space_id"], row["cover_id"]):
        fields["cover_id"] = None
    return ProjectDetails.model_validate(fields)


class DirectoryRow(Summary):
    teams: list[crews.Crew]
    labels: list[str]
    symbol: str
    color: str | None
    supervisor_id: UUID | None
    can_upload: bool
    rules: list[DirectRule] | None = None
    participants: list[DirectoryPerson]
    phases: list[Phase]
    total: int
    completed: int
    mine: int
    unplanned: int
    last_activity: datetime | None


class Project(Summary):
    details: ProjectDetails
    cost_access: Level
    can_upload: bool
    description: str
    production: str
    labels: list[str]
    runtime: int | None
    season: int | None
    phases: list[Phase]


class Locations(Search):
    purpose: Literal["create", "directory", "access"] | None = None
    parent_id: Id | None = None
    scope: Literal["active", "archived", "all"] = "active"


class Create(Proposal):
    kind: Literal["create"]
    parent_id: Id | None
    name: Name
    description: Annotated[str, Field(max_length=3000)] = ""
    person_ids: list[Id] = Field(default_factory=list, max_length=250)
    department_ids: list[Id] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def check(self) -> "Create":
        for ids in (self.person_ids, self.department_ids):
            if len(set(ids)) != len(ids):
                raise ValueError("Duplicate grant")
        self.description = self.description.strip()
        return self


class Series(Proposal):
    kind: Literal["generate_series"]
    project_id: Id
    seasons: int = Field(ge=1, le=50)
    episodes_per_season: int = Field(ge=0, le=100)

    @model_validator(mode="after")
    def limit(self) -> "Series":
        if self.seasons * (1 + self.episodes_per_season) > 250:
            raise ValueError("At most 250 nodes")
        return self


class Metadata(Model):
    description: str = Field(max_length=3000)
    production: Literal[
        "2D animation", "Stop motion", "Film", "Video", "Game", "Maker", "R&D", "Custom"
    ]
    labels: list[Annotated[str, Field(min_length=1, max_length=65)]] = Field(max_length=60)
    runtime: int | None = Field(ge=0, le=99999)

    @model_validator(mode="after")
    def validate_labels(self) -> "Metadata":
        self.labels = [label.strip() for label in self.labels]
        if not all(self.labels) or len(set(map(normalize, self.labels))) != len(self.labels):
            raise ValueError("Departments need distinct names")
        self.description = self.description.strip()
        return self


class Edit(Proposal):
    kind: Literal["edit"]
    project_id: Id
    structure: Literal[
        "Project", "Series", "Short film", "Feature film", "Shot", "Season", "Episode"
    ]
    metadata: Metadata | None = None
    name: Name | None = None
    details: ProjectDetails | None = None


Change = Annotated[Create | Series | Edit | branches.Transition, Field(discriminator="kind")]


def summary(ctx: Context, policy: Policy, node: UUID) -> Summary:
    row = policy.project(ctx, node)
    return Summary(
        id=node,
        name=row["name"],
        path=policy.path(node),
        space_id=row["space_id"],
        version=str(row["version"]),
        structure=row["kind"],
        can_create_child=ctx.user["manage"] and not row["archived"],
        can_generate_series=ctx.user["manage"] and not row["archived"] and row["kind"] == "Series",
        archived=row["archived"],
        archive_root=row["lifecycle"] == "archived",
        parent_id=row["parent_id"]
        if row["parent_id"] and policy.visible(row["parent_id"], ctx.person)
        else None,
    )


async def directory_rows(
    ctx: Context, policy: Policy, nodes: list[UUID], *, access: bool = False
) -> list[DirectoryRow]:
    """Direct leaf counts only. The UI rolls up visible descendants, never hidden nodes."""
    if not nodes:
        return []
    uploads = {
        row["project_id"]
        for row in await ctx.db.all(
            """SELECT project_id FROM space.upload_grants
            WHERE project_id=ANY(:nodes) AND person_id=org.actor() AND allowed""",
            nodes=nodes,
        )
    }
    rules: dict[UUID, list[DirectRule]] = {}
    if access:
        require(ctx.admin)
        for row in await ctx.db.all(
            """SELECT project_id,person_id,team_id,allowed,branch FROM space.project_rules
            WHERE project_id=ANY(:nodes) AND ended_at IS NULL ORDER BY person_id,team_id""",
            nodes=nodes,
        ):
            rules.setdefault(row["project_id"], []).append(
                DirectRule(**{key: row[key] for key in DirectRule.model_fields})
            )
    columns: dict[UUID, list[Phase]] = {}
    for phase in await ctx.db.all(
        """SELECT project_id,id,label,finish,color FROM space.phases
        WHERE project_id=ANY(:nodes) ORDER BY position""",
        nodes=nodes,
    ):
        columns.setdefault(phase["project_id"], []).append(
            Phase(**{k: phase[k] for k in Phase.model_fields})
        )
    rows = await ctx.db.all(
        """SELECT t.project_id, count(*) total,
        count(*) FILTER (WHERE completed_at IS NOT NULL) completed,
        count(*) FILTER (WHERE completed_at IS NULL AND EXISTS(
            SELECT FROM work.task_assignees a WHERE a.workspace_id=t.workspace_id
            AND a.task_id=t.id AND a.ended_at IS NULL AND a.person_id=org.actor())) mine,
        count(*) FILTER (WHERE completed_at IS NULL AND (start_date IS NULL OR due_date IS NULL
            OR NOT EXISTS(SELECT FROM work.task_assignees a WHERE a.workspace_id=t.workspace_id
            AND a.task_id=t.id AND a.ended_at IS NULL AND a.primary_owner))) unplanned,
        max(t.updated_at) last_activity
        FROM work.tasks t WHERE t.project_id=ANY(:nodes) AND t.recycled_at IS NULL
        AND NOT EXISTS(SELECT FROM work.tasks c WHERE c.workspace_id=t.workspace_id
            AND c.parent_id=t.id AND c.recycled_at IS NULL) GROUP BY t.project_id""",
        nodes=nodes,
    )
    teams = await crews.read_spaces(
        ctx,
        {
            policy.projects[node]["space_id"]: {p for p in policy.people if policy.visible(node, p)}
            for node in nodes
        },
    )
    stats = {row["project_id"]: row for row in rows}
    result = []
    for node in nodes:
        counts = stats.get(node)
        result.append(
            DirectoryRow(
                **summary(ctx, policy, node).model_dump(),
                teams=teams[policy.projects[node]["space_id"]],
                labels=policy.projects[node]["labels"],
                can_upload=node in uploads,
                symbol=policy.projects[node]["symbol"],
                color=policy.projects[node]["color"],
                supervisor_id=supervisor(policy, node),
                rules=rules.get(node, []) if access else None,
                participants=[
                    DirectoryPerson(
                        id=k,
                        display_name=m["display_name"],
                        title=m["title"],
                        planning_lead=bool(m["manage"]),
                        delivery_approver=bool(m["manage"] and m["approve"]),
                    )
                    for k, m in policy.people.items()
                    if policy.visible(node, k)
                ],
                phases=columns.get(node, []),
                total=counts["total"] if counts else 0,
                completed=counts["completed"] if counts else 0,
                mine=counts["mine"] if counts else 0,
                unplanned=counts["unplanned"] if counts else 0,
                last_activity=counts["last_activity"] if counts else None,
            )
        )
    return result


@router.get("/projects", operation_id="listProjects")
async def projects(
    ctx: Ctx, query: Annotated[Locations, Query()]
) -> Result[list[Location]] | Result[list[DirectoryRow]] | Result[list[Summary]]:
    policy = await load_policy(ctx)
    if query.parent_id:
        policy.project(ctx, query.parent_id)
    nodes = [
        n
        for n, p in policy.projects.items()
        if policy.visible(n, ctx.person)
        and (query.scope == "all" or p["archived"] == (query.scope == "archived"))
        and (query.purpose != "create" or not p["archived"])
        and (not query.parent_id or p["parent_id"] == query.parent_id)
        and query.search.casefold() in p["name"].casefold()
    ]
    nodes.sort(key=lambda n: (policy.path(n).casefold(), n))
    if query.purpose in {"directory", "access"}:
        require(query.purpose != "access" or ctx.admin)
        selection = page(ctx, query, [summary(ctx, policy, n) for n in nodes])
        return ctx.result(
            await directory_rows(
                ctx, policy, [p.id for p in selection.data], access=query.purpose == "access"
            ),
            cursor=selection.meta.next_cursor,
        )
    if query.purpose == "create":
        choices = []
        if ctx.admin and not query.parent_id and not query.search:
            choices.append(
                Location(
                    id=None,
                    path="Projects root",
                    base_version=str(ctx.workspace["roots"]),
                    can_assign_people=True,
                    can_assign_departments=True,
                )
            )
        if ctx.user["manage"]:
            choices.extend(
                Location(
                    id=n,
                    path=policy.path(n),
                    base_version=str(policy.projects[n]["version"]),
                    can_assign_people=ctx.user["share"],
                    can_assign_departments=ctx.admin,
                )
                for n in nodes
            )
        return page(ctx, query, choices)
    return page(ctx, query, [summary(ctx, policy, n) for n in nodes])


async def phases(ctx: Context, node: UUID) -> list[Phase]:
    rows = await ctx.db.all(
        "SELECT id,label,finish,color FROM space.phases WHERE project_id=:n ORDER BY position",
        n=node,
    )
    return [Phase.model_validate(dict(r)) for r in rows]


@router.get("/projects/{project}", operation_id="getProject")
async def get_project(ctx: Ctx, project: Id) -> Result[Project]:
    policy = await load_policy(ctx)
    row = policy.project(ctx, project)
    grant = await ctx.db.optional(
        "SELECT 1 FROM space.upload_grants WHERE project_id=:n AND person_id=org.actor() AND allowed",
        n=project,
    )
    return ctx.result(
        Project(
            **summary(ctx, policy, project).model_dump(),
            cost_access=await level(ctx, project),
            details=await project_details(ctx, policy, project),
            description=row["description"],
            can_upload=bool(grant),
            production=row["production"],
            labels=row["labels"],
            runtime=row["runtime"],
            season=row["season"],
            phases=await phases(ctx, project),
        )
    )


def unique(policy: Policy, parent: UUID | None, name: str) -> None:
    require(
        not any(
            p["parent_id"] == parent and p["name_key"] == normalize(name)
            for p in policy.projects.values()
        ),
        409,
        "sibling_name_taken",
    )


def child_kind(parent: dict[str, Any] | None) -> str:
    return NEXT.get(parent["kind"], "Project") if parent else "Project"


async def plan(ctx: Context, policy: Policy, body: Change) -> Impact:
    if isinstance(body, branches.Transition):
        return await branches.validate(ctx, policy, body)
    if isinstance(body, Create):
        parent = body.parent_id
        version = policy.destination(
            ctx, parent, people=bool(body.person_ids), departments=bool(body.department_ids)
        )
        check_version(version, body.base_version)
        unique(policy, parent, body.name)
        source = policy.projects[parent] if parent else None
        path = policy.path(parent) if parent else "Projects root"
        defaults = child_kind(source)
        effects = [
            f"Inside {path}",
            f"{source['production'] if source else 'Custom'} · {defaults}",
            " → ".join(PHASES),
        ]
        if body.description:
            effects.append(body.description)
        for p in body.person_ids:
            require(p in policy.people, 422, "ineligible_member")
            if parent and not ctx.admin:
                require(policy.nearest(parent, p, child=True) is not False)
            effects.append("Direct access for " + policy.people[p]["display_name"])
        for dept in body.department_ids:
            team = await ctx.db.optional(
                "SELECT name FROM org.teams WHERE id=:d AND kind='department' AND archived_at IS NULL",
                d=dept,
            )
            if not team:
                raise Problem(422, "ineligible_department")
            effects.append("Department access for " + team["name"])
        # Resolve inherited and one-hop access on a prospective node, with no persisted rows.
        pending = uuid4()
        policy.projects[pending] = {"parent_id": parent}
        for subject in [*body.person_ids, *body.department_ids]:
            policy.rules[(pending, subject)] = Rule(True, False)
        if ctx.admin:
            effects.append(
                "Effective access · "
                + ", ".join(
                    m["display_name"]
                    for p, m in policy.people.items()
                    if policy.visible(pending, p)
                )
            )
        if not policy.visible(pending, ctx.person):
            effects.append("Your existing access does not extend to this child.")
        return Impact(
            title="Create " + body.name,
            effects=effects,
            requires_password=bool(body.person_ids or body.department_ids),
        )
    target = policy.project(ctx, body.project_id)
    require(ctx.user["manage"])
    require(not target["archived"], 409, "archived_destination")
    check_version(target["version"], body.base_version)
    if isinstance(body, Edit):
        fixed = {"Season", "Episode"}
        require(
            target["kind"] == body.structure
            or (target["kind"] not in fixed and body.structure not in fixed),
            422,
            "invalid_structure",
        )
        effects = [target["kind"] + " → " + body.structure]
        if body.metadata is not None:
            for key, value in body.metadata.model_dump().items():
                if target[key] != value:
                    content = ", ".join(value) if isinstance(value, list) else value
                    effects.append(
                        f"{key.capitalize()} · {content if content is not None and content != '' else 'Clear'}"
                    )
        if body.details:
            details = body.details
            require(
                details.season == target["season"] or body.structure in fixed,
                422,
                "invalid_structure",
            )
            require(
                details.episode == target["episode"] or body.structure == "Episode",
                422,
                "invalid_structure",
            )
            labels: dict[str, str] = {
                "supervisor_id": "Supervisor",
                "cover_id": "Cover",
                "symbol": "Icon",
                "color": "Accent color",
                "stage": "Production stage",
                "start_date": "Start",
                "due_date": "Due",
            }
            if details.supervisor_id:
                require(
                    details.supervisor_id in policy.people
                    and policy.visible(body.project_id, details.supervisor_id),
                    422,
                    "ineligible_supervisor",
                )
            cover_name = None
            if details.cover_id:
                cover_name = await cover(ctx, target["space_id"], details.cover_id)
                require(cover_name, 422, "invalid_cover")
            for key, updated in details.model_dump().items():
                if updated == target[key]:
                    continue
                display = updated
                if key == "supervisor_id" and details.supervisor_id:
                    display = policy.people[details.supervisor_id]["display_name"]
                elif key == "cover_id" and details.cover_id:
                    display = cover_name
                effects.append(f"{labels.get(key, key.capitalize())} · {display or 'Clear'}")
        rename = None
        if body.name and body.name != target["name"]:
            rename = await branches.validate(
                ctx,
                policy,
                branches.Relocate(
                    kind="move",
                    project_id=body.project_id,
                    parent_id=target["parent_id"],
                    name=body.name,
                    base_version=body.base_version,
                ),
            )
            effects.extend(rename.effects)
        return Impact(
            title="Configure " + target["name"],
            effects=effects,
            requires_password=rename.requires_password if rename else False,
            change_token=rename.change_token if rename else None,
        )
    require(target["kind"] == "Series", 409, "not_series")
    effects = ["Inherit existing branch rules. Each project has its own workflow."]
    for s in range(1, body.seasons + 1):
        unique(policy, body.project_id, f"Season {s}")
        effects.append(f"Season {s}")
        effects.extend(f"Season {s} / Episode {e}" for e in range(1, body.episodes_per_season + 1))
    return Impact(
        title="Generate seasons in " + target["name"], effects=effects, requires_password=False
    )


@router.post("/project-reviews", operation_id="previewProject")
async def preview(ctx: Ctx, body: Change) -> Result[Review]:
    return ctx.result(
        await review(ctx, "project", body, await plan(ctx, await load_policy(ctx), body))
    )


async def history(ctx: Context, node: UUID, event: str) -> None:
    await ctx.db.run(
        """INSERT INTO space.project_history SELECT workspace_id,id,version,org.actor(),:event,now()
        FROM space.projects WHERE id=:n""",
        event=event,
        n=node,
    )


async def insert(
    ctx: Context,
    parent: dict[str, Any] | None,
    name: str,
    description: str = "",
    season: int | None = None,
    episode: int | None = None,
) -> dict[str, Any]:
    source = parent or {}
    row = await ctx.db.one(
        """INSERT INTO space.projects(workspace_id,parent_id,name,name_key,description,position,
          kind,production,labels,runtime,season,episode,created_by)
        SELECT org.scope(),:parent,:name,:key,:description,coalesce(max(position),0)+1,
          :kind,:production,:labels,:runtime,:season,:episode,org.actor()
        FROM space.projects WHERE parent_id IS NOT DISTINCT FROM CAST(:parent AS uuid) RETURNING *""",
        parent=source.get("id"),
        name=name,
        key=normalize(name),
        description=description,
        kind=child_kind(parent),
        production=source.get("production", "Custom"),
        labels=source.get("labels", []),
        runtime=source.get("runtime"),
        season=season or source.get("season"),
        episode=episode,
    )
    space = await ctx.db.one(
        "INSERT INTO space.spaces(workspace_id,project_id) VALUES(org.scope(),:n) RETURNING id",
        n=row["id"],
    )
    await ctx.db.run(
        """INSERT INTO space.phases(workspace_id,project_id,label,position,finish)
       VALUES(org.scope(),:n,'To do',1,false),(org.scope(),:n,'In progress',2,false),(org.scope(),:n,'Completed',3,true)""",
        n=row["id"],
    )
    await history(ctx, row["id"], "create")
    return {**row, "space_id": space["id"]}


async def apply(ctx: Context, policy: Policy, body: Change) -> dict[str, Any]:
    if isinstance(body, branches.Transition):
        return await branches.transition(ctx, body)
    if isinstance(body, Create):
        parent = policy.projects[body.parent_id] if body.parent_id else None
        project = await insert(ctx, parent, body.name, body.description)
        for person in body.person_ids:
            await add_rule(ctx, project["id"], person, None, Rule(True, False))
        for team in body.department_ids:
            await add_rule(ctx, project["id"], None, team, Rule(True, False))
        if parent:
            await ctx.db.run(
                "UPDATE space.projects SET version=version+1,updated_at=now() WHERE id=:id",
                id=parent["id"],
            )
            await history(ctx, parent["id"], "child")
        else:
            await ctx.db.run("UPDATE org.workspaces SET roots=roots+1 WHERE id=org.scope()")
        return project
    project = policy.projects[body.project_id]
    if isinstance(body, Series):
        for s in range(1, body.seasons + 1):
            season = await insert(ctx, project, f"Season {s}", season=s)
            for e in range(1, body.episodes_per_season + 1):
                await insert(ctx, season, f"Episode {e}", episode=e)
    else:
        project["kind"] = body.structure
        if body.metadata is not None:
            await ctx.db.run(
                """UPDATE space.projects SET description=:description,production=:production,
                labels=:labels,runtime=:runtime WHERE id=:id""",
                id=body.project_id,
                **body.metadata.model_dump(),
            )
        if body.details:
            await ctx.db.run(
                """UPDATE space.projects SET symbol=:symbol,color=:color,stage=:stage,
                start_date=:start_date,due_date=:due_date,supervisor_id=:supervisor_id,cover_id=:cover_id,
                season=:season,episode=:episode WHERE id=:id""",
                id=body.project_id,
                **body.details.model_dump(),
            )
        if body.name and body.name != project["name"]:
            await ctx.db.run(
                "UPDATE space.projects SET kind=:kind WHERE id=:id",
                kind=body.structure,
                id=body.project_id,
            )
            return await branches.transition(
                ctx,
                branches.Relocate(
                    kind="move",
                    project_id=body.project_id,
                    parent_id=project["parent_id"],
                    name=body.name,
                    base_version=body.base_version,
                ),
            )
    await ctx.db.run(
        "UPDATE space.projects SET kind=:kind,version=version+1,updated_at=now() WHERE id=:id",
        kind=project["kind"],
        id=body.project_id,
    )
    await history(ctx, body.project_id, body.kind)
    project["version"] += 1
    return project


@router.post("/project-reviews/{review}/confirm", operation_id="confirmProject", status_code=201)
async def confirm(ctx: Ctx, review: Id, body: Confirmation) -> Result[Receipt]:
    inputs = (review, body.base_version)
    policy = await load_policy(ctx)
    prior = await ctx.previous("confirmProject", inputs)
    if prior and prior.project_id:
        await branches.receipt_check(ctx, policy, prior.project_id)
        return ctx.result(prior, prior)
    row = await locked(ctx, "project", review, body)
    change = TypeAdapter(Change).validate_json(json.dumps(row["proposal"]))
    impact = await plan(ctx, policy, change)
    if impact.requires_password:
        await reauth(ctx, body.current_password)
    await consume(ctx, row, impact)
    node = await apply(ctx, policy, change)
    receipt = await ctx.commit_record(
        "confirmProject",
        inputs,
        project_id=node["id"],
        space_id=node["space_id"],
        version=str(node["version"]),
        subject=node["id"],
        event="policy.changed",
        policy=True,
    )
    return ctx.result(receipt, receipt)
