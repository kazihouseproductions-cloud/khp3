"""Messages shared by screenplay ranges and board cards."""

from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from .core import Id, Model

Text = Annotated[str, StringConstraints(max_length=16384, pattern=r"^[^\x00]*$")]
Short = Annotated[str, StringConstraints(max_length=256, pattern=r"^[^\x00]*$")]


ReferenceId = Annotated[str, StringConstraints(max_length=2048, pattern=r"^[^\x00]+$")]


class MessageReference(Model):
    kind: Literal["image", "passage", "asset"]
    id: ReferenceId


class MessageTag(Model):
    token: Short
    id: ReferenceId


class PhotoLink(Model):
    imageId: ReferenceId
    ref: MessageReference


class DiscussionLinks(Model):
    targets: dict[ReferenceId, ReferenceId] = Field(max_length=4096)
    filters: dict[ReferenceId, list[Literal["direct", "links", "artwork"]]] = Field(max_length=4096)
    photos: list[PhotoLink] = Field(max_length=1024)


class WriterImage(Model):
    id: Id
    file_id: Id
    version_id: Id
    name: Short
    added: int = Field(ge=0, le=9007199254740991)


class ScriptMessage(Model):
    refs: list[MessageReference] | None = Field(
        default=None, max_length=256, exclude_if=lambda v: v is None
    )
    tags: list[MessageTag] | None = Field(
        default=None, max_length=256, exclude_if=lambda v: v is None
    )
    recipients: list[Short] | None = Field(
        default=None, max_length=256, exclude_if=lambda v: v is None
    )
    id: Id
    body: Text
    author: Short
    createdAt: Short
    authorId: Id | None = None
    images: list[WriterImage] | None = Field(default=None, max_length=16)


class WriterThread(ScriptMessage):
    resolved: bool
    replies: list[ScriptMessage] | None = Field(default=None, max_length=256)
