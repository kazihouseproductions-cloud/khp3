"""Resolve exact tab grants before a creative resource is opened, edited or published."""

import json
from typing import Annotated, Literal, get_args
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import Field, model_validator

from .core import Context, Ctx, Id, Model, Name, Result, Version, check_version, require
from .policy import Policy, Principal, load_policy
from .reviews import Impact, Proposal
from .security import normalize

router = APIRouter(tags=["tools"])
Tool = Literal["writer", "flow"]
Tab = Literal[
    "writer/write",
    "writer/outline",
    "writer/documents",
    "writer/mood",
    "writer/review",
    "writer/production",
    "writer/departments",
    "writer/languages",
    "writer/reports",
    "writer/coverage",
    "writer/sheets",
    "writer/word",
    "writer/slides",
    "writer/inventory",
    "writer/pictures",
    "writer/organizer",
    "flow/story",
    "flow/edit",
    "flow/upload",
    "flow/review",
    "flow/view",
]
Preset = Literal["Writer", "Storyboard artist", "Editor", "Reviewer", "Custom"]
PRESETS: dict[str, set[str]] = {
    "Writer": {"writer/write", "writer/outline"},
    "Storyboard artist": {"writer/write", "writer/outline", "writer/coverage", "flow/story"},
    "Editor": {"flow/edit", "flow/upload", "flow/review", "flow/view"},
    "Reviewer": {"writer/review", "flow/review", "flow/view"},
}


class TabGrant(Model):
    tab: Tab
    level: Literal["off", "view", "edit"]
    comment: bool = False
    upload: bool = False
    create_module: bool = False
    share: bool = False
    export: bool = False

    @model_validator(mode="after")
    def check(self) -> "TabGrant":
        if self.level != "edit" and (self.create_module or self.upload):
            raise ValueError("Editing required")
        if self.level == "off" and (self.comment or self.export or self.share):
            raise ValueError("Disabled tab")
        return self


class Access(TabGrant):
    reason: Literal["disabled", "default", "unassigned", "assigned"]


class Switch(Model):
    target: Literal["switch"]
    tool: Tool
    enabled: bool


class Direct(Model):
    target: Literal["participant"]
    person_id: Id
    grants: list[TabGrant] = Field(max_length=21)


class Settings(Proposal):
    kind: Literal["tools.configure"]
    project_id: Id
    setting: Annotated[Switch | Direct, Field(discriminator="target")]


class PositionFields(Model):
    name: Name
    preset: Preset
    person_ids: list[Id] = Field(max_length=500)
    grants: list[TabGrant] = Field(min_length=1, max_length=21)


class SavePosition(PositionFields, Proposal):
    kind: Literal["position.save"]
    project_id: Id
    position_id: Id | None = None


class RetirePosition(Proposal):
    kind: Literal["position.retire"]
    project_id: Id
    position_id: Id


class Position(PositionFields):
    id: Id
    crew_id: Id | None = None


Change = Settings | SavePosition | RetirePosition


class Matrix(Model):
    project_id: Id
    switches: dict[str, bool]
    positions: list[Position]
    individual: dict[UUID, list[TabGrant]]

    def resolve(self, person: UUID) -> list[Access]:
        grants = list(self.individual.get(person, []))
        for position in self.positions:
            if person in position.person_ids:
                grants.extend(position.grants)
        return [combine(t, grants, self.switches[t.split("/")[0]]) for t in get_args(Tab)]


def combine(tab: Tab, grants: list[TabGrant], enabled: bool) -> Access:
    if not enabled:
        return Access(tab=tab, level="off", reason="disabled")
    if not grants:
        return Access(tab=tab, level="view", reason="default")
    applicable = [g for g in grants if g.tab == tab]
    if not applicable:
        return Access(tab=tab, level="off", reason="unassigned")
    return Access(
        tab=tab,
        level="edit"
        if any(g.level == "edit" for g in applicable)
        else "view"
        if any(g.level == "view" for g in applicable)
        else "off",
        reason="assigned",
        comment=any(g.comment for g in applicable),
        create_module=any(g.create_module for g in applicable),
        upload=any(g.upload for g in applicable),
        share=any(g.share for g in applicable),
        export=any(g.export for g in applicable),
    )


