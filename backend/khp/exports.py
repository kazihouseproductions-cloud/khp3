"""Explicit saved revision exports, bound to one actor, policy generation and session."""

import asyncio
import csv
import io
import json
import os
import shutil
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy.ext.asyncio import AsyncEngine

from .cash_exports import safe
from .cashbook import ExportStatus
from .config import Settings
from .core import (
    DB,
    Context,
    Ctx,
    Id,
    Model,
    Receipt,
    Result,
    Version,
    check_version,
    fingerprint,
    now,
    require,
)
from .cuts import Cut
from .feedback_scope import access
from .policy import Actor, load_policy
from .reviews import Confirmation, Impact, Proposal, Review, consume, locked
from .reviews import review as propose
from .security import reauth
from .story import Story
from .studio import SheetState, read_doc, read_snapshot
from .tool_access import permission
from .uploads import sync_directory
from .workbook import Snapshot, Workbook, report, workbook
from .writing import Block, Slide, Writing

router = APIRouter(tags=["exports"])


class PinVersion(Model):
    id: Id
    version: Version
    status_version: Version
    replies: int = Field(ge=0)


class NativeExport(Model):
    generation: int = Field(ge=1)
    sequence: int = Field(ge=0)
    kind: Literal["full", "selected", "range", "feedback"]
    clips: list[Id] = Field(default_factory=list, max_length=250)
    notes: list[PinVersion] = Field(default_factory=list, max_length=1000)


@router.post("/documents/{document}/media-export-check", operation_id="checkMediaExport")
async def media_check(ctx: Ctx, document: Id, body: NativeExport) -> Result[Receipt]:
    """Recheck immediately before each native download, even for a retried receipt."""
    row = await read_doc(ctx, document, content=True)
    require(row["kind"] == "cut" and row["project_id"], 404, "unavailable")
    require((await permission(ctx, row["project_id"], row["tab"])).export)
    require(
        (row["generation"], row["sequence"]) == (body.generation, body.sequence),
        409,
        "head_changed",
    )
    require(
        bool(body.clips) == (body.kind == "selected")
        and bool(body.notes) == (body.kind == "feedback"),
        422,
        "invalid_selection",
    )
    cut = Cut.model_validate(row["content"])
    clips = {clip.id: clip for clip in cut.clips}
    require(
        len(set(body.clips)) == len(body.clips) and set(body.clips) <= clips.keys(),
        422,
        "invalid_selection",
    )
    if body.notes:
        rights = await access(ctx, document)
        require(rights.export)
        requested = {item.id: item for item in body.notes}
        require(len(requested) == len(body.notes), 422, "invalid_selection")
        rows = await ctx.db.all(
            """SELECT f.id,f.version,f.clip_id,f.take_id,
            coalesce((SELECT max(s.version) FROM studio.feedback_status s WHERE s.feedback_id=f.id),1) AS status_version,
            (SELECT count(*) FROM studio.feedback_replies r WHERE r.feedback_id=f.id) AS replies
            FROM studio.feedback f WHERE f.document_id=:d AND f.id=ANY(:ids)
            AND f.removed_at IS NULL AND f.published_at IS NOT NULL""",
            d=document,
            ids=list(requested),
        )
        require(len(rows) == len(body.notes), 404, "unavailable")
        for record in rows:
            note = requested[record["id"]]
            check_version(record["version"], note.version)
            check_version(record["status_version"], note.status_version)
            clip = clips.get(record["clip_id"])
            present = (clip and any(t.id == record["take_id"] for t in clip.takes)) or any(
                record["take_id"] in take.split_chain
                for segment in cut.clips
                for take in segment.takes
            )
            require(
                present and note.replies == record["replies"],
                409,
                "feedback_changed",
            )
    inputs = (document, ctx.user["session_id"], body.model_dump(mode="json"))
    receipt = await ctx.previous("checkMediaExport", inputs) or await ctx.commit_record(
        "checkMediaExport",
        inputs,
        subject=document,
        document_id=document,
        version=str(body.sequence),
    )
    return ctx.result(receipt, receipt)


class Export(Proposal):
    document_id: Id
    revision_id: Id
    format: Literal["json", "csv"]


