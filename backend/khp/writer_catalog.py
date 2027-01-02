"""Typed Cutroom tables kept separately so a cell edit never resends an entire script."""

from typing import Annotated, Literal, Self

from pydantic import Field, StringConstraints, model_validator

from .core import Id, Model
from .location_plans import LocationPlan, MapChoice, Percent
from .mood import PhotoDetails, Picture
from .sound_tracks import SoundTrack
from .story import BoardSettings, Shot
from .writer_messages import Short, Text
from .writer_records import ElementStyle, Synopsis, TagPreset

CatalogKey = Annotated[str, StringConstraints(max_length=2048, pattern=r"^[^\x00]+$")]
Locale = Annotated[
    str, StringConstraints(pattern=r"^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{1,8})*$", max_length=45)
]


class SheetColumn(Model):
    id: Short
    label: Short
    type: Literal["text", "choice", "date"]
    choices: list[Short] = Field(max_length=256)
    created: float


class StageRecord(Model):
    name: Short
    rank: float


class Selection(Model):
    blockId: Id
    start: int = Field(ge=0, le=32768)
    end: int = Field(ge=1, le=32768)
    quote: Text
    language: Locale | None = None

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.end <= self.start:
            raise ValueError("Invalid selection")
        return self


class PropMention(Selection):
    asset: CatalogKey


class BreakdownTag(Model):
    id: Id
    sceneId: Id
    category: Short
    name: Text
    blockId: Id | None = None
    anchor: Selection | None = None


class Breakdown(Model):
    kind: Literal["breakdown"]
    tags: list[BreakdownTag] = Field(max_length=1024)


class Artwork(Model):
    kind: Literal["artwork"]
    owner: CatalogKey
    dreamDepartment: Short | None = None
    dreamScene: Short | None = None
    image: Picture
    photo: PhotoDetails
    assignedTo: Short | None = None
    dueDate: Short | None = None
    description: Text | None = None
    revisedAt: int | None = Field(default=None, ge=0, le=9007199254740991)


class WriterMedia(Picture):
    id: Id
    name: Short
    media: Literal["image", "video"]
    at: int = Field(ge=0, le=9007199254740991)


class Reel(Model):
    kind: Literal["reel"]
    key: CatalogKey
    files: list[WriterMedia] = Field(min_length=1, max_length=100)
    flow: Id | None = None
    width: Literal[720, 1280, 1920] = 1280
    fit: Literal["Fit", "Fill"] = "Fit"
    seconds: int = Field(ge=1, le=5, default=3)

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len({f.id for f in self.files}) != len(self.files):
            raise ValueError("Duplicate reel item")
        return self


class ArtworkBinding(Model):
    imageId: CatalogKey
    owner: CatalogKey
    scene: Short
    anchors: list[Selection] = Field(max_length=256)


class ArtSection(Model):
    name: Short
    files: list[WriterMedia] = Field(max_length=128)


class Gallery(Model):
    groups: list[ArtSection] = Field(max_length=128)

    def media(self) -> list[tuple[Picture, str]]:
        return [(file, file.media) for group in self.groups for file in group.files]


class ProductionItem(Model):
    kind: Literal["item"]
    key: CatalogKey
    label: Text
    department: Short


class DoodlePin(Model):
    scene: Short
    anchor: Short
    x: float
    y: float
    w: float = Field(gt=0)
    h: float = Field(gt=0)


class MarginPin(Model):
    scene: Short
    block: Short


class BoardPoint(Model):
    x: float
    y: float


Estimate = Annotated[str, StringConstraints(max_length=32, pattern=r"^(?:|[0-9]+(?:\.[0-9]+)?)$")]


class PictureLabel(Model):
    x: Percent
    y: Percent
    text: Short


class PictureOptions(Model):
    dept: Short | None = None
    route: Short | None = None
    who: Short | None = None
    due: Short | None = None
    hours: Estimate | None = None
    cost: Estimate | None = None


class PictureParent(PictureOptions):
    name: Short


class PictureBox(PictureParent):
    id: Id
    x: Percent
    y: Percent
    w: float = Field(gt=0, le=100)
    h: float = Field(gt=0, le=100)
    key: CatalogKey | None = None
    crop62: Id | None = None
    taskOnly60: bool | None = None
    project62: Short | None = None

    @model_validator(mode="after")
    def region(self) -> Self:
        if self.x + self.w > 100.000001 or self.y + self.h > 100.000001:
            raise ValueError("Region outside picture")
        return self


class PictureSheet(Model):
    image: Picture | None = None
    texts: list[PictureLabel] = Field(max_length=512)
    lines: list[list[Annotated[list[Percent], Field(min_length=2, max_length=2)]]] = Field(
        max_length=512
    )
    rows: list[PictureBox] = Field(max_length=512)
    common: PictureOptions
    parentTask: PictureParent
    individual: bool
    title62: Short
    project62: Short
    owner: Text
    target: Text
    dest: Short
    scene: Short
    loc: Text
    job: Literal["Item tasks", "Grouped tasks", "Tasks only", "Items only"]
    updated: int = Field(ge=0, le=9007199254740991)

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len({r.id for r in self.rows}) != len(self.rows):
            raise ValueError("Duplicate picture region")
        return self

    def media(self) -> list[tuple[Picture, str]]:
        return [(self.image, "image")] if self.image else []


