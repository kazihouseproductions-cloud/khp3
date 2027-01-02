"""Decode a small set of scanned single images. Unknown formats remain opaque attachments."""

import struct
import zlib
from pathlib import Path
from typing import Literal

from PIL import Image

from .core import Model


class Still(Model):
    format: Literal["PNG", "JPEG"]
    width: int
    height: int
    alpha: bool
    profile: Literal["srgb", "untagged"]


def inspect_still(path: Path) -> Still | None:
    # This runs only on a local opaque file after the scanner, never on an API request.
    if path.stat().st_size > 32 * 1024 * 1024:
        return None
    with path.open("rb") as raw:
        head = raw.read(32)
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        if len(head) < 29 or head[24] != 8 or head[25] not in (2, 6):
            return None
    elif not head.startswith(b"\xff\xd8\xff"):
        return None
    try:
        with Image.open(path, formats=("PNG", "JPEG")) as data:
            if (
                data.width > 8192
                or data.height > 8192
                or data.width * data.height > 16777216
                or data.mode not in ("RGB", "RGBA")
                or getattr(data, "n_frames", 1) != 1
                or data.info.get("icc_profile")
                or "transparency" in data.info
                or data.getexif().get(274, 1) != 1
                or data.format not in ("PNG", "JPEG")
            ):
                return None
            if ("gamma" in data.info or "chromaticity" in data.info) and "srgb" not in data.info:
                return None
            info = Still(
                format="PNG" if data.format == "PNG" else "JPEG",
                width=data.width,
                height=data.height,
                alpha=data.mode == "RGBA",
                profile="srgb" if "srgb" in data.info else "untagged",
            )
        with Image.open(path, formats=("PNG", "JPEG")) as check:
            check.verify()
        with Image.open(path, formats=("PNG", "JPEG")) as decoded:
            decoded.load()
        return info
    except (
        OSError,
        ValueError,
        TypeError,
        IndexError,
        KeyError,
        OverflowError,
        SyntaxError,
        struct.error,
        zlib.error,
        Image.DecompressionBombError,
    ):
        return None