async def check(ctx: Context, body: Export) -> Impact:
    row = await read_doc(ctx, body.document_id)
    require(row["kind"] != "mood", 422, "unsupported_export")
    if row["project_id"]:
        require((await permission(ctx, row["project_id"], row["tab"])).export)
    else:
        require(row["owner_id"] == ctx.person)
    check_version(row["version"], body.base_version)
    snap = await read_snapshot(ctx, body.document_id, body.revision_id)
    info = {
        "script": "Screenplay paragraphs in reading order",
        "word": "Paragraph text in reading order",
        "slides": "Slide titles and body text",
        "sheet": "All cells including literal formulas",
        "story": "Shot and panel text and timing",
        "cut": "The selected takes and their trim and timing",
    }[row["kind"]]
    if body.format == "json":
        info = "Complete saved document, including reference IDs and alternate takes when present"
    return Impact(
        title=f"Export {row['title']} · Revision {snap.number}",
        effects=[
            body.format.upper() + " · " + info,
            "No attached media bytes, feedback or live edits.",
            "Private to this session for one hour. Downloaded copies remain on your device.",
        ],
        requires_password=body.format == "json",
        change_token=body.revision_id.hex,
    )


@router.post("/export-reviews", operation_id="previewExport")
async def preview(ctx: Ctx, body: Export | Workbook) -> Result[Review]:
    if isinstance(body, Workbook):
        _, impact = await report(ctx, body)
        return ctx.result(await propose(ctx, "document.export", body, impact))
    return ctx.result(await propose(ctx, "document.export", body, await check(ctx, body)))


async def status(ctx: Context, key: UUID) -> ExportStatus | None:
    await load_policy(ctx)
    row = await ctx.db.optional(
        "SELECT id,state,expires_at,version_id FROM media.document_exports WHERE session_id=:sid AND id=:key",
        sid=ctx.user["session_id"],
        key=key,
    )
    if not row:
        return None
    state: Literal["queued", "ready", "failed", "expired"] = (
        "expired" if row["expires_at"] <= now() else row["state"]
    )
    return ExportStatus(
        id=key,
        state=state,
        expires_at=row["expires_at"],
        file_id=key if state == "ready" else None,
        version_id=row["version_id"] if state == "ready" else None,
    )


@router.post("/export-reviews/{review}/confirm", operation_id="createExport", status_code=202)
async def confirm(ctx: Ctx, review: Id, body: Confirmation) -> Result[ExportStatus]:
    inputs = (review, body.base_version)
    receipt = await ctx.previous("createExport", inputs)
    if not receipt:
        record = await locked(ctx, "document.export", review, body)
        doc = rev = None
        subjects = None
        snapshot = None
        if record["proposal"]["format"] == "xlsx":
            comparison = Workbook.model_validate(record["proposal"])
            snapshot, impact = await report(ctx, comparison)
            subjects = comparison.person_ids
        else:
            request = Export.model_validate(record["proposal"])
            impact = await check(ctx, request)
            doc, rev = request.document_id, request.revision_id
        if impact.requires_password:
            await reauth(ctx, body.current_password)
        await consume(ctx, record, impact)
        key = (
            await ctx.db.one(
                """INSERT INTO media.document_exports(workspace_id,actor,session_id,document_id,revision_id,policy,format,subjects,comparison,expires_at)
            VALUES(org.scope(),org.actor(),:sid,:doc,:rev,:version,:format,CAST(:subjects AS uuid[]),CAST(:snapshot AS jsonb),
              CASE WHEN :format='xlsx' THEN least(now()+interval '1 hour',
                  (date_trunc('day',now() AT TIME ZONE 'Asia/Dhaka')+interval '1 day') AT TIME ZONE 'Asia/Dhaka')
                  ELSE now()+interval '1 hour' END) RETURNING id""",
                sid=ctx.user["session_id"],
                doc=doc,
                rev=rev,
                subjects=subjects,
                snapshot=snapshot.model_dump_json() if snapshot else None,
                version=ctx.workspace["policy"],
                format=record["proposal"]["format"],
            )
        )["id"]
        receipt = await ctx.commit_record(
            "createExport",
            inputs,
            export_id=key,
            document_id=doc,
            revision_id=rev,
        )
    assert receipt.export_id
    result = await status(ctx, receipt.export_id)
    require(result, 404, "unavailable")
    assert result
    return ctx.result(result, receipt)


