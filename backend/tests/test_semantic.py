import asyncio
from dataclasses import replace
from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp import semantic
from khp.config import database_url
from khp.embedding import Ranking, Vectors


class Index:
    def __init__(self):
        self.points = {}

    def check(self, refs):
        assert all(r.id in self.points for r in refs)

    def upsert(self, ref, vector):
        self.points[ref.id] = ref

    def remove(self, ref):
        self.points.pop(ref.id, None)

    def query(self, vector, eligible):
        assert len(eligible) == 1
        return eligible


async def test_task_suggestions(studio, monkeypatch, measured_host):
    app = studio[0]
    profile = "e" * 64
    app.state.settings = replace(app.state.settings, embedding_profile=profile)
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    shared = await create(a, await plan(a, "Project", person_ids=[p]))
    private = await create(a, await plan(a, "Hidden"))
    for scope, title in (
        (shared, "Streetlights"),
        (private, "Torches"),
        (shared, "Payroll details"),
    ):
        row = await a.send_cmd(
            "spaces/" + scope["space_id"] + "/tasks", {"title": title, "owner_id": None}, 201
        )
        if title == "Streetlights":
            source = row["id"]
    await a.send_cmd(
        "spaces/" + (await a.read("bootstrap"))["general_space_id"] + "/tasks",
        {"title": "Personal", "owner_id": (await a.read("session"))["person_id"]},
        201,
    )
    index = Index()
    encoded = []

    async def socket(path, data, model):
        if model is Ranking:
            raw = await semantic.rank(
                data.model_dump_json().encode(), profile, asyncio.Lock(), worker
            )
            result = Ranking.model_validate_json(raw)
            assert len(result.hits) == 1
            result.hits.extend([uuid4(), *index.points])
            return result
        assert model is Vectors
        encoded.extend(data.texts)
        return Vectors(profile=profile, vectors=[[1.0] + [0.0] * 383 for _ in data.texts])

    monkeypatch.setattr(semantic, "call", socket)
    monkeypatch.setattr(semantic, "collection", lambda *_: index)
    worker = create_async_engine(database_url("WORKER"))
    try:
        assert await semantic.maintain(worker, profile)
        assert not await semantic.maintain(worker, profile)
        assert set(encoded) == {"Streetlights", "Torches"}
        caps = await b.read("ai/capabilities")
        assert caps["semantic"] == "task_titles"
        body = {"panel_id": caps["panel_id"], "question": "Lamps"}
        result = await b.send_cmd("ai/ask", body)
        assert (
            result["kind"] == "sources"
            and len(result["citations"]) == 1
            and result["citations"][0]["task_id"] == source
        )
        assert "Torches" not in str(result)
        encoded.clear()
        for value in ["How many open tasks?", "Streetlights", '"not found"']:
            await b.send_cmd("ai/ask", {**body, "question": value})
        assert not encoded

        async def stale(q):
            await a.send_cmd(
                "tasks/" + source,
                {"base_version": "1", "changes": {"title": "Studio lights"}},
                method="PATCH",
            )
            return Ranking(hits=[r.id for r in q.eligible])

        monkeypatch.setattr(semantic, "search", stale)
        changed = await asyncio.wait_for(b.send_cmd("ai/ask", body), 20)
        assert changed["kind"] == "empty" and not changed["citations"]
        assert await semantic.maintain(worker, profile)
        assert len(index.points) == 1
        assert await semantic.maintain(worker, profile)
        assert len(index.points) == 2 and "Studio lights" in encoded

        async def revoke(q):
            await confirm(
                a,
                await review(
                    a,
                    kind="project.rules",
                    project_id=shared["project_id"],
                    person_id=p,
                    scope="node",
                    effect="exclude",
                ),
            )
            return Ranking(hits=[r.id for r in q.eligible])

        monkeypatch.setattr(semantic, "search", revoke)
        await asyncio.wait_for(b.send_cmd("ai/ask", body, 410), 20)
    finally:
        await worker.dispose()
