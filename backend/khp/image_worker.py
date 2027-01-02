"""A media worker owns the model slot only while no video section is being built."""

import asyncio
import struct
import zlib
from collections.abc import Awaitable, Callable
from hashlib import sha256
from uuid import UUID

from PIL import Image
from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncEngine

from . import compute
from .config import Settings
from .core import DB, Problem, require
from .exports import write
from .generation import Resolved, resolve
from .image_runtime import ImageRequest, infer, reference, sanitized
from .policy import Actor, load_policy
from .uploads import setup

Runner = Callable[[ImageRequest, bytes], Awaitable[bytes]]


async def claim(db: DB) -> RowMapping | None:
    await db.run("""UPDATE ai.image_jobs SET state='failed',reason='timeout',lease=NULL,due=NULL WHERE
       (state='queued' AND queued_at<=now()-interval '2 hours') OR (state='running' AND due<=now() AND attempts>=2)""")
    await db.run("""UPDATE ai.image_jobs SET state='queued',lease=NULL,due=NULL
        WHERE state='running' AND due<=now() AND attempts<2""")
    return await db.optional("""WITH choice AS (SELECT id FROM ai.image_jobs WHERE state='queued'
        ORDER BY queued_at,id LIMIT 1 FOR UPDATE SKIP LOCKED)
        UPDATE ai.image_jobs j SET state='running',lease=gen_random_uuid(),due=now()+interval '16 minutes',
        attempts=attempts+1 FROM choice WHERE choice.id=j.id RETURNING j.*""")


async def validate(db: DB, job: RowMapping, config: Settings) -> tuple[Resolved, int]:
    await db.scope(job["workspace_id"], job["actor"])
    policy = await load_policy(Actor(db, job["actor"]))
    require(job["actor"] in policy.people)
    row = await db.one("SELECT * FROM ai.mood_board(:lease)", lease=job["lease"])
    resolved = await resolve(db, row, job["node_id"])
    require(resolved.signature() == job["signature"], 409, "inputs_changed")
    require(resolved.profile(config) == job["profile"], 409, "profile_changed")
    return resolved, row["sequence"]


async def render(
    engine: AsyncEngine, job: RowMapping, config: Settings, runner: Runner, lease: compute.Lease
) -> bytes:
    source: tuple[UUID, bytes] | None = None
    async with engine.begin() as conn:
        db = DB(conn)
        resolved, _ = await validate(db, job, config)
        if resolved.reference:
            item = await db.one(
                "SELECT storage_key,sha256 FROM media.file_versions WHERE file_id=:f AND id=:v",
                f=resolved.reference.file_id,
                v=resolved.reference.version_id,
            )
            source = (item["storage_key"], item["sha256"])
    require(
        await asyncio.to_thread(setup, config.storage) > config.reserve_floor + 16 * 1024 * 1024,
        503,
        "capacity",
    )
    pixels = (
        await asyncio.to_thread(reference, config.storage / "objects" / source[0].hex, source[1])
        if source
        else b""
    )
    request = ImageRequest(
        profile=job["profile"],
        mode="reference" if source else "text",
        instruction=resolved.prompt,
        seed=job["seed"],
        length=len(pixels),
    )
    if lease.lost or lease.pressure:
        raise Problem(503, "memory_pressure")
    task = asyncio.ensure_future(runner(request, pixels))
    try:
        async with asyncio.timeout(900):
            while not task.done():
                await asyncio.wait([task], timeout=1)
                if lease.lost or lease.pressure:
                    raise Problem(503, "memory_pressure")
            data = task.result()
    finally:
        if not task.done():
            # Closing the worker socket asks the supervisor to stop. A missing
            # acknowledgement leaves the reservation occupied until its hard limit.
            lease.uncertain = True
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
    output = await asyncio.to_thread(sanitized, data)
    path = config.storage / "objects" / job["lease"].hex
    await asyncio.to_thread(write, path, output, config.reserve_floor)
    return output


async def finish(
    engine: AsyncEngine,
    job: RowMapping,
    config: Settings,
    output: bytes | None,
    reason: str | None,
    lease: compute.Lease,
) -> None:
    async with engine.begin() as conn:
        db = DB(conn)
        await db.scope(job["workspace_id"], job["actor"])
        await db.one("SELECT id FROM org.workspaces WHERE id=org.scope() FOR UPDATE")
        if not await lease.current(db):
            return
        if lease.pressure:
            output = None
            reason = "memory_pressure"
        if not await db.optional(
            "SELECT id FROM ai.image_jobs WHERE lease=:lease AND state='running' AND due>now() FOR UPDATE",
            lease=job["lease"],
        ):
            return
        attached = False
        if output:
            try:
                _, sequence = await validate(db, job, config)
                ok = await db.one(
                    "SELECT ai.attach_image(:lease,:expected,:size,:sha) AS attached",
                    lease=job["lease"],
                    expected=sequence,
                    size=len(output),
                    sha=sha256(output).digest(),
                )
                attached = ok["attached"]
            except Problem:
                reason = "changed"
        state = "ready"
        if not attached:
            retry = reason == "memory_pressure" and job["attempts"] < 2
            state = "queued" if retry else "stale" if reason in ("changed", None) else "failed"
            await db.run(
                """UPDATE ai.image_jobs SET lease=NULL,due=NULL,state=:state,reason=:reason WHERE id=:id""",
                id=job["id"],
                state=state,
                reason=reason or "changed",
            )
        await db.audit(
            "mood.generate", state, w=job["workspace_id"], actor=job["actor"], target=job["id"]
        )
        await db.run(
            """WITH n AS (UPDATE org.workspaces SET event_no=event_no+1 WHERE id=org.scope() RETURNING event_no)
           INSERT INTO ops.outbox(workspace_id,sequence,kind,actor,subject)
           SELECT org.scope(),event_no,'generation.changed',org.actor(),:doc FROM n""",
            doc=job["document_id"],
        )


async def process_image(engine: AsyncEngine, config: Settings, runner: Runner = infer) -> bool:
    try:
        async with engine.begin() as conn:
            db = DB(conn)
            job = await claim(db)
            if not job:
                return False
            kind: compute.Work = (
                "reference_image"
                if job["profile"] == config.reference_image_profile
                else "text_image"
            )
            lease = await compute.acquire(db, kind)
    except compute.Busy:
        return False
    async with lease.running(engine):
        return await run_claim(engine, job, config, runner, lease)


async def run_claim(
    engine: AsyncEngine, job: RowMapping, config: Settings, runner: Runner, lease: compute.Lease
) -> bool:
    reason = None
    output = None
    try:
        output = await render(engine, job, config, runner, lease)
    except Problem as exc:
        reason = (
            exc.code
            if exc.code
            in (
                "memory_pressure",
                "blocked",
                "token_limit",
                "capacity",
                "invalid_output",
                "invalid_reply",
                "unavailable",
            )
            and exc.status != 404
            else "changed"
        )
    except (
        OSError,
        ValueError,
        EOFError,
        SyntaxError,
        struct.error,
        zlib.error,
        Image.DecompressionBombError,
    ):
        reason = "unavailable"
    await finish(engine, job, config, output, reason, lease)
    return True
