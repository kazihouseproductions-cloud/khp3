"""SceneFlow shot and panel operations. Positions and captions never identify a source."""

import json
from collections.abc import Sequence
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from pydantic import Field, StringConstraints, model_validator

from .core import Context, Day, Id, Model, Problem, require
from .location_plans import LocationMarker, LocationPlan, MapChoice
from .mood import Picture
from .sound_tracks import SoundTrack, verify_pins

Note = Annotated[str, StringConstraints(max_length=2048, pattern=r"^[^\x00]*$")]
Frames = Annotated[int, Field(ge=1, le=86400)]
Scene = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=40, pattern=r"^[^\x00]*$"),
]


class ShotField(Model):
    id: Id
    title: Note
    value: Note


class Passage(Model):
    id: Id
    start: int = Field(ge=0, le=32768)
    end: int = Field(ge=0, le=32768)
    text: Note


class Derived(Model):
    tags: list[Note] = Field(default_factory=list, max_length=128)
    tagKeys: list[Note] = Field(default_factory=list, max_length=128)
    characters: list[Note] = Field(default_factory=list, max_length=128)


class ScriptRow(Model):
    id: Id
    type: Annotated[str, StringConstraints(max_length=80)]
    text: Annotated[str, StringConstraints(max_length=16384, pattern=r"^[^\x00]*$")]


class ScriptSource(Model):
    name: Annotated[str, StringConstraints(max_length=255, pattern=r"^[^\x00-\x1f]+$")]
    rows: list[ScriptRow] = Field(min_length=1, max_length=2048)


class ShotSchedule(Model):
    stage: Note | None = None
    route: Note | None = None
    owner: Note | None = None
    start: Note | None = None
    due: Note | None = None


class Direction(Model):
    origins41: dict[Note, Note] | None = Field(default=None, max_length=128)
    masterPanelId: Id | None = None
    plan62: ShotSchedule | None = None
    shootDay: Note | None = None
    shootStart: int | None = Field(default=None, ge=0, le=1439)
    shootOrder: float | None = None
    shootMinutes: int | None = Field(default=None, ge=1, le=1440)
    map50: Note | None = None
    mapped51: bool | None = None
    angle42: LocationMarker | None = None
    zone50: LocationMarker | None = None
    follow71: bool = False
    passages: list[Passage] = Field(default_factory=list, max_length=128)
    derived71: Derived = Field(default_factory=Derived)
    excluded: list[Note] = Field(default_factory=list, max_length=128)
    heading: Note = ""
    location: Note = ""
    sceneId: Note = ""
    action: Note = ""
    dialogue: Note = ""
    cameraNotes: Note = ""
    camera: Note = ""
    tags: list[Note] = Field(default_factory=list, max_length=128)
    tagKeys: list[Note] = Field(default_factory=list, max_length=128)
    characters: list[Note] = Field(default_factory=list, max_length=128)
    extra: list[ShotField] = Field(default_factory=list, max_length=64)


class Layer(Model):
    id: Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,96}$")]
    name: Note
    group: Note = ""
    x: float = Field(ge=-65536, le=65536)
    y: float = Field(ge=-65536, le=65536)
    rotation: float = Field(ge=-36000, le=36000)
    scale: float = Field(ge=0.001, le=1000)
    opacity: float = Field(ge=0, le=1)
    hidden: bool = False
    image: Picture | None = None


class Artwork(Model):
    width: int = Field(ge=1, le=8192)
    layers: list[Layer] = Field(max_length=64)


class PanelImage(Model):
    artwork: Artwork | None = None
    file_id: Id
    version_id: Id
    sequence: int


PassSlot = Literal["panel_image", "panel_rough", "panel_color"]
PASS_FIELDS: dict[PassSlot, str] = {
    "panel_image": "image",
    "panel_rough": "rough",
    "panel_color": "colorStudy",
}


class ImageEdit(PanelImage):
    slot: PassSlot = "panel_image"
    operation: Literal["panel.image"] = "panel.image"
    id: Id


