"""Single-process awareness. Only the authorized exchange may publish a selection."""

from dataclasses import dataclass
from time import monotonic
from typing import Any, Literal
from uuid import UUID

from pydantic import Field, model_validator
from sqlalchemy import RowMapping

from .core import Id, Model


class Target(Model):
    kind: Literal["node", "clip", "panel", "shot", "cell", "heading"]
    id: Id
    column: Id | None = None

    @model_validator(mode="after")
    def cell_only(self) -> "Target":
        if (self.kind == "cell") != (self.column is not None):
            raise ValueError("Cells require both anchors")
        return self

    def exists(self, content: dict[str, Any]) -> bool:
        key = str(self.id)
        if self.kind == "cell":
            return key in content.get("rows", []) and str(self.column) in content.get("columns", [])
        if self.kind == "heading":
            return key in content.get("columns", [])
        if self.kind == "panel":
            return any(p["id"] == key for s in content.get("shots", []) for p in s["panels"])
        return any(x["id"] == key for x in content.get(self.kind + "s", []))


class Control(Model):
    type: str
    room: Id
    generation: int = Field(ge=1)
    v: Literal[1]


class Selection(Control):
    type: Literal["selection"]
    target: Target | None


class Heartbeat(Control):
    type: Literal["heartbeat"]


class Reserve(Control):
    type: Literal["reserve"]
    gesture: Id
    target: Target
    property: Literal["order", "timing", "geometry"]
    baseSequence: int = Field(ge=0, le=9007199254740991)


class Maintain(Control):
    type: Literal["renew", "release"]
    gesture: Id
    reservation: str = Field(pattern="^[a-zA-Z0-9_-]{43}$", repr=False)


Scope = tuple[UUID, UUID, UUID, int, int]


@dataclass
class Peer:
    scope: Scope
    name: str
    last: float
    selected: Target | None = None
    moving: Target | None = None
    gesture: UUID | None = None
    until: float = 0
    previous: tuple[tuple[str, Target | None, Target | None], ...] | None = None


class Presence:
    def __init__(self) -> None:
        self.peers: dict[UUID, Peer] = {}

    def remove(self, connection: UUID) -> None:
        self.peers.pop(connection, None)

    def update(
        self,
        room: UUID,
        row: RowMapping,
        workspace: RowMapping,
        name: str,
        frame: Model | None,
        event: dict[str, Any] | None,
        joining: bool,
    ) -> list[dict[str, Any]] | None:
        stamp = monotonic()
        scope = (
            workspace["id"],
            row["space_id"],
            row["id"],
            row["generation"],
            workspace["policy"],
        )
        for uid, p in list(self.peers.items()):
            if p.last + 45 <= stamp:
                self.remove(uid)
            elif p.until <= stamp:
                p.moving = None
        own = self.peers.get(room)
        if own and own.scope != scope:
            self.remove(room)
            own = None
        if joining or frame is not None:
            if own is None:
                own = Peer(scope, name, stamp)
                self.peers[room] = own
            own.name = name
            own.last = stamp
        if own is None:
            return None
        if isinstance(frame, Selection):
            own.selected = frame.target
        if event:
            if event["type"] == "reserved":
                if isinstance(frame, Reserve):
                    own.moving = frame.target
                    own.gesture = frame.gesture
                    for other in self.peers.values():
                        if (
                            other is not own
                            and other.scope == scope
                            and other.moving == frame.target
                        ):
                            other.moving = None
                own.until = stamp + 8
            elif (
                event["type"] in ("released", "expired")
                and event.get("gesture") == str(own.gesture)
            ) or (event.get("consumed") and event.get("changeId") == str(own.gesture)):
                own.moving = None
                own.gesture = None
            if event.get("operation") == "mood.remove":
                removed = event["value"]["id"]
                for p in self.peers.values():
                    if p.scope == scope and p.selected and str(p.selected.id) == removed:
                        p.selected = None
        current = tuple(
            (p.name, p.selected, p.moving)
            for uid, p in self.peers.items()
            if uid != room and p.scope == scope
        )
        if own.previous == current:
            return None
        own.previous = current
        return [
            {
                "name": n,
                "selection": s.model_dump(mode="json") if s else None,
                "moving": m.model_dump(mode="json") if m else None,
            }
            for n, s, m in current
        ]
