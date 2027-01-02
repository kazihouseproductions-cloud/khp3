"""One recipe shared by preview planning, source-frame reporting and the offline worker."""

import math
import os
from contextlib import ExitStack
from pathlib import Path
from typing import Literal
from uuid import UUID

from pydantic import Field

from .core import Id, Model, require
from .cuts import Alpha, ClipSpec, Cut, Rate
from .probe import (
    MAX_FRAMES,
    MAX_SOUND_SAMPLES,
    SoundContainer,
    codec,
    inspect_movie,
    mov_input,
    sound_input,
    still_video_input,
)

STEP = 96
MAX_BYTES = 12 << 20
PROFILE = "combined-720-v1"


class ClipAdjustment(Model):
    """An original inspector setting with its position in the whole take."""

    spec: ClipSpec
    offset: int = Field(ge=0, lt=4 * MAX_FRAMES)
    length: int = Field(gt=0, le=4 * MAX_FRAMES)


def projective(spec: ClipSpec, width: int, height: int) -> list[str]:
    """Inverse of the original translate, rotate, scale about the frame centre."""
    if (spec.x, spec.y, spec.rotation, spec.scale) == (0, 0, 0, 100):
        return []
    # Perspective samples the four source coordinates for a fixed-size output.
    # Give it transparent edge pixels to sample beyond the source. In particular
    # an 800% zoom must not allocate a frame 64 times the original size.
    w, h = width + 4, height + 4
    cx, cy = (w - 1) / 2, (h - 1) / 2
    angle = math.radians(spec.rotation)
    c, s = math.cos(angle) * 100 / spec.scale, math.sin(angle) * 100 / spec.scale
    coords = []
    for i, (x, y) in enumerate(((0, 0), (w, 0), (0, h), (w, h))):
        dx, dy = x - cx - width * spec.x / 100, y - cy - height * spec.y / 100
        coords.extend([f"x{i}={cx + dx * c + dy * s:.9f}", f"y{i}={cy + dy * c - dx * s:.9f}"])
    return [
        f"pad={w}:{h}:2:2:color=black@0",
        "perspective=" + ":".join(coords) + ":sense=source",
        f"crop={width}:{height}:2:2:exact=1",
        "format=rgba",
    ]


def picture_filters(
    adjustment: ClipAdjustment | None, width: int, height: int, frames: int, alpha: Alpha
) -> list[str]:
    if adjustment is None:
        return []
    spec = adjustment.spec
    offset, length = adjustment.offset, adjustment.length
    if not 0 < frames <= length - offset:
        raise ValueError("section outside clip")
    start = min(spec.fadeIn * 24, length / 2)
    end = min(spec.fadeOut * 24, length / 2)
    filters = []
    # Evaluate fades in clip time. N restarts at zero for each 96-frame section.
    terms = []
    if offset < start:
        terms.append(f"(N+{offset})/{start:.12g}")
    if length - offset - frames < end:
        terms.append(f"({length - offset}-N)/{end:.12g}")
    if terms:
        amount = "1"
        for term in terms:
            amount = f"min({amount},{term})"
        if spec.transition46 == 2:
            amount = f"gte(X+0.5,W*(1-({amount})))"
        elif spec.transition46 == 3:
            amount = f"lt(X+0.5,W*({amount}))"
        elif spec.transition46 >= 4:
            radius = "hypot(X+0.5-W/2,Y+0.5-H/2)/hypot(W/2,H/2)"
            amount = (
                f"lt({radius},{amount})"
                if spec.transition46 == 4
                else f"gte({radius},1-({amount}))"
            )
        # For a premultiplied source, multiply the colour channels as well.
        channels = []
        for name in ("r", "g", "b", "a"):
            expr = "p(X,Y)"
            if name == "a" or alpha == "premultiplied":
                expr += "*(" + amount + ")"
            channels.append(f"{name}='{expr}'")
        filters.extend(
            ["format=gbrap", "geq=" + ":".join(channels) + ":interpolation=nearest", "format=rgba"]
        )
    if spec.opacity != 100:
        a = spec.opacity / 100
        rgb = f"rr={a}:gg={a}:bb={a}:" if alpha == "premultiplied" else ""
        filters.append(f"colorchannelmixer={rgb}aa={a}")
    if any((spec.cropLeft, spec.cropTop, spec.cropRight, spec.cropBottom)):
        left, top = round(width * spec.cropLeft / 100), round(height * spec.cropTop / 100)
        w = width - left - round(width * spec.cropRight / 100)
        h = height - top - round(height * spec.cropBottom / 100)
        if w <= 0 or h <= 0:
            return ["colorchannelmixer=rr=0:gg=0:bb=0:aa=0"]
        filters.extend(
            [
                f"crop={w}:{h}:{left}:{top}:exact=1",
                f"pad={width}:{height}:{left}:{top}:color=black@0",
            ]
        )
    return filters + projective(spec, width, height)


