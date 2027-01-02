"""Board inputs are direct, ordered and versioned separately from layout."""

from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from .core import DB, Id, Model, require
from .writer_messages import DiscussionLinks, ScriptMessage, Short, Text, WriterThread


class Picture(Model):
    file_id: Id
    version_id: Id


class Rectangle(Model):
    x: int = Field(ge=0, le=16000)
    y: int = Field(ge=0, le=16000)
    width: int = Field(ge=112, le=1200)
    height: int = Field(ge=82, le=1400)


class InputVersion(Model):
    id: Id
    revision: int = Field(ge=1)


CardKind = Literal["folder", "list", "frame", "slot", "asset", "shortcut"]


class Node(Model):
    id: Id
    kind: Literal["text", "image", "generator"] | CardKind
    rectangle: Rectangle
    revision: int
    text: str | None = None
    image: Picture | None = None
    sources: list[Id] = Field(default_factory=list)
    output: Picture | None = None
    rendered: list[InputVersion] | None = None


class Arrangement(Model):
    direction: Literal["row", "column", "grid"]
    columns: int = Field(ge=1, le=12)
    rows: int | None = Field(default=None, ge=1, le=12)


class TaskCard(Model):
    kind: Literal["Task"]
    id: Id


class TaskListCard(Model):
    kind: Literal["Task list"]
    id: str = Field(max_length=160, pattern=r"^[^\x00-\x1f]*$")
    view: Literal["Immediate", "Completed", "All tasks"]
    simple: bool


class CardTypography(Model):
    fontFamily: Literal["system-ui", "Georgia", "monospace", "cursive"] | None = None
    fontSize: Literal[12, 14, 16, 20, 24, 32, 42] | None = None
    fontWeight: Literal[400, 700] | None = None
    fontStyle: Literal["normal", "italic"] | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class CaptionStyle(Model):
    align: Literal["left", "center", "right"]
    size: Literal[12, 14, 16, 18, 22, 26]
    bold: bool
    italic: bool


class PhotoFrame(Model):
    originalWidth: int = Field(ge=1, le=65535)
    originalHeight: int = Field(ge=1, le=65535)
    turn: Literal[0, 1, 2, 3]
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(gt=0, le=1)
    height: float = Field(gt=0, le=1)

    @model_validator(mode="after")
    def bounds(self) -> "PhotoFrame":
        if self.x + self.width > 1.000001 or self.y + self.height > 1.000001:
            raise ValueError("Crop exceeds photo bounds")
        return self


class PhotoDetails(Model):
    name: str = Field(min_length=1, max_length=255)
    stage: str = Field(min_length=1, max_length=120)
    title: str | None = Field(default=None, max_length=512)
    caption: str = Field(max_length=4000)
    added: int = Field(ge=0, le=9007199254740991)
    style: CaptionStyle | None = None
    crop: PhotoFrame | None = None

    @model_validator(mode="after")
    def labels(self) -> "PhotoDetails":
        if any("\x00" in s for s in (self.name, self.stage, self.title or "", self.caption)):
            raise ValueError("Invalid picture text")
        return self


class BoardTab(Model):
    name: Short
    hidden: bool = False
    removed: bool = False


class CrewMember(Model):
    name: Short
    department: Short
    position: Short
    profile: Short | None = None
    picture: Picture | None = None


class PersonCard(Model):
    kind: Literal["Person", "Crew"]
    id: Short
    name: Short


class FolderHome(Model):
    folder: str = Field(max_length=1536, pattern=r"^[^\x00]*$")
    x: float = Field(ge=0, le=16000)
    y: float = Field(ge=0, le=16000)


class ReleasedCard(Model):
    id: Id
    home: FolderHome | None = None


class FrozenEntry(Model):
    title: Text
    description: Text | None = None
    image: Picture | None = None


class FrozenCard(FrozenEntry):
    entries: list[FrozenEntry] | None = Field(default=None, max_length=200)


