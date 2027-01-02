"""Sequential tus uploads with a private, fenced attempt file per part."""

import asyncio
import os
import shutil
from contextlib import asynccontextmanager
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Header, Request, Response
from pydantic import Field, StringConstraints, model_validator
from sqlalchemy import RowMapping

from .core import (
    Context,
    Ctx,
    Id,
    Model,
    Problem,
    Result,
    Version,
    check_version,
    now,
    require,
    transaction,
)
from .policy import Principal, load_policy
from .reviews import Paging, page
from .security import normalize

router = APIRouter(tags=["uploads"])
MAX_FILE = 2_000_000_000
PART = 4 * 1024 * 1024
TUS = {"Tus-Resumable": "1.0.0"}
transaction_context = asynccontextmanager(transaction)


class Start(Model):
    purpose: Literal["file", "receipt", "evidence", "feedback"]
    feedback_document_id: Id | None = None
    space_id: Id
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
    length: int = Field(ge=1, le=MAX_FILE)
    media_type: str = Field(max_length=128, default="application/octet-stream")
    file_id: Id | None = None
    expected_head: Id | None = None
    sha256: str | None = Field(default=None, pattern="^[a-f0-9]{64}$")

    @model_validator(mode="after")
    def validate_target(self) -> "Start":
        if (self.purpose == "feedback") != bool(self.feedback_document_id):
            raise ValueError("Specify a document for review media only")
        if self.purpose == "feedback" and (
            self.length > 67108864
            or self.media_type.split(";")[0]
            not in {"image/jpeg", "image/png", "audio/webm", "audio/ogg", "audio/mp4"}
        ):
            raise ValueError("Use a PNG, JPEG or browser voice recording up to 64 MiB")
        if self.purpose != "file" and self.file_id:
            raise ValueError("Evidence and receipts are immutable")
        if (self.file_id is None) != (self.expected_head is None) or self.name in (".", ".."):
            raise ValueError("Invalid target")
        if any(ord(c) < 32 or c in "/\\:" for c in self.name):
            raise ValueError("Use a display name only")
        return self


class Part(Model):
    start: int
    length: int
    sha256: str


class Transfer(Model):
    id: UUID
    purpose: Literal["file", "receipt", "evidence", "feedback"]
    attached: bool
    space_id: UUID
    name: str
    state: str
    length: int
    offset: int
    expires_at: datetime
    version: str
    max_part: int = PART
    content_url: str
    failure: str | None
    file_id: UUID | None
    version_id: UUID | None
    parts: list[Part]


class Complete(Model):
    base_version: Version


async def authorize(ctx: Principal, space: UUID, upload: bool = True) -> UUID | None:
    policy = await load_policy(ctx)
    require(ctx.person in policy.people)
    row = await ctx.db.one("SELECT person_id,project_id FROM space.spaces WHERE id=:s", s=space)
    project: UUID | None = row["project_id"]
    if project:
        policy.project(ctx, project)
        if upload:
            require(
                await ctx.db.optional(
                    """SELECT 1 FROM space.upload_grants WHERE project_id=:p
              AND person_id=org.actor() AND allowed""",
                    p=project,
                )
            )
    else:
        require(row["person_id"] == ctx.person, 404, "unavailable")
    return project


async def authorize_review(ctx: Context, space: UUID, document: UUID) -> None:
    from .feedback_scope import access
    from .studio import open_document

    card = (await open_document(ctx, document)).data
    require(card.space_id == space and card.kind in ("cut", "script", "mood"), 404, "unavailable")
    if card.kind == "cut":
        await access(ctx, document, True)
    require(card.can_bind)


async def authorize_transfer(ctx: Context, row: RowMapping) -> None:
    await authorize(ctx, row["space_id"], upload=row["purpose"] in ("file", "feedback"))
    if row["purpose"] == "feedback":
        await authorize_review(ctx, row["space_id"], row["feedback_document_id"])


async def owned(ctx: Context, upload: UUID) -> RowMapping:
    row = await ctx.db.one(
        "SELECT * FROM media.upload_sessions WHERE id=:u AND owner_id=org.actor()", u=upload
    )
    await authorize_transfer(ctx, row)
    require(row["failure"] != "expired", 410, "expired")
    if row["state"] == "receiving":
        require(row["expires_at"] > now(), 410, "expired")
    return row


