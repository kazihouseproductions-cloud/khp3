"""Verified, sample-accurate audio shared by Storyboard and Edit."""

from uuid import UUID

from pydantic import Field

from .core import DB, Id, Model, require
from .probe import MAX_SOUND_SAMPLES, Sound


class SoundTrack(Model):
    id: Id
    file_id: Id
    version_id: Id
    sound: Sound
    anchor: Id
    pin: int = Field(default=0, ge=0, le=MAX_SOUND_SAMPLES)
    offset: int = Field(default=0, ge=0, le=MAX_SOUND_SAMPLES)
    muted: bool = False
    gain: float = Field(default=1, ge=0, le=1)
    name: str = Field(min_length=1, max_length=255, pattern=r"^[^\x00-\x1f]+$")


async def verify_pins(db: DB, space: UUID, tracks: list[SoundTrack]) -> None:
    if not tracks:
        return
    sources = await db.all(
        """SELECT v.id,v.file_id,v.sound,f.name FROM media.file_versions v
           LEFT JOIN media.files f ON f.id=v.file_id WHERE v.space_id=:s AND v.id=ANY(:ids) AND v.sound IS NOT NULL""",
        s=space,
        ids=list({t.version_id for t in tracks}),
    )
    by_id = {r["id"]: r for r in sources}
    for t in tracks:
        source = by_id.get(t.version_id)
        require(
            source
            and source["file_id"] == t.file_id
            and source["sound"] == t.sound.model_dump(mode="json"),
            409,
            "unverified_sound",
        )
        assert source
        if source["name"] is not None:
            t.name = source["name"]
