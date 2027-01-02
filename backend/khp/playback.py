"""Private saved-cut plans and individually cancelable preparation demand."""

import asyncio
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Response
from fastapi.responses import StreamingResponse
from pydantic import Field
from sqlalchemy import RowMapping

from .core import (
    COOKIE,
    DB,
    Context,
    Ctx,
    Id,
    Model,
    Problem,
    Receipt,
    Result,
    fingerprint,
    load_user,
    require,
)
from .cuts import Cut, Frame
from .files import RECHECK_BYTES, RECHECK_SECONDS, byte_range
from .policy import Actor, load_policy
from .render import STEP, Section, recipes
from .reviews import Page, page
from .studio import read_doc, read_snapshot
from .tasks import command
from .tool_access import permission

router = APIRouter(tags=["playback"])


class RequestPlan(Model):
    revision_id: Id
    sequence_id: Id
    playhead: Frame = 0
    quality: Literal["auto", "preview", "original"] = "auto"
    h264: bool


class Plan(Model):
    id: UUID
    document_id: UUID
    revision_id: UUID
    sequence_id: UUID
    frames: int
    playhead: int
    expires_at: datetime
    fps: Literal[24] = 24
    profile: Literal["combined-720-v1"] = "combined-720-v1"


class Window(Section):
    id: UUID
    state: Literal["ready", "waiting", "rendering", "failed", "idle"]
    byte_count: int | None
    failure: Literal["source_unavailable", "render_failed", "storage_low"] | None


class Manifest(Page):
    first: int = Field(default=0, ge=0, strict=False)
    end: int = Field(default=86400, le=86400, gt=0, strict=False)
    profile: Literal["combined-720-v1"] = "combined-720-v1"


class Prepare(Model):
    revision_id: Id
    sequence_id: Id
    profile: Literal["combined-720-v1"]


class Preparation(Model):
    id: UUID
    plan_id: UUID
    ready_frames: int
    total_frames: int
    state: Literal["preparing", "ready", "canceled", "failed"]
    failed: list[UUID]
    gaps: list[int]


async def get_plan(ctx: Context, key: UUID) -> Plan:
    await load_policy(ctx)
    r = await ctx.db.one(
        """SELECT id,document_id,revision_id,sequence_id,frames,playhead,expires_at FROM media.playback_plans WHERE id=:p""",
        p=key,
    )
    await dependencies(ctx.db, key)
    return Plan.model_validate(dict(r))


async def dependencies(db: DB, key: UUID) -> None:
    # The role must see *every* exact asset, including layers outside the requested byte range.
    await db.one(
        """SELECT 1 FROM media.playback_plans p WHERE p.id=:p AND NOT EXISTS(
        SELECT 1 FROM media.plan_windows w JOIN media.preview_sections s ON s.id=w.section_id
        CROSS JOIN LATERAL (
          SELECT input.ref,false AS sound FROM jsonb_array_elements(s.recipe->'layers') layer
          CROSS JOIN LATERAL (VALUES (layer.value), (layer.value->'alternate')) AS input(ref)
          UNION ALL SELECT value,true FROM jsonb_array_elements(s.recipe->'sounds')
        ) AS deps
        WHERE w.plan_id=p.id AND ref IS NOT NULL AND NOT EXISTS(
          SELECT 1 FROM media.file_versions v WHERE v.id=(ref->>'version_id')::uuid
          AND v.file_id=(ref->>'file_id')::uuid
          AND CASE WHEN deps.sound THEN v.sound IS NOT NULL ELSE v.movie IS NOT NULL END))""",
        p=key,
    )


