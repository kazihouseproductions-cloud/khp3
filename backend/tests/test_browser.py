"""Real HTTPS Chrome integration. Run from backend after building the connected client."""

import asyncio
import base64
import json
import os
import re
import shutil
import socket
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

import pytest
import uvicorn
from sqlalchemy.ext.asyncio import create_async_engine

from khp.app import create_app
from khp.config import Settings, database_url
from khp.core import DB
from khp.exports import process_export
from khp.ingest import record
from khp.operator import bind_cashbook
from khp.reader_wire import Key
from khp.security import register, temporary
from khp.worker import process_one


@pytest.mark.skipif(
    os.getenv("KHP_ORIGINAL_TEST") != "1", reason="requires Chrome and the original Portal build"
)
async def test_original_portal(studio, tmp_path, monkeypatch):
    async with studio[2].begin() as conn:
        db = DB(conn)
        owner = (await db.one("SELECT id FROM org.people"))["id"]
        workspace = (await db.one("SELECT id FROM org.workspaces"))["id"]
        await db.scope(workspace, owner)
        role = (await db.one("SELECT id FROM org.roles WHERE key='contributor'"))["id"]
        account = await register(db, uuid4(), "example.member", "Studio Member", role, False)
        initial, _ = await temporary(db, account, owner)
    sample = None
    if encoder := os.getenv("KHP_TEST_FFMPEG"):
        from khp.probe import Movie

        movie = tmp_path / "Sample.mp4"
        await asyncio.to_thread(
            subprocess.run,
            [
                encoder,
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=640x360:rate=24:duration=2",
                "-c:v",
                "libx264",
                "-threads",
                "2",
                "-crf",
                "22",
                "-pix_fmt",
                "yuv420p",
                "-colorspace",
                "bt709",
                "-color_primaries",
                "bt709",
                "-color_trc",
                "bt709",
                "-video_track_timescale",
                "12288",
                "-movflags",
                "faststart",
                "-an",
                str(movie),
            ],
            check=True,
        )
        sample = movie.read_bytes()

        def inspect_sample(path):
            if path.read_bytes() == sample:
                return Movie(
                    codec="h264",
                    pixel_format="yuv420p",
                    color="bt709",
                    width=640,
                    height=360,
                    time_scale=12288,
                    frames=48,
                    audio=False,
                    alpha=False,
                )
            return inspect_title_sample(path)

        monkeypatch.setattr("khp.worker.inspect_movie", inspect_sample)
        monkeypatch.setattr("khp.worker.inspect_sound", inspect_audio_sample)
    args = [
        studio[1],
        initial,
        COMPARE_CHIPS,
        base64.b64encode(sample).decode() if sample else None,
    ]
    with TemporaryDirectory(dir=tmp_path) as profile:
        if os.getenv("KHP_ORIGINAL_RESTART") == "1":
            args.append(profile)
        await run_browser(studio, tmp_path, "original.e2e.mjs", args, sample=sample)
    async with studio[2].connect() as conn:
        row = await DB(conn).one(
            """SELECT p.description, f.label, t.version,
              (SELECT count(*) FROM space.phases WHERE project_id=p.id) phases,
              (SELECT count(*) FROM space.project_rules WHERE project_id=p.id AND ended_at IS NULL) grants,
              (SELECT count(*) FROM work.task_history WHERE task_id=t.id) edits
            FROM space.projects p JOIN work.tasks t ON t.project_id=p.id
            JOIN space.phases f ON t.phase_id=f.id
            WHERE p.name='Alif production' AND t.title='Refine eyelid blink animation'"""
        )
        assert row["description"] == "Timing and final review"
        assert row["label"] == "In progress" and row["version"] == 3
        assert row["phases"] == 4 and row["grants"] == 1 and row["edits"] == 3


def inspect_title_sample(path: Path):
    from khp.probe import Movie, inspect_still_video

    if path.stat().st_size > 512 * 1024 or path.read_bytes()[:4] != b"\x1a\x45\xdf\xa3":
        return None
    # Prefer real local probes when provided. The standard browser-only suite
    # has a deterministic metadata fixture like its synthetic H.264 sample.
    if not (os.environ.get("KHP_TEST_FFMPEG") and os.environ.get("KHP_TEST_FFPROBE")):
        return Movie(
            codec="vp9",
            container="webm",
            pixel_format="yuv420p",
            width=640,
            height=360,
            time_scale=1000,
            frames=120,
            audio=False,
            alpha=True,
            color="unspecified",
        )

    return inspect_still_video(3, fixture_codec(path))