class CardLayout(Model):
    documentClip: Id | None = Field(default=None, exclude_if=lambda v: v is None)
    frozen: FrozenCard | None = Field(default=None, exclude_if=lambda v: v is None)
    released: list[ReleasedCard] | None = Field(
        default=None, max_length=200, exclude_if=lambda v: v is None
    )
    person: PersonCard | None = None
    surface: str | None = Field(
        default=None,
        max_length=1536,
        pattern=r"^(desk/[a-zA-Z0-9_-]{1,80}|board-[a-z-]+:[^\x00]+)$",
    )
    discussion: list[WriterThread] | None = Field(default=None, max_length=256)
    photo: PhotoDetails | None = None
    typography: CardTypography | None = None
    fill: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    work: TaskCard | TaskListCard | None = None
    folder: Id | None = None
    frame: Id | None = None
    shortcutOf: Id | None = None
    presentation: Literal["sticker"] | None = None
    listContents: Literal["both", "images"] | None = None
    listSource: Literal["production"] | None = None
    listStageFilter: str | None = Field(default=None, max_length=160)
    entryDepartment: str | None = Field(default=None, max_length=160)
    listOutput: Literal["stickers", "cards"] | None = None
    listArrangement: Arrangement | None = None
    native: str | None = Field(default=None, pattern=r"^board-[a-z-]+:", max_length=1536)
    description: str | None = Field(default=None, max_length=2000)
    symbol: str | None = Field(default=None, max_length=64)
    color: str | None = Field(default=None, max_length=64, pattern=r"^[#a-zA-Z0-9(),. %_-]*$")
    slotLabelled: bool | None = None
    listRepeat: bool | None = None
    omitted: list[str] | None = Field(default=None, max_length=200)
    listOrigin: str | None = Field(default=None, max_length=1024)
    key: str | None = Field(default=None, max_length=512)
    sourceScene: str | None = Field(default=None, max_length=256)
    scopeScene: str | None = Field(default=None, max_length=256)
    department: str | None = Field(default=None, max_length=160)
    fallback: str | None = Field(default=None, max_length=512)
    seed: str | None = Field(default=None, max_length=512)

    @model_validator(mode="after")
    def printable(self) -> "CardLayout":
        if any(isinstance(v, str) and "\x00" in v for v in vars(self).values()):
            raise ValueError("Invalid card label")
        if any(not v or "\x00" in v or len(v) > 1024 for v in self.omitted or []):
            raise ValueError("Invalid omitted list item")
        return self


class Connector(Model):
    source: Id
    target: Id


class ItemThread(WriterThread):
    assetKey: str | None = Field(default=None, max_length=2048, pattern=r"^[^\x00]+$")
    groupId: Short | None = None


class ArtTopic(WriterThread):
    scene: Short
    image: Short | None = None
    whole: bool | None = None
    x: float
    y: float
    style: CaptionStyle | None = None


class ArtChange(ScriptMessage):
    imageId: Short


class ArtUpload(Model):
    imageId: Short
    name: Short
    authorId: Id
    author: Short
    added: int = Field(ge=0, le=9007199254740991)
    assetKey: str | None = Field(default=None, max_length=2048, pattern=r"^[^\x00]*$")
    sceneId: Short | None = None
    sourceImageId: Short | None = None
    messageId: Short | None = None


class ArtDiscussion(Model):
    threads: list[ArtTopic] | None = Field(default=None, max_length=512)
    changes: list[ArtChange] | None = Field(default=None, max_length=512)
    uploads: dict[Short, ArtUpload] | None = Field(default=None, max_length=512)
    reactions: dict[Short, dict[Id, Literal["heart", "up", "down"]]] | None = Field(
        default=None, max_length=512
    )

    @model_validator(mode="after")
    def identities(self) -> "ArtDiscussion":
        if any(k != v.imageId for k, v in (self.uploads or {}).items()):
            raise ValueError("Invalid image identity")
        return self


def check_artwork(
    before: ArtDiscussion | None, after: ArtDiscussion | None, actor: UUID, name: str
) -> None:
    previous = before or ArtDiscussion()
    current = after or ArtDiscussion()
    old = previous.reactions or {}
    new = current.reactions or {}
    for image in old.keys() | new.keys():
        a, b = old.get(image, {}), new.get(image, {})
        require(all(user == actor or a.get(user) == b.get(user) for user in a.keys() | b.keys()))
    existing = previous.uploads or {}
    for image, upload in (current.uploads or {}).items():
        if image in existing:
            require(upload == existing[image], 409, "upload_changed")
        else:
            require(upload.authorId == actor and upload.author == name)
    require(all(k in (current.uploads or {}) or u.authorId == actor for k, u in existing.items()))


