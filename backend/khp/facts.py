"""Authorized task facts with optional title suggestions on a search miss."""

import re
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import Field, model_validator

from . import semantic
from .assistant import Panel, current, registry
from .core import Ctx, Id, Model, Problem, Result, Version, business_date, now, require, transaction
from .embedding import Query
from .policy import load_policy
from .semantic import SECRET
from .tasks import find

router = APIRouter(prefix="/ai", tags=["assistant"])


class Ask(Model):
    panel_id: Id
    action: Literal["ask", "close", "cancel_review"] = "ask"
    question: str | None = Field(default=None, min_length=1, max_length=1200, repr=False)
    task_id: Id | None = None
    task_version: Version | None = None

    @model_validator(mode="after")
    def fields(self) -> "Ask":
        if (self.action == "ask") != bool(self.question and self.question.strip()):
            raise ValueError("Question required only when asking")
        if self.task_version and not self.task_id:
            raise ValueError("Missing source")
        return self


class Citation(Model):
    project_id: UUID
    project: str
    task_id: UUID
    title: str
    version: str


class Answer(Model):
    request_id: UUID
    kind: Literal["empty", "fact", "clarify", "sources", "closed", "cancelled"]
    text: str
    as_of: datetime = Field(default_factory=now)
    citations: list[Citation] = Field(default_factory=list, max_length=5)
    total: int | None = None
    more: bool = False


STOP = {
    "a",
    "about",
    "active",
    "all",
    "an",
    "are",
    "assigned",
    "brief",
    "by",
    "can",
    "checklist",
    "completed",
    "corrections",
    "current",
    "date",
    "deadline",
    "detailed",
    "do",
    "done",
    "due",
    "exact",
    "for",
    "give",
    "has",
    "have",
    "how",
    "i",
    "in",
    "is",
    "it",
    "left",
    "list",
    "many",
    "me",
    "my",
    "of",
    "on",
    "open",
    "overdue",
    "owner",
    "owns",
    "please",
    "project",
    "remain",
    "remaining",
    "search",
    "short",
    "show",
    "status",
    "task",
    "tasks",
    "tell",
    "the",
    "this",
    "to",
    "was",
    "what",
    "when",
    "which",
    "who",
    "with",
}


def search_term(question: str) -> str:
    quoted = re.search(r'"([^"]{1,240})"', question)
    if quoted:
        return quoted[1].lower()
    tokens = re.findall(r"[a-z0-9_-]+", question.lower())
    return " ".join(word for word in tokens if word not in STOP)[:240]


async def lookup(ctx: Ctx, panel: Panel, body: Ask) -> Answer:
    policy = await load_policy(ctx)
    if panel.project:
        policy.project(ctx, panel.project)
    else:
        if not any(policy.visible(node, ctx.person) for node in policy.projects):
            return Answer(
                request_id=ctx.request_id,
                kind="empty",
                text="There are no projects in your current scope.",
            )
    query = (body.question or "").lower()
    require(not SECRET.search(query), 422, "sensitive_query")
    require(not panel.task or body.task_id in (None, panel.task), 404, "unavailable")
    selected = panel.task or body.task_id
    words = set(re.findall(r"[a-z]+", query))
    filters = {
        "project": panel.project,
        "today": business_date(),
        "open": bool(words & {"open", "active", "left", "remaining", "remain"}),
        "done": bool(words & {"completed", "done"}),
        "late": "overdue" in words,
        "mine": "my" in words,
        "term": search_term(query),
    }
    if "corrections" in words and not filters["term"]:
        filters["term"] = "correction"
    scope = """ FROM work.tasks t WHERE t.project_id IS NOT NULL AND t.recycled_at IS NULL
       AND (CAST(:project AS uuid) IS NULL OR t.project_id=:project)
       AND (NOT :open OR t.completed_at IS NULL) AND (NOT :done OR t.completed_at IS NOT NULL)
       AND (NOT :late OR (t.due_date<:today AND t.completed_at IS NULL))
       AND (NOT :mine OR EXISTS(SELECT FROM work.task_assignees a WHERE a.workspace_id=t.workspace_id
         AND a.task_id=t.id AND a.person_id=org.actor() AND a.ended_at IS NULL))
       AND (position(:term in lower(t.title))>0 OR EXISTS(SELECT FROM work.checklist_items i
          WHERE i.workspace_id=t.workspace_id AND i.task_id=t.id AND i.removed_at IS NULL AND position(:term in lower(i.label))>0))"""
    if not selected and ("count" in words or {"how", "many"} <= words) and "checklist" not in words:
        if filters["term"] == "count":
            filters["term"] = ""
        n = int((await ctx.db.one("SELECT count(*) n" + scope, **filters))["n"])
        return Answer(
            request_id=ctx.request_id,
            kind="fact",
            text=f"{n} matching project task{'s' if n != 1 else ''}.",
            total=n,
        )
    if not selected:
        rows = await ctx.db.all(
            "SELECT t.id,t.project_id,t.title,t.version::text"
            + scope
            + " ORDER BY (lower(t.title)=:term) DESC,t.title,t.id LIMIT 6",
            **filters,
        )
        links = [
            Citation(
                project_id=r["project_id"],
                project=policy.path(r["project_id"]),
                task_id=r["id"],
                title=r["title"],
                version=r["version"],
            )
            for r in rows[:5]
        ]
        if not links:
            return Answer(
                request_id=ctx.request_id,
                kind="empty",
                text="No matching project task was found. Try the exact title in quotes.",
            )
        if len(links) > 1:
            return Answer(
                request_id=ctx.request_id,
                kind="clarify",
                text="Which task do you mean?",
                citations=links,
                more=len(rows) > 5,
            )
        selected = links[0].task_id
    task = await find(ctx, selected)
    project = task.project_id
    if not project or (panel.project and project != panel.project):
        raise Problem(404, "unavailable")
    policy.project(ctx, project)
    if body.task_version and body.task_version != task.version:
        return Answer(
            request_id=ctx.request_id,
            kind="clarify",
            text="This task has changed. Open it again for the current facts.",
        )
    link = Citation(
        project_id=project,
        project=policy.path(project),
        task_id=task.id,
        title=task.title,
        version=task.version,
    )
    choices = {p.setting: p.value for p in await current(ctx) if p.enabled}
    owner = policy.people.get(task.owner_id, {}) if task.owner_id else {}
    label = owner.get("display_name", "Inactive member" if task.owner_id else "Unassigned")
    info = {
        "owner": f"Owner · {label}",
        "deadline": "Due · " + (task.due_date.isoformat() if task.due_date else "No deadline"),
        "status": "Status · " + ("Completed" if task.completed_at else task.delivery or "Open"),
        "checklist": f"Checklist · {sum(1 for item in task.checklist if item.checked_at)} of {len(task.checklist)} checked",
    }
    first = choices.get("first", "status")
    keys = [first, *[name for name in info if name != first]]
    if "checklist" in words:
        keys = ["checklist"]
    elif "detailed" not in words and ("short" in words or choices.get("length") == "concise"):
        keys = [
            k
            for k in keys
            if (k == "owner" and words & {"who", "owner", "owns"})
            or (k == "deadline" and words & {"when", "due", "deadline"})
            or (k == "status" and "status" in words)
        ] or keys[:2]
    if words & {"why", "reason", "explain"}:
        content = "I can verify the current task fields only. The reason is unavailable."
    else:
        content = "\n".join(info[k] for k in keys)
    return Answer(request_id=ctx.request_id, kind="fact", text=content, citations=[link])