@router.post(
    "/documents/{document}/playback-plans", operation_id="createPlaybackPlan", status_code=201
)
async def create(ctx: Ctx, document: Id, body: RequestPlan) -> Result[Plan]:
    doc = await read_doc(ctx, document)
    require(doc["kind"] == "cut", 422, "not_a_cut")
    await permission(ctx, doc["project_id"], "flow/view")
    require(body.quality != "original" and body.h264, 422, "unsupported_profile")
    inputs = command(document, body)
    if (prior := await ctx.previous("createPlaybackPlan", inputs)) and prior.playback_id:
        return ctx.result(await get_plan(ctx, prior.playback_id), prior)
    cut = (await read_snapshot(ctx, document, body.revision_id)).content
    require(isinstance(cut, Cut) and cut.id == body.sequence_id, 409, "sequence_changed")
    assert isinstance(cut, Cut)
    parts = recipes(cut)
    require(body.playhead < parts[-1].end, 422, "outside_cut")
    count = await ctx.db.one("SELECT count(*) n FROM media.playback_plans")
    require(count["n"] < 500, 429, "active_plan_limit")
    plan = (
        await ctx.db.one(
            """INSERT INTO media.playback_plans(workspace_id,actor,document_id,revision_id,sequence_id,policy,frames,playhead)
        VALUES(org.scope(),org.actor(),:d,:r,:s,:v,:total,:at) RETURNING id""",
            d=document,
            r=body.revision_id,
            s=cut.id,
            v=ctx.workspace["policy"],
            total=parts[-1].end,
            at=body.playhead,
        )
    )["id"]
    # One batched insert per table. The workspace write lock orders duplicate requests.
    section_values = [
        {
            "d": document,
            "sig": fingerprint(s.model_dump(mode="json", exclude_none=True)),
            "recipe": s.model_dump_json(exclude_none=True),
        }
        for s in parts
    ]
    from sqlalchemy import text

    await ctx.db.conn.execute(
        text("""INSERT INTO media.preview_sections(workspace_id,document_id,signature,recipe)
        VALUES(org.scope(),:d,:sig,CAST(:recipe AS jsonb)) ON CONFLICT DO NOTHING"""),
        section_values,
    )
    await ctx.db.conn.execute(
        text("""INSERT INTO media.plan_windows(workspace_id,document_id,plan_id,first_frame,section_id,urgent)
        SELECT org.scope(),:d,:p,:f,id,:urgent FROM media.preview_sections WHERE document_id=:d AND signature=:sig"""),
        [
            {
                "d": document,
                "p": plan,
                "f": s.first,
                "sig": v["sig"],
                "urgent": 0 <= s.first // STEP - body.playhead // STEP <= 2,
            }
            for s, v in zip(parts, section_values, strict=True)
        ],
    )
    inserted = await ctx.db.one(
        "SELECT count(*) n FROM media.plan_windows WHERE plan_id=:id", id=plan
    )
    require(inserted["n"] == len(parts), 409, "unavailable_cut")
    result = await get_plan(ctx, plan)
    receipt = await ctx.commit_record(
        "createPlaybackPlan",
        inputs,
        subject=document,
        document_id=document,
        revision_id=body.revision_id,
        playback_id=plan,
    )
    return ctx.result(result, receipt)


STATUS = """SELECT s.id,s.recipe,s.byte_count,s.failure,CASE WHEN s.storage_key IS NOT NULL THEN 'ready'
    WHEN s.failure IS NOT NULL THEN 'failed' WHEN s.lease IS NOT NULL THEN 'rendering'
    WHEN w.urgent OR EXISTS (SELECT 1 FROM media.preparations r WHERE r.plan_id=w.plan_id AND canceled_at IS NULL)
    THEN 'waiting' ELSE 'idle' END AS state FROM media.plan_windows w JOIN media.preview_sections s
    ON w.workspace_id=s.workspace_id AND s.id=w.section_id WHERE w.plan_id=:p ORDER BY w.first_frame"""


@router.get("/playback-plans/{plan}/manifest", operation_id="getPlaybackManifest")
async def manifest(ctx: Ctx, plan: Id, query: Annotated[Manifest, Query()]) -> Result[list[Window]]:
    await get_plan(ctx, plan)
    require(query.first < query.end, 422, "bad_window")
    rows = await ctx.db.all(STATUS, p=plan)
    return page(
        ctx,
        query,
        [
            Window(
                id=r["id"],
                state=r["state"],
                byte_count=r["byte_count"],
                failure=r["failure"],
                **r["recipe"],
            )
            for r in rows
            if r["recipe"]["first"] < query.end and query.first < r["recipe"]["end"]
        ],
    )


async def progress(ctx: Context, key: UUID, receipt: Receipt | None = None) -> Result[Preparation]:
    await load_policy(ctx)
    prep = await ctx.db.one("SELECT * FROM media.preparations WHERE id=:id", id=key)
    plan = await get_plan(ctx, prep["plan_id"])
    rows = await ctx.db.all(STATUS, p=plan.id)
    gaps = [r["recipe"]["first"] for r in rows if r["state"] != "ready"]
    failed = [r["id"] for r in rows if r["failure"]]
    ready = sum(r["recipe"]["end"] - r["recipe"]["first"] for r in rows if r["state"] == "ready")
    return ctx.result(
        Preparation(
            id=key,
            plan_id=plan.id,
            ready_frames=ready,
            total_frames=plan.frames,
            gaps=gaps,
            failed=failed,
            state="canceled"
            if prep["canceled_at"]
            else "failed"
            if failed
            else "ready"
            if ready == plan.frames
            else "preparing",
        ),
        receipt,
    )


@router.post("/playback-plans/{plan}/preparations", operation_id="prepareSequence", status_code=202)
async def prepare(ctx: Ctx, plan: Id, body: Prepare) -> Result[Preparation]:
    current = await get_plan(ctx, plan)
    require(
        current.revision_id == body.revision_id and current.sequence_id == body.sequence_id,
        409,
        "sequence_changed",
    )
    inputs = command(plan, body)
    prior = await ctx.previous("prepareSequence", inputs)
    if prior and prior.preparation_id:
        return await progress(ctx, prior.preparation_id, prior)
    key = (
        await ctx.db.one(
            "INSERT INTO media.preparations(workspace_id,plan_id,actor) VALUES(org.scope(),:p,org.actor()) RETURNING id",
            p=plan,
        )
    )["id"]
    receipt = await ctx.commit_record(
        "prepareSequence",
        inputs,
        subject=current.document_id,
        document_id=current.document_id,
        playback_id=plan,
        preparation_id=key,
    )
    return await progress(ctx, key, receipt)