async def transfer(ctx: Context, row: RowMapping, detail: bool = True) -> Transfer:
    uid = row["id"]
    if row["purpose"] == "evidence":
        version = await ctx.db.optional(
            """SELECT version_id AS id,upload_id AS file_id,case_id IS NOT NULL AS attached
            FROM staff.request_evidence WHERE upload_id=:id""",
            id=uid,
        )
    elif row["purpose"] == "feedback":
        version = await ctx.db.optional(
            """SELECT version_id AS id,upload_id AS file_id,(feedback_id IS NOT NULL OR writer_item_id IS NOT NULL) AS attached
            FROM media.review_objects WHERE upload_id=:id""",
            id=uid,
        )
    elif row["purpose"] == "receipt":
        version = await ctx.db.optional(
            """SELECT version_id AS id,upload_id AS file_id,claim_id IS NOT NULL AS attached
            FROM finance.receipt_objects WHERE upload_id=:id""",
            id=uid,
        )
    else:
        version = await ctx.db.optional(
            "SELECT id,file_id,false AS attached FROM media.file_versions WHERE upload_id=:id",
            id=uid,
        )
    parts = (
        await ctx.db.all(
            "SELECT * FROM media.upload_parts WHERE upload_id=:id ORDER BY start_byte", id=uid
        )
        if detail and row["state"] == "receiving"
        else []
    )
    return Transfer(
        id=uid,
        purpose=row["purpose"],
        attached=bool(version and version["attached"]),
        space_id=row["space_id"],
        name=row["name"],
        length=row["byte_count"],
        state=row["state"],
        offset=row["received"],
        expires_at=row["expires_at"],
        version=str(row["version"]),
        failure=row["failure"],
        content_url=f"/api/v1/uploads/{uid}/content",
        file_id=version["file_id"] if version else None,
        version_id=version["id"] if version else None,
        parts=[
            Part(start=p["start_byte"], length=p["length"], sha256=p["sha256"].hex()) for p in parts
        ],
    )


def setup(root: Path) -> int:
    for sub in ("parts", "objects"):
        (root / sub).mkdir(parents=True, exist_ok=True, mode=0o700)
    return min(shutil.disk_usage(root / "parts").free, shutil.disk_usage(root / "objects").free)


@router.post("/uploads", operation_id="startUpload", status_code=201)
async def start(ctx: Ctx, body: Start) -> Result[Transfer]:
    project = await authorize(ctx, body.space_id, upload=body.purpose in ("file", "feedback"))
    if body.feedback_document_id:
        await authorize_review(ctx, body.space_id, body.feedback_document_id)
        if body.media_type.startswith("audio/"):
            await ctx.db.one(
                "SELECT 1 FROM studio.documents WHERE id=:d AND kind='cut'",
                d=body.feedback_document_id,
            )
    require(
        body.purpose == "file" or (project is None) == (body.purpose == "evidence"),
        422,
        "invalid_destination",
    )
    inputs = body.model_dump(mode="json", exclude_none=False)
    if body.feedback_document_id is None:
        inputs.pop("feedback_document_id")
    prior = await ctx.previous("startUpload", inputs)
    if prior and prior.upload_id:
        return ctx.result(await transfer(ctx, await owned(ctx, prior.upload_id)), prior)
    existing = await ctx.db.optional(
        "SELECT id,head FROM media.files WHERE space_id=:s AND name_key=:k",
        s=body.space_id,
        k=normalize(body.name),
    )
    if body.purpose == "file" and (existing or body.file_id):
        require(
            existing and existing["id"] == body.file_id and existing["head"] == body.expected_head,
            409,
            "head_changed",
        )
    usage = await ctx.db.one("""SELECT media.reserved() reserved, coalesce(sum(byte_count),0) personal,count(*) active
        FROM media.upload_sessions WHERE state='verifying' OR (state='receiving' AND expires_at>now())""")
    require(
        usage["active"] < 4 and usage["personal"] + body.length <= 4_000_000_000,
        429,
        "upload_limit",
    )
    settings = ctx.request.app.state.settings
    free = await asyncio.to_thread(setup, settings.storage)
    require(
        usage["reserved"] + body.length * 2 <= min(40_000_000_000, free - settings.reserve_floor),
        503,
        "capacity",
    )
    row = await ctx.db.one(
        """INSERT INTO media.upload_sessions(workspace_id,owner_id,space_id,name,name_key,byte_count,
        media_type,target_file,expected_head,checksum,purpose,feedback_document_id)
        VALUES(org.scope(),org.actor(),:s,:n,:k,:size,:m,:f,:h,:sha,:purpose,:doc) RETURNING *""",
        doc=body.feedback_document_id,
        purpose=body.purpose,
        s=body.space_id,
        n=body.name,
        k=normalize(body.name),
        size=body.length,
        m=body.media_type,
        f=body.file_id,
        h=body.expected_head,
        sha=bytes.fromhex(body.sha256) if body.sha256 else None,
    )
    receipt = await ctx.commit_record(
        "startUpload", inputs, subject=row["id"], upload_id=row["id"], project_id=project
    )
    return ctx.result(await transfer(ctx, row), receipt)


