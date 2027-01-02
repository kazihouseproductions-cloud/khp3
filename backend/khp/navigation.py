"""Typed Portal links. Rebuild all labels from currently permitted rows on every read."""

import json
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator

from .core import Context, Ctx, Id, Model, Name, Result, Version, check_version, require
from .directory import Profile, profile
from .policy import Policy, load_policy
from .reviews import Page, page

router = APIRouter(tags=["navigation"])
Kind = Literal["project", "task"]


class Target(Model):
    kind: Kind
    id: Id


class Link(Target):
    label: str
    breadcrumb: str
    path: str


class Filter(Model):
    kind: Kind | None = None


def search_kinds() -> list[Kind]:
    return ["project", "task"]


class SearchInput(Page):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    kinds: list[Kind] = Field(default_factory=search_kinds, min_length=1, max_length=2)
    project_id: Id | None = None
    limit: int = Field(default=25, ge=1, le=100)

    @model_validator(mode="after")
    def unique(self) -> "SearchInput":
        if len(set(self.kinds)) != len(self.kinds):
            raise ValueError("Repeated kind")
        return self


def project_link(ctx: Context, policy: Policy, node: UUID) -> Link | None:
    if not policy.visible(node, ctx.person):
        return None
    return Link(
        id=node,
        kind="project",
        label=policy.projects[node]["name"],
        breadcrumb=policy.path(node),
        path=f"#/Projects/{node}",
    )


def task_link(policy: Policy, task: UUID, title: str, project: UUID | None) -> Link:
    return Link(
        id=task,
        kind="task",
        label=title,
        breadcrumb=policy.path(project) if project else "My tasks",
        path=f"#/Tasks/{task}",
    )


async def lookup(ctx: Context, policy: Policy, item: Target) -> Link | None:
    if item.kind == "project":
        return project_link(ctx, policy, item.id)
    row = await ctx.db.optional(
        "SELECT title,project_id FROM work.tasks WHERE id=:id AND recycled_at IS NULL", id=item.id
    )
    return task_link(policy, item.id, row["title"], row["project_id"]) if row else None


@router.post("/links/resolve", operation_id="resolveLink")
async def resolve(ctx: Ctx, body: Target) -> Result[Link | None]:
    return ctx.result(await lookup(ctx, await load_policy(ctx), body))


@router.post("/search", operation_id="searchPortal")
async def search(ctx: Ctx, body: SearchInput) -> Result[list[Link]]:
    policy = await load_policy(ctx)
    if body.project_id:
        policy.project(ctx, body.project_id)
    term = body.text.casefold()
    results = []
    if "project" in body.kinds:
        for key in policy.projects:
            if body.project_id and key != body.project_id:
                continue
            item = project_link(ctx, policy, key)
            if item and term in item.label.casefold():
                results.append(item)
    if "task" in body.kinds:
        rows = await ctx.db.all(
            """SELECT id,title,project_id FROM work.tasks WHERE recycled_at IS NULL
            AND (CAST(:project AS uuid) IS NULL OR project_id=:project)
            AND strpos(lower(title),lower(:text))>0""",
            project=body.project_id,
            text=body.text,
        )
        results.extend(task_link(policy, r["id"], r["title"], r["project_id"]) for r in rows)
    results.sort(
        key=lambda x: (not x.label.casefold().startswith(term), x.label.casefold(), x.kind, x.id)
    )
    return page(ctx, body, results)


