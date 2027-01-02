"""Protocol 1. Retain raw device fields and compare the normalized instant independently."""

import json
from datetime import datetime
from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import AwareDatetime, Field, SecretStr, StringConstraints, model_validator

from .core import DHAKA, Model

Pin = Annotated[str, StringConstraints(pattern=r"^[0-9]{1,16}$")]
Serial = Annotated[str, StringConstraints(min_length=1, max_length=96, strip_whitespace=True)]
Office = Literal["Ogopogo", "Mayapur"]
Counter = Annotated[int, Field(ge=0, le=10_000_000)]

Failure = Literal[
    "device_unavailable", "unstable_count", "invalid_rows", "identity_mismatch", "clock_drift"
]


class Key(Model):
    reader_id: UUID
    token: SecretStr = Field(min_length=43, max_length=128)

    @model_validator(mode="after")
    def safe(self) -> "Key":
        raw = self.token.get_secret_value()
        if not raw.isascii() or not raw.isprintable() or " " in raw:
            raise ValueError("Invalid token")
        return self


class Punch(Model):
    pin: Pin
    local: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$")
    instant: AwareDatetime
    state: int = Field(ge=0, le=255)
    verification: int = Field(ge=0, le=255)

    @model_validator(mode="after")
    def matches(self) -> "Punch":
        if datetime.fromisoformat(self.local).replace(tzinfo=DHAKA) != self.instant:
            raise ValueError("Timestamp mismatch")
        return self


class Run(Model):
    version: Literal[1] = 1
    reader_id: UUID
    serial: Serial
    run_id: UUID = Field(default_factory=uuid4)
    request_id: UUID | None = None
    attempt: int = Field(default=1, ge=1, le=1_000_000)
    read_at: AwareDatetime
    before: Counter
    after: Counter
    scanned: Counter
    total: Counter
    capacity: Counter | None = None


class Packet(Run):
    batch_id: UUID = Field(default_factory=uuid4)
    ordinal: Counter
    marker: Literal["rows", "complete", "failed"]
    rows: list[Punch] = Field(max_length=500)
    failure: Failure | None = None

    @model_validator(mode="after")
    def structure(self) -> "Packet":
        if bool(self.rows) != (self.marker == "rows") or (self.marker == "failed") != bool(
            self.failure
        ):
            raise ValueError("Inconsistent batch marker")
        if self.marker != "failed" and (
            self.scanned != self.before or self.before != self.after or self.total > self.scanned
        ):
            raise ValueError("Incomplete source")
        return self

    def wire(self) -> bytes:
        return json.dumps(
            self.model_dump(mode="json"), sort_keys=True, separators=(",", ":")
        ).encode("utf-8")

    def digest(self) -> str:
        return sha256(self.wire()).hexdigest()


class BatchReceipt(Model):
    reader_id: UUID
    run_id: UUID
    batch_id: UUID
    digest: str
    accepted: Counter
    duplicates: Counter
    marker: Literal["rows", "complete", "failed"]


class SyncRequest(Model):
    id: UUID
    reader_id: UUID
