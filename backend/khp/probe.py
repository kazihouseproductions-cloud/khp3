"""Linux worker only. Decode a bounded video and optional aligned audio after a clean scan."""

import json
import subprocess
import sys
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryFile
from typing import Any, Literal

from pydantic import Field

from .core import Model

# Fixed binaries and hard limits, applied before the decoder runs. No shell, source names,
# inherited worker environment or user-supplied codec options.
_LAUNCH = """
import os,resource,sys
for name,limit in (('AS',768<<20),('CPU',45),('FSIZE',int(sys.argv[1])),('CORE',0)):
    resource.setrlimit(getattr(resource,'RLIMIT_'+name),(limit,limit))
os.execv(sys.argv[2],sys.argv[2:])
"""
DECODERS = "h264,qtrle,png,rawvideo,aac,pcm_s16le,pcm_s24le"
FORMATS = {
    "h264": {"yuv420p"},
    "qtrle": {"argb", "rgb24"},
    "png": {"rgba", "rgb24"},
    "rawvideo": {"argb", "rgba", "bgra", "rgb24"},
}
MAX_FRAMES = 1440


class Movie(Model):
    container: Literal["mov_mp4", "webm"] = "mov_mp4"
    codec: Literal["h264", "qtrle", "png", "rawvideo", "vp9"]
    pixel_format: Literal["argb", "rgba", "bgra", "rgb24", "yuv420p"]
    width: int = Field(ge=2, le=1920)
    height: int = Field(ge=2, le=1080)
    time_scale: int = Field(ge=24, le=2147483647)
    frames: int = Field(ge=1, le=MAX_FRAMES)
    fps: Literal[24] = 24
    audio: bool = False
    alpha: bool
    color: Literal["bt709", "rgb", "unspecified"]


def mov_input(fd: int) -> list[str]:
    return [
        "-protocol_whitelist",
        "file",
        "-f",
        "mov",
        "-enable_drefs",
        "0",
        "-use_absolute_path",
        "0",
        "-codec_whitelist",
        DECODERS,
        "-threads",
        "1",
        "-i",
        f"/proc/self/fd/{fd}",
    ]


def codec(
    program: Literal["ffprobe", "ffmpeg"], args: list[str], fds: tuple[int, ...], limit: int
) -> bytes:
    with TemporaryFile() as output:
        subprocess.run(
            [
                sys.executable,
                "-I",
                "-S",
                "-c",
                _LAUNCH,
                str(limit),
                "/usr/bin/" + program,
                "-v",
                "error",
                "-max_alloc",
                "67108864",
                *args,
            ],
            stdin=subprocess.DEVNULL,
            stdout=output,
            stderr=subprocess.DEVNULL,
            env={"LC_ALL": "C"},
            pass_fds=fds,
            timeout=60,
            check=True,
            cwd="/tmp",
        )
        output.seek(0)
        data = output.read(limit + 1)
        if not data or len(data) >= limit:
            raise ValueError("codec output outside limit")
        return data


def aligned_audio(stream: dict[str, Any], frames: list[dict[str, Any]], count: int) -> bool:
    rate = int(stream["sample_rate"])
    if (
        rate not in (44100, 48000)
        or stream["time_base"] != f"1/{rate}"
        or stream["channels"] not in (1, 2)
        or stream.get("start_pts") != 0
        or stream.get("side_data_list")
        or stream["codec_name"] not in ("aac", "pcm_s16le", "pcm_s24le")
        or (stream["codec_name"] == "aac" and stream.get("profile") != "LC")
    ):
        return False
    expected = (rate * count + 12) // 24
    if abs(stream["duration_ts"] - expected) > 1:
        return False
    cursor = 0
    for frame in frames:
        if (
            frame["pts"] != cursor
            or frame["channels"] != stream["channels"]
            or frame["nb_samples"] <= 0
            or frame["nb_samples"] > 8192
            or cursor >= expected
        ):
            return False
        cursor += frame["nb_samples"]
    # AAC packets can carry encoder padding after the last presentation sample.
    return expected - 1 <= cursor <= expected + (1023 if stream["codec_name"] == "aac" else 1)