@router.post("/me/recents", operation_id="recordRecent")
async def record(ctx: Ctx, body: Target) -> Result[Link]:
    item = await lookup(ctx, await load_policy(ctx), body)
    require(item, 404, "unavailable")
    assert item
    inputs = body.model_dump(mode="json")
    receipt = await ctx.previous("recordRecent", inputs)
    if not receipt:
        await ctx.db.run(
            """INSERT INTO work.recent_items(workspace_id,person_id,project_id,task_id)
           VALUES(org.scope(),org.actor(),:project,:task)
           ON CONFLICT(workspace_id,person_id,project_id,task_id) DO UPDATE SET opened_at=clock_timestamp()""",
            project=body.id if body.kind == "project" else None,
            task=body.id if body.kind == "task" else None,
        )
        await ctx.db.run("""DELETE FROM work.recent_items WHERE (workspace_id,person_id,opened_at) IN (
            SELECT workspace_id,person_id,opened_at FROM work.recent_items ORDER BY opened_at DESC OFFSET 100)""")
        receipt = await ctx.commit_record("recordRecent", inputs, subject=ctx.person)
    return ctx.result(item, receipt)


async def recent(ctx: Context, policy: Policy, kind: Kind | None) -> list[Link]:
    rows = await ctx.db.all("""SELECT r.project_id,r.task_id,t.title,t.project_id task_project
       FROM work.recent_items r LEFT JOIN work.tasks t ON r.workspace_id=t.workspace_id
        AND r.task_id=t.id AND t.recycled_at IS NULL ORDER BY r.opened_at DESC""")
    results = []
    for r in rows:
        if r["project_id"] and kind != "task":
            node = project_link(ctx, policy, r["project_id"])
            if node:
                results.append(node)
        elif r["title"] and kind != "project":
            results.append(task_link(policy, r["task_id"], r["title"], r["task_project"]))
        if len(results) >= 20:
            break
    return results


@router.get("/me/recents", operation_id="getRecents")
async def recents(ctx: Ctx, query: Annotated[Filter, Query()]) -> Result[list[Link]]:
    return ctx.result(await recent(ctx, await load_policy(ctx), query.kind))


class Surface(Model):
    surface: Literal["home"]


ProductionColumn = Literal[
    "Item", "Stage", "Progress", "Department", "Assigned", "Due", "Description"
]


class WorkspaceDismissal(Model):
    kind: Literal["handoff", "request", "decision", "watch"]
    id: Id


async def visible_dismissals(
    ctx: Context, rows: list[WorkspaceDismissal]
) -> list[WorkspaceDismissal]:
    if not rows:
        return []
    await load_policy(ctx)
    found = await ctx.db.all(
        """SELECT q.id,CASE WHEN q.sender=org.actor() THEN 'decision'
                WHEN q.kind='handoff' THEN 'handoff' ELSE 'request' END AS kind
        FROM work.review_tickets q JOIN work.tasks t ON q.workspace_id=t.workspace_id AND t.id=q.task_id
        WHERE t.recycled_at IS NULL AND q.id=ANY(CAST(:tickets AS uuid[])) AND
        ((q.recipient=org.actor() AND q.state='pending')
        OR (q.sender=org.actor() AND q.state IN ('approved','returned')))
        UNION ALL SELECT m.id,'watch' AS kind FROM chat.messages m
        WHERE m.id=ANY(CAST(:messages AS uuid[])) AND m.retracted_at IS NULL AND m.author<>org.actor()""",
        tickets=[row.id for row in rows if row.kind != "watch"],
        messages=[row.id for row in rows if row.kind == "watch"],
    )
    permitted = {(r["kind"], r["id"]) for r in found}
    return [r for r in rows if (r.kind, r.id) in permitted]


SheetColumn = Literal[
    "Owner",
    "Project",
    "Phase",
    "Deadline",
    "Priority",
    "Department",
    "Team",
    "Start",
    "Hours",
    "Stage",
    "Level",
    "Seconds",
    "Cost",
    "Progress",
    "Type",
    "Parent",
    "Notes",
    "Messages",
    "Review",
    "Contributors",
    "Supervisor",
    "Delivered",
    "Score",
    "Created by",
]


class SheetFilters(Model):
    project: Id | None = None
    person: Id | None = None
    phase: str = Field(default="", max_length=240)
    scope: Literal["All", "Immediate", "Open", "To plan", "Completed"]
    sort: SheetColumn | Literal["Task"]
    reverse: bool


