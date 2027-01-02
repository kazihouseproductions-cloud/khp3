"""Project and division teams inside People. A team never adds space membership."""

import json
from typing import Literal, get_args
from uuid import UUID, uuid4

from pydantic import Field

from .core import Context, Id, Model, Name, check_version, require
from .policy import load_policy
from .reviews import Impact, Proposal
from .security import normalize
from .tool_access import PRESETS, Position, Preset, Tab, TabGrant, describe, matrix

Level = Literal["Edit", "View", "Off"]


class Seat(Model):
    person_id: Id
    title: str = Field(max_length=80, default="")
    writer: Level = "View"
    flow: Level = "View"
    preset: Preset | Literal["Use module settings"] = "Use module settings"
    tabs: list[Tab] = Field(default_factory=list, max_length=21)


class CrewDetails(Model):
    name: Name
    visible: bool = True
    description: str = Field(max_length=8000, default="")
    symbol: str = Field(max_length=8, default="")
    lead: Id | None = None
    seats: list[Seat] = Field(max_length=500)


class Crew(CrewDetails):
    id: Id


class Change(Proposal):
    kind: Literal["space.team"]
    space_id: Id
    team_id: Id | None = None
    details: CrewDetails | None = None


async def read(ctx: Context, space: UUID, members: set[UUID]) -> list[Crew]:
    return (await read_spaces(ctx, {space: members}))[space]


async def read_spaces(ctx: Context, spaces: dict[UUID, set[UUID]]) -> dict[UUID, list[Crew]]:
    result: dict[UUID, list[Crew]] = {k: [] for k in spaces}
    for row in await ctx.db.all(
        """SELECT id,space_id,details FROM space.crews WHERE space_id=ANY(CAST(:ids AS uuid[]))
        AND retired_at IS NULL ORDER BY name_key,id""",
        ids=list(spaces),
    ):
        members = spaces[row["space_id"]]
        record = Crew.model_validate_json(json.dumps({**row["details"], "id": str(row["id"])}))
        record.seats = [seat for seat in record.seats if seat.person_id in members]
        if record.lead not in members:
            record.lead = None
        result[row["space_id"]].append(record)
    return result


def assignments(details: CrewDetails, team: UUID) -> list[Position]:
    # Seats add level grants only. Additional powers remain separately reviewed.
    result = []
    for seat in details.seats:
        leader = seat.person_id == details.lead
        tabs = (
            set(get_args(Tab))
            if leader or seat.preset == "Use module settings"
            else (set(seat.tabs) if seat.preset == "Custom" else PRESETS[seat.preset])
        )
        grants = []
        for tab in get_args(Tab):
            if tab not in tabs:
                continue
            level = "Edit" if leader else (seat.writer if tab.startswith("writer/") else seat.flow)
            grants.append(
                TabGrant(
                    tab=tab,
                    level="edit" if level == "Edit" else "view" if level == "View" else "off",
                )
            )
        # An empty custom preset explicitly assigns no tabs, not the unassigned default.
        if not grants:
            grants.append(TabGrant(tab="writer/write", level="off"))
        result.append(
            Position(
                id=uuid4(),
                crew_id=team,
                name=f"Team {team} · {seat.person_id}",
                preset="Custom",
                person_ids=[seat.person_id],
                grants=grants,
            )
        )
    return result


async def impact(ctx: Context, body: Change) -> Impact:
    from .locations import resolve, roster

    policy = await load_policy(ctx)
    card = await resolve(ctx, policy, space=body.space_id)
    require(card.can_order and card.kind != "general")
    check_version(ctx.workspace["policy"], body.base_version)
    people = {p.id: p.display_name for p in await roster(ctx, policy, card)}
    current = await read(ctx, card.id, set(people))
    prior = next((item for item in current if item.id == body.team_id), None)
    if body.team_id:
        require(prior, 404, "unavailable")
    subjects = {s.person_id for s in prior.seats} if prior else set()
    details = body.details
    effects = [card.name]
    if details:
        require(
            not any(
                t.id != body.team_id and normalize(t.name) == normalize(details.name)
                for t in current
            ),
            409,
            "team_name_taken",
        )
        members = {s.person_id for s in details.seats}
        require(len(members) == len(details.seats), 422, "duplicate_person")
        require(members <= set(people), 404, "unavailable")
        require(not details.lead or details.lead in members, 422, "invalid_lead")
        subjects.update(members)
        title = "Save team · " + details.name
        effects.append("In selectors" if details.visible else "Inside only")
        effects.append("Lead · " + (people[details.lead] if details.lead else "None"))
        for seat in details.seats:
            require(
                (not seat.tabs or seat.preset == "Custom")
                and len(set(seat.tabs)) == len(seat.tabs),
                422,
                "invalid_tabs",
            )
            effects.append(
                people[seat.person_id]
                + " · "
                + (seat.title or "Member")
                + (" · " + seat.preset if card.project_id else "")
            )
    else:
        require(prior, 422, "missing_team")
        assert prior
        title = "Remove team · " + prior.name
    if card.project_id:
        require(not policy.project(ctx, card.project_id)["archived"])
        old = await matrix(ctx, policy, card.project_id)
        new = old.model_copy(deep=True)
        if body.team_id:
            new.positions = [p for p in new.positions if p.crew_id != body.team_id]
        if details:
            new.positions.extend(assignments(details, body.team_id or uuid4()))
        for person in sorted(subjects):
            changes = [
                f"{a.tab} {describe(a)} → {describe(b)}"
                for a, b in zip(old.resolve(person), new.resolve(person), strict=True)
                if describe(a) != describe(b)
            ]
            effects.append(people[person] + " · " + (", ".join(changes) or "No effective change"))
    else:
        effects.append("Division positions do not change project access.")
    return Impact(title=title, effects=effects)


