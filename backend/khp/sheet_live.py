"""PostgreSQL serializes document changes. Room state holds identifiers, never file data."""

from dataclasses import dataclass
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from pydantic import Field, TypeAdapter
from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncEngine

from . import leases
from .core import DB, Id, Model, Problem, fingerprint, load_user, now, require
from .cuts import (
    ChangeFiles,
    ChangeLayers,
    ChangeLayout,
    ChangeMix,
    ChangeSequence,
    ChangeTake,
    Cut,
    CutEdit,
    CutValue,
    SelectTake,
    Timing,
    apply_cut,
)
from .location_plans import LocationPlan
from .mood import (
    BoardLayout,
    EmbeddedBoard,
    Mood,
    MoodEdit,
    MoodValue,
    Node,
    Picture,
    apply_mood,
    check_artwork,
    check_board_tasks,
    pictures,
    still,
)
from .participants import Control, Heartbeat, Maintain, Presence, Reserve, Selection
from .policy import Actor, load_policy
from .private_media import bind_private
from .sound_tracks import SoundTrack, verify_pins
from .story import PanelFeedback, SetMaps, Story, StoryEdit, StoryMix, StoryValue, apply_story
from .studio import SheetState, SheetValue, document
from .tool_access import matrix
from .uploads import authorize as authorize_upload
from .writer_catalog import (
    Artwork,
    Catalog,
    Gallery,
    PictureSheet,
    PlanningSheet,
    Reel,
)
from .writer_messages import ScriptMessage
from .writing import (
    Layout,
    MaterialEdit,
    PDFDocument,
    Writing,
    WritingChange,
    WritingValue,
    apply_writing,
    check_identities,
    messages,
)


class Join(Model):
    type: Literal["join", "resume"]
    v: Literal[1]
    document: Id
    generation: int = Field(ge=1)
    sequence: int = Field(ge=0, le=9007199254740991)


class Leave(Model):
    type: Literal["leave"]
    v: Literal[1]
    room: Id


class Cell(Model):
    operation: Literal["cell.set"]
    row: Id
    column: Id
    value: str = Field(max_length=2048)


class Heading(Model):
    operation: Literal["heading.set"]
    column: Id
    value: str = Field(max_length=120)


class ColumnOrder(Model):
    operation: Literal["column.order"]
    columns: list[Id] = Field(min_length=1, max_length=24)


class Append(Model):
    operation: Literal["row.append", "column.append"]
    id: Id


class Change(Model):
    type: Literal["change"]
    v: Literal[1]
    room: Id
    generation: int = Field(ge=1)
    changeId: Id
    reservation: str | None = Field(default=None, pattern="^[a-zA-Z0-9_-]{43}$", repr=False)
    baseSequence: int = Field(ge=0, le=9007199254740991)
    edit: Annotated[
        Cell | Heading | Append | ColumnOrder | StoryEdit | CutEdit | MoodEdit | WritingChange,
        Field(discriminator="operation"),
    ]


Frame = Annotated[
    Join | Leave | Change | Selection | Heartbeat | Reserve | Maintain, Field(discriminator="type")
]
frames = TypeAdapter(Frame)


@dataclass
class Room:
    id: UUID
    key: UUID
    generation: int
    cursor: int


def canonical(row: RowMapping) -> dict[str, Any]:
    return {
        "changeId": str(row["change_id"]),
        "sequence": row["sequence"],
        "actor": str(row["actor"]),
        "operation": row["operation"],
        "target": row["target"],
        "value": row["accepted"]["value"],
    }


