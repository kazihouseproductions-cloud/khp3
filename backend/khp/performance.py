"""Member directory and delivery timing. No private cases, monetary data or reader evidence."""

from collections import defaultdict
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints, model_validator

from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Result,
    Version,
    business_date,
    check_version,
    require,
)
from .policy import Policy, load_policy
from .tasks import Filters, Task, filtered_tasks

router = APIRouter(tags=["people"])
Justification = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]
Edit = Literal["exclude", "forgive", "override", "reverse"]


@router.get("/members/{person}/tasks", operation_id="getMemberWork")
async def member_work(
    ctx: Ctx, person: Id, query: Annotated[Filters, Query()]
) -> Result[list[Task]]:
    await ctx.db.one(
        """SELECT m.person_id FROM org.memberships m JOIN auth.accounts a ON a.person_id=m.person_id
        WHERE m.active AND NOT a.suspended AND m.person_id=:p""",
        p=person,
    )
    require(query.contributor_id in (None, person), 422, "invalid_scope")
    return await filtered_tasks(
        ctx, query.model_copy(update={"contributor_id": person}), project_only=True
    )


class Period(Model):
    start: Day | None = None
    end: Day | None = None

    @model_validator(mode="after")
    def interval(self) -> "Period":
        if self.start and self.end and self.start > self.end:
            raise ValueError("Invalid interval")
        return self


class Measures(Period):
    task_id: Id | None = None


class Compare(Period):
    person_ids: list[Id] = Field(min_length=2, max_length=20)


class RatingCommand(Model):
    effective: Day
    score: int = Field(ge=0, le=100)
    reason: Justification
    base_version: Version


class AdjustmentCommand(Model):
    round_id: Id
    kind: Edit
    reason: Justification
    value: int | None = Field(default=None, ge=0, le=110)
    base_version: Version
    task_version: Version


class Rating(Model):
    effective: date
    score: int
    actor: UUID
    reason: str
    version: str
    created_at: datetime


class AdjustmentHistory(Model):
    kind: Edit
    previous: int | None
    result: int | None
    actor: UUID
    reason: str
    version: str
    created_at: datetime


class Attempt(Model):
    round_id: UUID
    number: int
    submitted: date
    due: date
    original: int
    score: int | None
    version: str
    adjustments: list[AdjustmentHistory]


class TaskScoreEvent(Model):
    round_id: UUID
    actor: UUID
    scoring_due: date | None
    override: int | None
    reason: str
    version: str
    created_at: datetime
    result: int | None


class FinalScore(Model):
    person_id: Id
    base_version: Version
    task_version: Version
    rounds: dict[Id, Version]
    excluded: list[Id]
    scoring_due: Day | None
    override: int | None = Field(ge=0, le=110)
    reason: Justification


class TimedTask(Model):
    scoring: list[TaskScoreEvent] = Field(default_factory=list)
    scoring_version: str = "1"
    task_id: UUID
    title: str
    task_version: str
    attempts: list[Attempt]
    score: int | None


class Overview(Model):
    original_average: int | None = None
    person_id: UUID
    display_name: str
    average: int | None
    count: int
    attempts: int
    early: int
    on_time: int
    late: int
    excluded: int
    revised: int
    manual: int | None
    equation: Literal[1] = 1


class Performance(Overview):
    tasks: list[TimedTask]
    ratings: list[Rating]
    version: str
    can_rate: bool
    can_adjust: bool


def score(submitted: date, due: date) -> int:
    late = (submitted - due).days
    return 110 if late < 0 else max(0, 100 - 10 * late)


def mean(values: list[int | None]) -> int | None:
    rated = [v for v in values if v is not None]
    return (sum(rated) * 2 + len(rated)) // (2 * len(rated)) if rated else None


def final_score(attempts: list[Attempt], due: date | None, override: int | None) -> int | None:
    if override is not None:
        return override
    values = [a.score for a in attempts]
    if due and values[-1] is not None:
        values[-1] = score(attempts[-1].submitted, due)
    return mean(values)


