"""Bounded, expiring CSV jobs. Export rows are visible only through a pinned worker function."""

import asyncio
import csv
import io
import os
import shutil
from pathlib import Path

from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncEngine

from .config import Settings
from .core import DB
from .uploads import sync_directory


def safe(value: str) -> str:
    # Quote as text even when a spreadsheet trims spaces or control marks before a formula.
    if value.lstrip(" \t\r\n\v\f\u00a0\ufeff").startswith(
        ("=", "+", "-", "@", "＝", "＋", "－", "＠")
    ):
        return "'" + value
    return value


def write_csv(path: Path, rows: list[RowMapping], reserve: int) -> int:
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, quoting=csv.QUOTE_ALL)
    writer.writerow(
        ("Number", "Date", "Type", "Category", "Description", "BDT", "Status", "Void reason")
    )
    for r in rows:
        writer.writerow(
            (
                r["number"],
                r["entry_date"],
                r["kind"],
                safe(r["category"]),
                safe(r["note"]),
                r["amount"],
                "Void" if r["reason"] else "Posted",
                safe(r["reason"] or ""),
            )
        )
    payload = buf.getvalue().encode("utf-8-sig")
    path.parent.mkdir(exist_ok=True, parents=True)
    if shutil.disk_usage(path.parent).free < reserve + len(payload):
        raise OSError("Insufficient reserve")
    # Only this job has this generated key. FOR UPDATE prevents competing workers.
    try:
        with path.open("xb") as stream:
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
    except FileExistsError:
        # A crash between fsync and SQL commit may leave the identical candidate.
        if path.stat().st_size != len(payload) or path.read_bytes() != payload:
            raise OSError("Incomplete export candidate") from None
    sync_directory(path.parent)
    return len(payload)


async def process_cash_export(engine: AsyncEngine, settings: Settings) -> bool:
    async with engine.begin() as conn:
        db = DB(conn)
        await db.run("""UPDATE finance.cash_exports SET state='expired'
           WHERE state IN ('ready','queued') AND NOT finance.live_export(id)""")
        job = await db.optional("""SELECT id,storage_key FROM finance.cash_exports
           WHERE state='queued' ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1""")
        if not job:
            return False
        rows = await db.all("SELECT * FROM finance.export_rows(:job)", job=job["id"])
        length = None
        if 0 < len(rows) <= 10000:
            try:
                length = await asyncio.to_thread(
                    write_csv,
                    settings.storage / "objects" / job["storage_key"].hex,
                    rows,
                    settings.reserve_floor,
                )
            except OSError:
                pass
        await db.run(
            """UPDATE finance.cash_exports SET byte_count=:n,
            state=CASE WHEN NOT finance.live_export(id) THEN 'expired'
                       WHEN CAST(:n AS bigint) IS NULL THEN 'failed' ELSE 'ready' END
            WHERE id=:job""",
            n=length,
            job=job["id"],
        )
        return True