class BoardLayout(Model):
    references: DiscussionLinks | None = Field(default=None, exclude_if=lambda v: v is None)
    artwork: ArtDiscussion | None = None
    discussions: list[ItemThread] | None = Field(default=None, max_length=256)
    tabs: dict[Short, BoardTab] | None = Field(default=None, max_length=100)
    crew: dict[Id, CrewMember] | None = Field(default=None, max_length=200)
    cards: dict[Id, CardLayout] = Field(max_length=200)
    links: list[Connector] = Field(max_length=512)

    def messages(self) -> dict[str, tuple[str, ScriptMessage]]:
        result: dict[str, tuple[str, ScriptMessage]] = {}
        if self.artwork:
            for change in self.artwork.changes or []:
                require(str(change.id) not in result, 422, "duplicate_message")
                result[str(change.id)] = ("change/" + change.imageId, change)
            for art_thread in self.artwork.threads or []:
                scope = "art/" + (art_thread.image or art_thread.scene) + "/" + str(art_thread.id)
                for message in (art_thread, *(art_thread.replies or [])):
                    require(str(message.id) not in result, 422, "duplicate_message")
                    result[str(message.id)] = (scope, message)
        for topic in self.discussions or []:
            scope = (topic.assetKey or "project") + "/" + (topic.groupId or "")
            for message in (topic, *(topic.replies or [])):
                require(str(message.id) not in result, 422, "duplicate_message")
                result[str(message.id)] = (scope + "/" + str(topic.id), message)
        for card, detail in self.cards.items():
            for thread in detail.discussion or []:
                for msg in [thread, *(thread.replies or [])]:
                    require(str(msg.id) not in result, 422, "duplicate_message")
                    result[str(msg.id)] = (str(card) + "/" + str(thread.id), msg)
        return result

    def mentions(self, key: UUID) -> bool:
        return (
            key in self.cards
            or any(key in (edge.source, edge.target) for edge in self.links)
            or any(key in (row.folder, row.frame, row.shortcutOf) for row in self.cards.values())
        )

    def check(self, nodes: list[Node]) -> None:
        for tab in self.tabs or {}:
            if tab not in ("main", "Scenes", "Departments", "planning", "Beat Board", "storyboard"):
                try:
                    require(str(UUID(tab)) == tab, 422, "invalid_board_tab")
                except ValueError:
                    require(False, 422, "invalid_board_tab")
        kinds = {n.id: n.kind for n in nodes}
        native = [c.native for c in self.cards.values() if c.native]
        require(len(native) == len(set(native)), 422, "duplicate_identity")
        for key, card in self.cards.items():
            require(key in kinds, 409, "node_changed")
            if card.documentClip or card.frozen:
                require(
                    kinds[key] == "asset" and not (card.documentClip and card.frozen),
                    422,
                    "invalid_card",
                )
            if card.released:
                require(kinds[key] in ("folder", "shortcut"), 422, "invalid_release")
                members = {s.id for s in card.released}
                require(
                    len(members) == len(card.released)
                    and key not in members
                    and members <= kinds.keys(),
                    422,
                    "invalid_release",
                )
            if card.photo:
                require(kinds[key] == "image", 422, "invalid_picture")
            if card.surface:
                require(not card.folder, 422, "invalid_container")
                if card.surface.startswith("desk/"):
                    tab = card.surface[5:]
                    require(
                        tab in ("planning", "storyboard") or tab in (self.tabs or {}),
                        422,
                        "invalid_board_tab",
                    )
            if card.person:
                require(not card.work and kinds[key] == "text", 422, "invalid_person_card")
            if card.work:
                require(kinds[key] == "text", 422, "invalid_task_card")
            for target in (card.folder, card.shortcutOf):
                if target is not None:
                    require(
                        kinds.get(target) in ("folder", "list") and target != key,
                        422,
                        "invalid_container",
                    )
            if card.shortcutOf:
                require(kinds[key] == "shortcut", 422, "invalid_shortcut")
            if card.frame:
                container = self.cards.get(card.frame)
                require(
                    kinds.get(card.frame) == "frame"
                    and kinds[key] != "frame"
                    and card.folder == (container.folder if container else None)
                    and card.surface == (container.surface if container else None),
                    422,
                    "invalid_frame",
                )
        # A shortcut inside a descendant must not create a recursive board.
        edges: dict[UUID, list[UUID]] = {}
        for key, card in self.cards.items():
            if card.folder:
                edges.setdefault(card.folder, []).append(card.shortcutOf or key)
        visiting: set[UUID] = set()
        done: set[UUID] = set()

        def visit(key: UUID) -> None:
            if key in done:
                return
            require(key not in visiting, 422, "invalid_container")
            visiting.add(key)
            for next_key in edges.get(key, []):
                visit(next_key)
            visiting.remove(key)
            done.add(key)

        for parent in edges:
            visit(parent)
        pairs: set[frozenset[UUID]] = set()
        for edge in self.links:
            pair = frozenset((edge.source, edge.target))
            require(
                len(pair) == 2
                and pair not in pairs
                and all(key in kinds and kinds[key] != "generator" for key in pair),
                422,
                "invalid_links",
            )
            pairs.add(pair)


