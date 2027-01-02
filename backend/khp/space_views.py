"""Personal and shared panel layouts and independent planning diagrams."""

import json
from typing import Literal
from uuid import UUID, uuid5

from fastapi import APIRouter
from pydantic import Field, TypeAdapter

from .core import Context, Ctx, Id, Model, Receipt, Result, Version, check_version, require
from .locations import SpaceCard, cards, resolve, roster
from .policy import load_policy
from .reviews import Proposal
from .tasks import command

router = APIRouter(tags=["spaces"])
Audience = Literal["personal", "shared"]
PanelKind = Literal[
    "directory",
    "people",
    "tasks",
    "projects",
    "thread",
    "chart",
    "gallery",
    "creative",
    "files",
    "pictures",
    "schedule",
    "activity",
    "review",
    "mine",
    "mood",
    "shots",
    "script",
    "storyboard",
    "shifts",
    "progress",
    "teamProgress",
    "breakdown",
    "shotList",
    "episodes",
    "player",
    "calendar",
]


class Geometry(Model):
    id: Id
    kind: PanelKind
    folded: bool = False
    width: Literal["half", "full"] = "half"
    height: int = Field(default=240, ge=120, le=800)


class Panel(Geometry):
    source_id: Id


class ResolvedPanel(Geometry):
    source_id: Id | None
    source_name: str | None
    project_id: Id | None
    conversation_id: Id | None


class Layout(Model):
    audience: Audience
    version: Version
    shared_version: Version
    can_manage: bool
    inherited: bool
    hidden: list[PanelKind]
    panels: list[ResolvedPanel]


class WriteLayout(Proposal):
    audience: Audience
    shared_version: Version
    panels: list[Panel] | None = Field(max_length=32)
    hidden: list[PanelKind] = Field(default_factory=list, max_length=7)


def supports(card: SpaceCard, kind: PanelKind) -> bool:
    if kind == "thread":
        return card.conversation_id is not None
    if kind in {
        "gallery",
        "creative",
        "pictures",
        "schedule",
        "activity",
        "review",
        "mine",
        "progress",
    }:
        return card.project_id is not None
    if kind == "shifts":
        return card.kind == "division"
    if kind == "projects":
        return card.kind != "general"
    if kind == "tasks":
        return card.kind != "division"
    if kind == "chart":
        return card.kind != "general"
    return True


async def sources(ctx: Context, space: UUID) -> dict[UUID, SpaceCard]:
    locations = {item.id: item for item in await cards(ctx, await load_policy(ctx))}
    require(space in locations, 404, "unavailable")
    return locations


async def layout(
    ctx: Context, locations: dict[UUID, SpaceCard], space: UUID, audience: Audience
) -> Layout:
    home = locations[space]
    saved = await ctx.db.all(
        """SELECT DISTINCT ON (owner_id) owner_id,version,panels,hidden FROM space.layouts
               WHERE space_id=:s ORDER BY owner_id,version DESC""",
        s=space,
    )
    shared = next((r for r in saved if r["owner_id"] is None), None)
    personal = next((r for r in saved if r["owner_id"] == ctx.person), None)
    current = personal if audience == "personal" else shared
    inherited = current is None or current["panels"] is None
    selected = shared if inherited else current
    hidden = shared["hidden"] if shared else []
    if selected and selected["panels"] is not None:
        panels = TypeAdapter(list[Panel]).validate_json(json.dumps(selected["panels"]))
    else:
        kinds: list[PanelKind] = ["people", "directory"]
        panels = [Panel(id=uuid5(space, k), kind=k, source_id=space) for k in kinds]
    out = []
    for panel in panels:
        if panel.kind in hidden:
            continue
        src = locations.get(panel.source_id)
        if src and not supports(src, panel.kind):
            src = None
        out.append(
            ResolvedPanel(
                **panel.model_dump(exclude={"source_id"}),
                source_id=src.id if src else None,
                source_name=src.name if src else None,
                project_id=src.project_id if src else None,
                conversation_id=src.conversation_id if src and panel.kind == "thread" else None,
            )
        )
    return Layout(
        audience=audience,
        version=str(current["version"]) if current else "1",
        shared_version=str(shared["version"]) if shared else "1",
        panels=out,
        hidden=hidden,
        can_manage=home.can_order,
        inherited=inherited,
    )


@router.get("/spaces/{space}/layout", operation_id="getLayout")
async def read_layout(ctx: Ctx, space: Id, audience: Audience = "personal") -> Result[Layout]:
    return ctx.result(await layout(ctx, await sources(ctx, space), space, audience))