def apply(
    state: SheetState, edit: Cell | Heading | Append | ColumnOrder, sequence: int
) -> tuple[str, SheetValue | None, SheetValue]:
    if isinstance(edit, ColumnOrder):
        require(
            len(state.columns) == len(edit.columns) and set(state.columns) == set(edit.columns),
            409,
            "columns_changed",
        )
        key = "column-order"
        prior = state.values.get(key)
        accepted = SheetValue(value=",".join(map(str, edit.columns)), sequence=sequence)
        state.values[key] = accepted
        return key, prior, accepted
    if isinstance(edit, Append):
        rows = edit.operation == "row.append"
        items = state.rows if rows else state.columns
        require(edit.id not in state.rows + state.columns, 409, "duplicate_identity")
        require(len(items) < (100 if rows else 24), 422, "sheet_limit")
        items.append(edit.id)
        key = ("row/" if rows else "column/") + str(edit.id)
        return key, None, SheetValue(value=str(edit.id), sequence=sequence)
    require(edit.column in state.columns, 409, "missing_column")
    if isinstance(edit, Cell):
        require(edit.row in state.rows, 409, "missing_row")
        key = f"cell/{edit.row}/{edit.column}"
    else:
        key = f"heading/{edit.column}"
    require("\x00" not in edit.value, 422, "invalid_value")
    prior = state.values.get(key)
    accepted = SheetValue(value=edit.value, sequence=sequence)
    state.values[key] = accepted
    return key, prior, accepted


async def attach_writer_images(
    db: DB,
    row: RowMapping,
    document_id: UUID,
    before: dict[str, tuple[str, ScriptMessage]],
    after: dict[str, tuple[str, ScriptMessage]],
) -> None:
    # Replaying an unrelated paragraph or moving a card never claims an
    # existing image. New images must already belong to this writer and file.
    added = []
    ids: set[UUID] = set()
    for key, (_, message) in after.items():
        for image in message.images or []:
            require(image.id not in ids, 422, "duplicate_image")
            ids.add(image.id)
            if key not in before or image not in (before[key][1].images or []):
                added.append((message.id, image))
    if not added:
        return
    tab = "writer/mood" if row["kind"] == "mood" else "writer/write"
    await require_media_upload(db, row, tab)
    for message_id, image in added:
        stored = await db.one(
            """SELECT writer_item_id FROM media.review_objects WHERE
           workspace_id=org.scope() AND owner_id=org.actor() AND space_id=:s AND document_id=:d
           AND upload_id=:f AND version_id=:v AND kind='image' AND feedback_id IS NULL""",
            s=row["space_id"],
            d=document_id,
            f=image.file_id,
            v=image.version_id,
        )
        if stored["writer_item_id"] == message_id:
            continue
        require(not stored["writer_item_id"], 409, "media_in_use")
        await db.one(
            """UPDATE media.review_objects SET writer_item_id=:m WHERE
          workspace_id=org.scope() AND upload_id=:f AND version_id=:v AND writer_item_id IS NULL
          RETURNING version_id""",
            m=message_id,
            f=image.file_id,
            v=image.version_id,
        )


async def require_media_upload(db: DB, row: RowMapping, tab: str) -> None:
    actor = Actor(db, (await db.one("SELECT org.actor() AS person"))["person"])
    if row["project_id"]:
        rights = await matrix(actor, await load_policy(actor), row["project_id"])
        grant = next(g for g in rights.resolve(actor.person) if g.tab == tab)
        require(grant.upload and grant.level == "edit")
    else:
        require(row["owner_id"] == actor.person and row["can_edit"])
    await authorize_upload(actor, row["space_id"])


async def verify_media(db: DB, row: RowMapping, tab: str, added: list[tuple[Picture, str]]) -> None:
    await require_media_upload(db, row, tab)
    for pin, kind in added:
        if kind == "image":
            await still(db, row["space_id"], pin)
        elif kind == "model":
            await db.one(
                "SELECT 1 FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v AND byte_count<=32000000",
                s=row["space_id"],
                f=pin.file_id,
                v=pin.version_id,
            )
        else:
            await db.one(
                "SELECT 1 FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v AND movie IS NOT NULL",
                s=row["space_id"],
                f=pin.file_id,
                v=pin.version_id,
            )
    await bind_private(db, row, ((p.file_id, p.version_id) for p, _ in added))