class EmbeddedBoard(Model):
    """A freeform board inside a writer document, without independent job state."""

    layout: BoardLayout
    nodes: list[Node] = Field(max_length=200)

    @model_validator(mode="after")
    def validate_nodes(self) -> "EmbeddedBoard":
        if len({node.id for node in self.nodes}) != len(self.nodes):
            raise ValueError("Duplicate card")
        for node in self.nodes:
            if (node.kind == "image") != bool(node.image):
                raise ValueError("Missing or unexpected image")
            if node.output or node.rendered or node.sources or node.revision != 1:
                raise ValueError("Invalid embedded card")
            if node.text is not None and ("\x00" in node.text or len(node.text) > 16384):
                raise ValueError("Invalid card text")
        self.layout.check(self.nodes)
        return self


def pictures(layout: BoardLayout | None, nodes: list[Node]) -> dict[tuple[UUID, UUID], Picture]:
    pins = [n.image for n in nodes if n.image]
    if layout:
        for card in layout.cards.values():
            if card.frozen:
                pins.extend(
                    item.image for item in (card.frozen, *(card.frozen.entries or [])) if item.image
                )
    if layout and layout.crew:
        pins.extend(p.picture for p in layout.crew.values() if p.picture)
    return {(p.file_id, p.version_id): p for p in pins}


async def check_board_tasks(db: DB, before: BoardLayout | None, after: BoardLayout) -> None:
    # Never re-resolve unchanged, formerly visible tasks just to move a card.
    def tasks(layout: BoardLayout | None) -> set[UUID]:
        return (
            {c.work.id for c in layout.cards.values() if isinstance(c.work, TaskCard)}
            if layout
            else set()
        )

    added = tasks(after) - tasks(before)
    if added:
        hits = await db.all(
            "SELECT id FROM work.tasks WHERE id=ANY(CAST(:ids AS uuid[]))", ids=list(added)
        )
        require(len(hits) == len(added), 404, "not_found")


class Mood(Model):
    format: Literal["mood/1"] = "mood/1"
    layout: BoardLayout | None = None
    nodes: list[Node] = Field(default_factory=list)
    removed: list[Id] = Field(default_factory=list)

    def node(self, key: UUID) -> Node:
        value = next((n for n in self.nodes if n.id == key), None)
        require(value, 409, "node_changed")
        assert value
        return value

    def inputs(self, target: Node) -> list[InputVersion]:
        return [
            InputVersion(id=uid, revision=self.node(uid).revision)
            for uid in [target.id, *target.sources]
        ]