async def summary(ctx: Context, policy: Policy, person: UUID, query: Measures) -> Performance:
    require(person in policy.people, 404, "unavailable")
    await ctx.db.one("SELECT person_id FROM attendance.summary_scope WHERE person_id=:p", p=person)
    rows = await ctx.db.all(
        """SELECT t.id AS task,t.title,t.version::text,d.id AS round_id,d.number,d.due_date,
          (d.submitted_at AT TIME ZONE 'Asia/Dhaka')::date AS submitted
          FROM work.tasks t JOIN work.delivery_rounds d ON t.id=d.task_id AND t.workspace_id=d.workspace_id
          WHERE d.owner_id=:p AND t.project_id IS NOT NULL AND t.recycled_at IS NULL AND t.completed_at IS NOT NULL
            AND (CAST(:task AS uuid) IS NULL OR t.id=:task)
            AND (CAST(:start AS date) IS NULL OR (d.submitted_at AT TIME ZONE 'Asia/Dhaka')::date>=:start)
            AND (CAST(:end AS date) IS NULL OR (d.submitted_at AT TIME ZONE 'Asia/Dhaka')::date<=:end)
            AND NOT EXISTS(SELECT FROM work.tasks c WHERE c.parent_id=t.id AND c.recycled_at IS NULL)
          ORDER BY t.completed_at DESC,t.id,d.number""",
        p=person,
        task=query.task_id,
        start=query.start,
        end=query.end,
    )
    require(query.task_id is None or rows, 404, "unavailable")
    adjustments = await ctx.db.all(
        """SELECT round_id,actor,version::text,kind,previous,result,reason,created_at
       FROM staff.score_adjustments a WHERE person_id=:p AND round_id=ANY(:rounds) ORDER BY a.version""",
        p=person,
        rounds=[r["round_id"] for r in rows],
    )
    history: dict[UUID, list[AdjustmentHistory]] = defaultdict(list)
    for adj in adjustments:
        history[adj["round_id"]].append(
            AdjustmentHistory(**{k: adj[k] for k in AdjustmentHistory.model_fields})
        )
    tasks: dict[UUID, TimedTask] = {}
    for r in rows:
        raw = score(r["submitted"], r["due_date"])
        edits = history[r["round_id"]]
        attempt = Attempt(
            round_id=r["round_id"],
            number=r["number"],
            submitted=r["submitted"],
            due=r["due_date"],
            original=raw,
            score=edits[-1].result if edits else raw,
            version=edits[-1].version if edits else "1",
            adjustments=edits,
        )
        task = tasks.setdefault(
            r["task"],
            TimedTask(
                task_id=r["task"],
                title=r["title"],
                task_version=r["version"],
                attempts=[],
                score=None,
            ),
        )
        task.attempts.append(attempt)
    if tasks:
        for event in await ctx.db.all(
            """SELECT task_id,round_id,actor,scoring_due,override,reason,version::text,created_at,result
          FROM staff.task_scoring WHERE person_id=:p AND task_id=ANY(CAST(:ids AS uuid[])) ORDER BY version::bigint""",
            p=person,
            ids=list(tasks),
        ):
            item = tasks[event["task_id"]]
            item.scoring_version = event["version"]
            item.scoring.append(
                TaskScoreEvent(**{k: event[k] for k in TaskScoreEvent.model_fields})
            )
    for task in tasks.values():
        rule = (
            task.scoring[-1]
            if task.scoring and task.scoring[-1].round_id == task.attempts[-1].round_id
            else None
        )
        task.score = final_score(
            task.attempts, rule.scoring_due if rule else None, rule.override if rule else None
        )
    ratings = [
        Rating.model_validate(dict(r))
        for r in await ctx.db.all(
            """SELECT actor,version::text,score,effective,reason,created_at
       FROM staff.rating_events e WHERE person_id=:p ORDER BY effective DESC,e.version DESC""",
            p=person,
        )
    ]
    cutoff = min(query.end or business_date(), business_date())
    can_adjust = person != ctx.person and ctx.user["manage"]
    all_attempts = [attempt for item in tasks.values() for attempt in item.attempts]
    eligible = [attempt for attempt in all_attempts if attempt.score is not None]
    return Performance(
        person_id=person,
        display_name=policy.people[person]["display_name"],
        can_rate=can_adjust or person in policy.reports.get(ctx.person, set()),
        can_adjust=can_adjust,
        manual=next((r.score for r in ratings if r.effective <= cutoff), None),
        ratings=[
            r
            for r in ratings
            if (not query.start or r.effective >= query.start)
            and (not query.end or r.effective <= query.end)
        ],
        version=str(max((int(r.version) for r in ratings), default=1)),
        tasks=list(tasks.values()),
        average=mean([t.score for t in tasks.values()]),
        original_average=mean([mean([a.original for a in t.attempts]) for t in tasks.values()]),
        count=sum(t.score is not None for t in tasks.values()),
        attempts=len(eligible),
        early=sum(a.submitted < a.due for a in eligible),
        on_time=sum(a.submitted == a.due for a in eligible),
        late=sum(a.submitted > a.due for a in eligible),
        excluded=len(all_attempts) - len(eligible),
        revised=sum(bool(a.adjustments) for a in all_attempts),
    )


