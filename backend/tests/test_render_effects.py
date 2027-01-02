"""Synthetic SceneFlow picture checks. Never open a workspace file or invoke a media service."""

import itertools
import os
import shutil
import subprocess
from pathlib import Path
from uuid import uuid4

import pytest

from khp import render
from khp.core import fingerprint
from khp.cuts import Clip, ClipSpec, Cut, Take
from khp.probe import Movie
from khp.render import ClipAdjustment, Section, picture_filters, recipes


def example():
    movie = Movie(
        codec="rawvideo",
        pixel_format="rgba",
        width=32,
        height=32,
        time_scale=24,
        frames=310,
        alpha=True,
        color="rgb",
    )
    take = Take(
        id=uuid4(),
        file_id=uuid4(),
        version_id=uuid4(),
        first=10,
        end=310,
        alpha="straight",
        movie=movie,
    )
    clip = Clip(id=uuid4(), label="A", start=7, track=0, takes=[take], active=take.id, version=1)
    return Cut(clips=[clip])


def test_inspector_change_invalidates_render_but_retains_legacy_signatures():
    cut = example()
    original = recipes(cut)[0].model_dump(mode="json", exclude_none=True)
    assert "adjustment" not in original["layers"][0]
    assert Section.model_validate(original).model_dump(mode="json", exclude_none=True) == original
    cut.clips[0].details.spec = ClipSpec(scale=115, rotation=15, fadeIn=5)
    fresh = recipes(cut)
    assert fingerprint(fresh[0].model_dump(mode="json", exclude_none=True)) != fingerprint(original)
    assert fresh[1].layers[0].source_first == 99
    adjustment = fresh[1].layers[0].adjustment
    assert adjustment and adjustment.offset == 89 and adjustment.length == 300
    assert adjustment.spec.scale == 115
    with pytest.raises(ValueError):
        picture_filters(adjustment, 32, 32, 212, "straight")


@pytest.fixture
def encoder():
    binary = os.environ.get("KHP_TEST_FFMPEG") or shutil.which("ffmpeg")
    if not binary:
        pytest.skip("Set KHP_TEST_FFMPEG to test picture filters against FFmpeg")
    return binary


def invoke(encoder, args, raw):
    return subprocess.run(
        [
            encoder,
            "-loglevel",
            "error",
            "-filter_threads",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-video_size",
            "32x32",
            "-r",
            "24",
            "-i",
            "pipe:0",
            *args,
        ],
        input=raw,
        capture_output=True,
        check=True,
        timeout=10,
    ).stdout


def pixels(encoder, *, count=1, offset=0, alpha="straight", **options):
    effect = ClipAdjustment(spec=ClipSpec(**options), offset=offset, length=300)
    graph = picture_filters(effect, 32, 32, count, alpha)
    frame = bytes(
        channel
        for y in range(32)
        for x in range(32)
        for channel in (160 if x < 16 else 0, 32 if y < 16 else 128, 32, 200)
    )
    out = invoke(
        encoder,
        ["-vf", ",".join(graph) or "null", "-pix_fmt", "rgba", "-f", "rawvideo", "pipe:1"],
        frame * count,
    )
    assert len(out) == len(frame) * count

    def at(x, y, n=0):
        i = (n * 1024 + y * 32 + x) * 4
        return tuple(out[i : i + 4])

    return at


def test_inspector_pixels(encoder):
    moved = pixels(encoder, x=25, opacity=50)
    assert moved(4, 4)[3] == 0 and abs(moved(15, 8)[3] - 100) <= 2
    assert moved(21, 4)[0] > 150
    rotated = pixels(encoder, rotation=90)
    assert rotated(4, 4)[0] > 150 and rotated(4, 4)[1] > 110 and rotated(28, 28)[1] < 40
    shrunk = pixels(encoder, scale=50)
    assert shrunk(5, 5)[3] == 0 and shrunk(13, 13)[3] >= 198
    cropped = pixels(encoder, cropLeft=25, cropBottom=50)
    assert cropped(4, 4)[3] == cropped(16, 24)[3] == 0 and cropped(16, 8)[3] == 200
    assert pixels(encoder, cropTop=60, cropBottom=60)(16, 16) == (0, 0, 0, 0)
    premult = pixels(encoder, opacity=50, alpha="premultiplied")
    assert abs(premult(2, 2)[0] - 80) <= 1 and abs(premult(2, 2)[3] - 100) <= 1


def test_mask_and_fade_are_continuous_across_sections(encoder):
    boundary = pixels(encoder, offset=95, count=2, fadeIn=5)
    following = pixels(encoder, offset=96, fadeIn=5)
    assert abs(boundary(16, 16, 0)[3] - 158) <= 2
    assert boundary(16, 16, 1) == following(16, 16)
    end = pixels(encoder, offset=299, fadeOut=1)
    assert abs(end(16, 16)[3] - 8) <= 2
    for transition in (2, 3, 4, 5):
        wipe = pixels(encoder, offset=12, fadeIn=1, transition46=transition)
        left, right = ((6, 12), (26, 12)) if transition < 4 else ((15, 15), (1, 1))
        if transition in (2, 5):
            left, right = right, left
        assert wipe(*left)[3] >= 198 and wipe(*right)[3] == 0


