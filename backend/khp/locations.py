"""Workspaces, rosters and navigational listings. Never use display state as authority."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field

from . import crews
from .core import Context, Ctx, Id, Model, Problem, Receipt, Result, Version, check_version, require
from .policy import Policy, load_policy
from .projects import Summary, cover, summary
from .reviews import Impact, Proposal, Search, page

router = APIRouter(tags=["spaces"])
Kind = Literal["general", "division", "project"]


class SpaceQuery(Search):
    kind: Kind | None = None
    tool: Literal["files", "sheets", "chat", "tasks"] | None = None


class SpaceCard(Model):
    id: UUID
    kind: Kind
    name: str
    project_id: UUID | None
    division_id: UUID | None
    division_kind: Literal["department", "group"] | None
    conversation_id: UUID | None
    can_order: bool
    can_upload: bool
    can_list_projects: bool
    can_plan_shifts: bool
    people_version: Version


class Participant(Model):
    id: UUID
    display_name: str
    title: str
    division_lead: bool


class Appearance(Model):
    symbol: str = Field(default="", max_length=8)
    code: str = Field(default="", max_length=8)
    description: str = Field(default="", max_length=8000)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    supervisor_id: Id | None = None
    cover_id: Id | None = None
    show_score: bool = True


class WriteDivision(Appearance, Proposal):
    policy_version: Version


class DivisionDetails(Appearance):
    version: Version = "1"


class Overview(SpaceCard):
    teams: list[crews.Crew]
    division_details: DivisionDetails | None = None
    people: list[Participant]
    projects: list[Summary]
    policy_version: Version


class PeopleOrder(Proposal):
    person_ids: list[Id] = Field(min_length=1, max_length=500)


class Listing(Proposal):
    kind: Literal["division.listings"]
    division_id: Id
    project_id: Id
    listed: bool


async def cards(
    ctx: Context, policy: Policy, *, space: UUID | None = None, team: UUID | None = None
) -> list[SpaceCard]:
    rows = await ctx.db.all(
        """SELECT s.*,t.name,t.kind,tm.lead,c.id conversation,u.allowed FROM space.spaces s
       LEFT JOIN org.teams t ON t.id=s.team_id AND t.workspace_id=s.workspace_id
       LEFT JOIN org.team_members tm ON tm.team_id=t.id AND tm.workspace_id=s.workspace_id AND tm.person_id=org.actor()
       LEFT JOIN chat.conversations c ON c.workspace_id=s.workspace_id AND (c.team_id=s.team_id OR c.project_id=s.project_id)
       LEFT JOIN space.upload_grants u ON u.workspace_id=s.workspace_id AND u.project_id=s.project_id AND u.person_id=org.actor()
       WHERE t.archived_at IS NULL AND (CAST(:space AS uuid) IS NULL OR s.id=:space) AND (CAST(:team AS uuid) IS NULL OR s.team_id=:team)""",
        space=space,
        team=team,
    )
    result = []
    for row in rows:
        project, division = row["project_id"], row["team_id"]
        kind: Kind
        if project:
            if not policy.visible(project, ctx.person):
                continue
            name, kind, manage = policy.path(project), "project", ctx.user["manage"]
        elif division:
            if not ctx.admin and division not in policy.teams.get(ctx.person, set()):
                continue
            name, kind, manage = row["name"], "division", ctx.admin or bool(row["lead"])
        else:
            if row["person_id"] != ctx.person:
                continue
            name, kind, manage = "General", "general", False
        result.append(
            SpaceCard(
                id=row["id"],
                name=name,
                kind=kind,
                project_id=project,
                division_id=division,
                division_kind=row["kind"],
                conversation_id=row["conversation"],
                can_order=manage,
                can_upload=kind == "general" or bool(row["allowed"]),
                can_list_projects=bool(division and manage),
                can_plan_shifts=bool(division and row["lead"]),
                people_version=str(row["people_version"]),
            )
        )
    return sorted(result, key=lambda item: (item.kind, item.name.casefold(), item.id))


async def resolve(
    ctx: Context, policy: Policy, *, space: UUID | None = None, team: UUID | None = None
) -> SpaceCard:
    matches = await cards(ctx, policy, space=space, team=team)
    if len(matches) != 1:
        raise Problem(404, "unavailable")
    return matches[0]


async def order_index(ctx: Context, space: UUID) -> dict[UUID, int]:
    return {
        row["person_id"]: row["position"]
        for row in await ctx.db.all(
            "SELECT person_id,position FROM space.people_order WHERE space_id=:s", s=space
        )
    }


async def roster(ctx: Context, policy: Policy, card: SpaceCard) -> list[Participant]:
    rank = await order_index(ctx, card.id)
    leads = set()
    if card.division_id:
        leads = {
            r["person_id"]
            for r in await ctx.db.all(
                "SELECT person_id FROM org.team_members WHERE team_id=:t AND lead",
                t=card.division_id,
            )
        }

    def belongs(p: UUID) -> bool:
        if card.project_id:
            return policy.visible(card.project_id, p)
        if card.division_id:
            return card.division_id in policy.teams.get(p, set())
        return p == ctx.person

    return [
        Participant(
            id=p,
            display_name=policy.people[p]["display_name"],
            title=policy.people[p]["title"],
            division_lead=p in leads,
        )
        for p in sorted(policy.people, key=lambda key: rank.get(key, 2**31))
        if belongs(p)
    ]


async def overview(ctx: Context, policy: Policy, card: SpaceCard) -> Overview:
    links = []
    if card.division_id:
        rows = await ctx.db.all(
            "SELECT project_id FROM space.team_listings WHERE team_id=:t ORDER BY added_at,project_id",
            t=card.division_id,
        )
        links = [
            summary(ctx, policy, r["project_id"])
            for r in rows
            if policy.visible(r["project_id"], ctx.person)
        ]
    if card.project_id:
        links = [summary(ctx, policy, card.project_id)]
    people = await roster(ctx, policy, card)
    return Overview(
        **card.model_dump(),
        projects=links,
        people=people,
        teams=await crews.read(ctx, card.id, {p.id for p in people})
        if card.kind != "general"
        else [],
        division_details=await division_details(ctx, card, links, people)
        if card.division_id
        else None,
        policy_version=str(ctx.workspace["policy"]),
    )


@router.get("/spaces", operation_id="listSpaces")
async def spaces(ctx: Ctx, query: Annotated[SpaceQuery, Query()]) -> Result[list[SpaceCard]]:
    def matches(card: SpaceCard) -> bool:
        if (
            query.kind
            and card.kind != query.kind
            or query.search.casefold() not in card.name.casefold()
        ):
            return False
        return {
            None: True,
            "files": card.kind != "division",
            "sheets": card.kind == "general",
            "chat": card.conversation_id is not None,
            "tasks": card.kind != "division",
        }[query.tool]

    return page(
        ctx, query, [item for item in await cards(ctx, await load_policy(ctx)) if matches(item)]
    )


@router.get("/spaces/{space}", operation_id="getSpace")
async def get_space(ctx: Ctx, space: Id) -> Result[Overview]:
    policy = await load_policy(ctx)
    return ctx.result(await overview(ctx, policy, await resolve(ctx, policy, space=space)))


@router.get("/divisions/{division}", operation_id="getDivision")
async def get_division(ctx: Ctx, division: Id) -> Result[Overview]:
    policy = await load_policy(ctx)
    return ctx.result(await overview(ctx, policy, await resolve(ctx, policy, team=division)))


async def cover_allowed(ctx: Context, links: list[Summary], file: UUID) -> bool:
    row = await ctx.db.optional("SELECT space_id FROM media.files WHERE id=:f", f=file)
    return (
        row is not None
        and row["space_id"] in {p.space_id for p in links if not p.archived}
        and await cover(ctx, row["space_id"], file) is not None
    )


async def division_details(
    ctx: Context, card: SpaceCard, links: list[Summary], people: list[Participant]
) -> DivisionDetails:
    row = await ctx.db.optional(
        "SELECT * FROM space.division_details WHERE space_id=:id", id=card.id
    )
    if not row:
        return DivisionDetails()
    data = DivisionDetails(
        **{key: row[key] for key in Appearance.model_fields}, version=str(row["version"])
    )
    if data.supervisor_id not in {p.id for p in people}:
        data.supervisor_id = None
    if data.cover_id and not await cover_allowed(ctx, links, data.cover_id):
        data.cover_id = None
    return data


@router.put("/divisions/{division}/details", operation_id="saveDivisionDetails")
async def save_details(ctx: Ctx, division: Id, body: WriteDivision) -> Result[Receipt]:
    policy = await load_policy(ctx)
    card = await resolve(ctx, policy, team=division)
    require(card.can_order)
    inputs = (division, body.model_dump(mode="json", exclude_unset=True))
    if old := await ctx.previous("saveDivisionDetails", inputs):
        return ctx.result(old, old)
    check_version(ctx.workspace["policy"], body.policy_version)
    visible = await overview(ctx, policy, card)
    if body.supervisor_id:
        require(body.supervisor_id in {p.id for p in visible.people}, 409, "roster_changed")
    if body.cover_id:
        require(await cover_allowed(ctx, visible.projects, body.cover_id), 404, "unavailable")
    await ctx.db.run(
        """INSERT INTO space.division_details(workspace_id,space_id)
        VALUES(org.scope(),:id) ON CONFLICT DO NOTHING""",
        id=card.id,
    )
    row = await ctx.db.one(
        "SELECT version FROM space.division_details WHERE space_id=:id FOR UPDATE", id=card.id
    )
    check_version(row["version"], body.base_version)
    await ctx.db.run(
        """UPDATE space.division_details SET version=version+1,
         supervisor_id=:supervisor_id,symbol=:symbol,description=:description,
         code=:code,color=:color,show_score=:show_score,cover_id=CASE WHEN :replace THEN :cover_id ELSE cover_id END
         WHERE space_id=:id""",
        id=card.id,
        replace="cover_id" in body.model_fields_set,
        **body.model_dump(include=set(Appearance.model_fields)),
    )
    saved = await ctx.commit_record(
        "saveDivisionDetails",
        inputs,
        subject=card.id,
        space_id=card.id,
        version=str(row["version"] + 1),
    )
    return ctx.result(saved, saved)


@router.put("/spaces/{space}/people-order", operation_id="orderPeople")
async def order_people(ctx: Ctx, space: Id, body: PeopleOrder) -> Result[Receipt]:
    policy = await load_policy(ctx)
    card = await resolve(ctx, policy, space=space)
    require(card.can_order)
    inputs = (space, body.model_dump(mode="json"))
    old = await ctx.previous("orderPeople", inputs)
    if old:
        return ctx.result(old, old)
    check_version(card.people_version, body.base_version)
    require(len(set(body.person_ids)) == len(body.person_ids), 422, "duplicate_person")
    require(
        set(body.person_ids) == {p.id for p in await roster(ctx, policy, card)},
        409,
        "roster_changed",
    )
    await ctx.db.run("DELETE FROM space.people_order WHERE space_id=:s", s=space)
    await ctx.db.run(
        """INSERT INTO space.people_order(workspace_id,space_id,person_id,position)
        SELECT org.scope(),:s,p,n FROM unnest(CAST(:people AS uuid[])) WITH ORDINALITY AS a(p,n)""",
        s=space,
        people=body.person_ids,
    )
    head = await ctx.db.one(
        "UPDATE space.spaces SET people_version=people_version+1 WHERE id=:s RETURNING people_version",
        s=space,
    )
    receipt = await ctx.commit_record(
        "orderPeople", inputs, subject=space, space_id=space, version=str(head["people_version"])
    )
    return ctx.result(receipt, receipt)


async def listing_impact(ctx: Context, body: Listing) -> Impact:
    policy = await load_policy(ctx)
    card = await resolve(ctx, policy, team=body.division_id)
    require(card.can_list_projects)
    project = summary(ctx, policy, body.project_id)
    found = await ctx.db.optional(
        "SELECT 1 FROM space.team_listings WHERE team_id=:t AND project_id=:p",
        t=body.division_id,
        p=body.project_id,
    )
    require(bool(found) != body.listed, 409, "listing_changed")
    return Impact(
        title=("List project in " if body.listed else "Remove listing from ") + card.name,
        effects=[
            project.path,
            "Only people with existing project access can follow this link.",
            "Project access stays unchanged.",
        ],
    )


async def apply_listing(ctx: Context, body: Listing) -> None:
    if body.listed:
        await ctx.db.run(
            "INSERT INTO space.team_listings(workspace_id,team_id,project_id,added_by) VALUES(org.scope(),:t,:p,org.actor())",
            t=body.division_id,
            p=body.project_id,
        )
    else:
        await ctx.db.run(
            "DELETE FROM space.team_listings WHERE team_id=:t AND project_id=:p",
            t=body.division_id,
            p=body.project_id,
        )