class Retime(Model):
    quarters: Rate
    phase: int = Field(ge=0, le=3)
    source_end: int = Field(ge=1, le=MAX_FRAMES)


def frame_rate_filters(timing: Retime | None, frames: int) -> str:
    if timing is None:
        return ""
    # Show each source frame at the first output sample which reaches it.
    # Duplicate timestamps collapse to the last frame for faster playback.
    # Phase carries the fractional source position across section cuts.
    return (
        f"settb=1/24,setpts=ceil((4*N-{timing.phase})/{timing.quarters}),"
        f"fps=24:start_time=0:round=up,tpad=stop_mode=clone:stop=4,trim=end_frame={frames},setpts=N,"
    )


def audio_rate_filters(timing: Retime | None, frames: int) -> str:
    if timing is None:
        return ""
    speed = timing.quarters / 4
    stages = [speed] if 0.5 <= speed <= 2 else [2, speed / 2] if speed > 2 else [0.5, speed * 2]
    return (
        "".join(f"atempo={factor:g}," for factor in stages)
        + f"apad=whole_len={frames * 2000},atrim=end_sample={frames * 2000},asetpts=N/SR/TB,"
    )


class AlternateSound(Model):
    take_id: Id
    file_id: Id
    version_id: Id
    end: int = Field(ge=1, le=MAX_FRAMES)


class Layer(Model):
    gain: float | None = Field(default=None, ge=0, le=1)
    alternate: AlternateSound | None = None
    retime: Retime | None = None
    adjustment: ClipAdjustment | None = None
    clip_id: Id
    take_id: Id
    file_id: Id
    version_id: Id
    track: int
    first: int
    end: int
    source_first: int
    alpha: Alpha


class SoundSlice(Model):
    file_id: Id
    version_id: Id
    container: SoundContainer
    source: int = Field(ge=0, lt=MAX_SOUND_SAMPLES)
    start: int = Field(ge=0, lt=STEP * 2000)
    end: int = Field(gt=0, le=STEP * 2000)
    gain: float = Field(gt=0, le=1)


class Section(Model):
    sounds: list[SoundSlice] | None = Field(default=None, max_length=32)
    renderer: Literal["combined-720-v1", "combined-720-aac-v1"] = "combined-720-v1"
    first: int
    end: int
    width: int
    height: int
    layers: list[Layer]


