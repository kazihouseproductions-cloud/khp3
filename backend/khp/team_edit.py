"""The original Admin form reviews a name, roster and project listings together."""

from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from .core import Context, Id, Model, Name, require
from .locations import Listing, apply_listing
from .policy import Policy
from .reviews import Proposal


class RosterEntry(Model):
    person_id: Id
    position: Literal["none", "member", "lead"]


class ProjectListing(Model):
    project_id: Id
    listed: bool


class TeamEdit(Proposal):
    kind: Literal["team.edit"]
    team_id: Id | None
    name: Name
    team_kind: Literal["department", "group"]
    roster: list[RosterEntry] = Field(default_factory=list, max_length=500)
    listings: list[ProjectListing] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def unique(self) -> "TeamEdit":
        if len({row.person_id for row in self.roster}) != len(self.roster):
            raise ValueError("A person can only have one position")
        if len({row.project_id for row in self.listings}) != len(self.listings):
            raise ValueError("List a project only once")
        return self


class TeamArchive(Proposal):
    kind: Literal["team.archive"]
    team_id: Id


async def describe_team(
    ctx: Context, policy: Policy, body: TeamEdit | TeamArchive
) -> tuple[str, list[str]]:
    team = body.team_id
    existing = (
        await ctx.db.one(
            "SELECT kind,name FROM org.teams WHERE id=:t AND archived_at IS NULL", t=team
        )
        if team
        else None
    )
    if isinstance(body, TeamArchive):
        assert existing
        require(
            not await ctx.db.optional(
                """SELECT 1 WHERE EXISTS(SELECT FROM org.team_members WHERE team_id=:t)
            OR EXISTS(SELECT FROM space.project_rules WHERE team_id=:t AND ended_at IS NULL)""",
                t=team,
            ),
            409,
            "team_in_use",
        )
        return "Archive " + existing["name"], [
            "Remove this team from active divisions and account choices.",
            "Keep its workspace, project listings and history.",
        ]
    require(not existing or existing["kind"] == body.team_kind, 409, "team_kind_changed")
    duplicate = await ctx.db.optional("SELECT id FROM org.teams WHERE name=:name", name=body.name)
    require(not duplicate or duplicate["id"] == team, 409, "team_name_taken")
    effects = []
    if not existing:
        effects.append("Create a " + body.team_kind + " and its division workspace.")
    elif existing["name"] != body.name:
        effects.append("Rename " + existing["name"] + " to " + body.name + ".")
    positions = (
        await ctx.db.all("SELECT person_id,lead FROM org.team_members WHERE team_id=:t", t=team)
        if team
        else []
    )
    previous = {r["person_id"]: "lead" if r["lead"] else "member" for r in positions}
    for edit in body.roster:
        person = edit.person_id
        role = edit.position
        old = previous.get(person, "none")
        require(old != role, 409, "membership_changed")
        active = policy.people.get(person)
        if active:
            name = active["display_name"]
            home = active["department_id"]
        else:
            require(old != "none" and role == "none", 422, "ineligible_member")
            account = await ctx.db.one(
                """SELECT p.display_name,m.department_id FROM org.memberships m
                JOIN org.people p ON p.id=m.person_id WHERE m.person_id=:p""",
                p=person,
            )
            home = account["department_id"]
            name = account["display_name"]
        effects.append(f"{name} · {old} → {role}")
        groups = policy.teams.setdefault(person, set())
        if role == "none":
            assert team
            groups.discard(team)
            effects.append(
                "Remove workspace and conversation membership. Clear this division's active planning rows."
            )
            if home == team:
                effects.append("Clear the home department for " + name + ".")
        elif team:
            groups.add(team)
        if old == "none":
            effects.append("Grant the division workspace and its conversation history.")
        if "lead" in {old, role}:
            effects.append(
                ("Grant" if role == "lead" else "Remove")
                + " leadership and division summary rights."
            )
        if role != "none" and body.team_kind == "department" and (not team or home != team):
            if home:
                previous_team = await ctx.db.one("SELECT name FROM org.teams WHERE id=:t", t=home)
                effects.append(
                    f"Transfer {name} from {previous_team['name']} and clear that division's active planning rows and membership."
                )
                groups.discard(home)
            else:
                effects.append(f"Set {body.name} as the home department for {name}.")
    listed = (
        {
            r["project_id"]
            for r in await ctx.db.all(
                "SELECT project_id FROM space.team_listings WHERE team_id=:t", t=team
            )
        }
        if team
        else set()
    )
    for item in body.listings:
        policy.project(ctx, item.project_id)
        require((item.project_id in listed) != item.listed, 409, "listing_changed")
        effects.append(
            ("List " if item.listed else "Remove listing for ") + policy.path(item.project_id)
        )
    if body.listings:
        effects.append("Only people who already have project access can follow a listing.")
    require(effects, 409, "team_unchanged")
    return ("Edit " if existing else "Create ") + body.name, effects


