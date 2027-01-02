"""Authorization precedes metadata, validators, ranges and attachment bytes."""

import asyncio
import re
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path
from time import monotonic
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Query, Response
from fastapi.responses import StreamingResponse

from .core import COOKIE, DB, Context, Ctx, Id, Model, Result, load_user, require
from .image_sequences import INFO, SequenceCard
from .policy import Actor, load_policy
from .probe import Movie, Sound
from .reviews import Paging, Search, page
from .stills import Still
from .uploads import authorize

router = APIRouter(tags=["files"])


class File(Model):
    movie: Movie | None = None
    sound: Sound | None = None
    still: Still | None = None
    id: UUID
    name: str
    space_id: UUID
    head: UUID


class FileVersion(Model):
    movie: Movie | None = None
    sound: Sound | None = None
    still: Still | None = None
    id: UUID
    file_id: UUID
    number: int
    byte_count: int
    creator: UUID
    created_at: datetime
    votes: int
    voted: bool
    disposition: Literal["attachment"] = "attachment"


class Resources(Search):
    space_id: Id
    kind: Literal["file", "image_sequence"] = "file"


@router.get("/resources", operation_id="listResources")
async def resources(
    ctx: Ctx, query: Annotated[Resources, Query()]
) -> Result[list[File]] | Result[list[SequenceCard]]:
    await authorize(ctx, query.space_id, False)
    if query.kind == "image_sequence":
        sequences = await ctx.db.all(
            "SELECT "
            + INFO
            + " FROM media.image_sequences WHERE space_id=:s ORDER BY created_at DESC,id",
            s=query.space_id,
        )
        return page(
            ctx,
            query,
            [
                SequenceCard.model_validate(dict(s))
                for s in sequences
                if query.search.casefold() in s["label"].casefold()
            ],
        )
    rows = await ctx.db.all(
        """SELECT f.id,f.name,f.space_id,f.head,v.still,v.movie,v.sound FROM media.files f JOIN media.file_versions v
            ON v.file_id=f.id AND v.id=f.head WHERE f.space_id=:s ORDER BY f.name_key,f.id""",
        s=query.space_id,
    )
    return page(
        ctx,
        query,
        [
            File.model_validate(dict(r))
            for r in rows
            if query.search.casefold() in r["name"].casefold()
        ],
    )


@router.get("/files/{file}", operation_id="getFile")
async def get_file(ctx: Ctx, file: Id) -> Result[File]:
    await load_policy(ctx)
    row = await ctx.db.one(
        """SELECT f.id,f.name,f.space_id,f.head,v.still,v.movie,v.sound FROM media.files f JOIN media.file_versions v
            ON v.file_id=f.id AND v.id=f.head WHERE f.id=:f""",
        f=file,
    )
    return ctx.result(File.model_validate(dict(row)))


VERSION = """SELECT v.id,v.file_id,v.number,v.byte_count,v.creator,v.created_at,v.still,v.movie,v.sound,
    votes.total votes,votes.mine voted FROM media.file_versions v
    CROSS JOIN LATERAL (SELECT count(*) total,coalesce(bool_or(person_id=org.actor()),false) mine
        FROM chat.file_votes b WHERE b.workspace_id=v.workspace_id AND b.file_id=v.file_id AND b.version_id=v.id) votes
    WHERE v.file_id=:f"""


@router.get("/files/{file}/versions", operation_id="listFileVersions")
async def versions(ctx: Ctx, file: Id, query: Paging) -> Result[list[FileVersion]]:
    await get_file(ctx, file)
    rows = await ctx.db.all(VERSION + " ORDER BY number DESC", f=file)
    return page(ctx, query, [FileVersion.model_validate(dict(r)) for r in rows])


@router.get("/files/{file}/versions/{version}", operation_id="getFileVersion")
async def get_version(ctx: Ctx, file: Id, version: Id) -> Result[FileVersion]:
    await load_policy(ctx)
    row = await ctx.db.one(VERSION + " AND id=:v", f=file, v=version)
    return ctx.result(FileVersion.model_validate(dict(row)))


