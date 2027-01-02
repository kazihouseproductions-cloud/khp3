"""Synthetic MOV and MP4 with deterministic non-musical sync clicks."""

import asyncio
import base64
import json
import os
import subprocess
from array import array
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from khp import image_runtime
from khp.core import Problem
from khp.cuts import Clip, Cut, Take
from khp.probe import codec, inspect_movie, mov_input
from khp.render import recipes, render


async def protocol():
    async def synthetic(reader, writer):
        size = int.from_bytes(await reader.readexactly(4), "big")
        request = image_runtime.ImageRequest.model_validate_json(await reader.readexactly(size))
        assert request.mode == "reference" and await reader.readexactly(request.length) == b"test"
        reply = image_runtime.ImageReply(
            v=1,
            profile=request.profile,
            outcome="approved" if request.seed else "blocked",
            length=3,
        )
        data = reply.model_dump_json().encode()
        writer.write(len(data).to_bytes(4, "big") + data + b"PNG")
        await writer.drain()
        writer.close()
        await writer.wait_closed()

    with TemporaryDirectory() as temp:
        image_runtime.SOCKET = str(Path(temp) / "local.sock")
        async with await asyncio.start_unix_server(synthetic, image_runtime.SOCKET):
            r = image_runtime.ImageRequest(
                profile="a" * 64, mode="reference", seed=1, instruction="Synthetic", length=4
            )
            assert await image_runtime.infer(r, b"test") == b"PNG"
            r.seed = 0
            try:
                await image_runtime.infer(r, b"test")
            except Problem as err:
                assert err.code == "blocked"
            else:
                raise AssertionError("Policy rejection was ignored")
        print("Private image socket framing and denial passed with a synthetic peer")


asyncio.run(protocol())


def make(path, source, encoder, pixel, container):
    subprocess.run(
        [
            "/usr/bin/ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-filter_threads",
            "1",
            "-f",
            "lavfi",
            "-i",
            source,
            "-c:v",
            encoder,
            "-threads",
            "1",
            "-pix_fmt",
            pixel,
            "-f",
            container,
            str(path),
        ],
        check=True,
        timeout=30,
    )


def digest(path):
    return sha256(path.read_bytes()).digest()


