"""Project cost scopes are independent of production capabilities and Accounts."""

from typing import Literal
from uuid import UUID

from pydantic import model_validator

from .core import Context, Day, Id, Receipt, require
from .policy import Policy, load_policy
from .reviews import Impact, Proposal

Level = Literal["submit", "summary", "review", "manage"]
LEVELS: tuple[Level, ...] = ("submit", "summary", "review", "manage")


class CostGrant(Proposal):
    kind: Literal["cost.grant", "cost.revoke"]
    project_id: Id
    person_id: Id
    scope: Literal["summary", "review"] | None = None
    start: Day | None = None
    end: Day | None = None

    @model_validator(mode="after")
    def grant(self) -> "CostGrant":
        if self.kind == "cost.grant":
            if not self.scope or not self.start or (self.end and self.end <= self.start):
                raise ValueError("Choose a cost scope and non-empty period")
        elif self.scope or self.start or self.end:
            raise ValueError("A revocation applies to the current grant")
        return self


async def cost_impact(ctx: Context, policy: Policy, body: CostGrant) -> Impact:
    policy.project(ctx, body.project_id)
    require(ctx.admin and ctx.person != body.person_id)
    person = await ctx.db.one("SELECT display_name FROM org.people WHERE id=:p", p=body.person_id)
    row = await ctx.db.optional(
        """SELECT access,valid FROM finance.cost_grants
        WHERE project_id=:project AND person_id=:person AND revoked_at IS NULL""",
        project=body.project_id,
        person=body.person_id,
    )
    effects = [person["display_name"] + " · " + policy.path(body.project_id)]
    if row:
        effects.append(f"Remove {row['access']} grant · {row['valid']}")
    if body.kind == "cost.grant":
        require(policy.visible(body.project_id, body.person_id), 422, "ineligible_member")
        require(policy.people[body.person_id]["key"] not in ("admin", "executive"))
        effects.append(
            f"Grant {body.scope} from {body.start} until {body.end or 'revoked'} (end excluded)."
        )
        effects.append(
            "Detailed project costs, labor rates, receipts and decisions on other people's claims."
            if body.scope == "review"
            else "Totals only. No project cost breakdown or receipts."
        )
    else:
        require(row, 409, "grant_changed")
    effects.append("No change to project membership, budget management or Accounts.")
    return Impact(title="Change project cost access", effects=effects)


async def apply_cost_grant(ctx: Context, body: CostGrant) -> None:
    await ctx.db.run(
        """UPDATE finance.cost_grants SET revoked_at=now(),revoked_by=org.actor()
        WHERE project_id=:project AND person_id=:person AND revoked_at IS NULL""",
        project=body.project_id,
        person=body.person_id,
    )
    if body.kind == "cost.grant":
        await ctx.db.run(
            """INSERT INTO finance.cost_grants(workspace_id,project_id,person_id,issuer,access,valid)
           VALUES(org.scope(),:project,:person,org.actor(),:scope,daterange(:a,:b,'[)'))""",
            project=body.project_id,
            person=body.person_id,
            scope=body.scope,
            a=body.start,
            b=body.end,
        )


async def level(ctx: Context, project: UUID) -> Level:
    row = await ctx.db.one("SELECT finance.cost_level(:p) AS n", p=project)
    require(row["n"] >= 0, 404, "unavailable")
    return LEVELS[int(row["n"])]


async def scope(ctx: Context, project: UUID, minimum: Level = "submit") -> Policy:
    policy = await load_policy(ctx)
    policy.project(ctx, project)
    require(LEVELS.index(await level(ctx, project)) >= LEVELS.index(minimum))
    return policy


async def visible_receipt(ctx: Context, operation: str, receipt: Receipt) -> None:
    if not receipt.project_id:
        return
    detail = {"decideClaim", "reverseLedgerEntry"}
    management = {"setBudget", "decideBudget", "addLaborRate", "postLabor", "setEstimate"}
    if operation in detail or operation in management:
        needed = 3 if operation in management else 2
        require(LEVELS.index(await level(ctx, receipt.project_id)) >= needed, 404, "unavailable")
