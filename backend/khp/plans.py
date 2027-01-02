"""Private project plans. Validate and apply the pinned graph under the workspace lock."""

from graphlib import CycleError, TopologicalSorter
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import RowMapping

from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Problem,
    Result,
    Version,
    business_date,
    check_version,
    fingerprint,
    require,
)
from .delegations import effective, manager, reviewer
from .policy import Policy, load_policy
from .reviews import Page, Proposal, page
from .schedule import Reason
from .tasks import CreateTask, Task, Title, command, find, insert_task, record_history, update

router = APIRouter(tags=["project plans"])
PlanState = Literal["draft", "pending", "returned", "approved", "published"]


class PlanItem(Model):
    item_id: Id
    title: Title
    brief: str = Field(default="", max_length=8000)
    owner_id: Id | None = None
    parent_item_id: Id | None = None
    start_date: Day | None = None
    due_date: Day | None = None
    task_id: Id | None = None
    task_version: Version | None = None


class NewPlan(Model):
    name: Name
    items: list[PlanItem] = Field(default_factory=list, max_length=100)


class SavePlan(NewPlan, Proposal):
    pass


class RoutePlan(Proposal):
    reviewer: Id


class PlanDecision(Proposal):
    plan_id: Id
    ticket_version: Version
    decision: Literal["approve", "return"]
    response: Reason | None = None


class PublishPlan(Proposal):
    digest: str = Field(pattern="^[a-f0-9]{64}$")
    expected: dict[Id, Version] = Field(max_length=100)


class PlanList(Page):
    state: PlanState | None = None
    author: Id | None = None


class PlanCard(Model):
    id: UUID
    project_id: UUID
    space_id: UUID
    author: UUID
    name: str
    state: PlanState
    version: str
    reviewer: UUID | None
    review_id: UUID | None
    review_version: str | None
    response: str | None
    can_edit: bool
    can_decide: bool
    can_publish: bool


class Plan(PlanCard):
    items: list[PlanItem]
    digest: str


async def authorized(ctx: Context, policy: Policy, row: RowMapping) -> bool:
    member = row["reviewer"]
    if not member:
        return False
    if not row["delegation_id"]:
        return manager(policy, row["project_id"], member)
    grant = await ctx.db.optional(
        "SELECT * FROM work.delegations WHERE id=:g", g=row["delegation_id"]
    )
    return bool(
        grant and "plan_final" in grant["kinds"] and effective(policy, grant, business_date())
    )


async def card(ctx: Context, policy: Policy, row: RowMapping) -> PlanCard | None:
    owner = row["author"] == ctx.person
    state = row["state"]
    valid = await authorized(ctx, policy, row)
    assigned = valid and row["reviewer"] == ctx.person
    if not (owner or assigned or state == "published"):
        return None
    return PlanCard(
        id=row["id"],
        space_id=row["space_id"],
        project_id=row["project_id"],
        name=row["name"],
        state=state,
        version=str(row["version"]),
        author=row["author"],
        reviewer=row["reviewer"],
        review_id=row["review_id"],
        review_version=str(row["review_version"]) if row["review_version"] else None,
        response=row["response"],
        can_edit=owner and state != "published",
        can_decide=assigned and state == "pending",
        can_publish=bool(
            ctx.user["manage"] and ((owner and state == "draft") or (state == "approved" and valid))
        ),
    )


async def visible(ctx: Context, policy: Policy, key: UUID) -> PlanCard:
    row = await ctx.db.one("SELECT * FROM work.plans WHERE id=:id", id=key)
    item = await card(ctx, policy, row)
    if not item:
        raise Problem(404, "unavailable")
    return item


async def detail(ctx: Context, policy: Policy, key: UUID) -> Plan:
    head = await visible(ctx, policy, key)
    records = await ctx.db.all(
        """SELECT item_id,title,brief,owner_id,parent_item_id,start_date,due_date,task_id,
        task_version::text task_version FROM work.plan_items WHERE plan_id=:id ORDER BY position""",
        id=key,
    )
    items = [PlanItem.model_validate(dict(row)) for row in records]
    digest = fingerprint(
        [head.id, head.version, head.name, [i.model_dump(mode="json") for i in items]]
    ).hex()
    return Plan(**head.model_dump(), items=items, digest=digest)


async def validate(
    ctx: Context, policy: Policy, space: UUID, project: UUID, items: list[PlanItem]
) -> list[PlanItem]:
    ids = {r.item_id: r for r in items}
    tasks: set[UUID] = set()
    graph: TopologicalSorter[UUID] = TopologicalSorter()
    require(len(ids) == len(items), 422, "duplicate_item")
    for item in items:
        require(
            not item.start_date or not item.due_date or item.start_date <= item.due_date,
            422,
            "invalid_dates",
        )
        require(
            item.owner_id is None or policy.visible(project, item.owner_id),
            422,
            "ineligible_assignee",
        )
        require((item.task_id is None) == (item.task_version is None), 422, "missing_task_version")
        graph.add(item.item_id)
        if item.parent_item_id:
            require(item.parent_item_id in ids, 422, "missing_parent")
            graph.add(item.item_id, item.parent_item_id)
        if item.task_id and item.task_version:
            require(item.task_id not in tasks, 422, "duplicate_task")
            tasks.add(item.task_id)
            current = await find(ctx, item.task_id, True)
            require(current.space_id == space, 404, "unavailable")
            check_version(current.version, item.task_version)
            require(
                not current.completed_at
                and not current.ticket
                and current.delivery not in ("pending", "approved"),
                409,
                "review_changed",
            )
            require(
                not item.parent_item_id
                and (item.owner_id, item.start_date, item.due_date)
                == (current.owner_id, current.start_date, current.due_date),
                409,
                "assignment_changed",
            )
    try:
        return [ids[k] for k in graph.static_order()]
    except CycleError:
        raise Problem(422, "plan_cycle") from None