def inspect_audio_sample(path: Path):
    from khp.probe import Sound, sound_metadata

    data = path.read_bytes()
    if len(data) != 48044 or data[:4] != b"RIFF":
        return None
    if not (os.environ.get("KHP_TEST_FFMPEG") and os.environ.get("KHP_TEST_FFPROBE")):
        return Sound(codec="pcm_s16le", container="wav", samples=72000)
    return sound_metadata(3, data[:12], fixture_codec(path))


def fixture_codec(path):
    def run(program, args, fds, limit):
        assert fds == (3,)
        binary = os.environ["KHP_TEST_" + program.upper()]
        result = subprocess.run(
            [
                binary,
                "-v",
                "error",
                *[str(path) if arg == "/proc/self/fd/3" else arg for arg in args],
            ],
            capture_output=True,
            timeout=25,
            check=True,
        ).stdout
        if not result or len(result) >= limit:
            raise ValueError()
        return result

    return run


# Two 12 × 12 solid color chips for the original Compare workflow.
COMPARE_CHIPS = {
    "Cyan.png": "iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAEklEQVR4nGNgCGghjEYVDUZFACcFd0EsF/YuAAAAAElFTkSuQmCC",
    "Orange.png": "iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAE0lEQVR4nGN4VcNLEDGMKhqMigCBR9CxvJASlgAAAABJRU5ErkJggg==",
}


async def verify_original_upload(app, owner, *, drawing=False, sample=None):
    """Accept only synthetic upload fixtures and the isolated 640×360 pencil pass."""
    expected = {"Timing.txt": b"12 pencil frames", "Reference.txt": b"Pencil reference"}
    revisions = iter([b"River timing v1", b"River timing v2"])
    if sample:
        expected["Sample.mp4"] = sample
        expected["S01_SH001.mp4"] = sample
        expected["BTS.mp4"] = sample
        expected["Second.mp4"] = sample
        expected["Master.mp4"] = sample
        expected["Source.txt"] = b"Verified synthetic project document."
    expected.update({k: base64.b64decode(v) for k, v in COMPARE_CHIPS.items()})
    if drawing:
        expected["frames.txt"] = b"12 pencil frames"
        expected["reference.txt"] = b"12 pencil frames"
        expected["Studio.pdf"] = Path(__file__).with_name("original-pages.pdf").read_bytes()
        for label in ("Board.png", "Window.png", "Board-note.png", "Set-photo.png", "Gallery.png"):
            expected[label] = expected["Cyan.png"]
    worker = create_async_engine(database_url("WORKER"))
    try:
        async with owner.connect() as conn:
            while expected or drawing:
                pending = await DB(conn).optional(
                    "SELECT name FROM media.upload_sessions WHERE state='verifying' LIMIT 1"
                )
                await conn.rollback()
                if not pending:
                    await asyncio.sleep(0.2)
                    continue
                name = pending["name"]
                content = (
                    next(revisions)
                    if drawing and name == "Delivery.txt"
                    # The project edit and the private General edit each upload the same clip.
                    else expected.get(name)
                    if drawing and name in {"Sample.mp4", "frames.txt", "reference.txt"}
                    else expected.pop(name, None)
                )
                title_upload = bool(re.fullmatch(r"Title(?:-[0-9a-f-]{36})?\.still\.webm", name))
                crop = bool(re.fullmatch(r"crop-[0-9a-f-]{36}\.png", name))
                if content is None:
                    assert drawing and (
                        crop
                        or re.fullmatch(r"Art-[0-9a-f-]{36}\.png", name)
                        or title_upload
                        or name == "Sketch.png"
                        or name in {"Test tone.wav", "Board tone.wav"}
                    )

                def check_fixture(
                    path: Path,
                    fixture=content,
                    title=title_upload,
                    tone=name in {"Test tone.wav", "Board tone.wav"},
                    region=crop,
                    sketch=name == "Sketch.png",
                ):

                    data = path.read_bytes()
                    if fixture is not None:
                        assert data == fixture
                    elif region:
                        assert data[:16] == bytes.fromhex("89504e470d0a1a0a0000000d49484452")
                        assert len(data) < 4096
                        assert 1 <= int.from_bytes(data[16:20], "big") <= 12
                        assert 1 <= int.from_bytes(data[20:24], "big") <= 12
                    elif sketch:
                        assert data[:16] == bytes.fromhex("89504e470d0a1a0a0000000d49484452")
                        assert len(data) < 512 * 1024
                        assert 1 <= int.from_bytes(data[16:20], "big") <= 1280
                        assert 1 <= int.from_bytes(data[20:24], "big") <= 900
                    elif tone:
                        assert len(data) == 48044 and data[:4] == b"RIFF" and data[8:12] == b"WAVE"
                    elif title:
                        assert len(data) < 512 * 1024 and data[:4] == b"\x1a\x45\xdf\xa3"
                    else:
                        assert len(data) < 128 * 1024
                        assert data[:24] == bytes.fromhex(
                            "89504e470d0a1a0a0000000d494844520000028000000168"
                        )

                assert await process_one(worker, app.state.settings, check_fixture)
    finally:
        await worker.dispose()


