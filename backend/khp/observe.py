"""One explicit read-only working-folder pass. No guessed names, deletes, moves or uploader."""

import asyncio
import os
import stat
import sys
import time
import unicodedata
from hashlib import sha256
from pathlib import Path
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from .config import Settings, database_url
from .core import DB, Problem, fingerprint, require
from .security import normalize
from .uploads import MAX_FILE, PART, setup, sync_directory


def identity(info: os.stat_result) -> bytes:
    require(
        stat.S_ISREG(info.st_mode)
        and info.st_nlink == 1
        and 0 < info.st_size <= MAX_FILE
        and not getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT,
        422,
        "unsafe_source",
    )
    # Windows path and handle stats can use different meanings for ctime.
    # Compare it separately within each source. The Linux observer compares it throughout.
    change = info.st_ctime_ns if os.name == "posix" else None
    return fingerprint((info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, change))


def eligible(name: str) -> bool:
    return bool(
        name
        and len(name) <= 240
        and name == name.strip()
        and not name.startswith((".", "~"))
        and not name.lower().endswith(("~", ".tmp", ".part", ".swp", ".crdownload"))
        and all(unicodedata.category(ch)[0] != "C" and ch not in "/\\:" for ch in name)
    )


def snapshot(
    path: Path, marker: bytes, parts: list[tuple[UUID, int]], dest: Path
) -> tuple[bytes, list[bytes]]:
    before = path.lstat()
    require(identity(before) == marker, 409, "unstable")
    flags = (
        os.O_RDONLY
        | getattr(os, "O_NOFOLLOW", 0)
        | getattr(os, "O_NONBLOCK", 0)
        | getattr(os, "O_BINARY", 0)
    )
    digest = sha256()
    checks = []
    with os.fdopen(os.open(path, flags), "rb") as source:
        opened = os.fstat(source.fileno())
        require(identity(opened) == marker, 409, "unstable")
        for key, length in parts:
            block = source.read(length)
            require(len(block) == length, 409, "unstable")
            checks.append(sha256(block).digest())
            digest.update(block)
            with (dest / key.hex).open("xb") as out:
                out.write(block)
                out.flush()
                os.fsync(out.fileno())
        require(
            not source.read(1)
            and os.fstat(source.fileno()).st_ctime_ns == opened.st_ctime_ns
            and path.lstat().st_ctime_ns == before.st_ctime_ns
            and identity(os.fstat(source.fileno())) == marker
            and identity(path.lstat()) == marker,
            409,
            "unstable",
        )
    sync_directory(dest)
    return digest.digest(), checks


async def stage(engine: AsyncEngine, config: Settings, folder: UUID, path: Path) -> bool:
    info = path.lstat()
    marker = identity(info)
    require(eligible(path.name) and time.time() - info.st_mtime >= 30, 409, "unstable")
    length = info.st_size
    parts = [(uuid4(), min(PART, length - start)) for start in range(0, length, PART)]
    async with engine.begin() as conn:
        db = DB(conn)
        root = await db.one(
            "SELECT * FROM media.working_folders WHERE enabled AND id=:id", id=folder
        )
        workspace = root["workspace_id"]
        await db.run("SELECT set_config('khp.workspace',:w,true)", w=str(workspace))
        await db.one("SELECT id FROM org.workspaces WHERE id=org.scope() FOR UPDATE")
        if await db.optional(
            """SELECT id FROM media.drive_changes WHERE folder_id=:f AND name_key=:name
            AND marker=:m AND state<>'discarded'""",
            f=folder,
            name=normalize(path.name),
            m=marker,
        ):
            return False
        reserved = (await db.one("SELECT media.reserved() n"))["n"]
        require(
            reserved + length <= min(40_000_000_000, setup(config.storage) - config.reserve_floor),
            503,
            "capacity",
        )
        uid = (
            await db.one(
                """INSERT INTO media.drive_changes(workspace_id,space_id,folder_id,name,name_key,marker,byte_count)
            VALUES(org.scope(),:s,:f,:n,:k,:m,:length) RETURNING id""",
                s=root["space_id"],
                f=folder,
                n=path.name,
                k=normalize(path.name),
                m=marker,
                length=length,
            )
        )["id"]
        await conn.execute(
            text("""INSERT INTO media.drive_parts(change_id,start_byte,length,key)
            VALUES(:id,:start,:size,:key)"""),
            [
                {"id": uid, "start": i * PART, "size": size, "key": key}
                for i, (key, size) in enumerate(parts)
            ],
        )
    try:
        digest, checks = await asyncio.to_thread(
            snapshot, path, marker, parts, config.storage / "parts"
        )
        async with engine.begin() as conn:
            db = DB(conn)
            await db.one(
                """SELECT id FROM media.working_folders WHERE id=:f AND enabled FOR SHARE""",
                f=folder,
            )
            await conn.execute(
                text(
                    """UPDATE media.drive_parts SET sha256=:hash WHERE change_id=:id AND key=:key"""
                ),
                [{"id": uid, "key": key, "hash": checks[i]} for i, (key, _) in enumerate(parts)],
            )
            await db.one(
                """UPDATE media.drive_changes SET state='review',sha256=:hash
                WHERE id=:id AND state='copying' RETURNING id""",
                id=uid,
                hash=digest,
            )
            await db.audit("working.observe", "review", w=workspace, target=uid)
    except (OSError, Problem):
        async with engine.begin() as conn:
            await DB(conn).run(
                "UPDATE media.drive_changes SET state='discarded' WHERE id=:id AND state='copying'",
                id=uid,
            )
        raise
    return True


async def scan(engine: AsyncEngine, config: Settings, folder: UUID, mount: Path) -> int:
    async with engine.begin() as conn:
        db = DB(conn)
        await db.one("SELECT id FROM media.working_folders WHERE enabled AND id=:id", id=folder)
        await db.run(
            """UPDATE media.drive_changes SET state='discarded' WHERE folder_id=:id
            AND state='copying' AND observed_at<now()-interval '1 day'""",
            id=folder,
        )
    root = mount / folder.hex
    require(
        root.is_dir() and not root.is_symlink() and not root.is_junction(), 409, "root_unavailable"
    )
    count = 0
    delayed: OSError | Problem | None = None
    for path in root.iterdir():
        if not eligible(path.name):
            continue
        try:
            count += int(await stage(engine, config, folder, path))
        except (OSError, Problem) as exc:
            delayed = exc
    if delayed:
        raise Problem(409, "scan_delayed") from delayed
    async with engine.begin() as conn:
        await DB(conn).run(
            "UPDATE media.working_folders SET last_scan=now() WHERE id=:id AND enabled", id=folder
        )
    return count


async def main() -> None:
    if os.name != "posix" or len(sys.argv) != 2:
        raise SystemExit("Use the private Linux worker with one approved folder UUID")
    config = Settings(database_url("WORKER"))
    engine = create_async_engine(config.url, hide_parameters=True)
    try:
        print("Saved observations", await scan(engine, config, UUID(sys.argv[1]), Path("/working")))
    except (ValueError, OSError, SQLAlchemyError, Problem):
        raise SystemExit(
            "Working folder scan delayed. Review the private mapping and capacity."
        ) from None
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