async def replace_rows(ctx: Context, space: UUID, key: UUID, items: list[PlanItem]) -> None:
    await ctx.db.run("DELETE FROM work.plan_items WHERE plan_id=:key", key=key)
    for pos, row in enumerate(items):
        await ctx.db.run(
            """INSERT INTO work.plan_items(workspace_id,space_id,plan_id,position,item_id,
         title,brief,parent_item_id,owner_id,start_date,due_date,task_id,task_version)
         VALUES(org.scope(),:s,:key,:pos,:item_id,:title,:brief,:parent_item_id,:owner_id,:start_date,
            :due_date,:task_id,:version)""",
            s=space,
            key=key,
            pos=pos,
            version=int(row.task_version) if row.task_version else None,
            **row.model_dump(exclude={"task_version"}),
        )


async def commit(
    ctx: Context, policy: Policy, key: UUID, operation: str, inputs: object
) -> Result[Plan]:
    plan = await detail(ctx, policy, key)
    await ctx.db.run(
        """INSERT INTO work.plan_history(workspace_id,plan_id,version,actor,request_id,action,snapshot)
        VALUES(org.scope(),:id,:v,org.actor(),:rid,:op,CAST(:snapshot AS jsonb))""",
        id=key,
        v=int(plan.version),
        rid=ctx.request_id,
        op=operation,
        snapshot=plan.model_dump_json(exclude={"can_edit", "can_decide", "can_publish"}),
    )
    receipt = await ctx.commit_record(
        operation,
        inputs,
        subject=key,
        plan_id=key,
        project_id=plan.project_id,
        space_id=plan.space_id,
        version=plan.version,
    )
    return ctx.result(plan, receipt)


async def destination(ctx: Context, space: UUID, policy: Policy) -> UUID:
    row = await ctx.db.one(
        "SELECT project_id FROM space.spaces WHERE id=:s AND project_id IS NOT NULL", s=space
    )
    policy.project(ctx, row["project_id"])
    return UUID(str(row["project_id"]))


@router.get("/spaces/{space}/plans", operation_id="listPlans")
async def listing(
    ctx: Ctx, space: Id, query: Annotated[PlanList, Query()]
) -> Result[list[PlanCard]]:
    policy = await load_policy(ctx)
    await destination(ctx, space, policy)
    rows = await ctx.db.all(
        "SELECT * FROM work.plans WHERE space_id=:s ORDER BY updated_at DESC,id", s=space
    )
    results = []
    for row in rows:
        if (query.state and row["state"] != query.state) or (
            query.author and row["author"] != query.author
        ):
            continue
        item = await card(ctx, policy, row)
        if item:
            results.append(item)
    return page(ctx, query, results)


@router.get("/plans/{plan}", operation_id="getPlan")
async def read(ctx: Ctx, plan: Id) -> Result[Plan]:
    return ctx.result(await detail(ctx, await load_policy(ctx), plan))


@router.post("/spaces/{space}/plans", operation_id="createPlan", status_code=201)
async def create(ctx: Ctx, space: Id, body: NewPlan) -> Result[Plan]:
    policy = await load_policy(ctx)
    project = await destination(ctx, space, policy)
    inputs = command(space, body)
    prior = await ctx.previous("createPlan", inputs)
    if prior and prior.plan_id:
        return ctx.result(await detail(ctx, policy, prior.plan_id), prior)
    await validate(ctx, policy, space, project, body.items)
    record = await ctx.db.one(
        """INSERT INTO work.plans(workspace_id,space_id,project_id,author,name)
        VALUES(org.scope(),:s,:p,org.actor(),:name) RETURNING id""",
        s=space,
        p=project,
        name=body.name,
    )
    await replace_rows(ctx, space, record["id"], body.items)
    return await commit(ctx, policy, record["id"], "createPlan", inputs)