@router.get("/performance/{person}", operation_id="getPerformance")
async def get_performance(
    ctx: Ctx, person: Id, query: Annotated[Measures, Query()]
) -> Result[Performance]:
    return ctx.result(await summary(ctx, await load_policy(ctx), person, query))


async def comparison(ctx: Context, body: Compare) -> list[Overview]:
    require(len(set(body.person_ids)) == len(body.person_ids), 422, "duplicate_member")
    policy = await load_policy(ctx)
    result = []
    for person in body.person_ids:
        info = await summary(ctx, policy, person, Measures(start=body.start, end=body.end))
        result.append(Overview(**info.model_dump(include=set(Overview.model_fields))))
    return result


@router.post("/performance/comparisons", operation_id="comparePerformance")
async def compare(ctx: Ctx, body: Compare) -> Result[list[Overview]]:
    return ctx.result(await comparison(ctx, body))


@router.post("/performance/{person}/ratings", operation_id="recordRating")
async def rate(ctx: Ctx, person: Id, body: RatingCommand) -> Result[Performance]:
    policy = await load_policy(ctx)
    info = await summary(ctx, policy, person, Measures())
    require(info.can_rate)
    inputs = (person, body.model_dump(mode="json"))
    prior = await ctx.previous("recordRating", inputs)
    if prior:
        return ctx.result(info, prior)
    check_version(info.version, body.base_version)
    version = int(info.version) + 1
    await ctx.db.run(
        """INSERT INTO staff.rating_events(workspace_id,person_id,actor,version,score,reason,effective)
        VALUES(org.scope(),:p,org.actor(),:v,:score,:reason,:effective)""",
        p=person,
        v=version,
        score=body.score,
        reason=body.reason,
        effective=body.effective,
    )
    receipt = await ctx.commit_record(
        "recordRating",
        inputs,
        person_id=person,
        version=str(version),
        subject=person,
        event="performance.changed",
    )
    return ctx.result(await summary(ctx, policy, person, Measures()), receipt)


