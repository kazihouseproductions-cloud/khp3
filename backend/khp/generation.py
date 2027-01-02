"""Explicit board actions, one durable request per person and generator."""

import json
import secrets
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import RowMapping

from .config import Settings
from .core import DB, Context, Ctx, Id, Model, Result, fingerprint, require
from .mood import InputVersion, Mood, Picture, still
from .studio import read_doc
from .tool_access import permission
from .uploads import authorize

router = APIRouter(tags=["generation"])


class Generate(Model):
    generation: int = Field(ge=1)
    sequence: int = Field(ge=0)
    inputs: list[InputVersion] = Field(min_length=2, max_length=17)
    prior: Id | None


class Generation(Model):
    id: UUID
    board_id: UUID
    node_id: UUID
    state: Literal["queued", "running", "failed", "stale", "ready"]
    reason: str | None
    output: Picture | None


class Resolved(Model):
    prompt: str = Field(repr=False)
    inputs: list[InputVersion]
    reference: Picture | None
    previous: Picture | None

    def signature(self) -> bytes:
        return fingerprint(self.model_dump(mode="json"))

    def profile(self, config: Settings) -> str | None:
        return config.reference_image_profile if self.reference else config.text_image_profile


async def resolve(db: DB, row: RowMapping, key: UUID) -> Resolved:
    graph = Mood.model_validate(row["content"])
    target = graph.node(key)
    require(target.kind == "generator", 422, "invalid_generator")
    notes = []
    reference = None
    for source in target.sources:
        item = graph.node(source)
        if item.kind == "image":
            require(item.image and not reference, 422, "invalid_reference")
            assert item.image
            await still(db, row["space_id"], item.image)
            reference = item.image
        else:
            require(item.kind == "text" and item.text and item.text.strip(), 422, "connect_text")
            assert item.text
            notes.append(item.text)
    require(notes, 422, "connect_text")
    prompt = "\n".join(notes)
    require(
        len(prompt) <= 2000
        and not any(c in prompt for c in ("<", ">", "[", "]", "{", "}", "\\", "\x00")),
        422,
        "invalid_instruction",
    )
    return Resolved(
        prompt=prompt, inputs=graph.inputs(target), reference=reference, previous=target.output
    )


def status(row: RowMapping) -> Generation:
    return Generation(
        id=row["id"],
        board_id=row["document_id"],
        node_id=row["node_id"],
        state=row["state"],
        reason=row["reason"],
        output=Picture(file_id=row["file_id"], version_id=row["version_id"])
        if row["state"] == "ready"
        else None,
    )


async def lookup(ctx: Context, id: UUID) -> Generation:
    return status(await ctx.db.one("SELECT * FROM ai.image_jobs WHERE id=:id", id=id))


@router.get("/ai/generations/{id}", operation_id="getGeneration")
async def read(ctx: Ctx, id: Id) -> Result[Generation]:
    from .policy import load_policy

    await load_policy(ctx)
    return ctx.result(await lookup(ctx, id))


@router.post(
    "/ai/boards/{board}/nodes/{node}/generations", operation_id="generateImage", status_code=202
)
async def generate(ctx: Ctx, board: Id, node: Id, body: Generate) -> Result[Generation]:
    row = await read_doc(ctx, board, True, True)
    require(row["kind"] == "mood" and row["project_id"], 404, "unavailable")
    await authorize(ctx, row["space_id"])
    require((await permission(ctx, row["project_id"], "writer/mood", edit=True)).upload)
    inputs = (board, node, body.model_dump(mode="json"))
    if (prior := await ctx.previous("generateImage", inputs)) and prior.generation_id:
        return ctx.result(await lookup(ctx, prior.generation_id), prior)
    require(
        row["generation"] == body.generation and row["sequence"] == body.sequence,
        409,
        "head_changed",
    )
    source = await resolve(ctx.db, row, node)
    prev = source.previous.version_id if source.previous else None
    require(body.inputs == source.inputs and body.prior == prev, 409, "inputs_changed")
    profile = source.profile(ctx.request.app.state.settings)
    require(profile, 503, "profile_unavailable")
    active = await ctx.db.optional(
        """SELECT * FROM ai.image_jobs WHERE document_id=:d AND node_id=:n
        AND state IN ('queued','running')""",
        d=board,
        n=node,
    )
    if not active:
        require(
            (await ctx.db.one("SELECT ai.image_quota() AS available"))["available"],
            429,
            "generation_queue_full",
        )
        active = await ctx.db.one(
            """INSERT INTO ai.image_jobs(workspace_id,actor,document_id,node_id,generation,inputs,signature,policy,
            profile,seed,prior,file_id) VALUES(org.scope(),org.actor(),:d,:n,:g,CAST(:inputs AS jsonb),:sig,:policy,:profile,:seed,:prev,:file)
            RETURNING *""",
            d=board,
            n=node,
            g=body.generation,
            inputs=json.dumps([x.model_dump(mode="json") for x in source.inputs]),
            sig=source.signature(),
            policy=ctx.workspace["policy"],
            profile=profile,
            seed=secrets.randbelow(2147483647),
            prev=prev,
            file=source.previous.file_id if source.previous else uuid4(),
        )
    receipt = await ctx.commit_record(
        "generateImage", inputs, subject=board, generation_id=active["id"], document_id=board
    )
    return ctx.result(status(active), receipt)