class BoardPosition(BoardPoint):
    w: float = Field(gt=0)


class PlanningSheet(BoardSettings):
    sounds: list[SoundTrack] = Field(default_factory=list, max_length=32)
    planId: Short = "main"
    calendar42: Short = ""
    shots: list[Shot] = Field(max_length=1000)
    scenePlans51: dict[CatalogKey, LocationPlan] | None = Field(default=None, max_length=512)
    defaultMaps51: dict[CatalogKey, MapChoice] | None = Field(default=None, max_length=512)

    @model_validator(mode="after")
    def unique(self) -> Self:
        ids = [s.id for s in self.shots] + [p.id for s in self.shots for p in s.panels]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate shot or panel")
        if any(p.review59 for s in self.shots for p in s.panels):
            raise ValueError("Panel discussions belong to the storyboard")
        anchors = {s.id for s in self.shots}
        if len({t.id for t in self.sounds}) != len(self.sounds) or any(
            t.anchor not in anchors or t.offset >= t.sound.samples for t in self.sounds
        ):
            raise ValueError("Check the planning audio tracks")
        if any(
            s.direction.masterPanelId and s.direction.masterPanelId not in {p.id for p in s.panels}
            for s in self.shots
        ):
            raise ValueError("Choose a cover within the shot")
        return self

    def media(self) -> list[tuple[Picture, str]]:
        result = [ref for plan in (self.scenePlans51 or {}).values() for ref in plan.media()]
        for shot in self.shots:
            for panel in shot.panels:
                for pin in (panel.image, panel.rough, panel.colorStudy):
                    if pin is None:
                        continue
                    result.append(
                        (Picture(file_id=pin.file_id, version_id=pin.version_id), "image")
                    )
                    if pin.artwork:
                        result.extend(
                            (layer.image, "image") for layer in pin.artwork.layers if layer.image
                        )
        return result


class ClipRegion(Model):
    x: Percent
    y: Percent
    width: Percent
    height: Percent

    @model_validator(mode="after")
    def bounds(self) -> Self:
        if (
            not self.width
            or not self.height
            or self.x + self.width > 1.000001
            or self.y + self.height > 1.000001
        ):
            raise ValueError("Invalid document clip rectangle")
        return self


class DocumentClip(Model):
    id: Id
    sourceId: Id
    kind: Literal["pdf", "link", "document"]
    title: Text
    quote: Text
    section: Id | None = None
    field: Literal["body", "overview", "synopsis", "title"] | None = None
    start: int | None = Field(default=None, ge=0, le=2000000)
    end: int | None = Field(default=None, ge=1, le=2000000)
    page: int | None = Field(default=None, ge=1, le=100000)
    endPage: int | None = Field(default=None, ge=1, le=100000)
    picture: bool | None = None
    region: ClipRegion | None = None
    owners: list[CatalogKey] = Field(max_length=256)

    @model_validator(mode="after")
    def bounds(self) -> Self:
        if len(self.owners) != len(set(self.owners)):
            raise ValueError("Repeated item")
        if (self.start is not None or self.end is not None) and (
            self.start is None or self.end is None or self.end <= self.start or not self.field
        ):
            raise ValueError("Invalid excerpt")
        if (self.field or self.section) and self.kind != "document":
            raise ValueError("Invalid document field")
        if self.page and self.kind != "pdf" or self.picture and not self.region:
            raise ValueError("Invalid PDF selection")
        if (self.endPage or self.region) and not self.page:
            raise ValueError("Missing page")
        if self.page and self.endPage and self.endPage <= self.page:
            raise ValueError("Invalid page range")
        return self


