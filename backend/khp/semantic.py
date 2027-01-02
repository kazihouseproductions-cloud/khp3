"""One private path for active project-title points. Retrieval never confers access."""

import asyncio
import re
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import RowMapping
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from . import compute
from .core import DB, Context
from .embedding import ENCODER, SEARCH, Batch, Query, Ranking, Vectors, call
from .vectors import Collection, Reference, VectorError, authorize, normalized

SECRET = re.compile(
    r"(?i)\b(password|passphrase|api[ _-]?key|bearer|token|private key|payroll|salary|cashbook|attendance|pin code)\b"
)


def generation(profile: str) -> UUID:
    return uuid5(NAMESPACE_URL, "khp3/tasks/bge-en/v1/" + profile)


def point(row: RowMapping) -> Reference:
    return Reference(
        workspace=row["workspace_id"],
        generation=row["generation"],
        purpose="project",
        scope=row["project_id"],
        source=row["source"],
        revision=row["revision"],
    )


async def candidates(ctx: Context, profile: str, project: UUID | None) -> list[Reference]:
    gen = generation(profile)
    rows = await ctx.db.all(
        """SELECT * FROM ai.task_points WHERE generation=:gen AND state='active'
        AND (CAST(:project AS uuid) IS NULL OR project_id=:project) ORDER BY project_id,source LIMIT 129""",
        gen=gen,
        project=project,
    )
    if len(rows) > 128:
        return []
    return await authorize(ctx, gen, [point(r) for r in rows])


async def search(query: Query) -> Ranking:
    try:
        async with asyncio.timeout(10):
            return await call(SEARCH, query, Ranking)
    except (ValueError, OSError, EOFError):
        return Ranking(hits=[])


async def vectorize(engine: AsyncEngine, batch: Batch) -> list[list[float]]:
    async with engine.begin() as conn:
        lease = await compute.acquire(DB(conn), "embedding")
    async with lease.running(engine):
        try:
            async with asyncio.timeout(10):
                values = await call(ENCODER, batch, Vectors)
        except (TimeoutError, EOFError):
            lease.uncertain = True
            raise
        async with engine.begin() as conn:
            if lease.pressure or not await lease.current(DB(conn)):
                raise compute.Busy()
    if values.profile != batch.profile or len(values.vectors) != len(batch.texts):
        raise ValueError("Encoder mismatch")
    return [normalized(row) for row in values.vectors]


def collection(workspace: UUID, profile: str) -> Collection:
    return Collection.mounted("project", workspace, generation(profile))


async def rank(data: bytes, profile: str | None, slot: asyncio.Lock, engine: AsyncEngine) -> bytes:
    try:
        query = Query.model_validate_json(data)
        if (
            not profile
            or query.profile != profile
            or SECRET.search(query.question)
            or slot.locked()
        ):
            raise ValueError("Unavailable")
        index = collection(query.workspace, profile)
        index.check(query.eligible)
        async with slot:
            [values] = await vectorize(
                engine, Batch(profile=profile, purpose="query", texts=[query.question])
            )
        ranked = await asyncio.to_thread(index.query, values, query.eligible)
        return Ranking(hits=[r.id for r in ranked]).model_dump_json().encode()
    except (
        compute.Busy,
        SQLAlchemyError,
        ValueError,
        VectorError,
        KeyError,
        TypeError,
        EOFError,
        OSError,
    ):
        return Ranking(hits=[]).model_dump_json().encode()


async def maintain(engine: AsyncEngine, profile: str) -> bool:
    gen = generation(profile)
    async with engine.begin() as conn:
        db = DB(conn)
        cleanup = await db.optional(
            """SELECT p.* FROM ai.task_points p WHERE p.generation=:gen AND NOT EXISTS(
         SELECT FROM ai.current_titles() t WHERE (p.workspace_id,p.project_id,p.source,p.revision)=
         (t.workspace_id,t.project_id,t.source,t.revision)) LIMIT 1""",
            gen=gen,
        )
        if not cleanup:
            await db.run(
                """INSERT INTO ai.task_points(workspace_id,generation,project_id,source,revision)
                SELECT workspace_id,:gen,project_id,source,revision FROM ai.current_titles() t WHERE NOT EXISTS(
                SELECT FROM ai.task_points p WHERE p.generation=:gen AND (p.workspace_id,p.project_id,p.source,p.revision)=
                (t.workspace_id,t.project_id,t.source,t.revision)) ORDER BY t.source LIMIT 8 ON CONFLICT DO NOTHING""",
                gen=gen,
            )
            rows = await db.all(
                """SELECT p.*,t.title FROM ai.task_points p JOIN ai.current_titles() t
                USING(workspace_id,project_id,source,revision) WHERE p.generation=:gen AND p.state='pending' ORDER BY p.source LIMIT 8""",
                gen=gen,
            )
            if not rows:
                return False
    where = " WHERE generation=:gen AND source=:source AND project_id=:p AND workspace_id=:w AND revision=:rev"
    if cleanup:
        ref = point(cleanup)
        if cleanup["state"] != "excluded":
            await asyncio.to_thread(collection(ref.workspace, profile).remove, ref)
        async with engine.begin() as conn:
            await DB(conn).run(
                "DELETE FROM ai.task_points" + where,
                gen=gen,
                source=ref.source,
                p=ref.scope,
                w=ref.workspace,
                rev=ref.revision,
            )
        return True
    accepted = [r for r in rows if not SECRET.search(r["title"])]
    encoded = (
        await vectorize(
            engine, Batch(profile=profile, purpose="passage", texts=[r["title"] for r in accepted])
        )
        if accepted
        else []
    )
    for row, vector in zip(accepted, encoded, strict=True):
        ref = point(row)
        await asyncio.to_thread(collection(ref.workspace, profile).upsert, ref, vector)
    async with engine.begin() as conn:
        for row in rows:
            ref = point(row)
            await DB(conn).run(
                "UPDATE ai.task_points SET state=:state"
                + where
                + """ AND EXISTS(
               SELECT FROM ai.current_titles() t WHERE t.workspace_id=:w AND t.project_id=:p AND t.source=:source AND t.revision=:rev)""",
                state="active" if row in accepted else "excluded",
                gen=gen,
                source=ref.source,
                p=ref.scope,
                w=ref.workspace,
                rev=ref.revision,
            )
    return True
