"""Issue or recover a single device key after fresh authorization. No draft storage here."""

import os
from pathlib import Path
from typing import Literal
from uuid import UUID

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter
from pydantic import Field

from .chat import room
from .core import Ctx, Id, Model, Problem, Result, fingerprint, require
from .policy import load_policy
from .studio import document
from .tasks import find

router = APIRouter(tags=["sessions"])


class Journal(Model):
    kind: Literal[
        "task", "capture", "message", "sheet", "story", "mood", "cut", "word", "script", "slides"
    ]
    generation: int | None = Field(default=None, ge=1, le=9007199254740991)
    target_id: Id
    instance_id: Id
    wrapped: str | None = Field(default=None, pattern=r"^[0-9a-f]{120}$", repr=False)


class Access(Model):
    locator: str
    wrapped: str = Field(repr=False)
    data_key: str = Field(repr=False)
    task_version: str | None
    audience: list[UUID] | None


def master(path: str | None) -> AESGCM:
    if path:
        try:
            with Path(path).open("rb") as source:
                secret = source.read(33)
            if len(secret) == 32:
                return AESGCM(secret)
        except OSError:
            pass
    raise Problem(503, "device_storage_unavailable")


@router.post("/me/device-journal", operation_id="openDeviceJournal")
async def open_journal(ctx: Ctx, body: Journal) -> Result[Access]:
    policy = await load_policy(ctx)
    version = None
    audience = None
    creative = body.kind in ("sheet", "story", "mood", "cut", "word", "script", "slides")
    require(creative == (body.generation is not None), 422, "invalid_generation")
    if creative:
        row = await document(ctx.db, body.target_id)
        require(row["kind"] == body.kind, 404, "not_found")
        require(row["can_edit"])
        require(row["generation"] == body.generation, 409, "stale_generation")
    elif body.kind == "capture":
        await ctx.db.one(
            "SELECT id FROM space.spaces WHERE id=:id AND person_id=org.actor() AND workspace_id=org.scope()",
            id=body.target_id,
        )
    elif body.kind == "task":
        task = await find(ctx, body.target_id)
        require(task.can_edit)
        version = task.version
    else:
        channel = await room(ctx, policy, body.target_id)
        require(channel.can_send)
        audience = channel.audience

    cipher = master(ctx.request.app.state.settings.journal_key_file)
    # Locate entries without putting names, account or project IDs into IndexedDB.
    locator = fingerprint(
        ["khp3-device-v1", ctx.w, ctx.user["account_id"], ctx.person, body.kind, body.target_id]
    ).hex()
    aad = fingerprint([locator, body.instance_id, ctx.workspace["policy"]])
    if creative:
        aad = fingerprint([aad.hex(), body.generation])
    if body.wrapped is None:
        data_key = AESGCM.generate_key(bit_length=256)
        nonce = os.urandom(12)
        wrapped = (nonce + cipher.encrypt(nonce, data_key, aad)).hex()
    else:
        wrapped = body.wrapped
        blob = bytes.fromhex(wrapped)
        try:
            data_key = cipher.decrypt(blob[:12], blob[12:], aad)
        except InvalidTag:
            raise Problem(410, "journal_unavailable") from None
    return ctx.result(
        Access(
            locator=locator,
            wrapped=wrapped,
            data_key=data_key.hex(),
            task_version=version,
            audience=audience,
        )
    )