def recipes(cut: Cut) -> list[Section]:
    cut.validate_tracks()
    active = []
    blank_end = 0
    tracks = cut.track_settings()
    for clip in sorted(cut.clips, key=lambda c: (c.track, c.start)):
        if not clip.visible or not tracks[clip.track].visible:
            continue
        if clip.layout.spacer:
            blank_end = max(blank_end, clip.start + clip.details.length)
            continue
        take = clip.selected()
        require(take, 409, "take_required")
        assert take
        active.append((clip, take, clip.start + clip.duration(take)))
    require(active, 409, "empty_cut")
    total = max(blank_end, max(stop for _, _, stop in active))
    movie = active[0][1].movie
    factor = min(1.0, 720 / movie.height, 1280 / movie.width)
    width, height = int(movie.width * factor / 2) * 2, int(movie.height * factor / 2) * 2
    require(min(width, height) >= 2, 422, "invalid_size")
    out = []
    anchors = {c.id: c for c in cut.clips if c.track == 0}
    audio_tracks = []
    for track in cut.sounds:
        anchor = anchors.get(track.anchor)
        if track.muted or not track.gain or not anchor:
            continue
        selected = anchor.selected()
        length = anchor.duration(selected) if selected else anchor.details.length
        # The original audio rack clamps a pin to one millisecond
        # before a shot's end, leaving the sound's own offset unchanged.
        origin = anchor.start * 2000 + min(track.pin, length * 2000 - 48) - track.offset
        audio_tracks.append((track, origin))
    for first in range(0, total, STEP):
        end = min(first + STEP, total)
        layers = []
        audible = False
        for c, t, stop in active:
            if c.start >= end or stop <= first:
                continue
            start = max(c.start, first)
            source = c.source_frame(t, start)
            gain = 0.0 if c.audio.muted or tracks[c.track].muted else c.audio.gain
            alternate = None
            if c.audio.take_id and c.audio.take_id != t.id:
                sound = next((a for a in c.takes if a.id == c.audio.take_id), None)
                require(sound, 409, "unknown_take")
                assert sound
                # An alternate version follows the picture's absolute source clock.
                # An exhausted or silent source never falls through to camera audio.
                if not sound.movie.audio or source >= sound.end:
                    gain = 0.0
                elif gain:
                    alternate = AlternateSound(
                        take_id=sound.id,
                        file_id=sound.file_id,
                        version_id=sound.version_id,
                        end=sound.end,
                    )
            audible = audible or (gain > 0 and (alternate is not None or t.movie.audio))
            layers.append(
                Layer(
                    clip_id=c.id,
                    take_id=t.id,
                    file_id=t.file_id,
                    version_id=t.version_id,
                    track=c.track,
                    first=start,
                    end=min(stop, end),
                    source_first=source,
                    gain=gain if gain != 1 else None,
                    alternate=alternate,
                    retime=Retime(
                        quarters=c.speed_quarters,
                        phase=(start - c.start) * c.speed_quarters % 4,
                        source_end=t.end,
                    )
                    if c.speed_quarters != 4
                    else None,
                    alpha=t.alpha,
                    adjustment=ClipAdjustment(
                        spec=c.details.spec, offset=start - c.start, length=c.duration(t)
                    )
                    if c.details.spec != ClipSpec()
                    else None,
                )
            )
        require(len(layers) <= 12, 422, "preview_input_limit")
        sounds = []
        for track, origin in audio_tracks:
            a = max(first * 2000, origin)
            b = min(end * 2000, origin + track.sound.samples)
            if b > a:
                audible = True
                sounds.append(
                    SoundSlice(
                        file_id=track.file_id,
                        version_id=track.version_id,
                        container=track.sound.container,
                        source=a - origin,
                        start=a - first * 2000,
                        end=b - first * 2000,
                        gain=track.gain,
                    )
                )
        out.append(
            Section(
                first=first,
                end=end,
                width=width,
                height=height,
                layers=layers,
                sounds=sounds or None,
                renderer="combined-720-aac-v1" if audible else "combined-720-v1",
            )
        )
    return out