assert os.getuid() != 0
with TemporaryDirectory() as tmp:
    bottom, top, bad, other = [Path(tmp) / str(i) for i in range(4)]
    make(
        bottom,
        "color=red:s=96x64:r=24:d=5,drawbox=enable='gte(t,4)':color=blue:t=fill",
        "libx264",
        "yuv420p",
        "mp4",
    )
    make(
        top,
        "color=lime:s=48x64:r=24:d=4,format=rgba[l];color=black@0:s=48x64:r=24:d=4,format=rgba[r];[l][r]hstack,format=argb",
        "qtrle",
        "argb",
        "mov",
    )
    original = [digest(p) for p in [bottom, top]]
    a, b = inspect_movie(bottom), inspect_movie(top)
    assert a and a.frames == 120 and not a.alpha and a.codec == "h264", a
    assert b and b.frames == 96 and b.alpha and b.codec == "qtrle", b
    with top.open("rb") as stream:
        fd = stream.fileno()
        pixels = codec(
            "ffmpeg",
            [
                "-nostdin",
                "-filter_threads",
                "1",
                *mov_input(fd),
                "-frames:v",
                "1",
                "-pix_fmt",
                "rgba",
                "-threads",
                "1",
                "-f",
                "rawvideo",
                "-",
            ],
            (fd,),
            1 << 20,
        )
        assert len(pixels) == 96 * 64 * 4
        assert pixels[3::4] == (bytes([255]) * 48 + bytes(48)) * 64
        print("Opaque left and transparent right verified across the entire first frame")
    make(other, "color=blue:s=96x64:r=25:d=1", "libx264", "yuv420p", "mp4")
    assert inspect_movie(other) is None
    for content in [b"#EXTM3U", bottom.read_bytes()[:100], b"0000ftypjunk"]:
        bad.write_bytes(content)
        assert inspect_movie(bad) is None
    assert [digest(p) for p in [bottom, top]] == original

    def clip(meta, track):
        t = Take(
            id=uuid4(),
            file_id=uuid4(),
            version_id=uuid4(),
            first=0,
            end=meta.frames,
            alpha="straight" if meta.alpha else "opaque",
            movie=meta,
        )
        return Clip(
            id=uuid4(), label="layer", start=0, track=track, version=1, takes=[t], active=t.id
        )

    lower, upper = clip(a, 0), clip(b, 1)
    paths = {lower.selected().version_id: bottom, upper.selected().version_id: top}
    cut = Cut(clips=[upper, lower])
    sections = recipes(cut)
    assert [(s.first, s.end, len(s.layers)) for s in sections] == [(0, 96, 2), (96, 120, 1)]

    def check_pixels(plan, expected):
        rendered = Path(tmp) / uuid4().hex
        assert render(plan, paths, rendered) == rendered.stat().st_size
        with rendered.open("rb") as stream:
            fd = stream.fileno()
            buf = codec(
                "ffmpeg",
                [
                    "-nostdin",
                    "-filter_threads",
                    "1",
                    *mov_input(fd),
                    "-pix_fmt",
                    "rgb24",
                    "-threads",
                    "1",
                    "-f",
                    "rawvideo",
                    "-",
                ],
                (fd,),
                4 << 20,
            )
        assert len(buf) == (plan.end - plan.first) * 96 * 64 * 3
        for n in range(plan.end - plan.first):
            for x, channel in zip((24, 72), expected(n + plan.first), strict=True):
                i = ((n * 64 + 32) * 96 + x) * 3
                pixel = buf[i : i + 3]
                assert pixel[channel] > 220 and sum(pixel) - pixel[channel] < 40, (
                    plan.first,
                    n,
                    x,
                    pixel,
                )

        return base64.b64encode(rendered.read_bytes()).decode()

    first = check_pixels(sections[0], lambda _: (1, 0))
    last = check_pixels(sections[1], lambda _: (2, 2))
    upper.start = 12
    for s in recipes(cut):
        check_pixels(s, lambda n: (1 if 12 <= n < 108 else int(n >= 96) * 2, int(n >= 96) * 2))
    print(
        "Both sides match all 120 frames for simultaneous starts and a delayed top layer, including both section boundaries"
    )
    print(
        "Unchanged opaque and alpha-capable inputs, full frame timing, wrong rate and malformed exclusions passed"
    )

    def with_clicks(path, encoder, rate, seconds, channels=1):
        out = Path(tmp) / uuid4().hex
        # One short impulse per second, at a known point in the source clock.
        subprocess.run(
            [
                "/usr/bin/ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-f",
                "mov",
                "-i",
                str(path),
                "-f",
                "lavfi",
                "-i",
                f"aevalsrc=if(eq(mod(n\\,{rate})\\,{rate // 2})\\,0.8\\,0):s={rate}:d={seconds}",
                "-c:v",
                "copy",
                "-c:a",
                encoder,
                "-ac",
                str(channels),
                "-movie_timescale",
                "48000",
                "-f",
                "mov",
                str(out),
            ],
            check=True,
            timeout=30,
        )
        return out

    assert inspect_movie(with_clicks(bottom, "pcm_s16le", 48000, 4)) is None
    assert inspect_movie(with_clicks(bottom, "pcm_s16le", 48000, 5, 4)) is None
    source = with_clicks(bottom, "pcm_s16le", 48000, 5)
    overlay = with_clicks(top, "aac", 44100, 4, 2)
    for layer, path in ((lower, source), (upper, overlay)):
        info = inspect_movie(path)
        assert info and info.audio, path
        layer.selected().movie = info
        paths[layer.selected().version_id] = path
    upper.start = 0
    audible = recipes(cut)
    assert all(s.renderer == "combined-720-aac-v1" for s in audible)
    first = check_pixels(audible[0], lambda _: (1, 0))
    last = check_pixels(audible[1], lambda _: (2, 2))
    upper.start = 12
    upper.selected().first = 6
    for s in recipes(cut):
        rendered = Path(tmp) / uuid4().hex
        render(s, paths, rendered)
        with rendered.open("rb") as stream:
            fd = stream.fileno()
            samples = array(
                "h",
                codec(
                    "ffmpeg",
                    [
                        "-nostdin",
                        *mov_input(fd),
                        "-vn",
                        "-ac",
                        "1",
                        "-ar",
                        "48000",
                        "-f",
                        "s16le",
                        "-",
                    ],
                    (fd,),
                    1 << 20,
                ),
            )
        expected = [f * 2000 for f in [12, 18, 36, 42, 60, 66, 84, 90, 108] if s.first <= f < s.end]
        assert len(samples) >= (s.end - s.first) * 2000
        hits = [
            i + s.first * 2000
            for i, v in enumerate(samples[: (s.end - s.first) * 2000])
            if abs(v) > 1200
        ]
        assert all(any(abs(i - mark) <= 2 for i in hits) for mark in expected), (
            expected,
            hits[:30],
        )
        assert all(any(abs(i - mark) < 100 for mark in expected) for i in hits), hits[:30]
    print(
        "PCM and AAC clicks, trim, delay, overlap, four-second split, partial tail and rejection of incomplete/multichannel audio passed"
    )
    if globals().get("capture"):
        print(json.dumps([first, last]))