async def valid_filters(ctx: Context, filters: SheetFilters) -> bool:
    policy = await load_policy(ctx)
    if filters.project and not policy.visible(filters.project, ctx.person):
        return False
    if filters.person and filters.person not in policy.people:
        return False
    if filters.phase:
        phase = await ctx.db.optional(
            """SELECT id FROM space.phases WHERE workspace_id=org.scope()
                  AND label=:label AND (CAST(:project AS uuid) IS NULL OR project_id=:project) LIMIT 1""",
            project=filters.project,
            label=filters.phase,
        )
        if phase is None:
            return False
    return True


async def visible_divisions(ctx: Context) -> set[UUID]:
    from .locations import cards

    return {r.division_id for r in await cards(ctx, await load_policy(ctx)) if r.division_id}


class Display(Model):
    hiddenDivisions: list[Id] = Field(default_factory=list, max_length=1000)
    sheetColumns: list[SheetColumn] | None = Field(default=None, max_length=24)
    sheetFilters: SheetFilters | None = None
    dismissed: list[WorkspaceDismissal] = Field(default_factory=list, max_length=500)
    shotColumns: list[ProductionColumn] | None = Field(default=None, min_length=1, max_length=7)
    breakdownColumns: list[ProductionColumn] | None = Field(
        default=None, min_length=1, max_length=7
    )

    @model_validator(mode="after")
    def production_columns(self) -> "Display":
        if self.sheetColumns and len(set(self.sheetColumns)) != len(self.sheetColumns):
            raise ValueError("Select each sheet column once")
        for columns in (self.shotColumns, self.breakdownColumns):
            if columns and ("Item" not in columns or len(columns) != len(set(columns))):
                raise ValueError("Include the item column once and remove duplicate columns")
        return self

    show_recents: bool
    show_projects: bool
    show_assignments: bool
    compact: bool = False
    scope: bool = False
    directOnly: bool = False
    stars: list[Id] = Field(default_factory=list, max_length=1000)
    quiet: list[Id] = Field(default_factory=list, max_length=1000)


class Preferences(Surface):
    version: str
    settings: Display


class SettingsChange(Surface):
    base_version: Version
    settings: Display


async def settings(ctx: Context) -> Preferences:
    row = await ctx.db.optional(
        "SELECT version,settings FROM work.preferences WHERE surface='home'"
    )
    display = (
        Display.model_validate_json(json.dumps(row["settings"]))
        if row
        else Display(show_recents=True, show_projects=True, show_assignments=True)
    )
    if display.hiddenDivisions:
        divisions = await visible_divisions(ctx)
        display.hiddenDivisions = [key for key in display.hiddenDivisions if key in divisions]
    if display.stars or display.quiet:
        policy = await load_policy(ctx)
        display.stars = [k for k in display.stars if policy.visible(k, ctx.person)]
        display.quiet = [k for k in display.quiet if policy.visible(k, ctx.person)]
    if display.sheetFilters and not await valid_filters(ctx, display.sheetFilters):
        display.sheetFilters = None
    display.dismissed = await visible_dismissals(ctx, display.dismissed)
    return Preferences(
        surface="home",
        version=str(row["version"]) if row else "1",
        settings=display,
    )


@router.get("/me/preferences", operation_id="getPreferences")
async def display(ctx: Ctx, query: Annotated[Surface, Query()]) -> Result[Preferences]:
    return ctx.result(await settings(ctx))