async def matrix(ctx: Principal, policy: Policy, project: UUID) -> Matrix:
    policy.project(ctx, project)
    switches = {"writer": True, "flow": True}
    for s in await ctx.db.all(
        "SELECT tool,enabled FROM space.tool_switches WHERE project_id=:p", p=project
    ):
        switches[s["tool"]] = s["enabled"]
    individual: dict[UUID, list[TabGrant]] = {}
    groups: dict[UUID, list[TabGrant]] = {}
    for row in await ctx.db.all(
        "SELECT * FROM space.module_grants WHERE project_id=:p ORDER BY tab", p=project
    ):
        grant = TabGrant.model_validate({k: row[k] for k in TabGrant.model_fields})
        if row["person_id"]:
            individual.setdefault(row["person_id"], []).append(grant)
        else:
            groups.setdefault(row["position_id"], []).append(grant)
    positions = []
    for g in await ctx.db.all(
        """SELECT id,name,preset,crew_id,ARRAY(SELECT person_id FROM space.tool_members m
       WHERE m.workspace_id=t.workspace_id AND m.project_id=t.project_id AND m.position_id=t.id ORDER BY person_id) members
       FROM space.tool_groups t WHERE project_id=:p AND retired_at IS NULL ORDER BY name_key,id""",
        p=project,
    ):
        positions.append(
            Position(
                id=g["id"],
                crew_id=g["crew_id"],
                name=g["name"],
                preset=g["preset"],
                grants=groups[g["id"]],
                person_ids=[p for p in g["members"] if policy.visible(project, p)],
            )
        )
    return Matrix(project_id=project, switches=switches, positions=positions, individual=individual)


class ToolResult(Model):
    project_id: Id
    person_id: Id
    policy_version: Version
    can_manage: bool
    switches: dict[str, bool]
    positions: list[Position]
    direct: list[TabGrant]
    tabs: list[Access]


class ToolQuery(Model):
    person_id: Id | None = None


@router.get("/projects/{project}/tools", operation_id="getTools")
async def tools(ctx: Ctx, project: Id, query: Annotated[ToolQuery, Query()]) -> Result[ToolResult]:
    policy = await load_policy(ctx)
    row = policy.project(ctx, project)
    person = query.person_id or ctx.person
    manage = ctx.user["manage"] and not row["archived"]
    require(manage or person == ctx.person)
    require(policy.visible(project, person), 404, "unavailable")
    saved = await matrix(ctx, policy, project)
    return ctx.result(
        ToolResult(
            project_id=project,
            person_id=person,
            policy_version=str(ctx.workspace["policy"]),
            can_manage=manage,
            switches=saved.switches,
            positions=[p for p in saved.positions if p.crew_id is None] if manage else [],
            direct=saved.individual.get(person, []) if manage else [],
            tabs=saved.resolve(person),
        )
    )


async def permission(
    ctx: Context, project: UUID, tab: Tab, *, edit: bool = False, create: bool = False
) -> Access:
    saved = await matrix(ctx, await load_policy(ctx), project)
    grant = next(g for g in saved.resolve(ctx.person) if g.tab == tab)
    require(grant.level != "off", 404, "unavailable")
    require((not edit or grant.level == "edit") and (not create or grant.create_module))
    return grant


def describe(grant: TabGrant) -> str:
    flags = [
        field
        for field in ("comment", "upload", "create_module", "share", "export")
        if getattr(grant, field)
    ]
    return " + ".join([grant.level, *flags])