@router.get("/preparations/{preparation}", operation_id="getPreparation")
async def preparation_status(ctx: Ctx, preparation: Id) -> Result[Preparation]:
    return await progress(ctx, preparation)


@router.delete("/preparations/{preparation}", operation_id="cancelPreparation")
async def cancel(ctx: Ctx, preparation: Id) -> Result[Preparation]:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT plan_id FROM media.preparations WHERE id=:id", id=preparation)
    current = await get_plan(ctx, row["plan_id"])
    prior = await ctx.previous("cancelPreparation", preparation)
    if not prior:
        await ctx.db.run(
            "UPDATE media.preparations SET canceled_at=coalesce(canceled_at,now()) WHERE id=:id",
            id=preparation,
        )
        prior = await ctx.commit_record(
            "cancelPreparation",
            preparation,
            subject=current.document_id,
            document_id=current.document_id,
            playback_id=current.id,
            preparation_id=preparation,
        )
    return await progress(ctx, preparation, prior)


async def available(db: DB, plan: UUID, section: UUID) -> RowMapping:
    await dependencies(db, plan)
    row = await db.one(
        """SELECT s.storage_key,s.byte_count,s.failure FROM media.plan_windows w
        JOIN media.preview_sections s ON s.id=w.section_id AND s.workspace_id=w.workspace_id
        WHERE w.plan_id=:p AND s.id=:s""",
        p=plan,
        s=section,
    )
    if not row["storage_key"]:
        raise Problem(
            503,
            "preview_failed" if row["failure"] else "preview_pending",
            None if row["failure"] else 2,
        )
    return row


async def stream(
    ctx: Context, plan: UUID, section: UUID, path: Path, start: int, end: int
) -> AsyncIterator[bytes]:
    checked = monotonic()
    last = start
    with path.open("rb") as src:
        src.seek(start)
        while start < end:
            chunk = await asyncio.to_thread(src.read, min(262144, end - start))
            if not chunk:
                raise OSError("Incomplete rendition")
            if start - last >= RECHECK_BYTES or monotonic() - checked >= RECHECK_SECONDS:
                try:
                    async with ctx.request.app.state.engine.begin() as conn:
                        db = DB(conn)
                        await db.one("SELECT id FROM org.workspaces WHERE id=:w FOR SHARE", w=ctx.w)
                        actor = await load_user(db, ctx.w, ctx.request.cookies.get(COOKIE, ""))
                        require(
                            actor
                            and not actor["restricted"]
                            and actor["session_id"] == ctx.user["session_id"]
                        )
                        await load_policy(Actor(db, ctx.person))
                        row = await available(db, plan, section)
                        require(row["storage_key"].hex == path.name)
                except Problem as e:
                    raise ConnectionAbortedError("Preview access ended") from e
                last, checked = start, monotonic()
            yield chunk
            start += len(chunk)


@router.get(
    "/playback-plans/{plan}/sections/{section}/content",
    operation_id="getPlaybackSection",
    response_class=Response,
    responses={
        200: {"content": {"video/mp4": {}}},
        206: {"description": "Single range"},
        416: {"description": "Invalid range"},
    },
)
@router.head(
    "/playback-plans/{plan}/sections/{section}/content",
    operation_id="headPlaybackSection",
    response_class=Response,
)
async def content(
    ctx: Ctx, plan: Id, section: Id, profile: Literal["combined-720-v1"] = "combined-720-v1"
) -> Response:
    await load_policy(ctx)
    row = await available(ctx.db, plan, section)
    path = ctx.request.app.state.settings.storage / "objects" / row["storage_key"].hex
    size = row["byte_count"]
    require(path.is_file() and path.stat().st_size == size, 503, "preview_unavailable")
    etag = '"' + row["storage_key"].hex + '"'
    headers = {
        "ETag": etag,
        "Accept-Ranges": "bytes",
        "Content-Type": "video/mp4",
        "Content-Length": str(size),
        "Content-Disposition": "inline",
    }
    if ctx.request.method == "HEAD":
        return Response(headers=headers)
    source = ctx.request.headers
    field = source.get("range") if source.get("if-range", etag) == etag else None
    interval = byte_range(field, size)
    if interval is None:
        return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
    start, end = interval
    partial = field and field.startswith("bytes=") and "," not in field
    if partial:
        headers["Content-Length"] = str(end - start)
        headers["Content-Range"] = f"bytes {start}-{end - 1}/{size}"
    return StreamingResponse(
        stream(ctx, plan, section, path, start, end),
        status_code=206 if partial else 200,
        headers=headers,
    )