async def verify_image_queue(app, owner):
    # The transfer cancellation check needs to see a queued job. Start only after that check.
    async with owner.connect() as conn:
        while True:
            count = await DB(conn).one(
                "SELECT count(*) n FROM media.upload_sessions WHERE name='Demo_003.png' AND state='verifying'"
            )
            if count["n"]:
                break
            await conn.rollback()
            await asyncio.sleep(0.5)
    worker = create_async_engine(database_url("WORKER"))
    try:
        while await process_one(worker, app.state.settings, lambda _: None):
            pass
        while not await process_export(worker, app.state.settings):
            await asyncio.sleep(0.4)
    finally:
        await worker.dispose()


@pytest.mark.skipif(
    os.getenv("KHP_BROWSER_TEST") != "1",
    reason="enable KHP_BROWSER_TEST with Chrome and Playwright",
)
async def test_connected(studio, tmp_path):
    import secrets

    from pydantic import SecretStr
    from test_image_sequences import picture
    from test_readers import packet, punch, scan

    async with studio[2].begin() as conn:
        db = DB(conn)
        person = uuid4()
        workspace = (await db.one("SELECT id FROM org.workspaces"))["id"]
        await db.scope(workspace, person)
        role = (await db.one("SELECT id FROM org.roles WHERE key='contributor'"))["id"]
        account = await register(db, person, "example.cash", "Synthetic bookkeeper", role, False)
        owner = await bind_cashbook(db, account)
        device = Key(reader_id=uuid4(), token=SecretStr(secrets.token_urlsafe(32)))
        await db.run(
            """INSERT INTO attendance.readers(workspace_id,id,office,serial,enabled)
            VALUES(:w,:r,'Ogopogo',:serial,true)""",
            w=workspace,
            r=device.reader_id,
            serial=str(device.reader_id),
        )
        reading = scan(device)
        await record(db, packet(reading, punch("000781")))
        await record(db, packet(reading, ordinal=1, marker="complete"))
    await run_browser(
        studio,
        tmp_path,
        "connected.e2e.mjs",
        [studio[1], owner, base64.b64encode(picture()).decode()],
    )


@pytest.mark.skipif(os.getenv("KHP_BROWSER_TEST") != "1", reason="requires Chrome")
async def test_panel(studio, tmp_path):
    from test_access import confirm, review
    from test_bindings import upload
    from test_groups import settings
    from test_image_sequences import picture
    from test_story import artist, checkpoint, room_for

    from khp.core import COOKIE

    a, b, c, project, doc = await artist(studio)
    p = (await b.read("session"))["person_id"]
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=p, project_id=project["project_id"], upload=True
        ),
    )
    await settings(
        a,
        project["project_id"],
        target="participant",
        person_id=p,
        grants=[{"tab": "flow/story", "level": "edit", "upload": True}],
    )
    edit = await room_for(studio, b, doc)
    await edit("shot.append", str(uuid4()), scene="1", panel=str(uuid4()))
    await checkpoint(b, "documents/" + doc["id"], 1)
    await upload(studio, b, project["space_id"], "Panel.png", picture())
    await run_browser(
        studio, tmp_path, "panel.e2e.mjs", [doc["id"], COOKIE, b.cookies[COOKIE], c.cookies[COOKIE]]
    )