async def impact(ctx: Context, body: Change) -> Impact:
    policy = await load_policy(ctx)
    project = body.project_id
    info = policy.project(ctx, project)
    require(ctx.user["manage"] and not info["archived"])
    check_version(ctx.workspace["policy"], body.base_version)
    old = await matrix(ctx, policy, project)
    new = old.model_copy(deep=True)
    effects = [policy.path(project)]
    subjects: set[UUID] = set()
    grants: list[TabGrant] = []
    if isinstance(body, Settings):
        config = body.setting
        if isinstance(config, Switch):
            require(config.enabled != old.switches[config.tool], 422, "unchanged")
            new.switches[config.tool] = config.enabled
            subjects = {p for p in policy.people if policy.visible(project, p)}
            title = ("Enable " if config.enabled else "Disable ") + (
                "Cutroom" if config.tool == "writer" else "SceneFlow"
            )
        else:
            title = "Change direct tab access"
            subjects = {config.person_id}
            grants = config.grants
            new.individual[config.person_id] = grants
            if not grants:
                effects.append(
                    "Remove direct settings. Position grants or default View will apply."
                )
    else:
        prior = next((p for p in old.positions if p.id == body.position_id), None)
        if body.position_id:
            require(prior and prior.crew_id is None, 404, "unavailable")
        if prior:
            subjects.update(prior.person_ids)
            new.positions.remove(prior)
        if isinstance(body, SavePosition):
            title = "Save position · " + body.name
            require(
                not any(normalize(p.name) == normalize(body.name) for p in new.positions),
                409,
                "position_name_taken",
            )
            grants = body.grants
            require(len(set(body.person_ids)) == len(body.person_ids), 422, "duplicate_person")
            require(
                body.preset == "Custom" or {g.tab for g in grants} == PRESETS[body.preset],
                422,
                "preset_mismatch",
            )
            subjects.update(body.person_ids)
            new.positions.append(
                Position(
                    id=body.position_id or uuid4(),
                    name=body.name,
                    preset=body.preset,
                    person_ids=body.person_ids,
                    grants=grants,
                )
            )
            effects.append(
                "Members · "
                + (
                    ", ".join(
                        policy.people[p]["display_name"]
                        for p in body.person_ids
                        if p in policy.people
                    )
                    or "None"
                )
            )
        else:
            assert prior
            title = "Retire position · " + prior.name
    require(all(policy.visible(project, p) for p in subjects), 404, "unavailable")
    require(len({g.tab for g in grants}) == len(grants), 422, "duplicate_tab")
    effects.extend(f"{g.tab} · {describe(g)}" for g in grants)
    for p in sorted(subjects):
        changes = [
            f"{a.tab} {describe(a)} → {describe(b)}"
            for a, b in zip(old.resolve(p), new.resolve(p), strict=True)
            if describe(a) != describe(b)
        ]
        effects.append(
            policy.people[p]["display_name"] + " · " + (", ".join(changes) or "No effective change")
        )
    return Impact(title=title, effects=effects)


async def apply(ctx: Context, body: Change) -> None:
    project = body.project_id
    person = None
    position = None
    grants = []
    if isinstance(body, Settings):
        s = body.setting
        if isinstance(s, Switch):
            await ctx.db.run(
                """INSERT INTO space.tool_switches VALUES(org.scope(),:p,:tool,:enabled)
           ON CONFLICT(workspace_id,project_id,tool) DO UPDATE SET enabled=excluded.enabled""",
                p=project,
                tool=s.tool,
                enabled=s.enabled,
            )
        else:
            person = s.person_id
            grants = s.grants
    else:
        position = body.position_id
        if isinstance(body, SavePosition):
            if position:
                await ctx.db.run(
                    """UPDATE space.tool_groups SET name=:name,name_key=:key,preset=:preset
                 WHERE project_id=:p AND id=:id""",
                    name=body.name,
                    key=normalize(body.name),
                    p=project,
                    id=position,
                    preset=body.preset,
                )
            else:
                position = (
                    await ctx.db.one(
                        """INSERT INTO space.tool_groups(workspace_id,project_id,name,name_key,preset)
                    VALUES(org.scope(),:p,:name,:key,:preset) RETURNING id""",
                        p=project,
                        name=body.name,
                        key=normalize(body.name),
                        preset=body.preset,
                    )
                )["id"]
            grants = body.grants
        else:
            await ctx.db.run(
                """UPDATE space.tool_groups SET retired_at=now() WHERE project_id=:p AND id=:id""",
                p=project,
                id=position,
            )
        await ctx.db.run(
            "DELETE FROM space.tool_members WHERE project_id=:p AND position_id=:id",
            p=project,
            id=position,
        )
        if isinstance(body, SavePosition) and body.person_ids:
            await ctx.db.run(
                """INSERT INTO space.tool_members SELECT org.scope(),:p,:id,x FROM unnest(CAST(:people AS uuid[])) x""",
                p=project,
                id=position,
                people=body.person_ids,
            )
    if position or person:
        await ctx.db.run(
            """DELETE FROM space.module_grants WHERE project_id=:p AND
         (position_id=:pos OR person_id=:person)""",
            p=project,
            pos=position,
            person=person,
        )
        for g in grants:
            await ctx.db.run(
                """INSERT INTO space.module_grants VALUES(org.scope(),:p,:pos,:person,:tab,:level,
               :comment,:upload,:create_module,:share,:export)""",
                p=project,
                pos=position,
                person=person,
                **g.model_dump(),
            )
    await ctx.db.run(
        """INSERT INTO space.tool_history VALUES(org.scope(),:p,org.actor(),:rid,CAST(:applied AS jsonb),now())""",
        p=project,
        rid=ctx.request_id,
        applied=json.dumps(
            {
                "change": body.model_dump(mode="json"),
                "position_id": str(position) if position else None,
            }
        ),
    )
