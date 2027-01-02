"""Pin a reviewed file version to a clip. Choosing the active take is a separate edit."""

from uuid import UUID

from fastapi import APIRouter
from pydantic import Field

from .bindings import Applied, duplicate
from .core import Ctx, Id, Model, Name, Result, fingerprint, require
from .cuts import Added, Alpha, Cut, Frame, Placement, Take, TitleStyle, apply_cut
from .leases import guard
from .policy import load_policy
from .private_media import bind_private
from .probe import Movie
from .sheet_live import journal
from .studio import read_doc
from .tool_access import permission
from .uploads import authorize

router = APIRouter(tags=["takes"])


class NewTake(Model):
    split_from: Id | None = None
    title: TitleStyle | None = None
    file_id: Id
    version_id: Id
    first: Frame
    end: Frame
    alpha: Alpha
    placement: Placement | None = None
    submitted: bool = False
    stage: Name = "Not Set"
    timing_pending: bool = False
    generation: int = Field(ge=1)
    clip_version: int = Field(ge=1)
    change_id: Id


class Created(Applied):
    take_id: UUID


@router.post("/documents/{document}/clips/{clip}/takes", operation_id="createTake", status_code=201)
async def create(ctx: Ctx, document: Id, clip: Id, body: NewTake) -> Result[Created]:
    row = await read_doc(ctx, document, True, True)
    require(row["kind"] == "cut", 422, "wrong_editor")
    if project := row["project_id"]:
        require((await permission(ctx, project, "flow/upload", edit=True)).upload)
        require(not (await load_policy(ctx)).project(ctx, project)["archived"], 409, "archived")
    else:
        require(row["owner_id"] == ctx.person, 404, "unavailable")
    await authorize(ctx, row["space_id"])
    asset = await ctx.db.one(
        """SELECT v.movie,f.name,(extract(epoch from now())*1000)::bigint AS created_ms
        FROM media.file_versions v JOIN media.files f ON f.id=v.file_id AND f.space_id=v.space_id
        WHERE v.space_id=:s AND v.file_id=:f AND v.id=:v""",
        s=row["space_id"],
        f=body.file_id,
        v=body.version_id,
    )
    require(asset["movie"], 422, "unverified_movie")
    movie = Movie.model_validate(asset["movie"])
    require(0 <= body.first < body.end <= movie.frames, 422, "invalid_trim")
    require(movie.alpha == (body.alpha != "opaque"), 422, "alpha_required")
    if body.title:
        require(
            movie.container == "webm"
            and movie.alpha
            and movie.frames == 120
            and body.title.text.strip(),
            422,
            "invalid_title",
        )
    if body.placement:
        require(
            body.first <= body.placement.first < body.placement.end <= body.end, 422, "invalid_trim"
        )
    inputs = (document, clip, body.model_dump(mode="json", exclude_unset=True))
    signature = fingerprint(inputs)
    receipt = await ctx.previous("createTake", inputs)
    seq = await duplicate(ctx, row, body.change_id, signature)
    if seq is None:
        require(body.generation == row["generation"], 409, "stale_generation")
        cut = Cut.model_validate(row["content"])
        await guard(ctx.db, row, "take.append", clip)
        take = Take(
            id=body.change_id,
            file_id=body.file_id,
            version_id=body.version_id,
            movie=movie,
            actor=ctx.person,
            filename=asset["name"],
            created_ms=asset["created_ms"],
            placement=body.placement,
            title=body.title,
            stage=body.stage,
            timing_pending=body.timing_pending,
            review_status="done" if body.submitted else "pending",
            submitted_ms=asset["created_ms"] if body.submitted else None,
            first=body.first,
            end=body.end,
            alpha=body.alpha,
        )
        if body.split_from:
            origin = next(
                (
                    t
                    for part in cut.clips
                    if part.id != clip
                    for t in part.takes
                    if t.id == body.split_from
                ),
                None,
            )
            require(
                origin and (origin.file_id, origin.version_id) == (body.file_id, body.version_id),
                409,
                "unknown_take",
            )
            assert origin
            require(len(origin.split_chain) < 250, 422, "cut_limit")
            # Inherit the verified interval, metadata and original author.
            # Only the occurrence and its binding audit record are new.
            take = origin.model_copy(
                deep=True,
                update={"id": body.change_id, "split_chain": [*origin.split_chain, origin.id]},
            )
        edit = Added(id=clip, version=body.clip_version, take=take)
        seq = row["sequence"] + 1
        key, prior, value = apply_cut(cut, edit, seq)
        saved = await ctx.db.optional(
            """INSERT INTO studio.takes(workspace_id,space_id,document_id,clip_id,id,file_id,version_id,actor,first_frame,end_frame,alpha)
        VALUES(org.scope(),:space,:d,:clip,:id,:file,:v,org.actor(),:first,:end,:alpha) ON CONFLICT DO NOTHING RETURNING id""",
            space=row["space_id"],
            d=document,
            clip=clip,
            id=take.id,
            file=take.file_id,
            v=take.version_id,
            first=take.first,
            end=take.end,
            alpha=take.alpha,
        )
        require(saved, 409, "change_id_reused")
        await bind_private(ctx.db, row, [(take.file_id, take.version_id)])
        await journal(
            ctx.db, row, take.id, row["sequence"], edit.operation, key, prior, value, cut, signature
        )
    receipt = receipt or await ctx.commit_record(
        "createTake", inputs, document_id=document, subject=document, version=str(seq)
    )
    return ctx.result(
        Created(change_id=body.change_id, take_id=body.change_id, sequence=seq), receipt
    )