class MoodEdit(Model):
    operation: Literal[
        "mood.text",
        "mood.image",
        "mood.generator",
        "mood.connect",
        "mood.move",
        "mood.remove",
        "mood.card",
        "mood.layout",
    ]
    id: Id
    layout: BoardLayout | None = None
    card: CardKind | None = None
    rectangle: Rectangle | None = None
    text: str | None = Field(default=None, max_length=2000)
    image: Picture | None = None
    sources: list[Id] | None = Field(default=None, max_length=16)
    revision: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def fields(self) -> "MoodEdit":
        expected = {
            "mood.text": {"text"} | ({"rectangle"} if self.rectangle else set()),
            "mood.image": {"image"} | ({"rectangle"} if self.rectangle else set()),
            "mood.generator": {"rectangle"},
            "mood.move": {"rectangle"},
            "mood.connect": {"sources", "revision"},
            "mood.remove": {"revision"},
            "mood.layout": {"layout"},
            "mood.card": {"card", "text", "rectangle"},
        }[self.operation]
        if expected != {
            k
            for k in ("rectangle", "text", "image", "sources", "revision", "layout", "card")
            if getattr(self, k) is not None
        }:
            raise ValueError("Invalid node command")
        if self.text and "\x00" in self.text:
            raise ValueError("Invalid text")
        return self


class MoodDelta(Model):
    id: Id
    node: Node | None
    layout: BoardLayout | None = None


class MoodValue(Model):
    value: MoodDelta
    sequence: int


def change(node: Node, sequence: int) -> MoodValue:
    return MoodValue(
        value=MoodDelta(id=node.id, node=node.model_copy(deep=True)), sequence=sequence
    )


async def still(db: DB, space: UUID, image: Picture) -> None:
    await db.one(
        """SELECT 1 FROM media.file_versions WHERE space_id=:s AND file_id=:f AND id=:v AND still IS NOT NULL""",
        s=space,
        f=image.file_id,
        v=image.version_id,
    )


async def apply_mood(
    db: DB, space: UUID, board: Mood, edit: MoodEdit, seq: int
) -> tuple[str, MoodValue | None, MoodValue]:
    key = "mood/" + str(edit.id)
    op = edit.operation
    existing = next((n for n in board.nodes if n.id == edit.id), None)
    if op == "mood.layout":
        assert edit.layout
        edit.layout.check(board.nodes)

        await check_board_tasks(db, board.layout, edit.layout)

        def snapshot(layout: BoardLayout, n: int) -> MoodValue:
            return MoodValue(value=MoodDelta(id=edit.id, node=None, layout=layout), sequence=n)

        prior = snapshot(board.layout, seq - 1) if board.layout else None
        board.layout = edit.layout
        return "mood/layout", prior, snapshot(edit.layout, seq)
    if edit.image:
        await still(db, space, edit.image)
    if op in ("mood.text", "mood.image", "mood.generator", "mood.card") and edit.rectangle:
        require(not existing and edit.id not in board.removed, 409, "duplicate_identity")
        require(len(board.nodes) < 200 and len(board.removed) < 2000, 422, "board_limit")
        new = Node(
            id=edit.id,
            kind=edit.card
            or ("text" if edit.text is not None else "image" if edit.image else "generator"),
            rectangle=edit.rectangle,
            revision=seq,
            text=edit.text,
            image=edit.image,
        )
        board.nodes.append(new)
        return key, None, change(new, seq)
    item = board.node(edit.id)
    old = change(item, item.revision)
    if edit.revision:
        require(edit.revision == item.revision, 409, "inputs_changed")
    if op == "mood.move":
        assert edit.rectangle
        item.rectangle = edit.rectangle
        return key, old, change(item, seq)
    if op == "mood.remove":
        require(not any(item.id in n.sources for n in board.nodes), 409, "disconnect_first")
        require(not board.layout or not board.layout.mentions(item.id), 409, "disconnect_first")
        board.removed.append(item.id)
        board.nodes.remove(item)
        return key, old, MoodValue(value=MoodDelta(id=item.id, node=None), sequence=seq)
    if op == "mood.connect":
        assert edit.sources is not None
        require(
            item.kind == "generator" and len(set(edit.sources)) == len(edit.sources),
            422,
            "invalid_links",
        )
        inputs = [board.node(uid) for uid in edit.sources]
        require(
            all(n.kind in ("text", "image") for n in inputs)
            and sum(n.kind == "image" for n in inputs) <= 1,
            422,
            "invalid_links",
        )
        item.sources = edit.sources
    elif op == "mood.text":
        require(item.kind not in ("generator", "image"), 422, "invalid_node")
        item.text = edit.text
    else:
        require(item.kind in ("slot", "image") and edit.image, 422, "invalid_node")
        item.kind = "image"
        item.image = edit.image
    item.revision = seq
    return key, old, change(item, seq)