@router.post("/ask", operation_id="askAssistant")
async def ask(request: Request, body: Ask) -> Result[Answer]:
    scope = asynccontextmanager(transaction)
    async with scope(request) as ctx:
        panels = registry(ctx)
        panel = panels.active(ctx, body.panel_id)
        if body.action == "close":
            del panels.entries[body.panel_id]
            return ctx.result(
                Answer(request_id=ctx.request_id, kind="closed", text="Panel closed.")
            )
        panel.preview = None
        if body.action == "cancel_review":
            return ctx.result(
                Answer(request_id=ctx.request_id, kind="cancelled", text="Review cancelled.")
            )
        answer = await lookup(ctx, panel, body)
        require(ctx.user["expires_at"] > now(), 401, "session_ended")
        profile = request.app.state.settings.embedding_profile
        question = body.question or ""
        if (
            answer.kind != "empty"
            or not profile
            or not question
            or panel.task
            or body.task_id
            or re.search(
                r'["]|\b(my|overdue|open|active|done|completed|remaining|count|many)\b',
                question,
                re.IGNORECASE,
            )
        ):
            return ctx.result(answer)
        eligible = await semantic.candidates(ctx, profile, panel.project)
        if not eligible:
            return ctx.result(answer)
        query = Query(profile=profile, workspace=ctx.w, question=question, eligible=eligible)
    # No open transaction or studio lock during inference. Never write a question to the outbox.
    ranked = await semantic.search(query)
    async with scope(request) as ctx:
        panel = registry(ctx).active(ctx, body.panel_id)
        exact = await lookup(ctx, panel, body)
        if exact.kind != "empty" or not ranked.hits:
            return ctx.result(exact)
        current_refs = await semantic.candidates(ctx, profile, panel.project)
        permitted = {r.id: r for r in current_refs if r in eligible}
        policy = await load_policy(ctx)
        citations = []
        for key in dict.fromkeys(ranked.hits):
            if key not in permitted:
                continue
            ref = permitted[key]
            item = await find(ctx, ref.source)
            if item.version == str(ref.revision) and item.project_id == ref.scope:
                citations.append(
                    Citation(
                        project_id=ref.scope,
                        project=policy.path(ref.scope),
                        task_id=ref.source,
                        title=item.title,
                        version=item.version,
                    )
                )
            if len(citations) > 5:
                break
        if not citations:
            return ctx.result(exact)
        return ctx.result(
            Answer(
                request_id=ctx.request_id,
                kind="sources",
                text="These task titles may be related. Select a task for current facts.",
                citations=citations[:5],
                more=len(citations) > 5,
            )
        )