def test_composite_respects_start_and_transparent_crop(encoder, tmp_path: Path, monkeypatch):
    cut = example()
    clip = cut.clips[0]
    clip.details.spec = ClipSpec(cropLeft=30, opacity=50, scale=115)
    source = tmp_path / "synthetic"
    source.write_bytes(bytes([240, 20, 20, 255]) * 32 * 32 * 310)
    take = clip.takes[0]

    def inspect(path):
        if path == source:
            return take.movie
        data = subprocess.run(
            [
                encoder,
                "-loglevel",
                "error",
                "-c:v",
                "h264",
                "-i",
                str(path),
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "pipe:1",
            ],
            capture_output=True,
            timeout=10,
            check=True,
        ).stdout
        assert len(data) == 96 * 32 * 32 * 3
        pixels_out.extend(data)
        return take.movie.model_copy(
            update={"frames": len(data) // (32 * 32 * 3), "codec": "h264", "alpha": False}
        )

    pixels_out = bytearray()
    monkeypatch.setattr(render, "inspect_movie", inspect)
    monkeypatch.setattr(render, "mov_input", lambda _: [])

    def synthetic_codec(program, args, fds, limit):
        assert program == "ffmpeg" and len(fds) == 1
        # Keep the renderer filters, rate and encoding options. Replace only
        # the Linux descriptor endpoints with this test's synthetic stream.
        encoded = tmp_path / "processed.mp4"
        invoke(encoder, [*args[:-1], str(encoded)], source.read_bytes())
        assert encoded.stat().st_size < limit
        return encoded.read_bytes()

    monkeypatch.setattr(render, "codec", synthetic_codec)
    target = tmp_path / "output"
    render.render(recipes(cut)[0], {take.version_id: source}, target)
    result = pixels_out
    assert len(result) == 96 * 32 * 32 * 3

    def red(frame, x):
        return result[(frame * 1024 + 16 * 32 + x) * 3]

    assert red(6, 26) < 10 and 105 < red(7, 26) < 136 and red(95, 1) < 10


@pytest.mark.parametrize("rate", [1, 2, 3, 4, 5, 6, 8, 12, 16])
def test_speed_sampling_across_windows(encoder, rate):
    cut = example()
    clip = cut.clips[0]
    clip.speed_quarters = rate
    frames = (8 * 300 + rate) // (2 * rate)
    sections = recipes(cut)
    assert sections[-1].end == clip.start + frames
    for section in sections:
        layer = section.layers[0]
        assert layer.source_first == 10 + (layer.first - 7) * rate // 4
        assert (layer.retime is None) == (rate == 4)
    # Decode the first and next windows plus the short final tail. Each
    # generated source frame carries its own frame number in the red channel.
    for index in sorted({0, min(1, len(sections) - 1), len(sections) - 1}):
        layer = sections[index].layers[0]
        count = layer.end - layer.first
        phase = (layer.first - 7) * rate % 4
        start = layer.source_first
        end = min(310, start + (count * rate + phase + 3) // 4)
        raw = b"".join(bytes([n % 256, 0, 0, 255]) * 1024 for n in range(start, end))
        graph = render.frame_rate_filters(layer.retime, count).rstrip(",") or "null"
        rendered = invoke(
            encoder, ["-vf", graph, "-r", "24", "-pix_fmt", "rgba", "-f", "rawvideo", "pipe:1"], raw
        )
        assert len(rendered) == 4096 * count
        assert list(rendered[::4096]) == [
            (start + (i * rate + phase) // 4) % 256 for i in range(count)
        ]


@pytest.mark.parametrize("rate", [1, 2, 3, 4, 5, 6, 8, 12, 16])
def test_speed_audio_preserves_duration_and_position(encoder, rate):
    # A synthetic tone between 1/4 and 3/4 of each source. The same
    # interval must be audible in all nine four-second output windows.
    timing = render.Retime(quarters=rate, phase=0, source_end=rate * 24) if rate != 4 else None
    graph = render.audio_rate_filters(timing, 96).rstrip(",") or "anull"
    pcm = subprocess.run(
        [
            encoder,
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency=660:sample_rate=48000:duration={rate}",
            "-af",
            f"volume=0:enable='lt(t,{rate / 4})+gte(t,{3 * rate / 4})',{graph}",
            "-f",
            "s16le",
            "pipe:1",
        ],
        capture_output=True,
        check=True,
        timeout=10,
    ).stdout
    assert len(pcm) == 96 * 2000 * 2

    def peak(t):
        samples = memoryview(pcm).cast("h")
        return max(samples[int(t * 48000) : int((t + 0.1) * 48000)])

    assert peak(0.4) == peak(3.5) == 0
    assert min(peak(1.4), peak(2.5)) > 2000


def test_alternate_audio_uses_selected_take_and_gain(encoder, tmp_path: Path, monkeypatch):
    # Exercise the complete mix and mux with two short synthetic sources.
    # Translate Linux descriptor endpoints to fixture paths on Windows.
    cut = example()
    clip = cut.clips[0]
    clip.start = 0
    take = clip.takes[0]
    take.first = 0
    take.end = 96
    take.alpha = "opaque"
    take.movie = take.movie.model_copy(
        update={"frames": 96, "alpha": False, "audio": True, "codec": "h264"}
    )
    alt = take.model_copy(update={"id": uuid4(), "version_id": uuid4(), "file_id": uuid4()})
    clip.takes.append(alt)
    clip.audio.take_id = alt.id
    clip.audio.gain = 0.4
    clip.speed_quarters = 2
    sources = {}

    def run(*args):
        return subprocess.run(
            [encoder, "-v", "error", *args], check=True, capture_output=True, timeout=15
        ).stdout

    for part, hz in [(take, 200), (alt, 800)]:
        filename = tmp_path / f"{hz}.mp4"
        run(
            "-f",
            "lavfi",
            "-i",
            "color=blue:s=32x32:r=24:d=4",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency={hz}:sample_rate=48000:duration=4",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(filename),
        )
        sources[part.version_id] = filename

    def encode(program, args, fds, limit):
        assert len(fds) == 2
        paths = {
            f"/proc/self/fd/{fd}": str(file) for fd, file in zip(fds, sources.values(), strict=True)
        }
        result = tmp_path / "result.mp4"
        run(*[paths.get(v, v) for v in args[:-1]], str(result))
        return result.read_bytes()

    monkeypatch.setattr(render, "inspect_movie", lambda _: take.movie)
    monkeypatch.setattr(render, "codec", encode)
    target = tmp_path / "rendered.mp4"
    render.render(recipes(cut)[0], sources, target)
    pcm = run("-i", str(target), "-vn", "-ar", "48000", "-ac", "1", "-f", "s16le", "pipe:1")
    samples = memoryview(pcm).cast("h")[48000:96000]
    # Tempo must preserve the pitch of the 800 Hz alternate. A 200 Hz
    # camera track or a shifted rate has a very different crossing count.
    assert 780 < sum(a <= 0 < b for a, b in itertools.pairwise(samples)) < 820
    assert 800 < max(samples) < 2150


def test_pinned_sound_crosses_section_boundary(encoder, tmp_path: Path, monkeypatch):
    from khp.cuts import SoundTrack
    from khp.probe import Sound

    def run(*args):
        return subprocess.run(
            [encoder, "-v", "error", *args], capture_output=True, timeout=18, check=True
        ).stdout

    cut = example()
    clip = cut.clips[0]
    take = clip.takes[0]
    take.first = 0
    take.end = 120
    take.alpha = "opaque"
    take.movie = take.movie.model_copy(update={"frames": 120, "alpha": False, "codec": "h264"})
    clip.start = 0
    track = SoundTrack(
        id=uuid4(),
        anchor=clip.id,
        file_id=uuid4(),
        version_id=uuid4(),
        name="Test.wav",
        sound=Sound(container="wav", codec="pcm_s16le", samples=48000),
        pin=180000,
        offset=12000,
        gain=0.5,
    )
    cut.sounds = [track]
    video = tmp_path / "blue.mp4"
    wav = tmp_path / "tone.wav"
    run(
        "-f",
        "lavfi",
        "-i",
        "color=blue:s=32x32:r=24:d=5",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        str(video),
    )
    run("-f", "lavfi", "-i", "sine=frequency=640:sample_rate=48000:duration=1", str(wav))
    sources = {take.version_id: video, track.version_id: wav}

    def encode(program, args, fds, limit):
        assert len(fds) == 2
        paths = {
            f"/proc/self/fd/{fd}": str(file) for fd, file in zip(fds, sources.values(), strict=True)
        }
        result = tmp_path / "window.mp4"
        run(*[paths.get(v, v) for v in args[:-1]], str(result))
        return result.read_bytes()

    monkeypatch.setattr(render, "codec", encode)
    sections = recipes(cut)
    assert len(sections) == 2
    for part in sections:
        assert part.sounds
        assert part.sounds[0].source == (24000 if part.first else 0)
        target = tmp_path / f"{part.first}.mp4"
        expected = take.movie.model_copy(update={"frames": part.end - part.first, "audio": True})
        monkeypatch.setattr(
            render,
            "inspect_movie",
            lambda path, output=expected: take.movie if path == video else output,
        )
        render.render(part, sources, target)
        data = run("-i", str(target), "-vn", "-ar", "48000", "-ac", "1", "-f", "s16le", "pipe:1")
        pcm = memoryview(data).cast("h")
        start = 0 if part.first else 168000
        assert 800 < max(pcm[start + 2400 : start + 21600]) < 2150
        silent = pcm[30000:44000]
        assert max(silent) < 15