async def verify_tracks(
    db: DB, row: RowMapping, previous: list[SoundTrack], tracks: list[SoundTrack], tab: str
) -> None:
    items = {t.version_id for t in previous}
    if any(t.version_id not in items for t in tracks):
        await require_media_upload(db, row, tab)
    await verify_pins(db, row["space_id"], tracks)
    await bind_private(
        db, row, ((t.file_id, t.version_id) for t in tracks if t.version_id not in items)
    )


async def verify_material(
    db: DB, row: RowMapping, writer: RowMapping, state: Writing, edit: MaterialEdit
) -> None:
    value = edit.material
    old_value = state.materials.get(edit.key)

    if isinstance(value, PDFDocument):
        require(row["kind"] == "script")
        if isinstance(old_value, PDFDocument):
            require(
                old_value.file == value.file
                and old_value.pdfHash == value.pdfHash
                and old_value.pdfBytes == value.pdfBytes,
                409,
                "pdf_changed",
            )
        else:
            await require_media_upload(db, row, "writer/write")
            await db.one(
                """SELECT 1 FROM media.file_versions
                   WHERE space_id=:s AND file_id=:f AND id=:v AND sha256=:digest AND byte_count=:length""",
                s=row["space_id"],
                f=value.file.file_id,
                v=value.file.version_id,
                digest=bytes.fromhex(value.pdfHash),
                length=value.pdfBytes,
            )
            await bind_private(db, row, [(value.file.file_id, value.file.version_id)])

    def plan_tracks(table: object) -> list[SoundTrack]:
        if not isinstance(table, Catalog) or table.name not in (
            "planningDrafts",
            "isolatedCoverage38",
        ):
            return []
        return [
            track
            for plan in table.values.values()
            if isinstance(plan, PlanningSheet)
            for track in plan.sounds
        ]

    if tracks := plan_tracks(value):
        await verify_tracks(db, row, plan_tracks(old_value), tracks, "writer/write")

    def plan_files(table: object) -> list[tuple[Picture, str]]:
        if not isinstance(table, Catalog) or table.name not in (
            "plans42",
            "artSections59",
            "planningDrafts",
            "isolatedCoverage38",
            "picture59",
        ):
            return []
        return [
            ref
            for plan in table.values.values()
            if isinstance(plan, (LocationPlan, Gallery, PlanningSheet, PictureSheet))
            for ref in plan.media()
        ]

    if isinstance(value, (Artwork, Reel)) or (isinstance(value, Catalog) and plan_files(value)):
        require(row["kind"] == "script")
        old_files = (
            {(i.file_id, i.version_id, i.media) for i in old_value.files}
            if isinstance(old_value, Reel)
            else set()
        )
        added: list[tuple[Picture, str]] = (
            [
                (p, p.media)
                for p in value.files
                if (p.file_id, p.version_id, p.media) not in old_files
            ]
            if isinstance(value, Reel)
            else []
        )
        if isinstance(value, Artwork) and (
            not isinstance(old_value, Artwork) or old_value.image != value.image
        ):
            added.append((value.image, "image"))
        seen = {(p.file_id, p.version_id, kind) for p, kind in plan_files(old_value)}
        for ref, media_kind in plan_files(value):
            key = (ref.file_id, ref.version_id, media_kind)
            if key not in seen:
                added.append((ref, media_kind))
                seen.add(key)
        if added:
            await verify_media(db, row, "writer/write", added)
        if (
            isinstance(value, Reel)
            and value.flow
            and (not isinstance(old_value, Reel) or old_value.flow != value.flow)
        ):
            target = await document(db, value.flow)
            require(
                target["kind"] == "cut"
                and target["project_id"] == row["project_id"]
                and target["space_id"] == row["space_id"]
                and target["can_edit"]
            )


