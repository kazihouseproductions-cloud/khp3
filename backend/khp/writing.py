"""Cutroom paragraphs, screenplay blocks and slides in the Studio revision journal."""

import re
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit
from uuid import uuid4

from pydantic import Field, StringConstraints, model_validator

from .core import Id, Model, require
from .mood import EmbeddedBoard, Picture
from .writer_catalog import (
    Artwork,
    ArtworkBinding,
    Breakdown,
    Catalog,
    DoodlePin,
    Locale,
    MarginPin,
    PictureSheet,
    PlanningSheet,
    ProductionItem,
    Reel,
    Selection,
)
from .writer_messages import ScriptMessage, Short, Text, WriterThread
from .writer_records import Alternative, Beat, ShootingRecord

ListStyle = Literal["bullet", "decimal", "alpha", "lowerAlpha", "roman", "upperRoman"]


class Run(Model):
    insert: Text
    attributes: dict[
        Literal["bold", "italic", "underline", "script", "size"],
        bool | int | Literal["sub", "super"],
    ] = Field(default_factory=dict)

    @model_validator(mode="after")
    def marks(self) -> Self:
        for k, v in self.attributes.items():
            if k == "size":
                if type(v) is not int or not 8 <= v <= 96:
                    raise ValueError("Invalid size")
            elif k == "script":
                if v not in ("sub", "super"):
                    raise ValueError("Invalid script")
            elif type(v) is not bool:
                raise ValueError("Invalid emphasis")
        return self


class Numbering(Model):
    kind: ListStyle
    depth: int = Field(ge=0, le=8)
    base: ListStyle | None = None


class Paragraph(Model):
    kind: Literal["paragraph"] = "paragraph"
    id: Id
    runs: list[Run] = Field(default_factory=list, max_length=1024)
    align: Literal["left", "center", "right"] | None = None
    list: Numbering | None = None


class ScriptRun(Model):
    insert: Text
    attributes: dict[
        Literal[
            "bold",
            "italic",
            "underline",
            "highlight",
            "revisionColor",
            "revisionAuthor",
            "revisionWriter",
            "fdxRevisionId",
        ],
        bool | Annotated[str, StringConstraints(max_length=160, pattern=r"^[^\x00-\x1f]+$")],
    ] = Field(default_factory=dict)

    @model_validator(mode="after")
    def marks(self) -> Self:
        for k, v in self.attributes.items():
            if (k in ("bold", "italic", "underline")) != isinstance(v, bool):
                raise ValueError("Invalid script formatting")
            if k == "highlight" and not re.fullmatch("#[a-fA-F0-9]{6}", str(v)):
                raise ValueError("Invalid highlight")
            if k == "revisionColor" and not re.fullmatch("#[a-fA-F0-9]{6}|[a-zA-Z ]{1,24}", str(v)):
                raise ValueError("Invalid revision color")
        return self


Color = Annotated[str, StringConstraints(pattern="^#[a-fA-F0-9]{6}$")]
MaterialKey = Annotated[
    str,
    StringConstraints(
        pattern="^(layout|breakdown|catalog/[a-zA-Z0-9.]{1,48}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$"
    ),
]


class DeletedText(Model):
    key: Id
    at: int = Field(ge=0, le=32768)
    id: Short
    name: Short
    color: Color
    body: Text
    time: int = Field(ge=0, le=9007199254740991)


class ScriptRange(Model):
    blockId: Id
    start: int = Field(ge=0, le=32768)
    end: int = Field(ge=0, le=32768)

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.end < self.start:
            raise ValueError("Invalid selection")
        return self


class ScriptNote(WriterThread):
    quote: Text | None = None
    ranges: list[ScriptRange] | None = Field(default=None, max_length=256)
    sceneDiscussion: bool | None = None
    detached: bool | None = None


class SummarySource(Model):
    kind: Literal["project", "script", "beat-notes", "beat-sheet", "document"]
    documentId: Short | None = None
    sectionId: Short | None = None


class SummaryLink(Model):
    source: SummarySource
    follow: bool