async def assign_crew(
    ctx: Context, task: UUID, space: UUID, crew: UUID | None, owner: UUID | None
) -> None:
    if crew:
        require(owner, 422, "missing_owner")
        require(
            await ctx.db.optional(
                """SELECT id FROM space.crews c WHERE c.id=:id AND c.space_id=:s
             AND c.retired_at IS NULL AND (c.details->>'visible')::boolean
             AND EXISTS(SELECT FROM jsonb_array_elements(c.details->'seats') seat WHERE seat->>'person_id'=:p)""",
                s=space,
                id=crew,
                p=str(owner),
            ),
            409,
            "team_changed",
        )
    await ctx.db.run("DELETE FROM work.crew_assignments WHERE task_id=:task", task=task)
    if crew:
        await ctx.db.run(
            """INSERT INTO work.crew_assignments(workspace_id,space_id,task_id,crew_id)
            VALUES(org.scope(),:s,:task,:crew)""",
            s=space,
            task=task,
            crew=crew,
        )


async def prune_crew_tasks(ctx: Context, crew: UUID, task: UUID | None = None) -> None:
    await ctx.db.run(
        """DELETE FROM work.crew_assignments ca WHERE ca.crew_id=:id
        AND (CAST(:task AS uuid) IS NULL OR ca.task_id=:task)
        AND NOT EXISTS(SELECT FROM space.crews c JOIN work.task_assignees a ON a.workspace_id=c.workspace_id
            AND a.task_id=ca.task_id AND a.ended_at IS NULL AND a.primary_owner
            CROSS JOIN LATERAL jsonb_array_elements(c.details->'seats') seat
            WHERE c.id=ca.crew_id AND c.retired_at IS NULL AND seat->>'person_id'=a.person_id::text)""",
        id=crew,
        task=task,
    )


async def apply(ctx: Context, body: Change) -> None:
    from .locations import resolve

    card = await resolve(ctx, await load_policy(ctx), space=body.space_id)
    team = body.team_id or uuid4()
    if body.details:
        cmd = (
            """UPDATE space.crews SET details=CAST(:data AS jsonb),name_key=:key
             WHERE space_id=:s AND id=:id AND retired_at IS NULL"""
            if body.team_id
            else """INSERT INTO space.crews(workspace_id,space_id,id,name_key,details)
             VALUES(org.scope(),:s,:id,:key,CAST(:data AS jsonb))"""
        )
        await ctx.db.run(
            cmd,
            s=card.id,
            id=team,
            key=normalize(body.details.name),
            data=body.details.model_dump_json(),
        )
    else:
        await ctx.db.run(
            "UPDATE space.crews SET retired_at=now() WHERE space_id=:s AND id=:id",
            s=card.id,
            id=team,
        )
    if not card.project_id:
        return
    project = card.project_id
    await prune_crew_tasks(ctx, team)
    # Keep direct grants and independent positions out of this replacement.
    for table in ("tool_members", "module_grants"):
        await ctx.db.run(
            f"""DELETE FROM space.{table} m USING space.tool_groups t
            WHERE t.project_id=:p AND t.crew_id=:id AND t.retired_at IS NULL
            AND m.workspace_id=t.workspace_id AND m.project_id=t.project_id AND m.position_id=t.id""",
            p=project,
            id=team,
        )
    await ctx.db.run(
        """UPDATE space.tool_groups SET retired_at=now()
        WHERE project_id=:p AND crew_id=:id AND retired_at IS NULL""",
        p=project,
        id=team,
    )
    positions = assignments(body.details, team) if body.details else []
    if positions:
        data = json.dumps(
            [
                {
                    "id": str(pos.id),
                    "name": pos.name,
                    "key": normalize(pos.name),
                    "person": str(pos.person_ids[0]),
                    "grants": [{"tab": g.tab, "level": g.level} for g in pos.grants],
                }
                for pos in positions
            ]
        )
        await ctx.db.run(
            """INSERT INTO space.tool_groups(workspace_id,project_id,id,name,name_key,preset,crew_id)
            SELECT org.scope(),:p,id,name,key,'Custom',:crew FROM
              jsonb_to_recordset(CAST(:data AS jsonb)) AS r(id uuid,name text,key text)""",
            p=project,
            crew=team,
            data=data,
        )
        await ctx.db.run(
            """INSERT INTO space.tool_members(workspace_id,project_id,position_id,person_id)
            SELECT org.scope(),:p,id,person FROM jsonb_to_recordset(CAST(:data AS jsonb))
            AS r(id uuid,person uuid)""",
            p=project,
            data=data,
        )
        await ctx.db.run(
            """INSERT INTO space.module_grants(workspace_id,project_id,position_id,tab,level,
                comment,upload,create_module,share,export)
            SELECT org.scope(),:p,r.id,g.tab,g.level,false,false,false,false,false
            FROM jsonb_to_recordset(CAST(:data AS jsonb)) AS r(id uuid,grants jsonb)
            CROSS JOIN LATERAL jsonb_to_recordset(r.grants) AS g(tab text,level text)""",
            p=project,
            data=data,
        )
    await ctx.db.run(
        """INSERT INTO space.tool_history VALUES(org.scope(),:p,org.actor(),:rid,CAST(:applied AS jsonb),now())""",
        p=project,
        rid=ctx.request_id,
        applied=json.dumps({"team_id": str(team), "change": body.model_dump(mode="json")}),
    )
