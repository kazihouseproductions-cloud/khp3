"""Shared location and camera maps for Cutroom and SceneFlow."""

from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from .core import Id, Model
from .mood import Picture
from .writer_messages import Short, Text

Note = Annotated[str, StringConstraints(max_length=2048, pattern=r"^[^\x00]*$")]


class LocationMarker(Model):
    id: Note
    name: Note
    owner: Note
    mapKey: Note
    kind: Literal["angle", "zone", "pin"]


class MapChoice(Model):
    map50: Short | None = None
    angle42: LocationMarker | None = None
    zone50: LocationMarker | None = None


Percent = Annotated[float, Field(ge=0, le=100)]


class Viewpoint(Model):
    yaw: float
    pitch: float
    lens: float = Field(ge=10, le=180)


class PlanPoint(Model):
    x: Percent
    y: Percent
    name: Short | None = None
    description: Text | None = None
    photo: Picture | None = None
    photos: list[Picture] | None = Field(default=None, max_length=64)


class PlanFeature(PlanPoint):
    id: Id
    name: Short
    location50: Text | None = None
    item59: Text | None = None
    kind: Literal["zone", "angle"] | None = None
    rotation: float | None = Field(default=None, ge=-360, le=360)
    width: float | None = Field(default=None, ge=1, le=180)
    cam: Viewpoint | None = None


class PlanMark(Model):
    pts: list[Annotated[list[Percent], Field(min_length=2, max_length=2)]] = Field(
        min_length=1, max_length=4096
    )
    kind: Literal["Sketch", "Box", "Oval"] | None = None
    label: Short | None = None
    c: str = Field(pattern="^#[a-fA-F0-9]{6}$")


class LocationPlan(Model):
    code: Short | None = None
    status: Literal["Available", "In use", "Checked out"] | None = None
    parent: Text | None = None
    point: PlanPoint | None = None
    pin: PlanPoint | None = None
    address50: Text | None = None
    created49: Short | None = None
    angles: list[PlanFeature] | None = Field(default=None, max_length=256)
    zones46: list[PlanFeature] | None = Field(default=None, max_length=256)
    marks62: list[PlanMark] | None = Field(default=None, max_length=256)
    blank62: bool | None = None
    map: Picture | None = None
    zoneMap: Picture | None = None
    blueprint: Picture | None = None
    model46: Picture | None = None

    def media(self) -> list[tuple[Picture, str]]:
        refs = [(p, "image") for p in [self.map, self.zoneMap, self.blueprint] if p]
        if self.model46:
            refs.append((self.model46, "model"))
        for pt in [self.point, self.pin, *(self.angles or []), *(self.zones46 or [])]:
            if isinstance(pt, PlanPoint):
                refs.extend((p, "image") for p in [pt.photo, *(pt.photos or [])] if p)
        return refs