class BlockInfo(Model):
    translations: dict[Locale, Text] | None = Field(default=None, max_length=128)
    sceneNumber: Short | None = None
    sceneNumberStart: int | None = Field(default=None, ge=1, le=9007199254740991)
    sceneNumberRemoved: bool | None = None
    sceneNumberAutomatic: bool | None = None
    insertedSceneNumber: bool | None = None
    dualGroup: Short | None = None
    dualSide: Literal[0, 1] | None = None
    alignment: Short | None = None
    sceneTitles: Short | None = None
    sceneColors: Color | None = None
    sceneCardInfo: Text | None = None
    sceneMoods: Text | None = None
    synopses: Text | None = None
    sceneSummaryBindings: SummaryLink | None = None
    beatSheetHeadings: Text | None = None
    bookmarks: Short | None = None
    cuts: list[DeletedText] | None = Field(default=None, max_length=256)
    notes: list[ScriptNote] | None = Field(default=None, max_length=256)


class Layout(Model):
    originalLanguage: Locale | None = None
    board: EmbeddedBoard | None = None
    kind: Literal["layout"]
    title: Text | None = None
    author: Text | None = None
    credit: Text | None = None
    source: Text | None = None
    draftDate: Text | None = None
    contact: Text | None = None
    copyright: Text | None = None
    sceneNumbers: bool | None = None
    autoSceneNumbers: bool | None = None
    sceneNumberLocked: bool | None = None
    initialSceneNumber: int | None = Field(default=None, ge=1, le=9007199254740991)
    sceneNaming: Short | None = None
    summarySource: SummarySource | None = None


class WriterSetting(Model):
    kind: Literal["revision"]
    name: Short
    on: bool
    color: Color


class RichParagraph(Model):
    runs: list[Run] = Field(max_length=1024)
    align: Literal["left", "center", "right"] | None = None
    list: Numbering | None = None


class Reference(Model):
    kind: Literal["reference", "document-template"]
    title: Text
    rank: float
    body: list[RichParagraph] = Field(max_length=4096)


class PDFDocument(Model):
    kind: Literal["pdf"]
    title: Text
    rank: float
    file: Picture
    pdfHash: str = Field(pattern=r"^[0-9a-f]{64}$")
    pdfBytes: int = Field(ge=1, le=32 * 1024 * 1024)


class LinkedDocument(Model):
    kind: Literal["google", "link"]
    title: Text
    rank: float
    url: Annotated[str, StringConstraints(max_length=4096, pattern=r"^https?://[^\s\x00-\x1f\\]+$")]

    @model_validator(mode="after")
    def address(self) -> Self:
        address = urlsplit(self.url)
        if not address.hostname or address.username is not None or address.password is not None:
            raise ValueError("Invalid web link")
        # Check the port without resolving or fetching the address.
        if address.port == 0:
            raise ValueError("Invalid port")
        return self


class ReferenceSlide(Model):
    title: Text
    body: Text


class Presentation(Model):
    kind: Literal["slides"]
    title: Text
    rank: float
    slides: list[ReferenceSlide] = Field(min_length=1, max_length=512)


class Worksheet(Model):
    kind: Literal["sheet"]
    title: Text
    rank: float
    rows: int = Field(ge=1, le=100)
    headings: list[Short] = Field(min_length=1, max_length=24)
    order: list[int] = Field(max_length=24)
    cells: dict[str, Annotated[str, StringConstraints(max_length=2048, pattern=r"^[^\x00]*$")]] = (
        Field(max_length=2400)
    )

    @model_validator(mode="after")
    def coordinates(self) -> Self:
        if sorted(self.order) != list(range(len(self.headings))):
            raise ValueError("Invalid column order")
        for cell in self.cells:
            if not re.fullmatch(r"(?:0|[1-9][0-9]?)/(?:0|[1-9][0-9]?)", cell):
                raise ValueError("Invalid worksheet address")
            r, c = map(int, cell.split("/"))
            if r >= self.rows or c >= len(self.headings):
                raise ValueError("Missing row or column")
        return self


class PlannedScene(Model):
    id: Id
    title: Text
    synopsis: Text
    rank: float
    info: Text | None = None
    color: Color | None = None