@router.patch("/plans/{plan}", operation_id="editPlan")
async def edit(ctx: Ctx, plan: Id, body: SavePlan) -> Result[Plan]:
    policy = await load_policy(ctx)
    head = await visible(ctx, policy, plan)
    inputs = command(plan, body)
    if prior := await ctx.previous("editPlan", inputs):
        return ctx.result(await detail(ctx, policy, plan), prior)
    require(head.can_edit)
    check_version(head.version, body.base_version)
    await validate(ctx, policy, head.space_id, head.project_id, body.items)
    await ctx.db.run(
        """UPDATE work.plans SET name=:name,version=version+1,updated_at=now(),state='draft',reviewer=NULL,
        review_id=NULL,review_version=NULL,delegation_id=NULL,response=NULL WHERE id=:key""",
        key=plan,
        name=body.name,
    )
    await replace_rows(ctx, head.space_id, plan, body.items)
    return await commit(ctx, policy, plan, "editPlan", inputs)


@router.post("/plans/{plan}/reviews", operation_id="reviewPlan")
async def send(ctx: Ctx, plan: Id, body: RoutePlan) -> Result[Plan]:
    policy = await load_policy(ctx)
    current = await detail(ctx, policy, plan)
    inputs = command(plan, body)
    if prior := await ctx.previous("reviewPlan", inputs):
        return ctx.result(current, prior)
    require(current.can_edit and body.reviewer != ctx.person)
    check_version(current.version, body.base_version)
    require(current.items, 422, "empty_plan")
    await validate(ctx, policy, current.space_id, current.project_id, current.items)
    grant = await reviewer(ctx, policy, current.project_id, body.reviewer, "plan_final")
    require(
        ctx.user["manage"] or manager(policy, current.project_id, body.reviewer),
        422,
        "manager_required",
    )
    await ctx.db.run(
        """UPDATE work.plans SET state='pending',reviewer=:member,review_id=gen_random_uuid(),
       review_version=version+1,delegation_id=:grant,response=NULL,updated_at=now(),version=version+1 WHERE id=:key""",
        member=body.reviewer,
        grant=grant,
        key=plan,
    )
    return await commit(ctx, policy, plan, "reviewPlan", inputs)


async def decide_plan(ctx: Context, key: UUID, body: PlanDecision) -> Result[Plan]:
    policy = await load_policy(ctx)
    plan = await detail(ctx, policy, body.plan_id)
    inputs = command(key, body)
    if prior := await ctx.previous("decideReview", inputs):
        return ctx.result(plan, prior)
    require(plan.reviewer == ctx.person)
    require(
        plan.can_decide and plan.review_id == key and plan.review_version == body.ticket_version,
        409,
        "review_changed",
    )
    check_version(plan.version, body.base_version)
    accept = body.decision == "approve"
    require(accept or body.response, 422, "response_required")
    if accept:
        await validate(ctx, policy, plan.space_id, plan.project_id, plan.items)
    await ctx.db.run(
        """UPDATE work.plans SET state=:state,response=:response,updated_at=now(),version=version+1
        WHERE id=:key""",
        key=plan.id,
        response=body.response,
        state="approved" if accept else "returned",
    )
    return await commit(ctx, policy, plan.id, "decideReview", inputs)


async def apply_item(
    ctx: Context, policy: Policy, plan: Plan, row: PlanItem, parent: UUID | None
) -> Task:
    if row.task_id:
        current = await find(ctx, row.task_id)
        changes = {"title": row.title, "brief": row.brief}
        if current.title == row.title and current.brief == row.brief:
            return current
        changed = await update(ctx, row.task_id, changes)
        await record_history(
            ctx,
            changed,
            "publishPlan",
            current.version,
            {"title": current.title, "brief": current.brief},
            {"plan_id": plan.id, **changes},
        )
        return changed
    proposal = CreateTask(
        title=row.title,
        brief=row.brief,
        owner_id=row.owner_id,
        start_date=row.start_date,
        due_date=row.due_date,
        parent_id=parent,
    )
    task = await insert_task(ctx, policy, plan.space_id, proposal)
    await record_history(
        ctx, task, "publishPlan", "0", {}, {"plan_id": plan.id, **proposal.model_dump(mode="json")}
    )
    return task


@router.post("/plans/{plan}/publish", operation_id="publishPlan")
async def publish(ctx: Ctx, plan: Id, body: PublishPlan) -> Result[Plan]:
    policy = await load_policy(ctx)
    current = await detail(ctx, policy, plan)
    inputs = command(plan, body)
    if prior := await ctx.previous("publishPlan", inputs):
        return ctx.result(current, prior)
    require(current.can_publish)
    check_version(current.version, body.base_version)
    expected = {r.task_id: r.task_version for r in current.items if r.task_id}
    require(
        current.items and current.digest == body.digest and body.expected == expected,
        409,
        "plan_changed",
    )
    ordered = await validate(ctx, policy, current.space_id, current.project_id, current.items)
    produced: dict[UUID, Task] = {}
    for row in ordered:
        parent = produced[row.parent_item_id].id if row.parent_item_id else None
        produced[row.item_id] = await apply_item(ctx, policy, current, row, parent)
    for row in current.items:
        item = produced[row.item_id]
        row.task_id = item.id
        row.task_version = item.version
    await replace_rows(ctx, current.space_id, plan, current.items)
    await ctx.db.run(
        "UPDATE work.plans SET version=version+1,updated_at=now(),state='published' WHERE id=:id",
        id=plan,
    )
    return await commit(ctx, policy, plan, "publishPlan", inputs)