async def confirm_board_assets(
    db: DB,
    row: RowMapping,
    previous: BoardLayout | None,
    current: BoardLayout,
    old_nodes: list[Node] | None = None,
    new_nodes: list[Node] | None = None,
) -> None:
    old = pictures(previous, old_nodes or [])
    added = [pin for key, pin in pictures(current, new_nodes or []).items() if key not in old]
    if not added:
        return
    actor = Actor(db, (await db.one("SELECT org.actor() AS person"))["person"])
    if row["project_id"]:
        rights = await matrix(actor, await load_policy(actor), row["project_id"])
        tab = "writer/write" if row["kind"] == "script" else "writer/" + row["kind"]
        grant = next((g for g in rights.resolve(actor.person) if g.tab == tab), None)
        require(grant is not None and grant.upload and grant.level == "edit")
    await authorize_upload(actor, row["space_id"])
    for pin in added:
        await still(db, row["space_id"], pin)
    await bind_private(db, row, ((p.file_id, p.version_id) for p in added))


async def check_embedded_board(
    db: DB,
    row: RowMapping,
    document_id: UUID,
    writer: RowMapping,
    previous: EmbeddedBoard | None,
    current: EmbeddedBoard | None,
) -> None:
    if previous == current:
        return
    before = previous.layout if previous else None
    earlier = before.messages() if before else {}
    pending = current.layout.messages() if current else {}
    check_artwork(
        before.artwork if before else None,
        current.layout.artwork if current else None,
        writer["id"],
        writer["display_name"],
    )
    if earlier or pending:
        check_identities(earlier, pending, str(writer["id"]), writer["display_name"])
        await attach_writer_images(db, row, document_id, earlier, pending)
    if current:
        await check_board_tasks(db, before, current.layout)
        await confirm_board_assets(
            db, row, before, current.layout, previous.nodes if previous else [], current.nodes
        )