@pytest.mark.skipif(
    os.getenv("KHP_PLAYBACK_TEST") != "1", reason="requires offline worker and Chrome"
)
async def test_cut(studio, tmp_path, monkeypatch):
    from container_probe import rehearse
    from test_playback import setup_cut

    from khp.core import COOKIE
    from khp.preview_worker import process_preview

    a, b, _item, doc, body, url, _cut = await setup_cut(studio, monkeypatch)
    # Cross the Windows/Linux test boundary with verified synthetic sections only.
    parts = await asyncio.to_thread(rehearse)

    def supply(section, sources, target):
        data = parts[section.first // 96]
        return target.write_bytes(data)

    monkeypatch.setattr("khp.preview_worker.render", supply)
    worker = create_async_engine(database_url("WORKER"))
    try:
        plan = await b.send_cmd(url, body, 201)
        for _ in parts:
            assert await process_preview(worker, studio[0].state.settings)
    finally:
        await worker.dispose()
    [last] = await b.read("playback-plans/" + plan["id"] + "/manifest?first=96")
    await run_browser(
        studio,
        tmp_path,
        "cut.e2e.mjs",
        [doc["id"], COOKIE, b.cookies[COOKIE], a.cookies[COOKIE], last["id"]],
    )


@pytest.mark.skipif(os.getenv("KHP_BROWSER_TEST") != "1", reason="requires Chrome")
async def test_mood(studio, tmp_path, measured_host):
    from test_mood import allow, setup_mood

    from khp.core import COOKIE

    a, b, c, item, doc = await setup_mood(studio)
    await allow(a, b, item)
    await run_browser(
        studio, tmp_path, "mood.e2e.mjs", [doc["id"], COOKIE, b.cookies[COOKIE], c.cookies[COOKIE]]
    )


@pytest.mark.skipif(os.getenv("KHP_BROWSER_TEST") != "1", reason="requires Chrome")
async def test_device_drafts(studio, tmp_path):
    from test_access import admin_login, member
    from test_projects import create, plan

    from khp.core import COOKIE

    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "receiver")
    project = await create(a, await plan(a, "Sky", person_ids=[p, q]))
    task = await a.send_cmd(
        "spaces/" + project["space_id"] + "/tasks",
        {"title": "Blue", "owner_id": p, "helper_ids": [q]},
        201,
    )
    direct = await b.send_cmd("conversations/direct", {"recipient_id": q})
    await run_browser(
        studio,
        tmp_path,
        "drafts.e2e.mjs",
        [task["id"], direct["id"], COOKIE, b.cookies[COOKIE], c.cookies[COOKIE]],
    )
    assert (await a.read("tasks/" + task["id"]))["title"] == "Offline sky"
    assert len(await c.read("conversations/" + direct["id"] + "/messages")) == 1


@pytest.mark.skipif(os.getenv("KHP_BROWSER_TEST") != "1", reason="requires Chrome")
async def test_sheet_recovery(studio, tmp_path):
    from test_access import admin_login, member
    from test_studio import make_sheet, share

    from khp.core import COOKIE

    a = await admin_login(studio)
    b, _ = await member(studio, a, "author")
    c, person = await member(studio, a, "peer")
    sheet = await make_sheet(b, "Night shift")
    await share(b, sheet["id"], person, "edit")
    await run_browser(
        studio,
        tmp_path,
        "sheet-recovery.e2e.mjs",
        [sheet["id"], COOKIE, b.cookies[COOKIE], c.cookies[COOKIE]],
    )
    history = await c.read("documents/" + sheet["id"] + "/history")
    assert len(history) == 3
    assert [i["accepted"]["value"] for i in sorted(history, key=lambda i: i["sequence"])] == [
        "Offline drawing",
        "Second cell",
        "Uncertain reply",
    ]


async def synthetic_images(app):
    from test_mood import sample

    from khp.image_worker import process_image

    async def synthetic(request, pixels):
        assert request.instruction == "Quiet room" and not pixels
        return sample()

    worker = create_async_engine(database_url("WORKER"))
    try:
        while not await process_image(worker, app.state.settings, synthetic):
            await asyncio.sleep(0.35)
    finally:
        await worker.dispose()