class Treatment(Model):
    kind: Literal["treatment", "treatment-template"]
    title: Text
    rank: float
    overview: Text
    scenes: list[PlannedScene] = Field(max_length=1024)

    @model_validator(mode="after")
    def unique_scenes(self) -> Self:
        if len({s.id for s in self.scenes}) != len(self.scenes):
            raise ValueError("Duplicate treatment scene")
        return self


Material = Annotated[
    Layout
    | WriterSetting
    | Catalog
    | Breakdown
    | ProductionItem
    | Beat
    | Alternative
    | ShootingRecord
    | Artwork
    | Reel
    | Reference
    | Treatment
    | Worksheet
    | Presentation
    | PDFDocument
    | LinkedDocument,
    Field(discriminator="kind"),
]


def material_key(key: str, m: Material) -> bool:
    if isinstance(m, Layout):
        return key == "layout"
    if isinstance(m, Breakdown):
        return key == "breakdown"
    if isinstance(m, Catalog):
        return key == "catalog/" + m.name
    return key not in ("layout", "breakdown") and not key.startswith("catalog/")


class MaterialEdit(Model):
    operation: Literal["writer.material"] = "writer.material"
    key: MaterialKey
    material: Material | None


class Block(Model):
    info: BlockInfo | None = None
    kind: Literal["block"] = "block"
    id: Id
    type: Literal[
        "Scene Heading",
        "Action",
        "Character",
        "Dialogue",
        "Parenthetical",
        "Transition",
        "Shot",
        "General",
        "Cast List",
        "New Act",
        "End of Act",
        "Summary",
        "Centered",
    ]
    text: Text
    pageBreak: bool = False
    runs: list[ScriptRun] = Field(default_factory=list, max_length=1024)

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if self.runs and "".join(r.insert for r in self.runs) != self.text:
            raise ValueError("Formatting does not match the screenplay text")
        return self


class Slide(Model):
    kind: Literal["slide"] = "slide"
    id: Id
    title: Text = ""
    body: Text = ""


Entry = Annotated[Paragraph | Block | Slide, Field(discriminator="kind")]
FORMATS = {"word/1": "paragraph", "script/1": "block", "slides/1": "slide"}