class ImageValue(Model):
    value: ImageEdit
    sequence: int


class CameraPoint(Model):
    x: float = Field(default=0, ge=-50, le=50)
    y: float = Field(default=0, ge=-50, le=50)
    zoom: float = Field(default=1, ge=1, le=4)


class Motion(Model):
    cameraA: CameraPoint = Field(default_factory=CameraPoint)
    cameraB: CameraPoint = Field(default_factory=CameraPoint)
    speed: float = Field(default=1, ge=0.5, le=3)


class PanelCall(Model):
    shootDay: Day
    shootStart: int = Field(ge=0, le=1439)
    shootMinutes: int = Field(ge=1, le=1440)

    @model_validator(mode="after")
    def same_day(self) -> Self:
        if not 1900 <= self.shootDay.year < 9999 or self.shootStart + self.shootMinutes > 1440:
            raise ValueError("Choose a valid date and a slot within one day.")
        return self


class PanelComment(Model):
    id: Id
    text: Note = ""
    frame: int | None = Field(default=None, ge=0, le=432000)
    image: Picture | None = None
    author_id: Id | None = None
    by: Note = ""
    date: int = Field(default=0, ge=0, le=9007199254740991)
    done: bool = False

    @model_validator(mode="after")
    def message(self) -> Self:
        if bool(self.image) == bool(self.text.strip()):
            raise ValueError("Choose a note or a sketch")
        return self


class Panel(Model):
    review59: list[PanelComment] = Field(default_factory=list, max_length=512)
    call45: PanelCall | None = None
    motion: Motion = Field(default_factory=Motion)
    id: Id
    image: PanelImage | None = None
    rough: PanelImage | None = None
    colorStudy: PanelImage | None = None
    caption: Note = ""
    camera: Note = ""
    frames: Frames = 24


class Shot(Model):
    direction: Direction = Field(default_factory=Direction)
    id: Id
    scene: Scene
    description: Note = ""
    panels: list[Panel] = Field(min_length=1, max_length=500)


class BoardSettings(Model):
    fps: Literal[12, 24, 25, 30] = 24
    width: Literal[640, 1280, 1920, 2048, 3840, 4096] = 1280
    timeMode: Literal["Frames", "Seconds", "Timecode"] = "Frames"


class SceneMaps(Model):
    bible39: Id | None = None
    scenePlans51: dict[Note, LocationPlan] = Field(default_factory=dict, max_length=512)
    defaultMaps51: dict[Note, MapChoice] = Field(default_factory=dict, max_length=512)


class Story(BoardSettings, SceneMaps):
    sounds: list[SoundTrack] = Field(default_factory=list, max_length=32)
    script: ScriptSource | None = None
    started: bool = False
    format: Literal["story/1"] = "story/1"
    shots: list[Shot] = Field(default_factory=list, max_length=1000)

    def copy_with_new_ids(self) -> "Story":
        result = self.model_copy(deep=True)
        for shot in result.shots:
            old = shot.id
            shot.id = uuid4()
            for t in result.sounds:
                if t.anchor == old:
                    t.id = uuid4()
                    t.anchor = shot.id
            for panel in shot.panels:
                cover = shot.direction.masterPanelId == panel.id
                panel.id = uuid4()
                for note in panel.review59:
                    note.id = uuid4()
                if cover:
                    shot.direction.masterPanelId = panel.id
                for image in (panel.image, panel.rough, panel.colorStudy):
                    if image:
                        image.sequence = 0
        return result


class AddShot(Model):
    operation: Literal["shot.append"]
    id: Id
    panel: Id
    scene: Scene
    description: Note = ""


class AddPanel(Model):
    operation: Literal["panel.append"]
    id: Id
    shot: Id
    frames: Frames = 24
    caption: Note = ""


class SetDescription(Model):
    operation: Literal["shot.description"]
    id: Id
    value: Note