@pytest.mark.skipif(os.getenv("KHP_BROWSER_TEST") != "1", reason="requires Chrome")
async def test_office(studio, tmp_path):
    from test_access import admin_login, confirm, member, review
    from test_auth import SECRET
    from test_bindings import upload
    from test_image_sequences import picture
    from test_projects import create, plan

    from khp.core import COOKIE

    a = await admin_login(studio)
    admin = (await a.read("session"))["person_id"]
    b, p = await member(studio, a, "illustrator", supervisor=admin)
    await member(studio, a, "artist", supervisor=admin)
    item = await create(a, await plan(a, "Film", person_ids=[p]))
    await confirm(
        a,
        await review(
            a, kind="entry.grants", person_id=p, project_id=item["project_id"], upload=True
        ),
    )
    await upload(studio, b, item["space_id"], "Day.png", picture())
    await run_browser(
        studio,
        tmp_path,
        "office.e2e.mjs",
        [COOKIE, a.cookies[COOKIE], b.cookies[COOKIE], p, item["project_id"], SECRET],
    )


async def office_jobs(app):
    worker = create_async_engine(database_url("WORKER"))
    try:
        while True:
            await process_one(worker, app.state.settings, lambda path: None)
            await process_export(worker, app.state.settings)
            await asyncio.sleep(0.3)
    finally:
        await worker.dispose()


async def run_browser(studio, tmp_path, script, args, *, sample=None):
    if script == "original.e2e.mjs":
        static = Path(os.environ.get("KHP_PORTAL_OUT", "static")).resolve()
    else:
        # These historical scripts use screens unique to the previous shell.
        # Never publish that shell to serve a test.
        previous = os.environ.get("KHP_LEGACY_TEST_OUT")
        if not previous:
            pytest.fail(
                "Set KHP_LEGACY_TEST_OUT to a retained test-only build for this historical scenario"
            )
        static = Path(previous).resolve()
    journal_key = tmp_path / "journal.bin"
    journal_key.write_bytes(os.urandom(32))
    openssl = shutil.which("openssl") or (
        "C:/Program Files/Git/usr/bin/openssl.exe" if sys.platform == "win32" else "openssl"
    )
    key, cert = tmp_path / "test.key", tmp_path / "test.crt"
    await asyncio.to_thread(
        subprocess.run,
        [
            openssl,
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            str(key),
            "-out",
            str(cert),
            "-days",
            "1",
            "-subj",
            "/CN=localhost",
        ],
        check=True,
        stderr=subprocess.PIPE,
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        origin = f"https://127.0.0.1:{sock.getsockname()[1]}"
        app = create_app(
            Settings(
                database_url(),
                origin,
                storage=studio[0].state.settings.storage,
                reserve_floor=0,
                journal_key_file=str(journal_key),
                static=static,
                text_image_profile="b" * 64 if script == "mood.e2e.mjs" else None,
            )
        )
        server = uvicorn.Server(
            uvicorn.Config(
                app,
                ssl_keyfile=str(key),
                ssl_certfile=str(cert),
                access_log=False,
                log_level="error",
                proxy_headers=False,
            )
        )
        task = asyncio.create_task(server.serve(sockets=[sock]))
        worker = (
            asyncio.create_task(verify_original_upload(app, studio[2], drawing=True, sample=sample))
            if script == "original.e2e.mjs"
            else asyncio.create_task(
                synthetic_images(app)
                if script == "mood.e2e.mjs"
                else office_jobs(app)
                if script == "office.e2e.mjs"
                else verify_image_queue(app, studio[2])
            )
        )
        try:
            while not server.started:
                if task.done():
                    await task
                    pytest.fail("HTTPS service not running")
                await asyncio.sleep(0.05)
            await asyncio.to_thread(
                subprocess.run,
                ["node", str(Path(__file__).with_name(script)), origin],
                input=json.dumps(args),
                text=True,
                check=True,
                # The full original walkthrough includes seven editors and browser restarts.
                timeout=1800 if script == "original.e2e.mjs" else 360,
            )
        finally:
            server.should_exit = True
            if not worker.done():
                worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)
            await task
            if not worker.cancelled():
                worker.result()