async def commit(db: DB, room: Room, body: Change, row: RowMapping) -> dict[str, Any]:
    require(row["can_edit"])
    require(room.id == body.room and room.generation == body.generation, 409, "stale_room")
    # A committed change keeps its receipt even after the original room and lease expire.
    payload = body.model_dump(mode="json", exclude={"room", "reservation"})
    if isinstance(body.edit, ChangeLayout) and body.edit.layout.anchor_frame is None:
        payload["edit"]["layout"].pop("anchor_frame", None)
    if isinstance(body.edit, SelectTake) and not body.edit.trim:
        # Preserve replay of selections made before optional trim support.
        payload["edit"].pop("trim", None)
    if isinstance(body.edit, Timing):
        for key in ("speed_quarters", "play_frames"):
            if payload["edit"][key] is None:
                payload["edit"].pop(key)
    signature = fingerprint(payload)
    existing = await db.optional(
        """SELECT *,actor=org.actor() same_actor FROM studio.changes
      WHERE document_id=:key AND generation=:gen AND change_id=:id""",
        key=room.key,
        gen=room.generation,
        id=body.changeId,
    )
    if existing:
        require(
            existing["same_actor"] and existing["fingerprint"] == signature, 409, "change_id_reused"
        )
        return canonical(existing)
    require(body.baseSequence <= row["sequence"], 409, "sequence_gap")
    if isinstance(body.edit, Cell | Heading | Append | ColumnOrder | WritingChange):
        require(body.reservation is None, 409, "invalid_reservation")
    else:
        await leases.guard(
            db,
            row,
            body.edit.operation,
            body.edit.id,
            room.id,
            body.changeId,
            body.reservation,
            body.baseSequence,
        )
    sequence = row["sequence"] + 1
    prior: SheetValue | StoryValue | CutValue | MoodValue | WritingValue | None
    accepted: SheetValue | StoryValue | CutValue | MoodValue | WritingValue
    state: SheetState | Story | Cut | Mood | Writing
    if isinstance(body.edit, Cell | Heading | Append | ColumnOrder):
        require(row["kind"] == "sheet", 422, "wrong_editor")
        state = SheetState.model_validate(row["content"])
        key, prior, accepted = apply(state, body.edit, sequence)
    elif isinstance(body.edit, WritingChange):
        require(row["kind"] in ("script", "word", "slides"), 422, "wrong_editor")
        require(row["sequence"] == body.baseSequence, 409, "head_changed")
        state = Writing.model_validate(row["content"])
        writer = (
            await db.one("SELECT id,display_name FROM org.people WHERE id=org.actor()")
            if row["kind"] == "script" or body.edit.operation == "writer.material"
            else None
        )
        if isinstance(body.edit, MaterialEdit):
            assert writer
            await verify_material(db, row, writer, state, body.edit)
        old_layout = state.materials.get("layout")
        earlier = messages(state.entries) if row["kind"] == "script" else {}
        key, prior, accepted = apply_writing(
            state,
            body.edit,
            sequence,
            str(writer["id"]) if writer else None,
            writer["display_name"] if writer else None,
        )
        if writer and body.edit.operation == "writer.material":
            new_layout = state.materials.get("layout")
            await check_embedded_board(
                db,
                row,
                room.key,
                writer,
                old_layout.board if isinstance(old_layout, Layout) else None,
                new_layout.board if isinstance(new_layout, Layout) else None,
            )
        if writer and row["kind"] == "script":
            await attach_writer_images(db, row, room.key, earlier, messages(state.entries))
    elif isinstance(body.edit, MoodEdit):
        require(row["kind"] == "mood", 422, "wrong_editor")
        if body.edit.operation == "mood.layout":
            require(body.edit.id == room.key, 409, "wrong_document")
            require(body.baseSequence == row["sequence"], 409, "head_changed")
        if body.edit.operation == "mood.image":
            actor = Actor(db, (await db.one("SELECT org.actor() AS person"))["person"])
            if row["project_id"]:
                rights = await matrix(actor, await load_policy(actor), row["project_id"])
                grant = next(g for g in rights.resolve(actor.person) if g.tab == "writer/mood")
                require(grant.upload and grant.level == "edit")
            await authorize_upload(actor, row["space_id"])
        state = Mood.model_validate(row["content"])
        if body.edit.layout:
            await confirm_board_assets(db, row, state.layout, body.edit.layout)
            earlier = state.layout.messages() if state.layout else {}
            pending_messages = body.edit.layout.messages()
            if body.edit.layout.artwork or (state.layout and state.layout.artwork):
                actor_row = await db.one(
                    "SELECT id,display_name FROM org.people WHERE id=org.actor()"
                )
                check_artwork(
                    state.layout.artwork if state.layout else None,
                    body.edit.layout.artwork,
                    actor_row["id"],
                    actor_row["display_name"],
                )
            if earlier or pending_messages:
                writer = await db.one("SELECT id,display_name FROM org.people WHERE id=org.actor()")
                check_identities(
                    earlier, pending_messages, str(writer["id"]), writer["display_name"]
                )
                await attach_writer_images(db, row, room.key, earlier, pending_messages)
        key, prior, accepted = await apply_mood(db, row["space_id"], state, body.edit, sequence)
        if body.edit.image:
            await bind_private(db, row, [(body.edit.image.file_id, body.edit.image.version_id)])
    elif isinstance(body.edit, CutEdit):
        require(row["kind"] == "cut", 422, "wrong_editor")
        state = Cut.model_validate(row["content"])
        require(body.baseSequence >= state.sequence_version, 409, "sequence_changed")
        if isinstance(body.edit, ChangeFiles):
            changed = body.edit
            shot = state.clip(changed.id, changed.version)
            previous_take = next((t for t in shot.takes if t.id == changed.take_id), None)
            require(previous_take, 409, "unknown_take")
            assert previous_take
            previous_files = previous_take.attachments
            bundle = changed.attachments
            if len(bundle.files) > len(previous_files.files) or (
                bundle.delivery and not previous_files.delivery
            ):
                await require_media_upload(db, row, "flow/upload")
                if bundle.delivery and not previous_files.delivery:
                    bundle.delivery.actor = (await db.one("SELECT org.actor() AS person"))["person"]
                    bundle.delivery.at = (
                        await db.one(
                            "SELECT (extract(epoch FROM clock_timestamp())*1000)::bigint AS stamp"
                        )
                    )["stamp"]
            if bundle.delivery and previous_files.delivery:
                require(
                    bundle.delivery.master == previous_files.delivery.master
                    and bundle.delivery.source == previous_files.delivery.source,
                    409,
                    "already_delivered",
                )
                bundle.delivery = previous_files.delivery
            if bundle.files:
                assets = await db.all(
                    """SELECT v.id,v.file_id,f.name,v.movie IS NOT NULL AS video,v.still IS NOT NULL AS image
                      FROM media.file_versions v JOIN media.files f ON f.id=v.file_id WHERE v.space_id=:s AND v.id=ANY(:ids)""",
                    s=row["space_id"],
                    ids=[f.version_id for f in bundle.files],
                )
                verified = {v["id"]: v for v in assets}
                for i, f in enumerate(bundle.files):
                    proof = verified.get(f.version_id)
                    require(proof and proof["file_id"] == f.file_id, 409, "unverified_file")
                    assert proof
                    if i < len(previous_files.files):
                        require(
                            f.version_id == previous_files.files[i].version_id
                            and f.kind == previous_files.files[i].kind,
                            409,
                            "attachments_changed",
                        )
                        bundle.files[i] = previous_files.files[i]
                    else:
                        f.name = proof["name"]
                        f.video = proof["video"]
                        f.image = proof["image"]
                await bind_private(
                    db,
                    row,
                    ((f.file_id, f.version_id) for f in bundle.files[len(previous_files.files) :]),
                )
        if isinstance(body.edit, ChangeMix):
            require(body.baseSequence == row["sequence"], 409, "head_changed")
            await verify_tracks(db, row, state.sounds, body.edit.sounds, "flow/upload")
        if isinstance(body.edit, ChangeLayers | ChangeSequence):
            require(body.baseSequence == row["sequence"], 409, "head_changed")
            require(
                not await db.optional(
                    """SELECT 1 FROM studio.edit_leases
                WHERE document_id=:doc AND generation=:gen AND property='timing'
                AND epoch=:e AND expires_at>clock_timestamp() LIMIT 1""",
                    doc=room.key,
                    gen=room.generation,
                    e=leases.EPOCH,
                ),
                409,
                "gesture_in_progress",
            )
        if isinstance(body.edit, ChangeTake):
            edit = body.edit
            clip = state.clip(edit.id, edit.version)
            old_take = next((t for t in clip.takes if t.id == edit.take_id), None)
            require(old_take, 409, "unknown_take")
            assert old_take
            if old_take.review_status != edit.review_status:
                require(row["project_id"] is not None)
                actor = Actor(db, (await db.one("SELECT org.actor() AS person"))["person"])
                policy = await load_policy(actor)
                rights = await matrix(actor, policy, row["project_id"])
                grants = {g.tab: g for g in rights.resolve(actor.person)}
                require(grants["flow/review"].comment and grants["flow/view"].level != "off")
                role = policy.people[actor.person]["key"]
                if "complete" in (old_take.review_status, edit.review_status):
                    require(role == "admin")
                if "approved" in (old_take.review_status, edit.review_status):
                    require(role in {"admin", "executive"})
                require(
                    (old_take.review_status != "complete" or edit.review_status == "pending")
                    and (
                        old_take.review_status != "approved"
                        or edit.review_status in {"pending", "complete"}
                    ),
                    409,
                    "invalid_transition",
                )
        key, prior, accepted = apply_cut(state, body.edit, sequence)
    else:
        require(row["kind"] == "story", 422, "wrong_editor")
        state = Story.model_validate(row["content"])
        if isinstance(body.edit, PanelFeedback):
            note = body.edit.note
            require(not note.by and note.author_id is None and not note.date, 422, "invalid_author")
            if note.image:
                await verify_media(db, row, "flow/story", [(note.image, "image")])
            actor_row = await db.one("SELECT id,display_name FROM org.people WHERE id=org.actor()")
            note.by = actor_row["display_name"]
            note.author_id = actor_row["id"]
            note.date = int(now().timestamp() * 1000)
        if isinstance(body.edit, SetMaps):
            require(
                body.edit.id == room.key and body.baseSequence == row["sequence"],
                409,
                "head_changed",
            )
            if body.edit.bible39 and body.edit.bible39 != state.bible39:
                await db.one(
                    "SELECT id FROM studio.documents WHERE id=:source AND space_id=:space AND kind='script'",
                    source=body.edit.bible39,
                    space=row["space_id"],
                )
            before = {
                (p.file_id, p.version_id, kind)
                for plan in state.scenePlans51.values()
                for p, kind in plan.media()
            }
            added = [
                (p, kind)
                for plan in body.edit.scenePlans51.values()
                for p, kind in plan.media()
                if (p.file_id, p.version_id, kind) not in before
            ]
            if added:
                await verify_media(db, row, "flow/story", added)
        if isinstance(body.edit, StoryMix):
            require(body.edit.id == room.key, 409, "wrong_document")
            require(body.baseSequence == row["sequence"], 409, "head_changed")
            await verify_tracks(db, row, state.sounds, body.edit.sounds, "flow/story")
        if body.edit.operation == "story.script":
            require(body.edit.id == room.key, 409, "wrong_document")
        if body.edit.operation == "story.settings":
            require(body.edit.id == room.key, 409, "wrong_document")
            if body.edit.fps != state.fps:
                require(
                    not await db.optional(
                        """SELECT 1 FROM studio.edit_leases WHERE document_id=:doc AND generation=:gen
                    AND property='timing' AND epoch=:e AND expires_at>clock_timestamp() LIMIT 1""",
                        doc=room.key,
                        gen=room.generation,
                        e=leases.EPOCH,
                    ),
                    409,
                    "target_busy",
                )
        if body.edit.operation in (
            "story.settings",
            "story.script",
            "panel.motion",
            "panel.call",
            "shot.direction",
            "shot.remove",
            "panel.remove",
        ):
            require(body.baseSequence == row["sequence"], 409, "head_changed")
        if body.edit.operation in ("shot.remove", "panel.remove"):
            children = [
                p.id for shot in state.shots if shot.id == body.edit.id for p in shot.panels
            ]
            require(
                not await db.optional(
                    """SELECT 1 FROM studio.edit_leases WHERE document_id=:doc AND generation=:gen
                AND object_id=ANY(CAST(:ids AS uuid[])) AND epoch=:e AND expires_at>clock_timestamp() LIMIT 1""",
                    doc=room.key,
                    gen=room.generation,
                    ids=[body.edit.id, *children],
                    e=leases.EPOCH,
                ),
                409,
                "target_busy",
            )
        key, old, accepted = apply_story(state, body.edit, sequence)
        previous = (
            await db.optional(
                "SELECT sequence FROM studio.changes WHERE document_id=:doc AND generation=:gen AND target=:t ORDER BY sequence DESC LIMIT 1",
                doc=room.key,
                gen=room.generation,
                t=key,
            )
            if old
            else None
        )
        prior = (
            StoryValue(value=old, sequence=previous["sequence"] if previous else 0) if old else None
        )
    return await journal(
        db,
        row,
        body.changeId,
        body.baseSequence,
        body.edit.operation,
        key,
        prior,
        accepted,
        state,
        signature,
    )


