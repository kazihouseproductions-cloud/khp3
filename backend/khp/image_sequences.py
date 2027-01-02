"""A numbered sequence pins exact inspected stills and an explicit decision for every gap."""

import json
import re
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field

from .core import Context, Ctx, Id, Model, Name, Problem, Result, require
from .policy import load_policy
from .stills import Still
from .tasks import command
from .uploads import authorize

router = APIRouter(tags=["files"])


class FrameGap(Problem):
    def __init__(self, frames: list[int]):
        super().__init__(422, "missing_frames")
        self.frames = frames


class Numbered(Model):
    file_id: Id
    version_id: Id
    frame: int = Field(ge=0, le=999999999)


class SequenceInfo(Model):
    label: Name
    previous: Id | None = None
    fps_n: int = Field(ge=1, le=120000)
    fps_d: int = Field(ge=1, le=10000)
    color_policy: Literal["srgb"]
    gap_policy: Literal["reject", "blank", "hold"]


class GroupImages(SequenceInfo):
    frames: list[Numbered] = Field(min_length=2, max_length=2000)


class OrderedFrame(Model):
    frame: int
    file_id: UUID | None
    version_id: UUID | None
    name: str | None
    decision: Literal["original", "blank", "hold"]


class SequenceCard(SequenceInfo):
    id: UUID
    space_id: UUID
    first_frame: int
    last_frame: int
    still: Still


class ImageSequence(SequenceCard):
    frames: list[OrderedFrame]


INFO = "id,space_id,label,previous,fps_n,fps_d,color_policy,gap_policy,first_frame,last_frame,still"


async def read_sequence(ctx: Context, key: UUID) -> ImageSequence:
    await load_policy(ctx)
    row = await ctx.db.one("SELECT " + INFO + " FROM media.image_sequences WHERE id=:id", id=key)
    frames = await ctx.db.all(
        """SELECT m.frame,m.file_id,m.version_id,f.name,m.decision FROM media.sequence_frames m
         LEFT JOIN media.files f ON f.id=m.file_id WHERE m.sequence_id=:id ORDER BY m.frame""",
        id=key,
    )
    require(len(frames) == row["last_frame"] - row["first_frame"] + 1, 404, "unavailable")
    return ImageSequence(**dict(row), frames=[OrderedFrame.model_validate(dict(r)) for r in frames])


async def inspect(ctx: Context, space: UUID, body: GroupImages) -> tuple[Still, list[OrderedFrame]]:
    require(body.fps_d <= body.fps_n <= 120 * body.fps_d, 422, "invalid_rate")
    rows = await ctx.db.all(
        """SELECT v.id,v.file_id,v.still,f.name FROM media.file_versions v JOIN media.files f ON f.id=v.file_id
        WHERE v.space_id=:s AND v.id=ANY(CAST(:ids AS uuid[]))""",
        s=space,
        ids=[f.version_id for f in body.frames],
    )
    items = {(r["file_id"], r["id"]): r for r in rows}
    originals = {}
    expected: Still | None = None
    prefix = None
    for entry in body.frames:
        row = items.get((entry.file_id, entry.version_id))
        require(row, 404, "unavailable")
        assert row
        require(row["still"], 422, "unverified_still")
        still = Still.model_validate(row["still"])
        match = re.fullmatch(r"(.*?)([0-9]+)\.(png|jpe?g)", row["name"], re.IGNORECASE)
        require(match and int(match[2]) == entry.frame, 422, "frame_name_mismatch")
        assert match
        require((match[3].lower() == "png") == (still.format == "PNG"), 422, "type_mismatch")
        require(entry.frame not in originals, 422, "duplicate_frame")
        if expected is not None:
            require(expected == still and prefix == match[1], 422, "mixed_sequence")
        expected = still
        prefix = match[1]
        originals[entry.frame] = OrderedFrame(
            **entry.model_dump(), name=row["name"], decision="original"
        )
    assert expected
    low, high = min(originals), max(originals)
    require(high - low < 2000, 422, "sequence_limit")
    gaps = [i for i in range(low, high + 1) if i not in originals]
    if gaps and body.gap_policy == "reject":
        raise FrameGap(gaps)
    frames: list[OrderedFrame] = []
    for i in range(low, high + 1):
        if i in originals:
            frames.append(originals[i])
        elif body.gap_policy == "hold":
            frames.append(frames[-1].model_copy(update={"frame": i, "decision": "hold"}))
        else:
            frames.append(
                OrderedFrame(frame=i, file_id=None, version_id=None, name=None, decision="blank")
            )
    return expected, frames


@router.post("/spaces/{space}/image-sequences", operation_id="createImageSequence", status_code=201)
async def create(ctx: Ctx, space: Id, body: GroupImages) -> Result[ImageSequence]:
    project = await authorize(ctx, space)
    if project:
        require(not (await load_policy(ctx)).project(ctx, project)["archived"], 409, "archived")
    inputs = command(space, body)
    if (prior := await ctx.previous("createImageSequence", inputs)) and prior.image_sequence_id:
        return ctx.result(await read_sequence(ctx, prior.image_sequence_id), prior)
    if body.previous:
        await ctx.db.one(
            "SELECT 1 FROM media.image_sequences WHERE id=:id AND space_id=:s AND (actor=org.actor() OR :manage)",
            id=body.previous,
            s=space,
            manage=ctx.user["manage"],
        )
    still, frames = await inspect(ctx, space, body)
    saved = await ctx.db.optional(
        """INSERT INTO media.image_sequences(workspace_id,space_id,actor,label,previous,
         first_frame,last_frame,fps_n,fps_d,color_policy,gap_policy,still) VALUES(org.scope(),:s,org.actor(),
         :label,:previous,:low,:high,:fps_n,:fps_d,:color_policy,:gap_policy,CAST(:still AS jsonb))
         ON CONFLICT DO NOTHING RETURNING id""",
        s=space,
        low=frames[0].frame,
        high=frames[-1].frame,
        still=still.model_dump_json(),
        **body.model_dump(exclude={"frames"}),
    )
    require(saved, 409, "sequence_changed")
    assert saved
    await ctx.db.run(
        """INSERT INTO media.sequence_frames(workspace_id,space_id,sequence_id,frame,file_id,version_id,decision)
       SELECT org.scope(),:s,:id,frame,file_id,version_id,decision FROM jsonb_to_recordset(CAST(:data AS jsonb))
       AS rows(frame int,file_id uuid,version_id uuid,decision text)""",
        s=space,
        id=saved["id"],
        data=json.dumps([f.model_dump(mode="json") for f in frames]),
    )
    receipt = await ctx.commit_record(
        "createImageSequence",
        inputs,
        subject=saved["id"],
        space_id=space,
        image_sequence_id=saved["id"],
    )
    return ctx.result(await read_sequence(ctx, saved["id"]), receipt)