def payload(content: SheetState | Story | Cut | Writing, fmt: str) -> bytes:
    if fmt == "json":
        return content.model_dump_json().encode("utf-8")
    buf = io.StringIO(newline="")
    out = csv.writer(buf, quoting=csv.QUOTE_ALL)
    if isinstance(content, Writing):
        out.writerow(["ID", "Type or title", "Text"])
        for item in content.entries:
            if isinstance(item, Block):
                out.writerow([item.id, item.type, safe(item.text)])
            elif isinstance(item, Slide):
                out.writerow([item.id, safe(item.title), safe(item.body)])
            else:
                out.writerow([item.id, item.kind, safe("".join(r.insert for r in item.runs))])
    elif isinstance(content, SheetState):

        def value(key: str) -> str:
            field = content.values.get(key)
            return safe(field.value) if field else ""

        out.writerow([value(f"heading/{c}") for c in content.columns])
        for r in content.rows:
            out.writerow([value(f"cell/{r}/{c}") for c in content.columns])
    elif isinstance(content, Story):
        out.writerow(
            [
                "Scene",
                "Shot",
                "Panel",
                "Description",
                "Caption",
                "Camera",
                "Start",
                "End (exclusive)",
                "FPS",
            ]
        )
        start = 0
        for shot in content.shots:
            for i, p in enumerate(shot.panels):
                out.writerow(
                    [
                        safe(shot.scene),
                        str(shot.id),
                        i + 1,
                        safe(shot.description),
                        safe(p.caption),
                        safe(p.camera),
                        start,
                        start + p.frames,
                        content.fps,
                    ]
                )
                start += p.frames
    else:
        out.writerow(
            [
                "Track",
                "Visible",
                "Clip",
                "Label",
                "Start",
                "Take",
                "File version",
                "First",
                "End (exclusive)",
                "Alpha",
                "FPS",
            ]
        )
        for c in sorted(content.clips, key=lambda c: (c.track, c.start)):
            t = c.selected()
            out.writerow(
                [
                    c.track + 1,
                    c.visible,
                    str(c.id),
                    safe(c.label),
                    c.start,
                    t.id if t else "",
                    t.version_id if t else "",
                    t.first if t else "",
                    t.end if t else "",
                    t.alpha if t else "",
                    content.fps,
                ]
            )
    return buf.getvalue().encode("utf-8-sig")


def write(path: Path, data: bytes, reserve: int) -> None:
    path.parent.mkdir(mode=0o700, exist_ok=True, parents=True)
    if len(data) > 8 << 20 or shutil.disk_usage(path.parent).free < reserve + len(data):
        raise OSError("capacity")
    try:
        with path.open("xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
    except FileExistsError:
        if path.stat().st_size != len(data) or path.read_bytes() != data:
            raise OSError("incomplete export") from None
    sync_directory(path.parent)


async def process_export(engine: AsyncEngine, config: Settings) -> bool:
    async with engine.begin() as conn:
        db = DB(conn)
        await db.run(
            """UPDATE media.document_exports SET state='expired' WHERE state IN ('queued','ready') AND NOT media.live_document_export(id)"""
        )
        job = await db.optional(
            "SELECT * FROM media.document_exports WHERE state='queued' ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED"
        )
        if not job:
            return False
        await db.scope(job["workspace_id"], job["actor"])
        await load_policy(Actor(db, job["actor"]))
        source = await db.optional("SELECT * FROM media.document_payload(:id)", id=job["id"])
        length = None
        if job["format"] == "xlsx":
            try:
                snap = Snapshot.model_validate_json(json.dumps(job["comparison"]))
                if [item.person_id for item in snap.rows] != job["subjects"]:
                    raise ValueError("changed report scope")
                data = await asyncio.to_thread(workbook, snap)
                await asyncio.to_thread(
                    write,
                    config.storage / "objects" / job["storage_key"].hex,
                    data,
                    config.reserve_floor,
                )
                length = len(data)
            except (OSError, KeyError, ValueError):
                pass
        elif source and fingerprint(source["content"]) == source["digest"]:
            try:
                raw = source["content"]
                models: dict[str, type[SheetState | Story | Cut | Writing]] = {
                    "script/1": Writing,
                    "word/1": Writing,
                    "slides/1": Writing,
                    "sheet/1": SheetState,
                    "story/1": Story,
                    "cut/1": Cut,
                }
                model = models[raw["format"]]
                data = await asyncio.to_thread(payload, model.model_validate(raw), job["format"])
                await asyncio.to_thread(
                    write,
                    config.storage / "objects" / job["storage_key"].hex,
                    data,
                    config.reserve_floor,
                )
                length = len(data)
            except (OSError, KeyError, ValueError):
                pass
        await db.run(
            """UPDATE media.document_exports SET byte_count=:n,state=CASE WHEN NOT media.live_document_export(id)
           THEN 'expired' WHEN CAST(:n AS bigint) IS NULL THEN 'failed' ELSE 'ready' END WHERE id=:id""",
            n=length,
            id=job["id"],
        )
        return True