def still_video_input(fd: int, *, decode: bool = False) -> list[str]:
    # The native picture importer emits a single silent VP9 stream. libvpx
    # reads the alpha plane carried by WebM block additions.
    return [
        "-protocol_whitelist",
        "file",
        "-f",
        "matroska",
        "-codec_whitelist",
        "vp9,libvpx-vp9",
        *(["-c:v", "libvpx-vp9"] if decode else []),
        "-threads",
        "1",
        "-i",
        f"/proc/self/fd/{fd}",
    ]


def inspect_still_video(fd: int, run: Any = codec) -> Movie | None:
    def read(entries: str, limit: int) -> dict[str, Any]:
        obj = json.loads(
            run(
                "ffprobe",
                ["-of", "json", "-show_entries", entries, *still_video_input(fd)],
                (fd,),
                limit,
            )
        )
        if not isinstance(obj, dict):
            raise TypeError()
        return obj

    [s] = read(
        "stream=codec_type,codec_name,profile,pix_fmt,width,height,start_pts,time_base,sample_aspect_ratio,avg_frame_rate,color_range:stream_tags=alpha_mode:stream_side_data=side_data_type",
        65536,
    )["streams"]
    if (
        s["codec_type"] != "video"
        or s["codec_name"] != "vp9"
        or s["profile"] != "Profile 0"
        or s["pix_fmt"] != "yuv420p"
        or s.get("side_data_list")
        or s.get("start_pts") != 0
        or s.get("sample_aspect_ratio", "1:1") != "1:1"
        or s["time_base"] != "1/1000"
        or s["avg_frame_rate"] != "24/1"
        or s.get("color_range", "tv") != "tv"
        or s["width"] % 2
        or s["height"] % 2
    ):
        return None
    tags = s.get("tags", {})
    if not isinstance(tags, dict):
        return None
    alpha = tags.get("alpha_mode", tags.get("ALPHA_MODE")) == "1"
    movie = Movie(
        container="webm",
        codec="vp9",
        pixel_format="yuv420p",
        width=s["width"],
        height=s["height"],
        time_scale=1000,
        frames=120,
        alpha=alpha,
        color="unspecified",
    )
    frames = read("frame=media_type,pts,width,height,pix_fmt,interlaced_frame", 262144)["frames"]
    # A WebM timebase is in milliseconds. Accept only the native five-second
    # sequence with each presentation time rounded to the nearest millisecond.
    if len(frames) != 120 or any(
        f["media_type"] != "video"
        or f["pts"] != (i * 1000 + 12) // 24
        or (f["width"], f["height"]) != (movie.width, movie.height)
        or f["pix_fmt"] != "yuv420p"
        or f.get("interlaced_frame", 0)
        for i, f in enumerate(frames)
    ):
        return None
    if alpha:
        decoded = run(
            "ffmpeg",
            [
                "-xerror",
                *still_video_input(fd, decode=True),
                "-vf",
                "alphaextract,scale=2:2",
                "-pix_fmt",
                "gray",
                "-fps_mode",
                "passthrough",
                "-f",
                "rawvideo",
                "pipe:1",
            ],
            (fd,),
            4096,
        )
        if len(decoded) != 120 * 4:
            return None
    return movie


