"""Quarantine a restored database before attaching an application or worker."""

import asyncio
import sys

from sqlalchemy.ext.asyncio import create_async_engine

from .config import database_url
from .core import DB


async def quarantine(db: DB) -> None:
    workspace = await db.one("UPDATE org.workspaces SET policy=policy+1 RETURNING id")
    await db.run(
        "UPDATE auth.sessions SET revoked_at=now(),version=version+1 WHERE revoked_at IS NULL"
    )
    await db.run("DELETE FROM auth.live_tickets")
    await db.run("DELETE FROM ops.live_cursors")
    await db.run("DELETE FROM studio.edit_leases")
    await db.run("UPDATE ops.backup_runs SET retired_at=now() WHERE retired_at IS NULL")
    await db.run("DELETE FROM media.playback_plans")
    await db.run("DELETE FROM media.preview_sections")
    # Rebuild against a fresh isolated collection after revalidating the recovered sources.
    await db.run("DELETE FROM ai.task_points")
    await db.run("""UPDATE ai.image_jobs SET state='stale',reason='restored',lease=NULL,due=NULL
        WHERE state IN ('queued','running')""")
    await db.run("UPDATE media.working_folders SET enabled=false,last_scan=NULL")
    await db.run("UPDATE media.drive_changes SET state='discarded' WHERE state='copying'")
    await db.run("""UPDATE media.upload_sessions SET state='canceled',version=version+1
        WHERE state='verifying' AND id IN (SELECT upload_id FROM media.drive_changes)""")
    await db.run(
        "UPDATE media.document_exports SET state='expired' WHERE state IN ('ready','queued')"
    )
    await db.run(
        "UPDATE studio.dispatch_jobs SET state='blocked' WHERE state IN ('manual','pending')"
    )
    await db.run("UPDATE attendance.readers SET enabled=false")
    # Restored evidence requires an explicit review before it can affect a shift.
    await db.run("DELETE FROM attendance.posting_queue")
    # An older snapshot cannot prove which preferences have since been forgotten.
    await db.run("""UPDATE ai.response_preferences SET value=NULL,enabled=false,forgotten_at=now(),
        updated_at=now(),version=version+1 WHERE forgotten_at IS NULL""")
    await db.run(
        "UPDATE attendance.sync_requests SET frozen_at=now() WHERE finished_at IS NULL AND frozen_at IS NULL"
    )
    await db.run(
        "UPDATE finance.cash_exports SET state='expired' WHERE state IN ('queued','ready')"
    )
    await db.run("UPDATE ops.worker_contact SET last_seen=NULL, capacity='unmeasured'")
    await db.run("UPDATE ops.compute_slot SET epoch=epoch+1,kind=NULL,pulse=NULL,until_at=NULL")
    await db.run("UPDATE ops.batches SET state='discarded',draft='[]' WHERE state='review'")
    await db.run("UPDATE ops.command_reviews SET consumed_at=now() WHERE consumed_at IS NULL")
    await db.run(
        "UPDATE auth.accounts SET credential_version=credential_version+1,generation=generation+1,version=version+1"
    )
    await db.run(
        """UPDATE auth.credentials SET verifier='',temporary=true,expires_at=now(),exchanged_at=now()"""
    )
    await db.audit("restore.quarantine", "committed", w=workspace["id"])


async def main() -> None:
    url = database_url("MIGRATION")
    if not sys.stdin.isatty() or not url.database or not url.database.startswith("restore_"):
        raise SystemExit("Use an isolated restore_ database and an interactive terminal")
    if (
        input("Invalidate every credential in the isolated restore. Type the database name > ")
        != url.database
    ):
        raise SystemExit("No changes")
    engine = create_async_engine(url, hide_parameters=True)
    try:
        async with engine.begin() as conn:
            await quarantine(DB(conn))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
