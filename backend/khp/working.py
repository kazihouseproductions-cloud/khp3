"""Named operator decisions over immutable service observations. Never accepts a path."""

import asyncio
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints
from sqlalchemy import RowMapping

from .core import Context, Ctx, Id, Model, Receipt, Result, Version, check_version, require
from .reviews import Page, page
from .schedule import Reason
from .security import normalize
from .uploads import Start, authorize, setup

router = APIRouter(tags=["working folders"])


class WorkingPage(Page):
    status: Literal["review", "kept", "submitted"] = "review"


class Observation(Model):
    id: UUID
    name: str
    byte_count: int
    observed_at: datetime
    sha256: str
    version: str
    current_head: UUID | None
    status: str


class Resolution(Model):
    base_version: Version
    sha256: str = Field(pattern="^[0-9a-f]{64}$")
    current_head: Id | None
    decision: Literal["keep", "publish", "separate"]
    new_name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
        | None
    ) = None
    reason: Reason


async def folder_scope(ctx: Context, folder: UUID) -> UUID:
    require(ctx.admin)
    row = await ctx.db.one(
        "SELECT space_id,project_id FROM media.working_folders WHERE id=:id AND enabled", id=folder
    )
    require(await authorize(ctx, row["space_id"]) == row["project_id"])
    value: UUID = row["space_id"]
    return value


@router.get("/admin/working-folders/{folder}/changes", operation_id="getWorkingChanges")
async def changes(
    ctx: Ctx, folder: Id, query: Annotated[WorkingPage, Query()]
) -> Result[list[Observation]]:
    await folder_scope(ctx, folder)
    rows = await ctx.db.all(
        """SELECT c.id,c.name,c.byte_count,c.observed_at,encode(c.sha256,'hex') sha256,
        CAST(c.version AS text) AS version,c.state status,f.head current_head FROM media.drive_changes c
        LEFT JOIN media.files f ON c.workspace_id=f.workspace_id AND c.space_id=f.space_id AND c.name_key=f.name_key
        WHERE c.folder_id=:id AND c.state=:state ORDER BY c.observed_at DESC,c.id""",
        id=folder,
        state=query.status,
    )
    return page(ctx, query, [Observation.model_validate(dict(row)) for row in rows])


async def submit(ctx: Context, row: RowMapping, body: Resolution, file: RowMapping | None) -> UUID:
    target = file if body.decision == "publish" else None
    name = body.new_name or row["name"]
    require(
        not any(ord(c) < 32 or c in "/\\:" for c in name) and name not in (".", ".."),
        422,
        "invalid_name",
    )
    if body.new_name:
        require(
            normalize(name) != row["name_key"]
            and not await ctx.db.optional(
                "SELECT id FROM media.files WHERE space_id=:s AND name_key=:key",
                s=row["space_id"],
                key=normalize(name),
            ),
            409,
            "head_changed",
        )
    spec = Start(
        purpose="file",
        space_id=row["space_id"],
        length=row["byte_count"],
        name=name,
        file_id=target["id"] if target else None,
        expected_head=body.current_head if target else None,
    )
    usage = await ctx.db.one("""SELECT media.reserved() reserved,coalesce(sum(byte_count),0) personal,count(*) active
        FROM media.upload_sessions WHERE state='verifying' OR (state='receiving' AND expires_at>now())""")
    require(
        usage["active"] < 4 and usage["personal"] + spec.length <= 4_000_000_000,
        429,
        "upload_limit",
    )
    settings = ctx.request.app.state.settings
    free = await asyncio.to_thread(setup, settings.storage)
    require(
        usage["reserved"] + spec.length <= 40_000_000_000
        and free - settings.reserve_floor >= spec.length,
        503,
        "capacity",
    )
    uid: UUID = (
        await ctx.db.one(
            """INSERT INTO media.upload_sessions(workspace_id,space_id,owner_id,name,name_key,media_type,
        byte_count,received,target_file,expected_head,checksum,purpose,state)
        VALUES(org.scope(),:s,org.actor(),:n,:key,'application/octet-stream',:size,:size,:file,:head,:sha,'file','verifying') RETURNING id""",
            s=spec.space_id,
            n=spec.name,
            key=normalize(spec.name),
            size=spec.length,
            file=spec.file_id,
            head=spec.expected_head,
            sha=row["sha256"],
        )
    )["id"]
    await ctx.db.run(
        """INSERT INTO media.upload_parts SELECT org.scope(),:u,start_byte,length,key,sha256
        FROM media.drive_parts WHERE change_id=:id""",
        u=uid,
        id=row["id"],
    )
    await ctx.db.run(
        "INSERT INTO media.verifications(workspace_id,upload_id,owner_id) VALUES(org.scope(),:u,org.actor())",
        u=uid,
    )
    return uid


@router.post("/admin/working-changes/{change}/resolution", operation_id="resolveWorkingChange")
async def resolve(ctx: Ctx, change: Id, body: Resolution) -> Result[Receipt]:
    require(ctx.admin)
    row = await ctx.db.one("SELECT * FROM media.drive_changes WHERE id=:id FOR UPDATE", id=change)
    space = await folder_scope(ctx, row["folder_id"])
    inputs = (change, body.model_dump(mode="json"))
    if prior := await ctx.previous("resolveWorkingChange", inputs):
        return ctx.result(prior, prior)
    check_version(row["version"], body.base_version)
    require(
        row["state"] == "review" and row["sha256"].hex() == body.sha256, 409, "observation_changed"
    )
    require((body.decision == "separate") == bool(body.new_name), 422, "invalid_name")
    file = await ctx.db.optional(
        "SELECT id,head FROM media.files WHERE space_id=:s AND name_key=:key",
        s=space,
        key=row["name_key"],
    )
    require((file["head"] if file else None) == body.current_head, 409, "head_changed")
    uid = await submit(ctx, row, body, file) if body.decision != "keep" else None
    await ctx.db.run(
        """UPDATE media.drive_changes SET reviewer=org.actor(),version=version+1,state=:state,upload_id=:u
        WHERE id=:id""",
        id=change,
        state="submitted" if uid else "kept",
        u=uid,
    )
    receipt = await ctx.commit_record(
        "resolveWorkingChange",
        inputs,
        subject=change,
        reason=body.reason,
        space_id=space,
        upload_id=uid,
        version=str(row["version"] + 1),
    )
    return ctx.result(receipt, receipt)