def inspect_movie(path: Path) -> Movie | None:
    if sys.platform != "linux":
        return None
    try:
        with path.open("rb") as source:
            head = source.read(12)
            if head[:4] == b"\x1a\x45\xdf\xa3":
                return inspect_still_video(source.fileno())
            if head[4:8] not in (b"ftyp", b"moov", b"mdat", b"wide"):
                return None
            fd = source.fileno()

            def probe(entries: str, limit: int) -> dict[str, Any]:
                data = json.loads(
                    codec(
                        "ffprobe",
                        ["-of", "json", "-show_entries", entries, *mov_input(fd)],
                        (fd,),
                        limit,
                    )
                )
                if not isinstance(data, dict):
                    raise TypeError()
                return data

            streams = probe(
                "stream=codec_type,codec_name,profile,channels,sample_rate,pix_fmt,width,height,start_pts,time_base,duration_ts,nb_frames,sample_aspect_ratio,avg_frame_rate,field_order,color_space,color_transfer,color_primaries,color_range:stream_side_data=side_data_type",
                65536,
            )["streams"]
            [s] = [track for track in streams if track["codec_type"] == "video"]
            sound = [track for track in streams if track["codec_type"] == "audio"]
            if len(sound) > 1 or len(streams) != len(sound) + 1:
                return None
            pixel = s["pix_fmt"]
            tick = Fraction(s["time_base"])
            if (
                s["codec_type"] != "video"
                or pixel not in FORMATS.get(s["codec_name"], set())
                or s.get("side_data_list")
                or s.get("start_pts") != 0
                or tick.numerator != 1
                or tick.denominator % 24
                or Fraction(s["avg_frame_rate"]) != 24
                or s.get("sample_aspect_ratio", "1:1") != "1:1"
                or s.get("field_order", "progressive") != "progressive"
                or s.get("color_primaries", "bt709") != "bt709"
                or s.get("color_transfer", "bt709") not in ("bt709", "iec61966-2-1")
                or s.get("color_space", "bt709") not in ("bt709", "gbr")
                or (pixel == "yuv420p" and s.get("color_range", "tv") != "tv")
            ):
                return None
            meta = Movie(
                codec=s["codec_name"],
                pixel_format=pixel,
                width=s["width"],
                height=s["height"],
                frames=int(s["nb_frames"]),
                time_scale=tick.denominator,
                alpha=pixel in ("argb", "rgba", "bgra"),
                audio=bool(sound),
                color=("bt709" if "color_space" in s else "unspecified")
                if pixel == "yuv420p"
                else "rgb",
            )
            step = meta.time_scale // 24
            if meta.width % 2 or meta.height % 2 or s["duration_ts"] != meta.frames * step:
                return None
            decoded = probe(
                "frame=media_type,pts,pkt_duration,width,height,pix_fmt,interlaced_frame,channels,nb_samples",
                2 << 20,
            )["frames"]
            frames = [f for f in decoded if f["media_type"] == "video"]
            if sound and not aligned_audio(
                sound[0], [f for f in decoded if f["media_type"] == "audio"], meta.frames
            ):
                return None
            if len(frames) != meta.frames or any(
                f["pts"] != i * step
                or f["pkt_duration"] != step
                or f["width"] != meta.width
                or f["height"] != meta.height
                or f["pix_fmt"] != pixel
                or f["interlaced_frame"]
                for i, f in enumerate(frames)
            ):
                return None
            return meta
    except (
        OSError,
        subprocess.SubprocessError,
        ValueError,
        IndexError,
        KeyError,
        TypeError,
        ArithmeticError,
        RecursionError,
    ):
        return None


def inspect_voice(path: Path) -> bool:
    """Accept audio-only browser recordings through the same bounded decoder as takes."""
    if sys.platform != "linux":
        return False
    try:
        with path.open("rb") as source:
            head = source.read(12)
            fd = source.fileno()
            if head[:4] == bytes.fromhex("1a45dfa3") or head[:4] == b"OggS":
                args = [
                    "-protocol_whitelist",
                    "file",
                    "-f",
                    "ogg" if head[:4] == b"OggS" else "matroska",
                    "-codec_whitelist",
                    "opus,vorbis",
                    "-threads",
                    "1",
                    "-i",
                    f"/proc/self/fd/{fd}",
                ]
            elif head[4:8] == b"ftyp":
                args = mov_input(fd)
            else:
                return False
            streams = json.loads(
                codec(
                    "ffprobe",
                    [
                        "-of",
                        "json",
                        "-show_entries",
                        "stream=codec_type,codec_name,channels",
                        *args,
                    ],
                    (fd,),
                    16384,
                )
            )["streams"]
            if (
                len(streams) != 1
                or streams[0]["codec_type"] != "audio"
                or streams[0]["codec_name"] not in {"opus", "aac", "vorbis"}
                or streams[0]["channels"] not in {1, 2}
            ):
                return False
            # Limit decoded mono PCM to ten minutes at 8 kHz.
            return bool(
                codec(
                    "ffmpeg",
                    [
                        "-xerror",
                        *args,
                        "-map",
                        "0:a:0",
                        "-ac",
                        "1",
                        "-ar",
                        "8000",
                        "-f",
                        "s16le",
                        "-",
                    ],
                    (fd,),
                    9600001,
                )
            )
    except (KeyError, ValueError, TypeError, subprocess.CalledProcessError):
        return False


