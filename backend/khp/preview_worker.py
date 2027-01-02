"""Deduplicate preview demand. Revalidate before reading sources and before publication."""

import asyncio
import hashlib
import shutil
import subprocess
from uuid import UUID

from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncEngine

from . import compute
from .config import Settings
from .core import DB, Problem, fingerprint, require
from .policy import Actor, load_policy
from .render import MAX_BYTES, Section, render
from .uploads import sync_directory

DEMAND = """ FROM media.plan_windows w JOIN media.playback_plans p ON p.id=w.plan_id AND p.workspace_id=w.workspace_id
    JOIN org.workspaces o ON o.id=p.workspace_id AND o.policy=p.policy
    WHERE w.workspace_id=s.workspace_id AND w.section_id=s.id AND p.expires_at>now()
    AND (w.urgent OR EXISTS(SELECT 1 FROM media.preparations r WHERE r.workspace_id=w.workspace_id
     AND r.plan_id=p.id AND r.canceled_at IS NULL))"""


async def claim_section(db: DB) -> RowMapping | None:
    await db.run("""DELETE FROM media.playback_plans p WHERE p.expires_at<=now()
        OR EXISTS(SELECT 1 FROM org.workspaces o WHERE o.id=p.workspace_id AND o.policy<>p.policy)""")
    await db.run("""DELETE FROM media.preview_sections s WHERE NOT EXISTS
        (SELECT 1 FROM media.plan_windows w WHERE w.workspace_id=s.workspace_id AND w.section_id=s.id)
        AND (s.lease IS NULL OR s.due<=now())""")
    return await db.optional(
        """WITH picked AS (
      SELECT s.workspace_id,s.id,d.actor,d.plan_id FROM media.preview_sections s
      CROSS JOIN LATERAL (SELECT p.actor,p.id plan_id,w.urgent,p.created_at,w.first_frame """
        + DEMAND
        + """
       ORDER BY w.urgent DESC,p.created_at LIMIT 1) d
      WHERE s.due<=now() AND s.storage_key IS NULL AND s.failure IS NULL
      ORDER BY d.urgent DESC,d.created_at,d.first_frame FOR UPDATE OF s SKIP LOCKED LIMIT 1)
      UPDATE media.preview_sections s SET lease=gen_random_uuid(),due=now()+interval '40 minutes',attempts=attempts+1
      FROM picked p WHERE p.id=s.id AND p.workspace_id=s.workspace_id RETURNING s.*,p.actor,p.plan_id"""
    )


async def inputs(db: DB, job: RowMapping, recipe: Section) -> dict[UUID, tuple[UUID, bytes]]:
    await db.scope(job["workspace_id"], job["actor"])
    policy = await load_policy(Actor(db, job["actor"]))
    require(job["actor"] in policy.people)
    require(
        await db.optional(
            """SELECT 1 FROM media.preview_sections s WHERE s.lease=:lease AND s.due>now()
        AND EXISTS (SELECT 1 """
            + DEMAND
            + """ AND p.id=:plan)""",
            lease=job["lease"],
            plan=job["plan_id"],
        )
    )
    require(fingerprint(recipe.model_dump(mode="json", exclude_none=True)) == job["signature"])
    out = {}
    for layer in recipe.layers:
        for source in (layer, layer.alternate):
            if not source or source.version_id in out:
                continue
            row = await db.one(
                """SELECT storage_key,sha256 FROM media.file_versions WHERE id=:v AND file_id=:f AND movie IS NOT NULL""",
                v=source.version_id,
                f=source.file_id,
            )
            out[source.version_id] = (row["storage_key"], row["sha256"])
    for sound in recipe.sounds or []:
        if sound.version_id not in out:
            row = await db.one(
                """SELECT storage_key,sha256 FROM media.file_versions
                    WHERE id=:v AND file_id=:f AND sound->>'container'=:container""",
                v=sound.version_id,
                f=sound.file_id,
                container=sound.container,
            )
            out[sound.version_id] = (row["storage_key"], row["sha256"])
    return out


def produce(
    config: Settings, recipe: Section, sources: dict[UUID, tuple[UUID, bytes]], lease: UUID
) -> int:
    folder = config.storage / "objects"
    if shutil.disk_usage(folder).free < config.reserve_floor + MAX_BYTES:
        raise OSError("storage")
    paths = {}
    for version, (key, digest) in sources.items():
        path = folder / key.hex
        with path.open("rb") as source:
            require(
                hashlib.file_digest(source, "sha256").digest() == digest, 503, "source_unavailable"
            )
        paths[version] = path
    length = render(recipe, paths, folder / lease.hex)
    sync_directory(folder)
    return length


async def process_preview(engine: AsyncEngine, config: Settings) -> bool:
    try:
        async with engine.begin() as conn:
            db = DB(conn)
            job = await claim_section(db)
            if not job:
                return False
            lease = await compute.acquire(db, "preview")
    except compute.Busy:
        return False
    async with lease.running(engine):
        return await render_claim(engine, config, job, lease)


async def render_claim(
    engine: AsyncEngine, config: Settings, job: RowMapping, lease: compute.Lease
) -> bool:
    length = None
    failure = None
    try:
        section = Section.model_validate(job["recipe"])
        async with engine.begin() as conn:
            sources = await inputs(DB(conn), job, section)
        length = await asyncio.to_thread(produce, config, section, sources, job["lease"])
    except (Problem, FileNotFoundError):
        failure = "source_unavailable"
    except OSError:
        failure = "storage_low"
    except (ValueError, subprocess.SubprocessError, KeyError):
        failure = "render_failed"
    async with engine.begin() as conn:
        db = DB(conn)
        await db.one("SELECT id FROM org.workspaces WHERE id=:w FOR UPDATE", w=job["workspace_id"])
        if not await lease.current(db):
            return True
        if length:
            try:
                await inputs(db, job, section)
            except Problem:
                failure = "source_unavailable"
                length = None
        await db.run(
            """UPDATE media.preview_sections SET lease=NULL,byte_count=:n,
           storage_key=CASE WHEN CAST(:n AS int) IS NOT NULL THEN lease END,
           due=now()+interval '10 seconds',failure=CASE WHEN attempts>=3 THEN CAST(:failure AS text) END
           WHERE lease=:lease AND due>now()""",
            n=length,
            failure=failure,
            lease=job["lease"],
        )
    return True