@router.get("/uploads/{id}", operation_id="getUpload")
async def get_upload(ctx: Ctx, id: Id) -> Result[Transfer]:
    return ctx.result(await transfer(ctx, await owned(ctx, id)))


@router.get("/me/transfers", operation_id="listTransfers")
async def transfers(ctx: Ctx, query: Paging) -> Result[list[Transfer]]:
    rows = await ctx.db.all("""SELECT * FROM media.upload_sessions WHERE state<>'receiving' OR expires_at>now()
        ORDER BY created_at DESC,id""")
    visible = []
    for row in rows:
        try:
            await authorize_transfer(ctx, row)
        except Problem as error:
            if error.status in {403, 404}:
                continue
            raise
        visible.append(await transfer(ctx, row, False))
    return page(ctx, query, visible)


@router.options(
    "/uploads/{id}/content",
    operation_id="getUploadOptions",
    status_code=204,
    response_class=Response,
)
async def options(id: Id) -> Response:
    return Response(
        status_code=204, headers={**TUS, "Tus-Version": "1.0.0", "Tus-Max-Size": str(MAX_FILE)}
    )


@router.head("/uploads/{id}/content", operation_id="headUpload", response_class=Response)
async def head(ctx: Ctx, id: Id, tus_resumable: Annotated[str, Header()]) -> Response:
    require(tus_resumable == "1.0.0", 412, "tus_version")
    row = await owned(ctx, id)
    require(row["state"] not in ("canceled", "failed"), 410, "expired")
    return Response(
        headers={
            **TUS,
            "Upload-Offset": str(row["received"]),
            "Upload-Length": str(row["byte_count"]),
        }
    )


def sync_directory(path: Path) -> None:
    if os.name == "posix":
        handle = os.open(path, os.O_RDONLY)
        try:
            os.fsync(handle)
        finally:
            os.close(handle)


async def receive(request: Request, path: Path, maximum: int) -> tuple[int, bytes]:
    size = 0
    digest = sha256()
    source = request.stream()
    with path.open("xb", buffering=0) as stream:
        while True:
            try:
                chunk = await asyncio.wait_for(anext(source), 60)
            except StopAsyncIteration:
                break
            except TimeoutError:
                raise Problem(408, "part_timeout") from None
            size += len(chunk)
            require(size <= maximum, 413, "part_too_large")
            digest.update(chunk)
            require(await asyncio.to_thread(stream.write, chunk) == len(chunk), 503, "storage")
        require(size > 0, 422, "empty_part")
        await asyncio.to_thread(os.fsync, stream.fileno())
    await asyncio.to_thread(sync_directory, path.parent)
    return size, digest.digest()