class Writing(Model):
    materials: dict[MaterialKey, Material] = Field(default_factory=dict, max_length=512)
    format: Literal["script/1", "word/1", "slides/1"]
    entries: list[Entry] = Field(min_length=1, max_length=10000)

    @model_validator(mode="after")
    def consistent(self) -> Self:
        for key, m in self.materials.items():
            if not material_key(key, m):
                raise ValueError("Invalid material identity")
        if any(row.kind != FORMATS[self.format] for row in self.entries):
            raise ValueError("Wrong entry type")
        if len({row.id for row in self.entries}) != len(self.entries):
            raise ValueError("Duplicate entry")
        return self

    def copy_with_new_ids(self, *, imported: bool = False) -> "Writing":
        layout = self.materials.get("layout")
        if imported and isinstance(layout, Layout):
            require(not layout.board, 422, "import_board")
        if imported:
            require(
                not any(
                    isinstance(m, (Artwork, Reel, PDFDocument))
                    or (
                        isinstance(m, Catalog)
                        and m.name
                        in (
                            "plans42",
                            "artSections59",
                            "planningDrafts",
                            "isolatedCoverage38",
                            "picture59",
                        )
                    )
                    for m in self.materials.values()
                ),
                422,
                "import_media",
            )
        ids = {e.id: uuid4() for e in self.entries}
        entries = [e.model_copy(deep=True, update={"id": ids[e.id]}) for e in self.entries]
        for entry in entries:
            if not isinstance(entry, Block) or not entry.info:
                continue
            for note in entry.info.notes or []:
                if note.ranges:
                    note.ranges = [
                        part.model_copy(update={"blockId": ids[part.blockId]})
                        for part in note.ranges
                        if part.blockId in ids
                    ] or None
                if imported:
                    for msg in [note, *(note.replies or [])]:
                        require(not msg.images, 422, "import_media")
                        msg.authorId = None

        def rebase(value: Material) -> Material:
            result = value.model_copy(deep=True)
            if isinstance(result, Alternative):
                result.blockId = ids.get(result.blockId, result.blockId)
            if isinstance(result, (ShootingRecord, Beat)) and result.sceneId:
                result.sceneId = replacements.get(result.sceneId, result.sceneId)
            if isinstance(result, ShootingRecord):
                for part in result.marks:
                    part.id = replacements.get(part.id, part.id)
            if isinstance(result, Artwork):
                if result.dreamScene:
                    result.dreamScene = replacements.get(result.dreamScene, result.dreamScene)
                for old, new in replacements.items():
                    if old in result.owner:
                        result.owner = result.owner.replace(old, new)
            if isinstance(result, Reel):
                result.flow = None
            if isinstance(result, Breakdown):
                for tag in result.tags:
                    tag.sceneId = ids.get(tag.sceneId, tag.sceneId)
                    if tag.blockId:
                        tag.blockId = ids.get(tag.blockId, tag.blockId)
                    if tag.anchor:
                        tag.anchor.blockId = ids.get(tag.anchor.blockId, tag.anchor.blockId)
            if isinstance(result, Catalog):
                for mark in result.values.values():
                    if isinstance(mark, (DoodlePin, MarginPin)):
                        mark.scene = replacements.get(mark.scene, mark.scene)
                        if isinstance(mark, DoodlePin):
                            mark.anchor = replacements.get(mark.anchor, mark.anchor)
                        else:
                            mark.block = replacements.get(mark.block, mark.block)
                    if isinstance(mark, PictureSheet):
                        mark.scene = replacements.get(mark.scene, mark.scene)
                        for old, new in replacements.items():
                            mark.target = mark.target.replace(old, new)
                            mark.owner = mark.owner.replace(old, new)
                    if isinstance(mark, PlanningSheet):
                        for shot in mark.shots:
                            shot.direction.sceneId = replacements.get(
                                shot.direction.sceneId, shot.direction.sceneId
                            )
                            for span in shot.direction.passages:
                                span.id = ids.get(span.id, span.id)
                    if isinstance(mark, ArtworkBinding):
                        mark.scene = replacements.get(mark.scene, mark.scene)
                        for anchor in mark.anchors:
                            anchor.blockId = ids.get(anchor.blockId, anchor.blockId)
                    if isinstance(mark, Selection):
                        mark.blockId = ids.get(mark.blockId, mark.blockId)
                result.values = {
                    re.sub(
                        r"[a-f0-9-]{36}", lambda match: replacements.get(match[0], match[0]), key
                    ): v
                    for key, v in result.values.items()
                }
            return result

        replacements = {str(old): str(new) for old, new in ids.items()}
        return Writing(
            format=self.format,
            entries=entries,
            materials={
                k: rebase(v)
                for k, v in self.materials.items()
                if not isinstance(v, (WriterSetting, ProductionItem))
            },
        )


def new_writing(kind: str) -> Writing:
    if kind == "word":
        return Writing(format="word/1", entries=[Paragraph(id=uuid4())])
    if kind == "slides":
        return Writing(format="slides/1", entries=[Slide(id=uuid4())])
    assert kind in ("script", "write")
    return Writing(
        format="script/1", entries=[Block(id=uuid4(), type="Scene Heading", text="INT. ")]
    )


class WritingEdit(Model):
    operation: Literal["writer.splice"] = "writer.splice"
    after: Id | None
    before: Id | None
    remove: list[Id] = Field(max_length=512)
    entries: list[Entry] = Field(max_length=512)


WritingChange = WritingEdit | MaterialEdit


class WritingValue(Model):
    value: Annotated[WritingChange, Field(discriminator="operation")]
    sequence: int


def messages(entries: list[Entry]) -> dict[str, tuple[str, ScriptMessage]]:
    items: dict[str, tuple[str, ScriptMessage]] = {}
    for row in entries:
        if isinstance(row, Block) and row.info:
            for note in row.info.notes or []:
                for msg in [note, *(note.replies or [])]:
                    key = str(msg.id)
                    require(key not in items, 422, "duplicate_message")
                    items[key] = (str(note.id), msg)
    return items