@router.post("/tasks/{task}/score-adjustments", operation_id="adjustScore")
async def adjust(ctx: Ctx, task: Id, body: AdjustmentCommand) -> Result[Performance]:
    policy = await load_policy(ctx)
    row = await ctx.db.one(
        """SELECT d.owner_id,t.project_id FROM work.delivery_rounds d JOIN work.tasks t ON d.task_id=t.id
        AND d.workspace_id=t.workspace_id WHERE d.id=:r AND t.id=:t""",
        t=task,
        r=body.round_id,
    )
    person = row["owner_id"]
    query = Measures(task_id=task)
    info = await summary(ctx, policy, person, query)
    require(info.can_adjust)
    inputs = (task, body.model_dump(mode="json"))
    prior = await ctx.previous("adjustScore", inputs)
    if prior:
        return ctx.result(info, prior)
    current = info.tasks[0]
    check_version(current.task_version, body.task_version)
    attempt = next(a for a in current.attempts if a.round_id == body.round_id)
    check_version(attempt.version, body.base_version)
    require((body.kind == "override") == (body.value is not None), 422, "invalid_override")
    result = body.value
    if body.kind == "reverse":
        require(
            attempt.adjustments and attempt.adjustments[-1].kind != "reverse",
            409,
            "nothing_to_reverse",
        )
        result = attempt.adjustments[-1].previous
    elif body.kind == "forgive":
        require(attempt.score is not None and attempt.score < 100, 409, "no_late_penalty")
        result = 100
    require(result != attempt.score, 422, "unchanged")
    version = int(attempt.version) + 1
    await ctx.db.run(
        """INSERT INTO staff.score_adjustments(workspace_id,person_id,actor,task_id,round_id,version,kind,previous,result,reason,policy)
        VALUES(org.scope(),:p,org.actor(),:t,:r,:v,:k,:prev,:result,:reason,:policy)""",
        p=person,
        t=task,
        r=body.round_id,
        v=version,
        k=body.kind,
        prev=attempt.score,
        result=result,
        reason=body.reason,
        policy=ctx.workspace["policy"],
    )
    receipt = await ctx.commit_record(
        "adjustScore",
        inputs,
        person_id=person,
        task_id=task,
        project_id=row["project_id"],
        version=str(version),
        subject=task,
        event="performance.changed",
    )
    return ctx.result(await summary(ctx, policy, person, query), receipt)


@router.post("/tasks/{task}/final-score", operation_id="adjustFinalScore")
async def final_adjustment(ctx: Ctx, task: Id, body: FinalScore) -> Result[Performance]:
    policy = await load_policy(ctx)
    person = body.person_id
    info = await summary(ctx, policy, person, Measures(task_id=task))
    require(info.can_adjust)
    inputs = (task, body.model_dump(mode="json"))
    if previous := await ctx.previous("adjustFinalScore", inputs):
        return ctx.result(await summary(ctx, policy, person, Measures()), previous)
    current = info.tasks[0]
    check_version(current.task_version, body.task_version)
    check_version(current.scoring_version, body.base_version)
    require(
        body.rounds == {a.round_id: a.version for a in current.attempts}, 409, "attempts_changed"
    )
    excluded = set(body.excluded)
    require(
        len(excluded) == len(body.excluded) and excluded <= set(body.rounds),
        422,
        "invalid_attempts",
    )
    for attempt in current.attempts:
        omit = attempt.round_id in excluded
        if omit == (attempt.score is None):
            continue
        result = (
            None
            if omit
            else next(
                (a.previous for a in reversed(attempt.adjustments) if a.previous is not None),
                attempt.original,
            )
        )
        await ctx.db.run(
            """INSERT INTO staff.score_adjustments(workspace_id,person_id,actor,task_id,round_id,version,
            kind,previous,result,reason,policy) VALUES(org.scope(),:p,org.actor(),:t,:r,:v,:kind,:prior,:result,:reason,:policy)""",
            p=person,
            t=task,
            r=attempt.round_id,
            v=int(attempt.version) + 1,
            kind="exclude" if omit else "reverse",
            prior=attempt.score,
            result=result,
            reason=body.reason,
            policy=ctx.workspace["policy"],
        )
        attempt.score = result
    version = int(current.scoring_version) + 1
    await ctx.db.run(
        """INSERT INTO staff.task_scoring(workspace_id,person_id,task_id,round_id,version,scoring_due,
        override,actor,reason,result) VALUES(org.scope(),:p,:t,:r,:v,:day,:score,org.actor(),:reason,:result)""",
        p=person,
        t=task,
        r=current.attempts[-1].round_id,
        v=version,
        day=body.scoring_due,
        score=body.override,
        reason=body.reason,
        result=final_score(current.attempts, body.scoring_due, body.override),
    )
    project = (await ctx.db.one("SELECT project_id FROM work.tasks WHERE id=:id", id=task))[
        "project_id"
    ]
    receipt = await ctx.commit_record(
        "adjustFinalScore",
        inputs,
        person_id=person,
        task_id=task,
        project_id=project,
        version=str(version),
        subject=task,
        event="performance.changed",
    )
    return ctx.result(await summary(ctx, policy, person, Measures()), receipt)
