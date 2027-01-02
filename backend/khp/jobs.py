"""Transfer diagnostics and controlled retries without disclosing uploader or file identities."""

import asyncio
import shutil
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query

from .core import DHAKA, Ctx, Day, Id, Model, Receipt, Result, Version, check_version, now, require
from .policy import load_policy
from .reviews import Page, page
from .schedule import Reason
from .uploads import owned

router = APIRouter(tags=["operations"])


class FailureQuery(Page):
    kind: Literal["upload_verification"] | None = None
    state: Literal["failed", "waiting"] | None = None
    start: Day | None = None
    end: Day | None = None


class FailedJob(Model):
    id: UUID
    kind: Literal["upload_verification"] = "upload_verification"
    created_at: datetime
    state: Literal["failed", "waiting"]
    attempts: int
    version: str
    reason: str
    retryable: bool


class RetryJob(Model):
    base_version: Version
    reason: Reason


@router.get("/admin/jobs", operation_id="listFailedJobs")
async def failed(ctx: Ctx, query: Annotated[FailureQuery, Query()]) -> Result[list[FailedJob]]:
    require(ctx.admin)
    require(not query.start or not query.end or query.end >= query.start, 422, "invalid_dates")
    rows = await ctx.db.all("SELECT * FROM media.operator_jobs() ORDER BY created_at DESC,id")
    result = []
    for row in rows:
        day = row["created_at"].astimezone(DHAKA).date()
        if (
            (query.start and day < query.start)
            or (query.end and day > query.end)
            or (query.state and query.state != row["state"])
        ):
            continue
        result.append(FailedJob.model_validate(dict(row)))
    return page(ctx, query, result)


@router.post("/admin/jobs/{job}/retry", operation_id="retryJob")
async def retry(ctx: Ctx, job: Id, body: RetryJob) -> Result[Receipt]:
    require(ctx.admin)
    inputs = (job, body.model_dump(mode="json"))
    if prior := await ctx.previous("retryJob", inputs):
        return ctx.result(prior, prior)
    policy = await load_policy(ctx)
    row = await ctx.db.one("SELECT * FROM media.retry_source(:id)", id=job)
    check_version(row["attempts"], body.base_version)
    require(
        row["eligible"]
        and row["owner_id"] in policy.people
        and (not row["project_id"] or policy.visible(row["project_id"], row["owner_id"])),
        409,
        "retry_unavailable",
    )
    changed = await ctx.db.one(
        "SELECT media.request_retry(:id,:v) AS ready", id=job, v=row["attempts"]
    )
    require(changed["ready"], 409, "retry_unavailable")
    receipt = await ctx.commit_record(
        "retryJob", inputs, subject=job, reason=body.reason, event="job.queued"
    )
    return ctx.result(receipt, receipt)


class VerificationStatus(Model):
    id: UUID
    kind: Literal["upload_verification"] = "upload_verification"
    state: Literal["queued", "checking", "waiting", "published", "failed", "canceled"]
    attempts: int
    next_attempt: datetime | None
    reason: str | None


@router.get("/jobs/{job}", operation_id="getJob")
async def get_job(ctx: Ctx, job: Id) -> Result[VerificationStatus]:
    upload = await owned(ctx, job)
    row = await ctx.db.one("SELECT * FROM media.job_state(:id)", id=job)
    state = upload["state"]
    if state == "verifying":
        state = "checking" if row["claimed"] else ("waiting" if row["attempts"] else "queued")
    return ctx.result(
        VerificationStatus(
            id=job,
            state=state,
            attempts=row["attempts"],
            next_attempt=row["due"] if state == "waiting" else None,
            reason=upload["failure"],
        )
    )


class ServiceStatus(Model):
    database: Literal["available"] = "available"
    worker: Literal["recent", "stale", "unknown"]
    last_contact: datetime | None
    pending: int
    running: int
    inspection_wait: int
    failed: int
    cleanup: int
    storage: Literal["above_reserve", "low", "unknown"]
    backup: Literal["unknown", "recent", "stale"]
    last_snapshot: datetime | None
    wal: Literal["disabled", "pending", "archived", "failed"]
    last_wal: datetime | None
    ai: Literal["not_configured", "configured"] = "not_configured"
    inference_capacity: Literal["unmeasured", "low", "embedding", "text_image", "reference_image"]
    compute: Literal["idle", "reserved", "unconfirmed"]


@router.get("/admin/status", operation_id="getServiceStatus")
async def service_status(ctx: Ctx) -> Result[ServiceStatus]:
    require(ctx.admin)
    summary = await ctx.db.one("SELECT * FROM media.queue_summary()")
    archive = await ctx.db.one("""WITH logical AS (
        SELECT max(snapshot_at) AS last_snapshot FROM ops.backup_runs
    )
    SELECT last_snapshot,
        CASE WHEN last_snapshot IS NULL OR last_snapshot>clock_timestamp() THEN 'unknown'
             WHEN last_snapshot < clock_timestamp()-interval '15 minutes' THEN 'stale'
             ELSE 'recent' END AS backup,
        CASE WHEN current_setting('archive_mode')='off' THEN 'disabled'
             WHEN last_failed_time IS NOT NULL AND (last_archived_time IS NULL OR
                 last_failed_time>=last_archived_time) THEN 'failed'
             WHEN last_archived_time IS NULL THEN 'pending'
             ELSE 'archived' END AS wal,
        last_archived_time AS last_wal
    FROM logical CROSS JOIN pg_catalog.pg_stat_archiver""")
    contact = await ctx.db.one("""SELECT last_seen,capacity,
        CASE WHEN until_at IS NULL OR until_at<=clock_timestamp() THEN 'idle'
          WHEN pulse>clock_timestamp()-interval '30 seconds' THEN 'reserved'
          ELSE 'unconfirmed' END AS state
        FROM ops.worker_contact CROSS JOIN ops.compute_slot""")
    last = contact["last_seen"]
    service = ctx.request.app.state.settings
    storage: Literal["above_reserve", "low", "unknown"] = "unknown"
    try:
        free = min(
            (
                await asyncio.gather(
                    *[
                        asyncio.to_thread(shutil.disk_usage, service.storage / area)
                        for area in ("parts", "objects")
                    ]
                )
            ),
            key=lambda d: d.free,
        ).free
        reserved = (await ctx.db.one("SELECT media.reserved() AS total"))["total"]
        storage = "low" if free - reserved <= service.reserve_floor else "above_reserve"
    except OSError:
        pass
    return ctx.result(
        ServiceStatus(
            **dict(summary),
            **dict(archive),
            compute=contact["state"],
            ai="configured"
            if service.embedding_profile
            or service.text_image_profile
            or service.reference_image_profile
            else "not_configured",
            inference_capacity=contact["capacity"]
            if last and abs((now() - last).total_seconds()) <= 45
            else "unmeasured",
            last_contact=last,
            storage=storage,
            worker="unknown"
            if not last
            else "recent"
            if abs((now() - last).total_seconds()) <= 45
            else "stale",
        )
    )
