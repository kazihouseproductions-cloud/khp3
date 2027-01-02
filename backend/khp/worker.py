"""Single supervised worker. A claim expires independently of the process that took it."""

import asyncio
import os
import shutil
import subprocess
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from uuid import UUID

from sqlalchemy import RowMapping
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from . import compute, dialogue, semantic
from .cash_exports import process_cash_export
from .config import Settings, database_url
from .core import DB, Problem
from .embedding import SEARCH, listener
from .exports import process_export
from .image_worker import process_image
from .policy import Actor
from .preview_worker import process_preview
from .probe import Movie, Sound, inspect_movie, inspect_sound, inspect_voice
from .stills import Still, inspect_still
from .uploads import authorize, sync_directory
from .vectors import VectorError


@dataclass
class Job:
    id: UUID
    workspace: UUID
    owner: UUID
    fence: UUID
    row: RowMapping
    parts: list[RowMapping]
    reservation: compute.Lease


class Invalid(Exception):
    pass


def inspect(path: Path) -> None:
    # No client-controlled option, path or executable. Unavailable definitions must not pass.
    result = subprocess.run(
        [
            "clamscan",
            "--no-summary",
            "--max-filesize=2000M",
            "--max-scansize=2048M",
            "--alert-exceeds-max=yes",
            "--scan-archive=no",
            str(path.resolve()),
        ],
        timeout=300,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    if result.returncode == 1:
        raise Invalid("quarantined")
    if result.returncode != 0:
        raise OSError("scanner_unavailable")


def assemble(job: Job, config: Settings, scanner: Callable[[Path], None]) -> bytes:
    if (
        shutil.disk_usage(config.storage / "objects").free
        < job.row["byte_count"] + config.reserve_floor
    ):
        raise OSError("capacity")
    path = config.storage / "objects" / job.fence.hex
    total = 0
    digest = sha256()
    with path.open("xb") as out:
        for part in job.parts:
            if part["start_byte"] != total:
                raise Invalid("gap")
            check = sha256()
            with (config.storage / "parts" / part["key"].hex).open("rb") as stream:
                while block := stream.read(262144):
                    total += len(block)
                    check.update(block)
                    digest.update(block)
                    out.write(block)
            if check.digest() != part["sha256"] or total != part["start_byte"] + part["length"]:
                raise Invalid("part_corrupt")
        out.flush()
        os.fsync(out.fileno())
    sync_directory(path.parent)
    if total != job.row["byte_count"] or (
        job.row["checksum"] and digest.digest() != job.row["checksum"]
    ):
        raise Invalid("checksum")
    scanner(path)
    return digest.digest()


async def claim(engine: AsyncEngine) -> Job | None:
    async with engine.begin() as conn:
        db = DB(conn)
        row = await db.optional("""WITH picked AS (
              SELECT workspace_id,upload_id FROM media.verifications WHERE finished_at IS NULL AND due<=now()
              ORDER BY due,upload_id FOR UPDATE SKIP LOCKED LIMIT 1)
           UPDATE media.verifications j SET due=now()+interval '15 minutes',fence=gen_random_uuid(),attempts=attempts+1
           FROM picked p WHERE j.workspace_id=p.workspace_id AND j.upload_id=p.upload_id RETURNING j.*""")
        if not row:
            return None
        await db.scope(row["workspace_id"], row["owner_id"])
        uid = row["upload_id"]
        upload = await db.one("SELECT * FROM media.upload_sessions WHERE id=:u", u=uid)
        parts = await db.all(
            "SELECT * FROM media.upload_parts WHERE upload_id=:u ORDER BY start_byte", u=uid
        )
        reservation = await compute.acquire(db, "inspection")
        return Job(
            uid, row["workspace_id"], row["owner_id"], row["fence"], upload, parts, reservation
        )


async def publish(
    db: DB,
    job: Job,
    digest: bytes,
    still: Still | None = None,
    movie: Movie | None = None,
    sound: Sound | None = None,
) -> None:
    row = job.row
    file = await db.optional(
        "SELECT id,head FROM media.files WHERE space_id=:s AND name_key=:k FOR UPDATE",
        s=row["space_id"],
        k=row["name_key"],
    )
    if (file and (file["id"] != row["target_file"] or file["head"] != row["expected_head"])) or (
        not file and row["target_file"]
    ):
        raise Invalid("head_changed")
    if not file:
        file = await db.one(
            """INSERT INTO media.files(workspace_id,space_id,name,name_key)
             VALUES(org.scope(),:s,:n,:k) RETURNING id""",
            s=row["space_id"],
            n=row["name"],
            k=row["name_key"],
        )
    version = await db.one(
        """INSERT INTO media.file_versions(workspace_id,space_id,file_id,number,upload_id,creator,storage_key,sha256,byte_count,still,movie,sound)
        SELECT org.scope(),:s,:f,coalesce(max(number),0)+1,:u,org.actor(),:key,:sha,:length,CAST(:still AS jsonb),CAST(:movie AS jsonb),CAST(:sound AS jsonb) FROM media.file_versions
        WHERE file_id=:f RETURNING id""",
        s=row["space_id"],
        f=file["id"],
        u=job.id,
        key=job.fence,
        sha=digest,
        length=row["byte_count"],
        still=still.model_dump_json() if still else None,
        movie=movie.model_dump_json() if movie else None,
        sound=sound.model_dump_json() if sound else None,
    )
    await db.run("UPDATE media.files SET head=:v WHERE id=:f", v=version["id"], f=file["id"])


async def finish(
    engine: AsyncEngine,
    job: Job,
    digest: bytes | None,
    failure: str | None,
    still: Still | None = None,
    movie: Movie | None = None,
    sound: Sound | None = None,
) -> None:
    async with engine.begin() as conn:
        db = DB(conn)
        await db.scope(job.workspace, job.owner)
        await db.one("SELECT id FROM org.workspaces WHERE id=org.scope() FOR UPDATE")
        if not await job.reservation.current(db):
            return
        lease = await db.optional(
            """SELECT attempts FROM media.verifications WHERE upload_id=:u AND workspace_id=org.scope()
           AND fence=:f AND due>now() AND finished_at IS NULL FOR UPDATE""",
            u=job.id,
            f=job.fence,
        )
        if not lease:
            return
        row = await db.one("SELECT * FROM media.upload_sessions WHERE id=:u FOR UPDATE", u=job.id)
        if row["state"] == "verifying":
            if failure == "inspection_unavailable":
                await db.run(
                    """UPDATE media.verifications SET due=now()+make_interval(secs=>power(2,least(attempts,7))*15),fence=NULL
                   WHERE workspace_id=org.scope() AND upload_id=:u""",
                    u=job.id,
                )
                await db.run(
                    "UPDATE media.upload_sessions SET failure='inspection_unavailable' WHERE id=:u",
                    u=job.id,
                )
                return
            try:
                project = await authorize(
                    Actor(db, job.owner),
                    row["space_id"],
                    upload=job.row["purpose"] in ("file", "feedback"),
                )
                if digest is not None and not failure:
                    if row["purpose"] == "evidence":
                        if project is not None:
                            raise Invalid("access_changed")
                        await db.run(
                            """INSERT INTO staff.request_evidence(workspace_id,space_id,owner_id,upload_id,
                            name,storage_key,sha256,byte_count) VALUES(org.scope(),:s,org.actor(),:upload,:name,:key,:digest,:length)""",
                            s=row["space_id"],
                            upload=job.id,
                            name=row["name"],
                            key=job.fence,
                            digest=digest,
                            length=row["byte_count"],
                        )
                    elif row["purpose"] == "feedback":
                        await db.run(
                            """INSERT INTO media.review_objects(workspace_id,space_id,owner_id,upload_id,
                              name,storage_key,sha256,byte_count,document_id,kind)
                              VALUES(org.scope(),:s,org.actor(),:u,:name,:key,:digest,:length,:doc,:kind)""",
                            s=row["space_id"],
                            u=job.id,
                            name=row["name"],
                            key=job.fence,
                            digest=digest,
                            length=row["byte_count"],
                            doc=row["feedback_document_id"],
                            kind="image" if still else "audio",
                        )
                    elif row["purpose"] == "receipt":
                        await db.run(
                            """INSERT INTO finance.receipt_objects(workspace_id,project_id,space_id,owner_id,upload_id,
                            name,storage_key,sha256,byte_count) VALUES(org.scope(),:project,:s,org.actor(),:upload,:name,:key,:digest,:length)""",
                            project=project,
                            s=row["space_id"],
                            upload=job.id,
                            name=row["name"],
                            key=job.fence,
                            digest=digest,
                            length=row["byte_count"],
                        )
                    else:
                        await publish(db, job, digest, still, movie, sound)
            except Problem:
                failure = "access_changed"
            except Invalid as e:
                failure = str(e)
            state = "failed" if failure else "published"
            await db.run(
                "UPDATE media.upload_sessions SET state=:state,failure=:reason,version=version+1 WHERE id=:u",
                state=state,
                reason=failure,
                u=job.id,
            )
            await db.audit("verifyUpload", state, actor=job.owner, w=job.workspace, target=job.id)
            await db.run(
                """WITH n AS (UPDATE org.workspaces SET event_no=event_no+1 WHERE id=org.scope() RETURNING event_no)
                INSERT INTO ops.outbox(workspace_id,sequence,kind,actor,subject)
                SELECT org.scope(),event_no,:kind,org.actor(),:u FROM n""",
                kind="job.failed" if failure else "job.finished",
                u=job.id,
            )
        await db.run(
            "UPDATE media.verifications SET finished_at=now(),fence=NULL WHERE workspace_id=org.scope() AND upload_id=:u",
            u=job.id,
        )


async def process_one(
    engine: AsyncEngine, config: Settings, scanner: Callable[[Path], None] = inspect
) -> bool:
    try:
        job = await claim(engine)
    except compute.Busy:
        return False
    if not job:
        return False
    async with job.reservation.running(engine):
        return await inspect_claim(engine, config, scanner, job)


async def inspect_claim(
    engine: AsyncEngine, config: Settings, scanner: Callable[[Path], None], job: Job
) -> bool:
    failure = None
    digest = None
    still = None
    movie = None
    sound = None
    try:
        if job.row["state"] == "verifying":
            async with engine.begin() as conn:
                db = DB(conn)
                await db.scope(job.workspace, job.owner)
                await authorize(
                    Actor(db, job.owner),
                    job.row["space_id"],
                    upload=job.row["purpose"] in ("file", "feedback"),
                )
            digest = await asyncio.to_thread(assemble, job, config, scanner)
            if job.row["purpose"] == "feedback":
                source = config.storage / "objects" / job.fence.hex
                if job.row["media_type"].startswith("audio/"):
                    if not await asyncio.to_thread(inspect_voice, source):
                        raise Invalid("invalid_voice")
                else:
                    still = await asyncio.to_thread(inspect_still, source)
                    if not still:
                        raise Invalid("invalid_image")
            elif job.row["purpose"] == "file":
                still = await asyncio.to_thread(
                    inspect_still, config.storage / "objects" / job.fence.hex
                )
                if not still and job.row["media_type"].startswith("audio/"):
                    sound = await asyncio.to_thread(
                        inspect_sound, config.storage / "objects" / job.fence.hex
                    )
                if not still and not sound:
                    movie = await asyncio.to_thread(
                        inspect_movie, config.storage / "objects" / job.fence.hex
                    )
    except Problem:
        failure = "access_changed"
    except Invalid as err:
        failure = str(err)
    except (OSError, subprocess.TimeoutExpired):
        failure = "inspection_unavailable"
    await finish(engine, job, digest, failure, still, movie, sound)
    return True


async def reclaim(engine: AsyncEngine, config: Settings) -> int:
    """Replay the durable discard list. Repeating an interrupted unlink is safe."""
    async with engine.begin() as conn:
        db = DB(conn)
        await db.run("SELECT media.expire_attempts()")
        batch = await db.all("""WITH picked AS (
             SELECT area,key FROM media.discards WHERE due<=now()
             ORDER BY due FOR UPDATE SKIP LOCKED LIMIT 256)
             UPDATE media.discards d SET due=now()+interval '5 minutes'
             FROM picked p WHERE p.area=d.area AND p.key=d.key RETURNING d.area,d.key""")
    done = []
    for row in batch:
        path = config.storage / row["area"] / row["key"].hex
        try:
            await asyncio.to_thread(path.unlink, missing_ok=True)
        except OSError:
            print("Staging cleanup deferred", flush=True)
        else:
            done.append({"area": row["area"], "key": row["key"]})
    if done:
        from sqlalchemy import text

        async with engine.begin() as conn:
            await conn.execute(
                text("DELETE FROM media.discards WHERE area=:area AND key=:key"), done
            )
    return len(done)


async def post_punch(engine: AsyncEngine) -> bool:
    async with engine.begin() as conn:
        row = await DB(conn).one("SELECT attendance.post_punch() AS consumed")
        return bool(row["consumed"])


async def pulse(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await DB(conn).run(
            "UPDATE ops.worker_contact SET last_seen=clock_timestamp(), capacity=:available",
            available=compute.largest_profile(),
        )


async def heartbeat(engine: AsyncEngine) -> None:
    while True:
        try:
            await pulse(engine)
        except SQLAlchemyError:
            print("Worker status unavailable", flush=True)
        await asyncio.sleep(15)


async def main() -> None:
    config = Settings(database_url("WORKER"))
    engine = create_async_engine(
        config.url, pool_size=2, max_overflow=0, hide_parameters=True, pool_pre_ping=True
    )
    monitor = asyncio.create_task(heartbeat(engine))
    slot = asyncio.Lock()
    profile = config.embedding_profile

    async def ranking(data: bytes) -> bytes:
        return await semantic.rank(data, profile, slot, engine)

    channel = listener(SEARCH if profile else None, ranking)
    try:
        await channel.__aenter__()
    except OSError:
        print("Optional project search unavailable", flush=True)
        profile = None
        channel = listener(None, ranking)
        await channel.__aenter__()

    async def handle_chat(data: bytes) -> bytes:
        return await dialogue.dispatch(data, slot, engine)

    prompts = listener(dialogue.WORKER if config.local_chat else None, handle_chat, deadline=98)
    try:
        await prompts.__aenter__()
    except OSError:
        print("Optional local chat unavailable", flush=True)
        prompts = listener(None, handle_chat)
        await prompts.__aenter__()
    retry_index = 0.0
    try:
        while True:
            try:
                count = await reclaim(engine, config)
                exported = await process_cash_export(engine, config)
                exported_document = await process_export(engine, config)
                posted = await post_punch(engine)
                async with slot:
                    rendered = await process_preview(engine, config)
                    generated = not rendered and await process_image(engine, config)
                    # Yield after each heavy action so new playhead demand is checked first.
                    verified = not (rendered or generated) and await process_one(engine, config)
                    if (
                        profile
                        and not (rendered or generated or verified)
                        and asyncio.get_running_loop().time() >= retry_index
                    ):
                        try:
                            indexed = await semantic.maintain(engine, profile)
                            retry_index = asyncio.get_running_loop().time() + (2 if indexed else 15)
                        except compute.Busy:
                            retry_index = asyncio.get_running_loop().time() + 15
                        except (OSError, ValueError, EOFError, VectorError, KeyError, TypeError):
                            retry_index = asyncio.get_running_loop().time() + 60
                            print("Optional project search deferred", flush=True)
                if (
                    not verified
                    and not generated
                    and not rendered
                    and not exported
                    and not exported_document
                    and not posted
                    and count < 256
                ):
                    await asyncio.sleep(2)
            except SQLAlchemyError:
                print("Worker database transaction unavailable", flush=True)
                await asyncio.sleep(10)
    finally:
        await channel.__aexit__(None, None, None)
        await prompts.__aexit__(None, None, None)
        monitor.cancel()
        with suppress(asyncio.CancelledError):
            await monitor
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