class Catalog(Model):
    kind: Literal["catalog"]
    name: Literal[
        "documentReferenceClips",
        "sheetItems",
        "sheetCells",
        "artSections59",
        "artworkBindings",
        "levels59",
        "takeTagPresets",
        "elementStyles",
        "sceneSummaryOrigins",
        "itemSymbols",
        "planningScripts",
        "planningDrafts",
        "isolatedCoverage38",
        "planningCurrent",
        "defaultMaps51",
        "crop62",
        "picture59",
        "conceptPhotoPositions",
        "departmentBoardPositions",
        "plans42",
        "artBoardPositions",
        "artMarginAnchors",
        "pageDoodles",
        "coverFit60",
        "sheetStages",
        "castPerformers",
        "itemDepartments",
        "propNames",
        "propTerms",
        "propSceneVariants",
        "productionChoiceColors",
        "productionChoiceLabels",
        "productionUsedChoices",
        "stageCodes",
        "inspectorItemFields",
        "departmentColors",
        "departmentNames",
        "departmentSymbols",
        "breakdownCategories",
        "removedDepartments",
        "languageColors",
        "languageFonts",
        "returnElements",
        "list.Character",
        "list.Location",
        "referenceCoverOrder",
        "referencePins",
        "referencePrimary",
        "sceneMasterFrames",
        "artworkDepartments",
        "artCaptions",
        "coverageScripts",
        "shotSetups",
        "boardListCategoryNames",
        "listChannel",
        "storyFrameColors",
        "storySectionLabels",
        "storyStructure",
        "removedMarginCards",
        "departmentStageEnabled",
        "itemCompletion",
        "excludedHeadingLocations",
        "propSceneExcluded",
        "inspectorItemRelations",
        "removed.Character",
        "removed.Location",
        "languageBold",
        "learnedSpelling",
        "listTaskEnabled",
        "departmentBoardVisibility",
        "departmentCanvasSources",
        "boardOverviewSources",
        "takeTags",
        "departmentOrder",
        "storyBeatPlacement",
        "storyBeatRanks",
        "conceptPhotoWidths",
        "departmentBoardWidths",
        "departmentStageOptions",
        "customStoryStructures",
        "discussionRouting",
        "propSceneLinks",
        "sceneCast",
        "propLocationLinks",
        "productionSceneLinks",
        "languageVersions",
        "sheetColumns",
        "referenceStages",
        "propMentions",
        "ignoredSpellingOccurrences",
    ]
    values: dict[
        CatalogKey,
        Text
        | bool
        | float
        | list[Short]
        | SheetColumn
        | StageRecord
        | PropMention
        | Selection
        | LocationPlan
        | BoardPosition
        | BoardPoint
        | PictureSheet
        | MarginPin
        | DoodlePin
        | ElementStyle
        | TagPreset
        | Synopsis
        | Gallery
        | ArtworkBinding
        | MapChoice
        | DocumentClip
        | PlanningSheet,
    ] = Field(max_length=4096)

    @model_validator(mode="after")
    def check_values(self) -> Self:
        expected: type = str
        if self.name in (
            "departmentStageEnabled",
            "itemCompletion",
            "excludedHeadingLocations",
            "propSceneExcluded",
            "inspectorItemRelations",
            "removed.Character",
            "removed.Location",
            "languageBold",
            "learnedSpelling",
            "listTaskEnabled",
            "departmentBoardVisibility",
            "departmentCanvasSources",
            "boardOverviewSources",
            "takeTags",
        ):
            expected = bool
        elif self.name in (
            "departmentOrder",
            "storyBeatPlacement",
            "storyBeatRanks",
            "conceptPhotoWidths",
            "departmentBoardWidths",
        ):
            expected = float
        elif self.name in ("departmentStageOptions", "customStoryStructures", "discussionRouting"):
            expected = list
        elif self.name == "documentReferenceClips":
            expected = DocumentClip
        elif self.name == "plans42":
            expected = LocationPlan
        elif self.name == "picture59":
            expected = PictureSheet
        elif self.name in ("conceptPhotoPositions", "departmentBoardPositions"):
            expected = BoardPoint
        elif self.name == "artBoardPositions":
            expected = BoardPosition
        elif self.name == "artMarginAnchors":
            expected = MarginPin
        elif self.name in ("planningDrafts", "isolatedCoverage38"):
            expected = PlanningSheet
        elif self.name == "defaultMaps51":
            expected = MapChoice
        elif self.name == "artSections59":
            expected = Gallery
        elif self.name == "artworkBindings":
            expected = ArtworkBinding
        elif self.name == "takeTagPresets":
            expected = TagPreset
        elif self.name == "elementStyles":
            expected = ElementStyle
        elif self.name == "sceneSummaryOrigins":
            expected = Synopsis
        elif self.name == "pageDoodles":
            expected = DoodlePin
        elif self.name == "sheetColumns":
            expected = SheetColumn
        elif self.name == "referenceStages":
            expected = StageRecord
        elif self.name == "propMentions":
            expected = PropMention
        elif self.name == "ignoredSpellingOccurrences":
            expected = Selection
        choices = {
            "languageVersions": ("all", "directions", "dialogue", "dialogueCues"),
            "sceneCast": ("present", "hidden"),
            "propLocationLinks": ("add", "remove"),
            "productionSceneLinks": ("add", "remove"),
        }
        if self.name == "plans42":
            known: set[str] = set()
            for item in self.values:
                chain: set[str] = set()
                while item in self.values and item not in known:
                    if item in chain:
                        raise ValueError("Nested locations form a cycle")
                    chain.add(item)
                    plan = self.values[item]
                    if not isinstance(plan, LocationPlan) or not plan.parent:
                        break
                    item = plan.parent
                known.update(chain)
        for key, value in self.values.items():
            if self.name == "propSceneLinks" and (isinstance(value, bool) or value == "exact"):
                continue
            if type(value) is not expected or self.name == "propSceneLinks":
                raise ValueError("Invalid production field")
            if self.name in choices and value not in choices[self.name]:
                raise ValueError("Invalid production option")
            if isinstance(value, list) and len(value) > 256:
                raise ValueError("Too many options")
            if isinstance(value, DocumentClip) and str(value.id) != key:
                raise ValueError("Clip identity does not match")
            if isinstance(value, SheetColumn) and value.id != key:
                raise ValueError("Column identity does not match")
        return self