@router.put("/spaces/{space}/layout", operation_id="saveLayout")
async def save_layout(ctx: Ctx, space: Id, body: WriteLayout) -> Result[Receipt]:
    places = await sources(ctx, space)
    shared = body.audience == "shared"
    require(not shared or places[space].can_order)
    require(not body.hidden or shared)
    inputs = command(space, body)
    if prior := await ctx.previous("saveLayout", inputs):
        return ctx.result(prior, prior)
    current = await layout(ctx, places, space, body.audience)
    check_version(current.version, body.base_version)
    check_version(current.shared_version, body.shared_version)
    panels = body.panels or []
    require(
        len({p.id for p in panels}) == len(panels) and len(set(body.hidden)) == len(body.hidden),
        422,
        "duplicate_panel",
    )
    for p in panels:
        source = places.get(p.source_id)
        require(source and supports(source, p.kind), 404, "unavailable")
        require(p.kind not in (body.hidden if shared else current.hidden), 403, "panel_hidden")
        if shared:
            require(places[p.source_id].kind != "general")
    version = int(current.version) + 1
    await ctx.db.run(
        """INSERT INTO space.layouts(workspace_id,space_id,owner_id,version,panels,hidden,actor)
    VALUES(org.scope(),:s,:owner,:v,CAST(:data AS jsonb),:hidden,org.actor())""",
        s=space,
        owner=None if shared else ctx.person,
        v=version,
        hidden=body.hidden,
        data=json.dumps(body.model_dump(mode="json")["panels"])
        if body.panels is not None
        else None,
    )
    result = await ctx.commit_record(
        "saveLayout",
        inputs,
        subject=space,
        space_id=space,
        version=str(version),
        event="layout.shared" if shared else "layout.personal",
    )
    return ctx.result(result, result)


class Card(Model):
    person_id: Id
    role: str = Field(default="", max_length=120)
    x: int = Field(ge=0, le=10000)
    y: int = Field(ge=0, le=10000)
    links: list[Id] = Field(default_factory=list, max_length=500)


class Position(Model):
    position_id: Id
    person_id: Id | None
    title: str | None = Field(default=None, max_length=120)
    role: str = Field(default="", max_length=120)
    x: int = Field(ge=0, le=10000)
    y: int = Field(ge=0, le=10000)
    links: list[Id] = Field(default_factory=list, max_length=500)


def node_id(node: Card | Position) -> UUID:
    return node.position_id if isinstance(node, Position) else node.person_id


class Chart(Model):
    version: Version
    policy_version: Version
    can_edit: bool
    nodes: list[Card | Position]


class WriteChart(Proposal):
    policy_version: Version
    nodes: list[Card | Position] = Field(max_length=500)


async def chart(ctx: Context, space: UUID) -> tuple[Chart, set[UUID]]:
    policy = await load_policy(ctx)
    room = await resolve(ctx, policy, space=space)
    require(room.kind != "general", 404, "unavailable")
    eligible = {r.id for r in await roster(ctx, policy, room)}
    row = await ctx.db.optional(
        "SELECT version,cards FROM space.org_charts WHERE space_id=:s ORDER BY version DESC LIMIT 1",
        s=space,
    )
    nodes = (
        TypeAdapter(list[Card | Position]).validate_json(json.dumps(row["cards"])) if row else []
    )
    nodes = [n for n in nodes if n.person_id is None or n.person_id in eligible]
    present = {node_id(n) for n in nodes}
    for n in nodes:
        n.links = [i for i in n.links if i in present]
    return Chart(
        version=str(row["version"]) if row else "1",
        policy_version=str(ctx.workspace["policy"]),
        can_edit=room.can_order,
        nodes=nodes,
    ), eligible


@router.get("/spaces/{space}/org-chart", operation_id="getOrgChart")
async def get_chart(ctx: Ctx, space: Id) -> Result[Chart]:
    current, _ = await chart(ctx, space)
    return ctx.result(current)


@router.put("/spaces/{space}/org-chart", operation_id="saveOrgChart")
async def save_chart(ctx: Ctx, space: Id, body: WriteChart) -> Result[Receipt]:
    current, eligible = await chart(ctx, space)
    require(current.can_edit)
    inputs = command(space, body)
    if prior := await ctx.previous("saveOrgChart", inputs):
        return ctx.result(prior, prior)
    check_version(current.version, body.base_version)
    check_version(current.policy_version, body.policy_version)
    ids = {node_id(node) for node in body.nodes}
    require({n.person_id for n in body.nodes if n.person_id} <= eligible, 404, "unavailable")
    require(len(ids) == len(body.nodes), 422, "duplicate_card")
    for n in body.nodes:
        if isinstance(n, Position):
            require(n.person_id or (n.title or "").strip(), 422, "position_title_required")
        require(
            len(set(n.links)) == len(n.links) and set(n.links) <= ids - {node_id(n)},
            422,
            "invalid_connection",
        )
    v = int(current.version) + 1
    await ctx.db.run(
        """INSERT INTO space.org_charts(workspace_id,space_id,version,cards,actor)
     VALUES(org.scope(),:s,:v,CAST(:nodes AS jsonb),org.actor())""",
        s=space,
        v=v,
        nodes=json.dumps(body.model_dump(mode="json")["nodes"]),
    )
    result = await ctx.commit_record(
        "saveOrgChart", inputs, subject=space, space_id=space, version=str(v), event="chart.changed"
    )
    return ctx.result(result, result)