@router.patch(
    "/uploads/{id}/content",
    operation_id="appendUpload",
    status_code=204,
    response_class=Response,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/offset+octet-stream": {
                    "schema": {"type": "string", "format": "binary"}
                }
            },
        }
    },
)
async def append(
    request: Request,
    id: Id,
    tus_resumable: Annotated[str, Header()],
    upload_offset: Annotated[int, Header(ge=0, le=MAX_FILE)],
) -> Response:
    require(tus_resumable == "1.0.0", 412, "tus_version")
    require(
        request.headers.get("content-type") == "application/offset+octet-stream", 415, "part_type"
    )
    key = uuid4()
    async with transaction_context(request) as ctx:
        row = await owned(ctx, id)
        require(
            row["state"] == "receiving"
            and row["received"] == upload_offset
            and (not row["attempt_end"] or row["attempt_end"] < now()),
            409,
            "offset_changed",
        )
        cap = min(PART, row["byte_count"] - upload_offset)
        require(cap > 0, 409, "already_received")
        await ctx.db.run(
            """UPDATE media.upload_sessions SET attempt=:key,attempt_end=now()+interval '10 minutes'
             WHERE id=:u""",
            key=key,
            u=id,
        )
    path = request.app.state.settings.storage / "parts" / key.hex
    try:
        length, checksum = await receive(request, path, cap)
        async with transaction_context(request) as ctx:
            row = await owned(ctx, id)
            require(
                row["state"] == "receiving"
                and row["attempt"] == key
                and row["attempt_end"] > now()
                and row["received"] == upload_offset,
                409,
                "offset_changed",
            )
            await ctx.db.run(
                """INSERT INTO media.upload_parts VALUES(org.scope(),:u,:start,:length,:key,:digest)""",
                u=id,
                start=upload_offset,
                length=length,
                key=key,
                digest=checksum,
            )
            await ctx.db.run(
                """UPDATE media.upload_sessions SET attempt=NULL,attempt_end=NULL,received=received+:n,
                expires_at=now()+interval '24 hours',version=version+1 WHERE id=:u""",
                n=length,
                u=id,
            )
    except BaseException:
        # Never unlink on uncertain commit. The sweeper checks the persisted key first.
        async with request.app.state.engine.begin() as conn:
            db = type(ctx.db)(conn)
            await db.scope(ctx.w, ctx.person)
            await db.run(
                "UPDATE media.upload_sessions SET attempt_end=NULL,attempt=NULL WHERE id=:u AND attempt=:key",
                u=id,
                key=key,
            )
        raise
    return Response(status_code=204, headers={**TUS, "Upload-Offset": str(upload_offset + length)})


@router.post("/uploads/{id}/complete", operation_id="completeUpload", status_code=202)
async def complete_upload(ctx: Ctx, id: Id, body: Complete) -> Result[Transfer]:
    row = await owned(ctx, id)
    inputs = (id, body.base_version)
    prior = await ctx.previous("completeUpload", inputs)
    if prior:
        return ctx.result(await transfer(ctx, row), prior)
    check_version(row["version"], body.base_version)
    require(row["state"] == "receiving" and row["received"] == row["byte_count"], 409, "incomplete")
    await ctx.db.run(
        "INSERT INTO media.verifications(workspace_id,upload_id,owner_id) VALUES(org.scope(),:u,org.actor())",
        u=id,
    )
    changed = await ctx.db.one(
        "UPDATE media.upload_sessions SET state='verifying',version=version+1 WHERE id=:u RETURNING *",
        u=id,
    )
    receipt = await ctx.commit_record("completeUpload", inputs, subject=id, upload_id=id)
    return ctx.result(await transfer(ctx, changed), receipt)


@router.delete("/uploads/{id}", operation_id="cancelUpload")
async def cancel(
    ctx: Ctx, id: Id, x_base_version: Annotated[Version, Header()]
) -> Result[Transfer]:
    row = await owned(ctx, id)
    inputs = (id, x_base_version)
    prior = await ctx.previous("cancelUpload", inputs)
    if prior:
        return ctx.result(await transfer(ctx, row), prior)
    check_version(row["version"], x_base_version)
    require(row["state"] in ("receiving", "verifying"), 409, "upload_closed")
    changed = await ctx.db.one(
        "UPDATE media.upload_sessions SET state='canceled',version=version+1 WHERE id=:u RETURNING *",
        u=id,
    )
    receipt = await ctx.commit_record("cancelUpload", inputs, subject=id, upload_id=id)
    return ctx.result(await transfer(ctx, changed), receipt)