class FilePlacement(Model):
    document_id: UUID
    revision_id: UUID
    project_id: UUID
    title: str
    source_id: UUID
    parent_id: UUID | None
    kind: Literal["panel", "shot"]
    label: str
    position: int
    first_frame: int
    fps: int


@router.get("/files/{file}/versions/{version}/placements", operation_id="listFilePlacements")
async def placements(ctx: Ctx, file: Id, version: Id, query: Paging) -> Result[list[FilePlacement]]:
    """Follow a precise file revision into readable, currently saved scenes."""
    await get_version(ctx, file, version)
    rows = await ctx.db.all(
        """WITH pinned AS (
        SELECT DISTINCT document_id,revision_id,source_id FROM studio.media_bindings
            WHERE file_id=:file AND version_id=:version
        UNION
        SELECT t.document_id,d.head,t.clip_id FROM studio.takes t
            JOIN studio.documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id
            JOIN studio.document_revisions h ON h.document_id=d.id AND h.id=d.head AND h.workspace_id=d.workspace_id
            WHERE t.file_id=:file AND t.version_id=:version AND
              h.content->'clips' @> jsonb_build_array(jsonb_build_object('id',t.clip_id,'active',t.id))
    ) SELECT d.id document_id,d.head revision_id,d.project_id,d.title,
        s.source_id,s.parent_id,s.kind,s.label,s.position,s.first_frame,s.fps
        FROM pinned p JOIN studio.documents d ON p.document_id=d.id AND p.revision_id=d.head
        JOIN studio.source_versions s ON s.workspace_id=d.workspace_id AND s.document_id=d.id
            AND s.revision_id=d.head AND s.source_id=p.source_id
        WHERE d.project_id IS NOT NULL AND s.kind IN ('panel','shot')
        ORDER BY d.title,d.id,s.first_frame,s.position,s.source_id""",
        file=file,
        version=version,
    )
    return page(ctx, query, [FilePlacement.model_validate(dict(row)) for row in rows])


def byte_range(header: str | None, total: int) -> tuple[int, int] | None:
    if header is None or not header.startswith("bytes=") or "," in header:
        return (0, total)
    match = re.fullmatch(r"bytes=(\d{0,19})-(\d{0,19})", header)
    if not match or not any(match.groups()):
        return None
    first, last = match.groups()
    start = int(first) if first else max(0, total - int(last))
    stop = min(total, int(last) + 1) if first and last else total
    return (start, stop) if start < stop else None


RECHECK_BYTES = 4 * 1024 * 1024
RECHECK_SECONDS = 1.0

# Restricted job outputs have no generic resource, search or revision history.
CLAIM_DOWNLOAD = """SELECT name,byte_count,storage_key FROM finance.receipt_objects
    WHERE upload_id=:f AND version_id=:v
    UNION ALL SELECT name,byte_count,storage_key FROM media.review_objects
    WHERE upload_id=:f AND version_id=:v
    UNION ALL SELECT name,byte_count,storage_key FROM staff.request_evidence
    WHERE upload_id=:f AND version_id=:v
    UNION ALL SELECT 'Board image.png',byte_count,storage_key FROM media.board_images
    WHERE file_id=:f AND version_id=:v"""
EXPORT_DOWNLOAD = """SELECT CASE WHEN format='xlsx' THEN 'Delivery comparison.xlsx' ELSE 'Revision.'||format END AS name,byte_count,storage_key FROM media.document_exports
    WHERE id=:f AND version_id=:v AND session_id=:sid AND state='ready' AND expires_at>clock_timestamp()
    UNION ALL SELECT 'Accounts.csv' AS name,byte_count,storage_key FROM finance.cash_exports
    WHERE id=:f AND version_id=:v AND session_id=:sid AND account_id=:a
      AND state='ready' AND expires_at>clock_timestamp()"""