async def journal(
    db: DB,
    row: RowMapping,
    change_id: UUID,
    base: int,
    operation: str,
    key: str,
    prior: Model | None,
    accepted: Model,
    state: Model,
    signature: bytes,
) -> dict[str, Any]:
    sequence = row["sequence"] + 1
    content = state.model_dump_json()
    require(len(content.encode()) <= 1048576, 422, "checkpoint_limit")
    saved = await db.one(
        """INSERT INTO studio.changes(workspace_id,document_id,generation,sequence,change_id,actor,
        base_sequence,operation,target,prior,accepted,fingerprint)
        VALUES(org.scope(),:key,:gen,:seq,:id,org.actor(),:base,:op,:target,CAST(:prior AS jsonb),CAST(:value AS jsonb),:fingerprint)
        RETURNING *""",
        key=row["id"],
        gen=row["generation"],
        seq=sequence,
        id=change_id,
        base=base,
        op=operation,
        target=key,
        prior=prior.model_dump_json() if prior else "null",
        value=accepted.model_dump_json(),
        fingerprint=signature,
    )
    await db.run(
        "UPDATE studio.documents SET content=CAST(:content AS jsonb),sequence=:seq WHERE id=:key",
        content=content,
        seq=sequence,
        key=row["id"],
    )
    await db.audit(
        row["kind"] + ".change",
        "committed",
        actor=saved["actor"],
        w=saved["workspace_id"],
        target=row["id"],
        rid=change_id,
    )
    return canonical(saved)


