"""Bounded worker-side protocol for a single local, qualified image supervisor."""

import asyncio
import io
import sys
from hashlib import sha256
from pathlib import Path
from typing import Literal

from PIL import Image, ImageOps
from pydantic import Field

from .core import Model, require
from .stills import inspect_still

SOCKET = "/run/khp-inference/jobs.sock"
MAX_PNG = 4 * 1024 * 1024


class ImageRequest(Model):
    v: Literal[1] = 1
    profile: str = Field(pattern="^[a-f0-9]{64}$")
    mode: Literal["text", "reference"]
    instruction: str = Field(min_length=1, max_length=2000, repr=False)
    seed: int = Field(ge=0, lt=2147483647)
    length: int = Field(ge=0, le=MAX_PNG)


class ImageReply(Model):
    v: Literal[1]
    profile: str
    outcome: Literal["approved", "blocked", "token_limit", "unavailable", "memory_pressure"]
    length: int = Field(ge=0, le=MAX_PNG)


def png(image: Image.Image) -> bytes:
    # Build fresh pixels without copying the input's info dictionary.
    clean = Image.new("RGB", image.size)
    clean.paste(image)
    stream = io.BytesIO()
    clean.save(stream, format="PNG")
    return stream.getvalue()


def reference(path: Path, expected: bytes) -> bytes:
    require(
        inspect_still(path) and sha256(path.read_bytes()).digest() == expected,
        409,
        "reference_changed",
    )
    with Image.open(path, formats=("PNG", "JPEG")) as image:
        rgba = image.convert("RGBA")
        neutral = Image.new("RGBA", image.size, (127, 127, 127, 255))
        neutral.alpha_composite(rgba)
        return png(ImageOps.pad(neutral.convert("RGB"), (512, 512), color=(127, 127, 127)))


def sanitized(data: bytes) -> bytes:
    require(len(data) <= MAX_PNG, 422, "invalid_output")
    with Image.open(io.BytesIO(data), formats=("PNG",)) as image:
        require(
            image.size == (512, 512)
            and image.mode == "RGB"
            and getattr(image, "n_frames", 1) == 1
            and "transparency" not in image.info,
            422,
            "invalid_output",
        )
        image.verify()
    with Image.open(io.BytesIO(data), formats=("PNG",)) as image:
        image.load()
        return png(image)


async def infer(request: ImageRequest, pixels: bytes) -> bytes:
    if sys.platform != "linux":
        raise OSError("Local inference requires the private Linux worker")
    require(len(pixels) == request.length and (request.mode == "reference") == bool(pixels))
    payload = request.model_dump_json().encode()
    reader, writer = await asyncio.open_unix_connection(SOCKET, limit=16384)
    try:
        writer.write(len(payload).to_bytes(4, "big") + payload + pixels)
        await writer.drain()
        size = int.from_bytes(await reader.readexactly(4), "big")
        require(0 < size <= 1024, 503, "invalid_reply")
        reply = ImageReply.model_validate_json(await reader.readexactly(size))
        require(reply.profile == request.profile, 503, "profile_changed")
        require(reply.outcome == "approved", 422, reply.outcome)
        require(reply.length, 422, "invalid_output")
        return await reader.readexactly(reply.length)
    finally:
        writer.close()
        await writer.wait_closed()