async def can_continue(ctx: Context, file: UUID, version: UUID) -> bool:
    # The opening request transaction has finished. Never hold a lock during network IO.
    async with ctx.request.app.state.engine.begin() as conn:
        db = DB(conn)
        await db.one("SELECT id FROM org.workspaces WHERE id=:w FOR SHARE", w=ctx.w)
        user = await load_user(db, ctx.w, ctx.request.cookies.get(COOKIE, ""))
        if not user or user["restricted"] or user["session_id"] != ctx.user["session_id"]:
            return False
        await load_policy(Actor(db, ctx.person))
        return bool(
            await db.optional(
                "SELECT 1 FROM media.file_versions WHERE file_id=:f AND id=:v", f=file, v=version
            )
            or await db.optional(CLAIM_DOWNLOAD, f=file, v=version)
            or await db.optional(
                EXPORT_DOWNLOAD, f=file, v=version, sid=user["session_id"], a=user["account_id"]
            )
        )


async def chunks(
    ctx: Context, file: UUID, version: UUID, path: Path, start: int, end: int, checked_at: float
) -> AsyncIterator[bytes]:
    checked_offset = start
    with path.open("rb") as stream:
        stream.seek(start)
        while start < end:
            block = await asyncio.to_thread(stream.read, min(262144, end - start))
            if not block:
                raise OSError("Incomplete private object")
            if (
                start - checked_offset >= RECHECK_BYTES
                or monotonic() - checked_at >= RECHECK_SECONDS
            ):
                if not await can_continue(ctx, file, version):
                    # The response is already committed. The required Content-Length prevents a
                    # truncated response from being treated as a complete file.
                    raise ConnectionAbortedError("Transfer authorization ended")
                checked_at, checked_offset = monotonic(), start
            yield block
            start += len(block)


@router.head(
    "/files/{file}/versions/{version}/content",
    operation_id="headFileContent",
    response_class=Response,
)
@router.get(
    "/files/{file}/versions/{version}/content",
    operation_id="readFileContent",
    response_class=Response,
    responses={
        200: {"content": {"application/octet-stream": {}}},
        206: {"description": "Single range"},
        416: {"description": "Invalid range"},
    },
)
async def content(ctx: Ctx, file: Id, version: Id) -> Response:
    await load_policy(ctx)
    row = await ctx.db.optional(
        """SELECT coalesce(f.name,'Document attachment') AS name,v.byte_count,v.storage_key
       FROM media.file_versions v LEFT JOIN media.files f
       ON v.workspace_id=f.workspace_id AND v.file_id=f.id WHERE v.file_id=:f AND v.id=:v""",
        f=file,
        v=version,
    )
    if row is None:
        row = await ctx.db.optional(CLAIM_DOWNLOAD, f=file, v=version)
    if row is None:
        row = await ctx.db.one(
            EXPORT_DOWNLOAD, f=file, v=version, sid=ctx.user["session_id"], a=ctx.user["account_id"]
        )
    total = row["byte_count"]
    path = ctx.request.app.state.settings.storage / "objects" / row["storage_key"].hex
    require(path.is_file() and path.stat().st_size == total, 503, "object_unavailable")
    etag = f'"{version.hex}"'
    headers = {
        "ETag": etag,
        "Accept-Ranges": "bytes",
        "Content-Type": "application/octet-stream",
        "Content-Length": str(total),
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(row["name"], safe=""),
        "Content-Security-Policy": "default-src 'none'; sandbox",
    }
    if ctx.request.method == "HEAD":
        return Response(headers=headers)
    source = ctx.request.headers
    request_range = source.get("range") if source.get("if-range", etag) == etag else None
    interval = byte_range(request_range, total)
    if interval is None:
        return Response(status_code=416, headers={"Content-Range": f"bytes */{total}"})
    start, end = interval
    partial = (
        request_range is not None
        and request_range.startswith("bytes=")
        and "," not in request_range
    )
    if partial:
        headers["Content-Length"] = str(end - start)
        headers["Content-Range"] = f"bytes {start}-{end - 1}/{total}"
    return StreamingResponse(
        chunks(ctx, file, version, path, start, end, monotonic()),
        status_code=206 if partial else 200,
        headers=headers,
    )