# The browser and preview renderer share sample offsets on a 48 kHz clock.
MAX_SOUND_SAMPLES = 48000 * 3600
SoundContainer = Literal["wav", "mp3", "flac", "ogg", "matroska", "mov"]


class Sound(Model):
    container: SoundContainer
    codec: Literal[
        "pcm_u8",
        "pcm_s16le",
        "pcm_s24le",
        "pcm_s32le",
        "pcm_f32le",
        "mp3",
        "aac",
        "flac",
        "vorbis",
        "opus",
    ]
    samples: int = Field(gt=0, le=MAX_SOUND_SAMPLES)


def sound_input(fd: int, container: SoundContainer) -> list[str]:
    if container == "mov":
        return mov_input(fd)
    allow = {
        "wav": "pcm_u8,pcm_s16le,pcm_s24le,pcm_s32le,pcm_f32le",
        "mp3": "mp3,mp3float",
        "flac": "flac",
        "ogg": "vorbis,opus",
        "matroska": "vorbis,opus",
    }
    return [
        "-protocol_whitelist",
        "file",
        "-f",
        container,
        "-codec_whitelist",
        allow[container],
        "-threads",
        "1",
        "-i",
        f"/proc/self/fd/{fd}",
    ]


def sound_metadata(fd: int, head: bytes, run: Any = codec) -> Sound | None:
    container: SoundContainer
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        container = "wav"
    elif head[:4] == b"fLaC":
        container = "flac"
    elif head[:4] == b"OggS":
        container = "ogg"
    elif head[:4] == b"\x1a\x45\xdf\xa3":
        container = "matroska"
    elif head[4:8] == b"ftyp":
        container = "mov"
    elif head[:3] == b"ID3" or (len(head) > 1 and head[0] == 255 and head[1] & 224 == 224):
        container = "mp3"
    else:
        return None
    args = sound_input(fd, container)
    [stream] = json.loads(
        run(
            "ffprobe",
            [
                "-of",
                "json",
                "-show_entries",
                "stream=codec_type,codec_name,channels,sample_rate,time_base,duration_ts",
                *args,
            ],
            (fd,),
            32768,
        )
    )["streams"]
    if (
        stream["codec_type"] != "audio"
        or stream["channels"] not in (1, 2)
        or not 8000 <= int(stream["sample_rate"]) <= 192000
    ):
        return None
    # Count decoded samples including the final partial block. Compressed
    # headers can round duration or include padding. Never retain the PCM.
    report = run(
        "ffmpeg",
        [
            "-xerror",
            *args,
            "-map",
            "0:a:0",
            "-af",
            "aresample=48000,asetnsamples=n=48000:p=0",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            "-f",
            "framecrc",
            "pipe:1",
        ],
        (fd,),
        512 * 1024,
    )
    count = 0
    for row in report.splitlines():
        if row and not row.startswith(b"#"):
            length = int(row.split(b",")[3])
            if not 0 < length <= 48000:
                return None
            count += length
    if container == "mov" and stream.get("duration_ts"):
        # The last decoded AAC packet may extend past the presentation
        # interval. Never advance the track beyond the labelled endpoint.
        presented = round(int(stream["duration_ts"]) * Fraction(stream["time_base"]) * 48000)
        if (
            presented > 0
            and 0 <= count - presented <= round(1024 * 48000 / int(stream["sample_rate"])) + 1
        ):
            count = presented
    return Sound(container=container, codec=stream["codec_name"], samples=count)


def inspect_sound(path: Path) -> Sound | None:
    if sys.platform != "linux":
        return None
    try:
        with path.open("rb") as source:
            return sound_metadata(source.fileno(), source.read(12))
    except (
        OSError,
        subprocess.SubprocessError,
        ValueError,
        IndexError,
        KeyError,
        TypeError,
        ArithmeticError,
        RecursionError,
    ):
        return None
