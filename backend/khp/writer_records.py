"""Typed rows edited by the native Writer boards and on-set coverage log."""

from typing import Annotated, Literal

from pydantic import Field

from .core import Id, Model
from .writer_messages import Short, Text

Serial = Annotated[int, Field(ge=1, le=9007199254740991)]


class Beat(Model):
    kind: Literal["beat"]
    position: int = Field(ge=0, le=100000)
    title: Text
    description: Text
    sceneId: Short | None = None
    status: Literal["Planned", "In progress", "Written"] | None = None
    canvasX: float | None = None
    canvasY: float | None = None
    nextBeat: Short | None = None
    beatColor: Short | None = None
    independentColor: bool | None = None


class Alternative(Model):
    kind: Literal["dialogue"]
    blockId: Id
    position: int = Field(ge=0, le=100000)
    text: Text


class PassageMark(Model):
    id: Short
    start: int = Field(ge=0, le=32768)
    quote: Text
    whole: bool | None = None


class ShootingRecord(Model):
    kind: Literal["shooting"]
    scriptId: Short
    sceneId: Short
    language: Short
    author: Short
    created: Short
    number: Serial
    shot: Serial
    strokeGroup: Id | None = None
    strokeX: float | None = None
    shotName: Short | None = None
    name: Short | None = None
    camera: Short | None = None
    rating: Literal["Unrated", "Best", "Good", "Okay", "Bad", "No good"]
    filename: Text
    description: Text | None = None
    note: Text
    transcript: Text | None = None
    marks: list[PassageMark] = Field(max_length=1024)

    def identity(self) -> tuple[str, str, str, int, int]:
        return self.scriptId, self.sceneId, self.language, self.shot, self.number


class ElementStyle(Model):
    font: Short
    size: float = Field(gt=0, le=512)
    bold: bool
    italic: bool
    underline: bool
    caps: bool


class TagPreset(Model):
    label: Short
    color: Short
    icon: Short


class Synopsis(Model):
    text: Text
    source: Literal[
        "Browser AI",
        "Automatic synopsis",
        "Script extract",
        "Writer",
        "Edited AI draft",
        "Edited automatic synopsis",
        "Edited extract",
        "BG document",
        "Beat sheet",
    ]