async def save_position(
    ctx: Context,
    team: UUID,
    person: UUID,
    position: str,
    old: str,
    previous_home: UUID | None = None,
    new_home: UUID | None = None,
) -> None:
    db = ctx.db
    if position == "none":
        await db.run(
            "DELETE FROM org.team_members WHERE person_id=:p AND team_id=:t", p=person, t=team
        )
    else:
        await db.run(
            """INSERT INTO org.team_members(workspace_id,team_id,person_id,lead)
            VALUES(org.scope(),:t,:p,:lead) ON CONFLICT(workspace_id,team_id,person_id)
            DO UPDATE SET lead=excluded.lead""",
            p=person,
            t=team,
            lead=position == "lead",
        )
    await db.run(
        """INSERT INTO org.team_history(workspace_id,team_id,person_id,actor,request_id,previous,new_position,previous_home,new_home)
        VALUES(org.scope(),:t,:p,org.actor(),:r,:old,:role,:prior,:next)""",
        t=team,
        p=person,
        r=ctx.request_id,
        old=old,
        role=position,
        prior=previous_home,
        next=new_home,
    )


async def apply_team(ctx: Context, body: TeamEdit | TeamArchive) -> None:
    db = ctx.db
    team = body.team_id
    if isinstance(body, TeamArchive):
        await db.run("UPDATE org.teams SET archived_at=now() WHERE id=:t", t=team)
        return
    if not team:
        new = await db.one(
            "INSERT INTO org.teams(workspace_id,name,kind) VALUES(org.scope(),:n,:k) RETURNING id",
            n=body.name,
            k=body.team_kind,
        )
        team = new["id"]
        await db.run(
            "INSERT INTO space.spaces(workspace_id,team_id) VALUES(org.scope(),:t)", t=team
        )
    else:
        await db.run("UPDATE org.teams SET name=:name WHERE id=:t", name=body.name, t=team)
    assert team
    for edit in body.roster:
        person = edit.person_id
        membership = await db.one(
            """SELECT m.department_id,tm.lead,old.lead AS home_lead FROM org.memberships m
            LEFT JOIN org.team_members tm ON tm.person_id=m.person_id AND tm.team_id=:t
            LEFT JOIN org.team_members old ON old.person_id=m.person_id AND old.team_id=m.department_id
            WHERE m.person_id=:p""",
            p=person,
            t=team,
        )
        home = membership["department_id"]
        next_home = home
        if body.team_kind == "department":
            if edit.position != "none":
                next_home = team
            elif team == home:
                next_home = None
        if home != next_home:
            await db.run(
                "UPDATE org.memberships SET department_id=:home WHERE person_id=:p",
                home=next_home,
                p=person,
            )
            if home and home != team:
                await save_position(
                    ctx,
                    home,
                    person,
                    "none",
                    "lead" if membership["home_lead"] else "member",
                    home,
                    next_home,
                )
        old = "none" if membership["lead"] is None else ("lead" if membership["lead"] else "member")
        await save_position(ctx, team, person, edit.position, old, home, next_home)
    for item in body.listings:
        await apply_listing(
            ctx,
            Listing(
                kind="division.listings",
                base_version=body.base_version,
                division_id=team,
                project_id=item.project_id,
                listed=item.listed,
            ),
        )