def check_messages(
    before: list[Entry], after: list[Entry], actor: str | None, author: str | None
) -> None:
    check_identities(messages(before), messages(after), actor, author)


def check_identities(
    old: dict[str, tuple[str, ScriptMessage]],
    current: dict[str, tuple[str, ScriptMessage]],
    actor: str | None,
    author: str | None,
) -> None:
    for key, (thread, msg) in current.items():
        if key not in old:
            require(actor is not None and str(msg.authorId) == actor and msg.author == author)
            continue
        previous, parent = old[key]
        require(
            previous == thread
            and parent.authorId == msg.authorId
            and parent.author == msg.author
            and parent.createdAt == msg.createdAt,
            409,
            "message_changed",
        )
        if any(
            getattr(parent, name) != getattr(msg, name)
            for name in ("body", "images", "refs", "tags", "recipients")
        ):
            require(actor is not None and str(parent.authorId) == actor)
    for key, (_, removed) in old.items():
        if key not in current and removed.authorId:
            require(str(removed.authorId) == actor)


def apply_writing(
    state: Writing,
    edit: WritingChange,
    sequence: int,
    actor: str | None = None,
    author: str | None = None,
) -> tuple[str, WritingValue, WritingValue]:
    if isinstance(edit, MaterialEdit):
        key, m = edit.key, edit.material
        previous = state.materials.get(key)
        if isinstance(m, WriterSetting) or isinstance(previous, WriterSetting):
            require(key == actor)
        require(previous is None or m is None or previous.kind == m.kind, 409, "material_changed")
        prior = MaterialEdit(key=key, material=previous)
        if m is None:
            require(previous is not None, 409, "missing_source")
            del state.materials[key]
        else:
            require(material_key(key, m), 422, "wrong_material")
            if isinstance(m, (Beat, Alternative, ShootingRecord)):
                require(state.format == "script/1", 422, "wrong_material")
            if isinstance(m, ShootingRecord):
                require(
                    m.author
                    == (previous.author if isinstance(previous, ShootingRecord) else author),
                    403,
                    "writer",
                )
                require(
                    not any(
                        i != key and isinstance(r, ShootingRecord) and r.identity() == m.identity()
                        for i, r in state.materials.items()
                    ),
                    409,
                    "take_number",
                )
            if isinstance(m, ProductionItem):
                require(
                    state.format == "script/1" and not any(str(e.id) == key for e in state.entries),
                    422,
                    "wrong_material",
                )
            require(previous is not None or len(state.materials) < 512, 422, "writer_limit")
            state.materials[key] = m
        return (
            "material/" + key,
            WritingValue(value=prior, sequence=sequence - 1),
            WritingValue(value=edit, sequence=sequence),
        )
    rows = state.entries
    ids = [e.id for e in rows]
    require(bool(edit.remove or edit.entries), 422, "empty_edit")
    require(edit.after is None or edit.after in ids, 409, "missing_source")
    start = ids.index(edit.after) + 1 if edit.after else 0
    end = start + len(edit.remove)
    require(
        ids[start:end] == edit.remove and (ids[end] if end < len(ids) else None) == edit.before,
        409,
        "order_changed",
    )
    updated = rows[:start] + edit.entries + rows[end:]
    require(0 < len(updated) <= 10000, 422, "writer_limit")
    require(all(row.kind == FORMATS[state.format] for row in edit.entries), 422, "wrong_editor")
    require(len({row.id for row in updated}) == len(updated), 409, "duplicate_identity")
    if state.format == "script/1":
        check_messages(rows, updated, actor, author)
    old = WritingEdit(
        after=edit.after,
        before=edit.before,
        remove=[e.id for e in edit.entries],
        entries=rows[start:end],
    )
    state.entries = updated
    target = "writer/" + str((edit.entries or old.entries)[0].id)
    return (
        target,
        WritingValue(value=old, sequence=sequence - 1),
        WritingValue(value=edit, sequence=sequence),
    )