def render(recipe: Section, paths: dict[UUID, Path], target: Path) -> int:
    n = recipe.end - recipe.first
    if n < 1 or n > STEP or len(recipe.layers) > 12:
        raise ValueError("section length")
    width, height = recipe.width, recipe.height
    # Composition occurs at source resolution. Only the final opaque display frame is scaled.
    with ExitStack() as stack:
        fds: list[int] = []
        inputs = []
        filters = []
        audio = []
        canvas = None
        for i, layer in enumerate(recipe.layers):
            picture_input = len(fds)
            path = paths[layer.version_id]
            src = stack.enter_context(path.open("rb"))
            fds.append(src.fileno())
            meta = inspect_movie(path)
            if meta and meta.container == "webm":
                inputs.extend(still_video_input(src.fileno(), decode=True))
            else:
                inputs.extend(mov_input(src.fileno()))
            lo = layer.first - recipe.first
            hi = layer.end - recipe.first
            timing = layer.retime
            phase = timing.phase if timing else 0
            stop = layer.source_first + hi - lo
            if timing:
                stop = min(
                    timing.source_end,
                    layer.source_first + ((hi - lo) * timing.quarters + phase + 3) // 4,
                )
                if (hi - lo - 1) * timing.quarters + phase >= (stop - layer.source_first) * 4:
                    raise ValueError("invalid source timing")
            if (
                not meta
                or not 0 <= lo < hi <= n
                or not 0 <= layer.source_first < stop <= meta.frames
                or meta.alpha != (layer.alpha != "opaque")
            ):
                raise ValueError("invalid dependency")
            if canvas and canvas != (meta.width, meta.height):
                raise ValueError("geometry mismatch")
            canvas = (meta.width, meta.height)
            audio_input = picture_input
            audio_end = stop
            has_audio = meta.audio
            if layer.alternate:
                alternate = layer.alternate
                audio_input = len(fds)
                sound_path = paths[alternate.version_id]
                sound_meta = inspect_movie(sound_path)
                if (
                    not sound_meta
                    or not sound_meta.audio
                    or not layer.source_first < alternate.end <= sound_meta.frames
                ):
                    raise ValueError("invalid alternate sound")
                sound_src = stack.enter_context(sound_path.open("rb"))
                fds.append(sound_src.fileno())
                inputs.extend(mov_input(sound_src.fileno()))
                audio_end = min(stop, alternate.end)
                has_audio = True
            if has_audio and layer.gain != 0:
                volume = f"volume={layer.gain:.9f}," if layer.gain is not None else ""
                # Resample from stream origin before trimming. A 24 fps frame spans
                # precisely 2000 output samples, even when the source is 44.1 kHz.
                filters.append(
                    f"[{audio_input}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                    f"atrim=start_sample={layer.source_first * 2000 + phase * 500}:end_sample={audio_end * 2000},asetpts=N/SR/TB,{volume}"
                    f"{audio_rate_filters(timing, hi - lo)}"
                    f"adelay={lo * 2000}S:all=1,apad=whole_len={n * 2000},atrim=end_sample={n * 2000}[a{i}]"
                )
                audio.append(f"[a{i}]")
            alpha = "straight" if layer.alpha == "opaque" else layer.alpha
            adjustments = picture_filters(
                layer.adjustment, meta.width, meta.height, hi - lo, layer.alpha
            )
            effects = "".join(effect + "," for effect in adjustments)
            clock = "settb=1/24,setpts=N," if meta.container == "webm" else ""
            filters.extend(
                [
                    # Give every overlay exactly n frames starting at zero. Delayed PTS and
                    # an enable expression can disagree on the framesync origin.
                    f"[{picture_input}:v]trim=start_frame={layer.source_first}:end_frame={stop},format=rgba,setpts=PTS-STARTPTS,{clock}{frame_rate_filters(timing, hi - lo)}{effects}tpad=start={lo}:stop={n - hi}:color=black@0,settb=1/24,setpts=N[fg{i}]",
                    f"[bg{i}][fg{i}]overlay=0:0:format=rgb:alpha={alpha}:eof_action=endall:shortest=1:repeatlast=0[bg{i + 1}]",
                ]
            )
        for index, slice_ in enumerate(recipe.sounds or []):
            if not slice_.start < slice_.end <= n * 2000:
                raise ValueError("invalid sound timing")
            input_id = len(fds)
            source = stack.enter_context(paths[slice_.version_id].open("rb"))
            fds.append(source.fileno())
            inputs.extend(sound_input(source.fileno(), slice_.container))
            filters.append(
                f"[{input_id}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"atrim=start_sample={slice_.source}:end_sample={slice_.source + slice_.end - slice_.start},"
                f"asetpts=N/SR/TB,volume={slice_.gain:.9f},adelay={slice_.start}S:all=1,"
                f"apad=whole_len={n * 2000},atrim=end_sample={n * 2000}[track{index}]"
            )
            audio.append(f"[track{index}]")
        w, h = canvas or (width, height)
        filters.insert(0, f"color=c=black:s={w}x{h}:r=24:d=4,format=rgba,settb=1/24[bg0]")
        filters.append(
            f"[bg{len(recipe.layers)}]trim=end_frame={n},scale={width}:{height}:flags=lanczos,setsar=1,format=yuv420p[out]"
        )
        if bool(audio) != (recipe.renderer == "combined-720-aac-v1"):
            raise ValueError("audio dependency changed")
        sound = ["-an"]
        if audio:
            filters.append(
                "".join(audio) + f"amix=inputs={len(audio)}:duration=longest:normalize=0,"
                "alimiter=limit=0.95:level=0:latency=1[mix]"
            )
            sound = [
                "-map",
                "[mix]",
                "-c:a",
                "aac",
                "-b:a",
                "160k",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-movie_timescale",
                "48000",
            ]
        data = codec(
            "ffmpeg",
            [
                "-nostdin",
                "-xerror",
                "-filter_complex_threads",
                "1",
                *inputs,
                "-filter_complex",
                ";".join(filters),
                "-map",
                "[out]",
                *sound,
                "-sn",
                "-dn",
                "-map_metadata",
                "-1",
                "-map_chapters",
                "-1",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-threads",
                "1",
                "-bf",
                "0",
                "-g",
                "96",
                "-crf",
                "17",
                "-maxrate",
                "4500k",
                "-bufsize",
                "4M",
                "-r",
                "24",
                "-f",
                "mp4",
                "-movflags",
                "+faststart",
                "-y",
                "/proc/self/fd/1",
            ],
            tuple(fds),
            MAX_BYTES,
        )
    with target.open("xb") as out:
        out.write(data)
        out.flush()
        os.fsync(out.fileno())
    verified = inspect_movie(target)
    if (
        not verified
        or verified.codec != "h264"
        or verified.audio != bool(audio)
        or (verified.frames, verified.width, verified.height) != (n, width, height)
    ):
        raise ValueError("incomplete rendition")
    return len(data)