@router.patch("/me/preferences", operation_id="savePreferences")
async def save(ctx: Ctx, body: SettingsChange) -> Result[Preferences]:
    omit = {
        name for name in ("sheetFilters", "sheetColumns") if getattr(body.settings, name) is None
    }
    if not body.settings.hiddenDivisions:
        omit.add("hiddenDivisions")
    if not body.settings.dismissed:
        omit.add("dismissed")
    inputs = body.model_dump(mode="json", exclude={"settings": omit})
    receipt = await ctx.previous("savePreferences", inputs)
    if not receipt:
        hidden = body.settings.hiddenDivisions
        if hidden:
            require(len(set(hidden)) == len(hidden), 422, "duplicate_division")
            require(set(hidden) <= await visible_divisions(ctx), 404, "unavailable")
        if body.settings.sheetFilters:
            require(await valid_filters(ctx, body.settings.sheetFilters), 404, "unavailable")
        if body.settings.stars or body.settings.quiet:
            policy = await load_policy(ctx)
            for project in set(body.settings.stars + body.settings.quiet):
                policy.project(ctx, project)
        require(
            len(await visible_dismissals(ctx, body.settings.dismissed))
            == len(body.settings.dismissed),
            404,
            "unavailable",
        )
        current = await settings(ctx)
        check_version(current.version, body.base_version)
        version = int(current.version) + 1
        await ctx.db.run(
            """INSERT INTO work.preferences(workspace_id,person_id,surface,version,settings)
            VALUES(org.scope(),org.actor(),'home',:v,CAST(:settings AS jsonb))
            ON CONFLICT(workspace_id,person_id,surface) DO UPDATE SET settings=excluded.settings,version=excluded.version""",
            v=version,
            settings=body.settings.model_dump_json(),
        )
        receipt = await ctx.commit_record(
            "savePreferences", inputs, subject=ctx.person, version=str(version)
        )
    return ctx.result(await settings(ctx), receipt)


class Home(Model):
    preferences: Preferences
    projects: list[Link]
    assignments: list[Link]
    recents: list[Link]
    open_assignments: int | None


@router.get("/home", operation_id="getHome")
async def home(ctx: Ctx) -> Result[Home]:
    policy = await load_policy(ctx)
    prefs = await settings(ctx)
    projects = []
    if prefs.settings.show_projects:
        for key in policy.projects:
            item = project_link(ctx, policy, key)
            if item:
                projects.append(item)
            if len(projects) >= 10:
                break
    assignments = []
    count = None
    if prefs.settings.show_assignments:
        rows = await ctx.db.all("""SELECT t.id,t.title,t.project_id,count(*) OVER() total FROM work.tasks t
            JOIN work.task_assignees a ON a.workspace_id=t.workspace_id AND a.task_id=t.id AND a.ended_at IS NULL
            WHERE a.person_id=org.actor() AND t.recycled_at IS NULL AND t.completed_at IS NULL
            ORDER BY t.due_date NULLS LAST,t.updated_at DESC,t.id LIMIT 10""")
        count = rows[0]["total"] if rows else 0
        assignments = [task_link(policy, r["id"], r["title"], r["project_id"]) for r in rows]
    return ctx.result(
        Home(
            preferences=prefs,
            projects=projects,
            assignments=assignments,
            open_assignments=count,
            recents=await recent(ctx, policy, None) if prefs.settings.show_recents else [],
        )
    )


class ProfileChange(Model):
    base_version: Version
    display_name: Name
    introduction: str = Field(max_length=3000)


@router.patch("/me", operation_id="editProfile")
async def edit(ctx: Ctx, body: ProfileChange) -> Result[Profile]:
    inputs = body.model_dump(mode="json")
    receipt = await ctx.previous("editProfile", inputs)
    if not receipt:
        current = (await profile(ctx)).data
        check_version(current.version, body.base_version)
        await ctx.db.run(
            """UPDATE org.people SET display_name=:name,introduction=:intro,
            profile_version=profile_version+1 WHERE id=org.actor()""",
            name=body.display_name,
            intro=body.introduction,
        )
        receipt = await ctx.commit_record(
            "editProfile", inputs, subject=ctx.person, version=str(int(current.version) + 1)
        )
    return ctx.result((await profile(ctx)).data, receipt)
