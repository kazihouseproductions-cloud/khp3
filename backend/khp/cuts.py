"""Versioned 24 fps video tracks. All times are frame numbers, ending exclusively."""

from typing import Annotated, Literal
from uuid import uuid4

from pydantic import Field

from .core import Id, Model, Name, require
from .probe import Movie
from .sound_tracks import SoundTrack
from .story import Motion, Note

Frame = Annotated[int, Field(ge=0, le=86400)]
Track = Annotated[int, Field(ge=0, lt=4)]
Rate = Literal[1, 2, 3, 4, 5, 6, 8, 12, 16]
Alpha = Literal["opaque", "straight", "premultiplied"]


class Placement(Model):
    start: Frame
    first: Frame
    end: Frame


TakeStatus = Literal["pending", "done", "approved", "complete"]


class ClipLayout(Model):
    anchor_frame: Frame | None = None
    parent_id: Id | None = None
    group_id: Id | None = None
    spacer: bool = False


class TitleStyle(Model):
    text: str = Field(min_length=1, max_length=4096)
    face: Literal["Arial", "Georgia", "Verdana", "Courier New", "Times New Roman", "Trebuchet MS"]
    size: float = Field(ge=8, le=300)
    color: str = Field(pattern="^#[a-fA-F0-9]{6}$")
    align: Literal["left", "center", "right"]
    x: float = Field(ge=-200, le=300)
    y: float = Field(ge=-200, le=300)
    leading: float = Field(ge=0.5, le=5)
    tracking: float = Field(ge=-5, le=80)
    italic: bool = False
    bold: bool = False


class TakeFile(Model):
    file_id: Id
    version_id: Id
    kind: Literal["High-res", "Project / docs"]
    name: str = Field(min_length=1, max_length=255, pattern=r"^[^\x00-\x1f]+$")
    video: bool = False
    image: bool = False


class Delivery(Model):
    master: Id
    source: Id | None = None
    at: int = 0
    actor: Id | None = None


class FileSet(Model):
    files: list[TakeFile] = Field(default_factory=list, max_length=64)
    preview: Id | None = None
    delivery: Delivery | None = None


class Take(Model):
    attachments: FileSet = Field(default_factory=FileSet)
    split_chain: list[Id] = Field(default_factory=list, max_length=250)
    title: TitleStyle | None = None
    id: Id
    file_id: Id
    version_id: Id
    first: Frame
    end: Frame
    alpha: Alpha
    movie: Movie
    actor: Id | None = None
    filename: str | None = None
    created_ms: int | None = None
    placement: Placement | None = None
    stage: Name = "Not Set"
    display_name: Name | None = None
    review_status: TakeStatus = "pending"
    submitted_ms: int | None = None
    timing_pending: bool = False


class ClipSpec(Model):
    scale: float = Field(default=100, ge=1, le=800)
    x: float = Field(default=0, ge=-200, le=200)
    y: float = Field(default=0, ge=-200, le=200)
    rotation: float = Field(default=0, ge=-360, le=360)
    opacity: float = Field(default=100, ge=0, le=100)
    cropTop: float = Field(default=0, ge=0, le=99)
    cropBottom: float = Field(default=0, ge=0, le=99)
    cropLeft: float = Field(default=0, ge=0, le=99)
    cropRight: float = Field(default=0, ge=0, le=99)
    transition46: int = Field(default=0, ge=0, le=5)
    fadeIn: float = Field(default=0, ge=0, le=30)
    fadeOut: float = Field(default=0, ge=0, le=30)


class ClipDetails(Model):
    length: int = Field(default=24, ge=1, le=86400)
    spec: ClipSpec = Field(default_factory=ClipSpec)


class Trim(Model):
    take_id: Id
    first: Frame
    end: Frame


class ClipAudio(Model):
    gain: float = Field(default=1, ge=0, le=1)
    muted: bool = False
    take_id: Id | None = None


class CameraMarker(Model):
    id: Note
    name: Note
    owner: Note | None = None
    mapKey: Note | None = None
    kind: Note | None = None


class CameraMap(Model):
    map50: Note = ""
    angle42: CameraMarker | None = None
    zone50: CameraMarker | None = None