async def exchange(
    engine: AsyncEngine,
    token: str,
    session: UUID,
    room: Room | None,
    frame: Frame | None,
    presence: Presence | None = None,
) -> tuple[Room | None, list[dict[str, Any]]]:
    if room and (isinstance(frame, Join) or (isinstance(frame, Leave) and room.id == frame.room)):
        if presence:
            presence.remove(room.id)
        await leases.disconnect(engine, room.id)
    if isinstance(frame, Leave):
        return (None if room and room.id == frame.room else room), []
    joining = isinstance(frame, Join)
    if isinstance(frame, Join):
        room = Room(uuid4(), frame.document, frame.generation, frame.sequence)
    if not room:
        if frame:
            raise Problem(409, "join_required")
        return None, []
    messages: list[dict[str, Any]] = []
    async with engine.begin() as conn:
        db = DB(conn)
        workspace = await db.one("SELECT id,policy FROM org.workspaces FOR SHARE")
        user = await load_user(db, workspace["id"], token)
        require(
            user and not user["restricted"] and user["session_id"] == session, 401, "session_ended"
        )
        changing = isinstance(frame, Change | Reserve | Maintain)
        assert user
        await load_policy(Actor(db, user["person_id"]))
        row = await document(
            db, room.key, edit=changing, content=isinstance(frame, Change | Reserve | Selection)
        )
        require(
            room.generation == row["generation"] and room.cursor <= row["sequence"],
            409,
            "stale_generation",
        )
        header = {
            "v": 1,
            "document": str(room.key),
            "room": str(room.id),
            "generation": room.generation,
        }
        head = row["sequence"]
        event: dict[str, Any] | None = None
        if isinstance(frame, Control):
            require(
                frame.room == room.id and frame.generation == room.generation, 409, "stale_room"
            )
        if isinstance(frame, Selection) and frame.target:
            require(frame.target.exists(row["content"]), 409, "missing_target")
        if isinstance(frame, Reserve):
            event = await leases.reserve(db, row, frame)
        elif isinstance(frame, Maintain):
            event = await leases.maintain(db, frame)
        if event:
            messages.append({**header, **event})
        if isinstance(frame, Change):
            result = await commit(db, room, frame, row)
            head = max(head, result["sequence"])
            event = {"type": "accepted", "consumed": bool(frame.reservation), **result}
            messages.append({**header, "type": "accepted", **result})
        cursor = room.cursor
        if cursor < head:
            records = await db.all(
                """SELECT change_id,sequence,actor,operation,target,accepted FROM studio.changes
             WHERE document_id=:key AND generation=:gen AND sequence>:last ORDER BY sequence LIMIT 12""",
                key=room.key,
                gen=room.generation,
                last=cursor,
            )
            require(records, 409, "sequence_gap")
            for r in records:
                require(r["sequence"] == cursor + 1, 409, "sequence_gap")
                messages.append({**header, "type": "applied", **canonical(r)})
                cursor += 1
        if joining or cursor != room.cursor:
            messages.append(
                {
                    **header,
                    "type": "ready" if cursor == head else "catch_up",
                    "sequence": cursor,
                    "head": head,
                    "edit": row["can_edit"],
                }
            )
    # Do not advance the in-memory cursor or expose an acknowledgement before commit.
    room.cursor = cursor
    if presence is not None:
        peers = presence.update(
            room.id, row, workspace, user["display_name"], frame, event, joining
        )
        if peers is not None:
            messages.insert(0, {**header, "type": "presence", "peers": peers})
    return room, messages