class SetPanel(Model):
    operation: Literal["panel.caption", "panel.camera"]
    id: Id
    value: Note


class Retime(Model):
    operation: Literal["panel.retime"]
    id: Id
    previous: Frames
    frames: Frames


class Move(Model):
    operation: Literal["shot.move", "panel.move"]
    id: Id
    previous: Id | None
    after: Id | None
    before: Id | None


class SetDirection(Model):
    operation: Literal["shot.direction"]
    id: Id
    scene: Scene
    direction: Direction


class Remove(Model):
    operation: Literal["panel.remove", "shot.remove"]
    id: Id


class PanelFeedback(Model):
    operation: Literal["panel.feedback"]
    id: Id
    note: PanelComment


class ResolvePanel(Model):
    operation: Literal["panel.resolve"]
    id: Id
    review_id: Id
    done: bool
    previous: bool


class SetMaps(SceneMaps):
    operation: Literal["story.maps"]
    id: Id


class StoryMix(Model):
    operation: Literal["story.mix"]
    id: Id
    sounds: list[SoundTrack] = Field(max_length=32)


class SetCall(Model):
    operation: Literal["panel.call"]
    id: Id
    call45: PanelCall | None


class SetMotion(Model):
    operation: Literal["panel.motion"]
    id: Id
    motion: Motion


class SetScript(Model):
    operation: Literal["story.script"]
    id: Id
    script: ScriptSource | None


class SetBoard(BoardSettings):
    operation: Literal["story.settings"]
    id: Id


StoryEdit = (
    SetScript
    | SetMotion
    | SetCall
    | StoryMix
    | SetMaps
    | PanelFeedback
    | ResolvePanel
    | SetBoard
    | SetDirection
    | Remove
    | AddShot
    | AddPanel
    | SetDescription
    | SetPanel
    | Retime
    | Move
)


class StoryValue(Model):
    value: Annotated[StoryEdit, Field(discriminator="operation")]
    sequence: int


def move[T: (Shot, Panel)](items: list[T], edit: Move) -> Move:
    item = next((x for x in items if x.id == edit.id), None)
    if item is None:
        raise Problem(409, "missing_source")
    index = items.index(item)
    left = items[index - 1].id if index else None
    right = items[index + 1].id if index + 1 < len(items) else None
    require(left == edit.previous, 409, "order_changed")
    items.pop(index)
    ids = [x.id for x in items]
    require(edit.after is None or edit.after in ids, 409, "order_changed")
    at = ids.index(edit.after) + 1 if edit.after is not None else 0
    require((ids[at] if at < len(ids) else None) == edit.before, 409, "order_changed")
    items.insert(at, item)
    return Move(operation=edit.operation, id=edit.id, previous=edit.after, after=left, before=right)


