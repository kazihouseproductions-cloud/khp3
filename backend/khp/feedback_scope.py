"""Feedback audiences only include people who can open the exact cut and its review tab."""

from typing import Literal
from uuid import UUID

from .core import Context, Model, require
from .message_links import audience
from .policy import load_policy
from .tool_access import matrix

Mode = Literal["hour", "manual", "immediate"]


class PolicySetting(Model):
    version: str = "0"
    mode: Mode = "hour"


class Reviewer(Model):
    id: UUID
    name: str


class ReviewAccess(Model):
    comment: bool
    approve: bool
    complete: bool
    export: bool
    share: bool
    project_delivery: bool
    assign: bool
    members: list[Reviewer]
    dispatch: PolicySetting


async def review_access(ctx: Context, document: UUID, project: UUID) -> ReviewAccess | None:
    policy = await load_policy(ctx)
    config = await matrix(ctx, policy, project)
    project_members = audience(policy, project)
    people = []
    for person in project_members:
        grants = {r.tab: r for r in config.resolve(person)}
        if all(grants[t].level != "off" for t in ("flow/edit", "flow/view", "flow/review")):
            people.append(Reviewer(id=person, name=policy.people[person]["display_name"]))
    if not any(p.id == ctx.person for p in people):
        return None
    grant = next(g for g in config.resolve(ctx.person) if g.tab == "flow/review")
    setting = await ctx.db.optional(
        "SELECT version::text,mode FROM studio.dispatch_policies WHERE document_id=:d AND actor=org.actor()",
        d=document,
    )
    active = not policy.project(ctx, project)["archived"]
    return ReviewAccess(
        comment=active and grant.comment,
        approve=active and grant.comment and ctx.user["key"] in {"admin", "executive"},
        complete=active and grant.comment and ctx.admin,
        export=active and grant.export,
        share=active and grant.share,
        assign=ctx.user["manage"],
        members=people,
        project_delivery=len(people) == len(project_members),
        dispatch=PolicySetting.model_validate(dict(setting)) if setting else PolicySetting(),
    )


async def access(ctx: Context, document: UUID, write: bool = False) -> ReviewAccess:
    await load_policy(ctx)
    doc = await ctx.db.one(
        "SELECT project_id FROM studio.documents WHERE id=:d AND kind='cut' AND project_id IS NOT NULL",
        d=document,
    )
    result = await review_access(ctx, document, doc["project_id"])
    require(result, 404, "unavailable")
    assert result
    require(not write or result.comment)
    return result