class ShotInfo(Model):
    Description: Note = ""
    Action: Note = ""
    Dialogue: Note = ""
    Location: Note = ""
    Camera: Note = ""
    CameraCodes: Note = ""
    motion59: Motion | None = None
    map59: CameraMap | None = None
    tags59: list[Note] = Field(default_factory=list, max_length=128)
    people59: list[Note] = Field(default_factory=list, max_length=128)
    categories41: dict[Note, Literal["Cast", "Locations", "Props"]] = Field(
        default_factory=dict, max_length=128
    )
    excluded: list[Note] = Field(default_factory=list, max_length=128)


class ChangeInfo(Model):
    operation: Literal["clip.info"]
    id: Id
    version: int = Field(ge=1)
    info: ShotInfo


class Clip(Model):
    info: ShotInfo = Field(default_factory=ShotInfo)
    layout: ClipLayout = Field(default_factory=ClipLayout)
    audio: ClipAudio = Field(default_factory=ClipAudio)
    speed_quarters: Rate = 4
    play_frames: Frame | None = None
    trim: Trim | None = None
    details: ClipDetails = Field(default_factory=ClipDetails)
    id: Id
    label: Name
    start: Frame
    track: Track
    version: int
    takes: list[Take] = Field(default_factory=list)
    active: Id | None = None
    visible: bool = True

    def duration(self, take: Take) -> int:
        # Integer arithmetic matches SceneFlow's positive Math.round. A trim
        # can land between source frames, including the last repeated frame.
        span = take.end - take.first
        q = self.speed_quarters
        length = self.play_frames if self.play_frames is not None else (8 * span + q) // (2 * q)
        require(
            length >= 1
            and (length - 1) * q < 4 * span
            and abs(length * q - 4 * span) <= max(3, q // 2),
            422,
            "invalid_timing",
        )
        return length

    def source_frame(self, take: Take, at: int) -> int:
        return take.first + (at - self.start) * self.speed_quarters // 4

    def selected(self) -> Take | None:
        take = next((t for t in self.takes if t.id == self.active), None)
        if take and self.trim and self.trim.take_id == take.id:
            return take.model_copy(update={"first": self.trim.first, "end": self.trim.end})
        return take


class ChangeMix(Model):
    operation: Literal["cut.mix"]
    id: Id
    version: int = Field(ge=0)
    sounds: list[SoundTrack] = Field(max_length=32)


class TrackSettings(Model):
    id: str = Field(
        pattern=r"^(parent|track-[1-3]|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$"
    )
    name: Name
    visible: bool = True
    muted: bool = False
    locked: bool = False


class ChangeLayers(Model):
    operation: Literal["cut.layers"]
    id: Id
    version: int = Field(ge=0)
    layers: list[TrackSettings] = Field(min_length=1, max_length=4)


class Timeline(Model):
    name: Name = "Timeline 1"
    sounds: list[SoundTrack] = Field(default_factory=list, max_length=32)
    mix_version: int = 0
    layers: list[TrackSettings] = Field(default_factory=list, max_length=4)
    layers_version: int = 0

    def track_settings(self) -> list[TrackSettings]:
        if self.layers:
            return self.layers
        return [
            TrackSettings(
                id=f"track-{n}" if n else "parent",
                name="Title"
                if any(c.track == n and any(t.title for t in c.takes) for c in self.clips)
                else f"Timeline {n + 1}",
            )
            for n in range(1 + max((c.track for c in self.clips), default=0))
        ]

    id: Id = Field(default_factory=uuid4)
    clips: list[Clip] = Field(default_factory=list)

    def clip(self, key: Id, version: int) -> Clip:
        item = next((c for c in self.clips if c.id == key), None)
        require(item and item.version == version, 409, "clip_changed")
        assert item
        return item

    def validate_tracks(self) -> None:
        end: dict[int, int] = {}
        sizes = set()
        for c in sorted(self.clips, key=lambda c: c.start):
            if c.layout.spacer:
                require(c.active is None, 409, "occupied_interval")
                require(c.start >= end.get(c.track, 0), 409, "occupied_interval")
                end[c.track] = c.start + c.details.length
                require(end[c.track] <= 86400, 422, "cut_limit")
            if t := c.selected():
                require(c.start >= end.get(c.track, 0), 409, "occupied_interval")
                end[c.track] = c.start + c.duration(t)
                require(end[c.track] <= 86400, 422, "cut_limit")
                sizes.add((t.movie.width, t.movie.height))
        require(len(sizes) <= 1, 422, "mixed_geometry")


class SequenceItem(Model):
    id: Id
    name: Name = Field(max_length=70)


class ChangeSequence(Model):
    operation: Literal["cut.sequence"]
    id: Id
    version: int = Field(ge=0)
    active_id: Id
    items: list[SequenceItem] = Field(min_length=1, max_length=32)
    duplicate: bool = False


class Cut(Timeline):
    format: Literal["cut/1"] = "cut/1"
    fps: Literal[24] = 24
    sequence_version: int = 0
    sequence_order: list[Id] = Field(default_factory=list, max_length=32)
    inactive: list[Timeline] = Field(default_factory=list, max_length=31)

    def select_sequence(self, edit: ChangeSequence, seq: int) -> None:
        # Only the server supplies placements, original take bindings and sound pins.
        require(
            self.id == edit.id and self.sequence_version == edit.version, 409, "sequence_changed"
        )
        current = Timeline(**{k: getattr(self, k) for k in Timeline.model_fields})
        saved = {s.id: s for s in [current, *self.inactive]}
        order = [s.id for s in edit.items]
        created = set(order) - set(saved)
        deleted = set(saved) - set(order)
        require(
            len(order) == len(set(order))
            and edit.active_id in order
            and len(created) + len(deleted) <= 1
            and (not created or edit.active_id in created)
            and (not edit.duplicate or created),
            422,
            "invalid_sequences",
        )
        if created:
            saved[edit.active_id] = (
                current.model_copy(deep=True, update={"id": edit.active_id})
                if edit.duplicate
                else Timeline(id=edit.active_id)
            )
        for item in edit.items:
            saved[item.id].name = item.name
        target = saved[edit.active_id]
        if target.id != self.id:
            # Pending REST take writes also carry clip_version, independent of the room cursor.
            for clip in target.clips:
                clip.version = seq
        for key in Timeline.model_fields:
            setattr(self, key, getattr(target, key))
        self.inactive = [saved[key] for key in order if key != self.id]
        self.sequence_order = order
        self.sequence_version = seq

    def share_version(self, take: Take, seq: int) -> None:
        for alternate in self.inactive:
            for clip in alternate.clips:
                for linked in clip.takes:
                    if linked.id == take.id:
                        linked.review_status = take.review_status
                        linked.stage = take.stage
                        linked.display_name = take.display_name
                        linked.attachments = take.attachments.model_copy(deep=True)
                        clip.version = seq


class NewClip(Model):
    operation: Literal["clip.append"]
    id: Id
    label: Name
    start: Frame
    track: Track


class Existing(Model):
    id: Id
    version: int = Field(ge=1)


class Timing(Existing):
    speed_quarters: Rate | None = None
    play_frames: Frame | None = None


class MoveClip(Timing):
    operation: Literal["clip.move"]
    trim: Trim | None = None
    start: Frame
    track: Track


class SelectTake(Timing):
    operation: Literal["clip.select"]
    take_id: Id
    trim: Trim | None = None


class ChangeFiles(Existing):
    operation: Literal["take.files"]
    take_id: Id
    attachments: FileSet


class ChangeTake(Existing):
    operation: Literal["take.details"]
    take_id: Id
    stage: Name
    display_name: Name | None = None
    review_status: TakeStatus
    timing_pending: bool


class Visibility(Existing):
    operation: Literal["clip.visible"]
    visible: bool


class ChangeLayout(Existing):
    operation: Literal["clip.layout"]
    layout: ClipLayout


class ChangeAudio(Existing):
    operation: Literal["clip.audio"]
    audio: ClipAudio


class ChangeClip(Existing):
    operation: Literal["clip.details"]
    label: Name
    details: ClipDetails


class DeleteClip(Existing):
    operation: Literal["clip.remove"]


class Added(Existing):
    operation: Literal["take.append"] = "take.append"
    take: Take


CutEdit = (
    ChangeSequence
    | ChangeInfo
    | ChangeMix
    | ChangeLayers
    | ChangeLayout
    | ChangeAudio
    | ChangeFiles
    | ChangeTake
    | ChangeClip
    | DeleteClip
    | NewClip
    | MoveClip
    | SelectTake
    | Visibility
)


class CutValue(Model):
    value: Annotated[CutEdit | Added, Field(discriminator="operation")]
    sequence: int


def apply_cut(state: Cut, edit: CutEdit | Added, seq: int) -> tuple[str, CutValue | None, CutValue]:
    before: (
        ChangeInfo
        | ChangeMix
        | ChangeLayers
        | ChangeLayout
        | ChangeAudio
        | ChangeFiles
        | ChangeTake
        | ChangeClip
        | MoveClip
        | SelectTake
        | Visibility
        | None
    ) = None
    if isinstance(edit, ChangeSequence):
        state.select_sequence(edit, seq)
    elif isinstance(edit, ChangeMix):
        require(state.id == edit.id and state.mix_version == edit.version, 409, "mix_changed")
        require(len({t.id for t in edit.sounds}) == len(edit.sounds), 422, "duplicate_track")
        anchors = {clip.id for clip in state.clips if clip.track == 0}
        for t in edit.sounds:
            require(t.anchor in anchors and t.offset < t.sound.samples, 422, "invalid_sound_anchor")
        before = edit.model_copy(update={"sounds": state.sounds})
        state.sounds = edit.sounds
        state.mix_version = seq
    elif isinstance(edit, ChangeLayers):
        require(edit.id == state.id and edit.version == state.layers_version, 409, "layers_changed")
        order = [layer.id for layer in edit.layers]
        require(order[0] == "parent" and len(set(order)) == len(order), 422, "invalid_layers")
        previous = state.track_settings()
        before = edit.model_copy(update={"layers": previous})
        for current in state.clips:
            lane = previous[current.track].id
            require(lane in order, 409, "layer_in_use")
            if current.track != order.index(lane):
                current.track = order.index(lane)
                current.version = seq
        state.layers = edit.layers
        state.layers_version = seq
        state.validate_tracks()
    elif isinstance(edit, NewClip):
        require(not state.layers or edit.track < len(state.layers), 409, "unknown_track")
        require(len(state.clips) < 250, 422, "cut_limit")
        require(
            all(c.id != edit.id for s in [state, *state.inactive] for c in s.clips),
            409,
            "duplicate_identity",
        )
        state.clips.append(
            Clip(id=edit.id, label=edit.label, start=edit.start, track=edit.track, version=seq)
        )
    else:
        clip = state.clip(edit.id, edit.version)
        if isinstance(edit, DeleteClip):
            state.clips.remove(clip)
            if any(t.anchor == clip.id for t in state.sounds):
                state.sounds = [t for t in state.sounds if t.anchor != clip.id]
                state.mix_version = seq
            for child in state.clips:
                if child.layout.parent_id == clip.id:
                    child.layout.parent_id = None
                    child.version = seq
        elif isinstance(edit, ChangeInfo):
            before = edit.model_copy(update={"info": clip.info})
            clip.info = edit.info
        elif isinstance(edit, ChangeLayout):
            if edit.layout.parent_id:
                require(
                    clip.track > 0
                    and any(c.track == 0 and c.id == edit.layout.parent_id for c in state.clips),
                    409,
                    "unknown_parent",
                )
            before = edit.model_copy(update={"layout": clip.layout})
            clip.layout = edit.layout
        elif isinstance(edit, ChangeAudio):
            sound = edit.audio
            if sound.take_id:
                require(not sound.muted, 422, "invalid_audio")
                require(any(t.id == sound.take_id for t in clip.takes), 409, "unknown_take")
            before = edit.model_copy(update={"audio": clip.audio})
            clip.audio = sound
        elif isinstance(edit, ChangeClip):
            before = edit.model_copy(update={"details": clip.details, "label": clip.label})
            clip.details, clip.label = edit.details, edit.label
        elif isinstance(edit, MoveClip):
            require(not state.layers or edit.track < len(state.layers), 409, "unknown_track")
            # Left-edge trims change placement and media range together.
            # A single version check and timing lease protect both values.
            prior = None
            if edit.trim:
                original = next((t for t in clip.takes if t.id == clip.active), None)
                require(original and edit.trim.take_id == clip.active, 409, "unknown_take")
                assert original
                require(
                    original.first <= edit.trim.first < edit.trim.end <= original.end,
                    422,
                    "invalid_trim",
                )
                prior = clip.trim or Trim(
                    take_id=original.id, first=original.first, end=original.end
                )
                clip.trim = edit.trim
            before = edit.model_copy(
                update={
                    "start": clip.start,
                    "track": clip.track,
                    "trim": prior,
                    "speed_quarters": clip.speed_quarters,
                    "play_frames": clip.play_frames,
                }
            )
            clip.start, clip.track = edit.start, edit.track
            if edit.trim or edit.speed_quarters or edit.play_frames is not None:
                require(clip.active, 409, "take_required")
                clip.speed_quarters = edit.speed_quarters or clip.speed_quarters
                clip.play_frames = edit.play_frames
        elif isinstance(edit, SelectTake):
            target = next((t for t in clip.takes if t.id == edit.take_id), None)
            require(target, 409, "unknown_take")
            assert target
            if edit.trim:
                require(
                    edit.trim.take_id == target.id
                    and target.first <= edit.trim.first < edit.trim.end <= target.end,
                    422,
                    "invalid_trim",
                )
            if clip.active:
                before = edit.model_copy(
                    update={
                        "take_id": clip.active,
                        "trim": clip.trim,
                        "speed_quarters": clip.speed_quarters,
                        "play_frames": clip.play_frames,
                    }
                )
            if (
                clip.active != edit.take_id
                or edit.trim
                or edit.speed_quarters
                or edit.play_frames is not None
            ):
                if clip.active != edit.take_id or edit.trim:
                    clip.trim = edit.trim
                clip.speed_quarters = edit.speed_quarters or clip.speed_quarters
                clip.play_frames = edit.play_frames
            clip.active = edit.take_id
        elif isinstance(edit, ChangeFiles):
            target = next((t for t in clip.takes if t.id == edit.take_id), None)
            require(target, 409, "unknown_take")
            assert target
            before = edit.model_copy(update={"attachments": target.attachments})
            files = edit.attachments.files
            old = target.attachments.files
            require(files[: len(old)] == old, 409, "attachments_changed")
            index = {f.version_id: f for f in files}
            require(len(index) == len(files), 422, "duplicate_attachment")
            choice = edit.attachments.preview
            if choice:
                preview = index.get(choice)
                require(
                    preview and preview.kind == "High-res" and (preview.image or preview.video),
                    422,
                    "invalid_preview",
                )
            delivery = edit.attachments.delivery
            if target.attachments.delivery:
                require(delivery == target.attachments.delivery, 409, "already_delivered")
            elif delivery:
                require(target.review_status == "complete", 409, "incomplete_take")
                master = index.get(delivery.master)
                require(master and master.kind == "High-res", 422, "invalid_delivery")
                if delivery.source:
                    project = index.get(delivery.source)
                    require(project and project.kind == "Project / docs", 422, "invalid_delivery")
            target.attachments = edit.attachments
            state.share_version(target, seq)
        elif isinstance(edit, ChangeTake):
            target = next((t for t in clip.takes if t.id == edit.take_id), None)
            require(target, 409, "unknown_take")
            assert target
            before = edit.model_copy(
                update={
                    "stage": target.stage,
                    "display_name": target.display_name,
                    "review_status": target.review_status,
                    "timing_pending": target.timing_pending,
                }
            )
            target.stage = edit.stage
            target.display_name = edit.display_name
            target.review_status = edit.review_status
            target.timing_pending = edit.timing_pending
            state.share_version(target, seq)
        elif isinstance(edit, Visibility):
            before = edit.model_copy(update={"visible": clip.visible})
            clip.visible = edit.visible
        else:
            require(len(clip.takes) < 64, 422, "take_limit")
            clip.takes.append(edit.take)
        clip.version = seq
        state.validate_tracks()
    return (
        f"{edit.operation}/{edit.id}",
        CutValue(sequence=before.version, value=before) if before else None,
        CutValue(sequence=seq, value=edit),
    )