def apply_story(
    state: Story, edit: StoryEdit, sequence: int
) -> tuple[str, StoryEdit | None, StoryValue]:
    shots = {s.id: s for s in state.shots}
    panels = {p.id: (s, p) for s in state.shots for p in s.panels}
    prior: StoryEdit | None = None
    if isinstance(edit, SetMaps):
        prior = edit.model_copy(update={k: getattr(state, k) for k in SceneMaps.model_fields})
        state.scenePlans51, state.defaultMaps51, state.bible39 = (
            edit.scenePlans51,
            edit.defaultMaps51,
            edit.bible39,
        )
    elif isinstance(edit, StoryMix):
        require(len({t.id for t in edit.sounds}) == len(edit.sounds), 422, "duplicate_track")
        require(
            all(t.anchor in shots and t.offset < t.sound.samples for t in edit.sounds),
            422,
            "invalid_sound_anchor",
        )
        prior = edit.model_copy(update={"sounds": state.sounds})
        state.sounds = edit.sounds
    elif isinstance(edit, SetScript):
        if edit.script:
            ids = {entry.id for entry in edit.script.rows}
            require(len(ids) == len(edit.script.rows), 422, "duplicate_identity")
        prior = edit.model_copy(update={"script": state.script})
        state.script = edit.script
    elif isinstance(edit, SetBoard):
        prior = SetBoard(
            operation="story.settings",
            id=edit.id,
            fps=state.fps,
            width=state.width,
            timeMode=state.timeMode,
        )
        if state.fps != edit.fps:
            for _, item in panels.values():
                frames = max(1, (2 * item.frames * edit.fps + state.fps) // (2 * state.fps))
                require(frames <= 86400, 422, "panel_limit")
                item.frames = frames
        state.fps, state.width, state.timeMode = edit.fps, edit.width, edit.timeMode
    elif isinstance(edit, AddShot | AddPanel):
        ids = set(shots) | set(panels)
        require(edit.id not in ids, 409, "duplicate_identity")
        if isinstance(edit, AddShot):
            require(edit.panel != edit.id and edit.panel not in ids, 409, "duplicate_identity")
            require(len(shots) < 1000, 422, "shot_limit")
            state.started = True
            state.shots.append(
                Shot(
                    id=edit.id,
                    scene=edit.scene,
                    description=edit.description,
                    panels=[Panel(id=edit.panel)],
                )
            )
        else:
            require(edit.shot in shots, 409, "missing_source")
            parent = shots[edit.shot]
            require(len(parent.panels) < 500, 422, "panel_limit")
            parent.panels.append(Panel(id=edit.id, frames=edit.frames, caption=edit.caption))
    elif isinstance(edit, SetDirection):
        require(all(p.end >= p.start for p in edit.direction.passages), 422, "invalid_passage")
        require(edit.id in shots, 409, "missing_source")
        shot = shots[edit.id]
        require(
            edit.direction.masterPanelId is None
            or any(p.id == edit.direction.masterPanelId for p in shot.panels),
            409,
            "missing_cover",
        )
        prior = edit.model_copy(update={"direction": shot.direction, "scene": shot.scene})
        shot.scene, shot.direction = edit.scene, edit.direction
    elif isinstance(edit, Remove):
        if edit.operation == "shot.remove":
            require(edit.id in shots, 409, "missing_source")
            state.shots.remove(shots[edit.id])
            state.sounds = [t for t in state.sounds if t.anchor != edit.id]
            state.started = True
        else:
            require(edit.id in panels, 409, "missing_source")
            parent, panel = panels[edit.id]
            require(len(parent.panels) > 1, 409, "last_panel")
            parent.panels.remove(panel)
            if parent.direction.masterPanelId == panel.id:
                parent.direction.masterPanelId = None
    elif isinstance(edit, SetDescription):
        require(edit.id in shots, 409, "missing_source")
        shot = shots[edit.id]
        prior = edit.model_copy(update={"value": shot.description})
        shot.description = edit.value
    elif isinstance(edit, Move) and edit.operation == "shot.move":
        prior = move(state.shots, edit)
    else:
        require(edit.id in panels, 409, "missing_source")
        parent, panel = panels[edit.id]
        if isinstance(edit, Retime):
            require(panel.frames == edit.previous, 409, "timing_changed")
            prior = edit.model_copy(update={"frames": panel.frames, "previous": edit.frames})
            panel.frames = edit.frames
        elif isinstance(edit, PanelFeedback):
            require(len(panel.review59) < 512, 422, "feedback_limit")
            require(
                not any(n.id == edit.note.id for _, p in panels.values() for n in p.review59),
                409,
                "duplicate_identity",
            )
            require(edit.note.author_id is not None and not edit.note.done, 422, "invalid_feedback")
            panel.review59.append(edit.note)
        elif isinstance(edit, ResolvePanel):
            note = next((n for n in panel.review59 if n.id == edit.review_id), None)
            require(note is not None and note.done == edit.previous, 409, "feedback_changed")
            assert note
            prior = edit.model_copy(update={"previous": edit.done, "done": note.done})
            note.done = edit.done
        elif isinstance(edit, SetCall):
            prior = edit.model_copy(update={"call45": panel.call45})
            panel.call45 = edit.call45
        elif isinstance(edit, SetMotion):
            prior = edit.model_copy(update={"motion": panel.motion})
            panel.motion = edit.motion
        elif isinstance(edit, SetPanel):
            attr = "caption" if edit.operation == "panel.caption" else "camera"
            prior = edit.model_copy(update={"value": getattr(panel, attr)})
            setattr(panel, attr, edit.value)
        else:
            prior = move(parent.panels, edit)
    require(
        sum(p.frames for s in state.shots for p in s.panels) <= state.fps * 3600 * 4,
        422,
        "story_limit",
    )
    return f"{edit.operation}/{edit.id}", prior, StoryValue(value=edit, sequence=sequence)


async def index_sources(
    ctx: Context,
    document: UUID,
    head: UUID,
    fps: int,
    occurrences: Sequence[tuple[UUID, str, UUID | None, int, str, int, int]],
) -> None:
    if not occurrences:
        return
    data = json.dumps(occurrences, default=str)
    await ctx.db.run(
        """
        INSERT INTO studio.sources(workspace_id,document_id,id,kind)
        SELECT org.scope(),:doc,CAST(x->>0 AS uuid),x->>1 FROM jsonb_array_elements(CAST(:records AS jsonb)) x
        ON CONFLICT (workspace_id,document_id,id) DO NOTHING""",
        doc=document,
        records=data,
    )
    await ctx.db.run(
        """
        INSERT INTO studio.source_versions(workspace_id,document_id,revision_id,source_id,kind,parent_id,
            position,label,first_frame,end_frame,fps)
        SELECT org.scope(),:doc,:head,CAST(x->>0 AS uuid),x->>1,CAST(x->>2 AS uuid),CAST(x->>3 AS int),
            x->>4,CAST(x->>5 AS int),CAST(x->>6 AS int),:fps
        FROM jsonb_array_elements(CAST(:records AS jsonb)) x""",
        doc=document,
        head=head,
        records=data,
        fps=fps,
    )


async def index_story(ctx: Context, document: UUID, head: UUID, state: Story) -> None:
    occurrences: list[tuple[UUID, str, UUID | None, int, str, int, int]] = []
    frame = 0
    for position, shot in enumerate(state.shots):
        start = frame
        for index, panel in enumerate(shot.panels):
            occurrences.append(
                (panel.id, "panel", shot.id, index, panel.caption, frame, frame + panel.frames)
            )
            frame += panel.frames
        occurrences.append((shot.id, "shot", None, position, shot.description, start, frame))
    if state.sounds:
        row = await ctx.db.one("SELECT space_id FROM studio.documents WHERE id=:d", d=document)
        await verify_pins(ctx.db, row["space_id"], state.sounds)
    await index_sources(ctx, document, head, state.fps, occurrences)
    images = [
        (p.id, image.file_id, image.version_id, slot)
        for s in state.shots
        for p in s.panels
        for slot, field in PASS_FIELDS.items()
        if (image := getattr(p, field))
    ]
    if images:
        pinned = await ctx.db.all(
            """INSERT INTO studio.media_bindings(workspace_id,space_id,document_id,revision_id,source_id,slot,file_id,version_id)
          SELECT org.scope(),d.space_id,d.id,:r,CAST(x->>0 AS uuid),x->>3,v.file_id,v.id
          FROM jsonb_array_elements(CAST(:images AS jsonb)) x JOIN media.file_versions v
            ON v.file_id=CAST(x->>1 AS uuid) AND v.id=CAST(x->>2 AS uuid) AND v.still IS NOT NULL
          JOIN studio.documents d ON d.space_id=v.space_id AND d.id=:d
          RETURNING source_id""",
            images=json.dumps(images, default=str),
            d=document,
            r=head,
        )
        require(len(pinned) == len(images), 409, "missing_binding")
