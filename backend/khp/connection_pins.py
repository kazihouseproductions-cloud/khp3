"""Versioned project links shared by the creative and task forms."""

from typing import Literal

from pydantic import Field

from .core import Id, Model, Version


class SourceEnd(Model):
    kind: Literal["source"]
    document_id: Id
    revision_id: Id
    source_id: Id | None
    frame: int | None = Field(default=None, ge=0, le=2147483647)


class PinnedLink(Model):
    id: Id
    version: Version


class PinChanges(Model):
    add: list[SourceEnd] = Field(default_factory=list, max_length=100)
    remove: list[PinnedLink] = Field(default_factory=list, max_length=100)
