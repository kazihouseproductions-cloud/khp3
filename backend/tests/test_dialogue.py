import asyncio
from dataclasses import replace
from uuid import uuid4

import pytest
from test_access import admin_login, member

from khp import compute, dialogue
from khp.core import DB, Problem


async def test_preview_consent_privacy_and_panel_close(studio, monkeypatch):
    app = studio[0]
    admin = await admin_login(studio)
    staff, _ = await member(studio, admin, "draft.artist")
    caps = await admin.read("ai/capabilities")
    assert caps["chat_models"] == []
    request = {
        "panel_id": caps["panel_id"],
        "provider": "openai",
        "prompt": "Name a film about rain.",
    }
    await admin.send_cmd("ai/chat", request, 403)
    with pytest.raises(ValueError):
        replace(app.state.settings, staging_openai=True)
    app.state.settings = replace(
        app.state.settings, origin="http://localhost:4385", staging_openai=True, local_chat=True
    )
    assert (await admin.read("ai/capabilities"))["chat_models"] == ["qwen", "openai"]
    other = await staff.read("ai/capabilities")
    assert other["chat_models"] == ["qwen"]
    await staff.send_cmd(
        "ai/chat", dict(request, panel_id=other["panel_id"], external_consent=True), 403
    )
    await admin.send_cmd("ai/chat", request, 422)
    await admin.send_cmd("ai/chat", dict(request, provider="qwen", external_consent=True), 422)
    await admin.send_cmd("ai/chat", dict(request, external_consent=True, task_id=str(uuid4())), 422)
    for prompt in (
        "password details",
        "sk-" + "z" * 28,
        "mail user@example.org",
        "https://example.org",
        "  ",
    ):
        await admin.send_cmd("ai/chat", dict(request, external_consent=True, prompt=prompt), 422)

    seen = []
    entered = asyncio.Event()
    finish = asyncio.Event()

    async def fake(path, body, result):
        seen.append((path, body.model_dump()))
        if path == dialogue.WORKER:
            entered.set()
            await finish.wait()
        return result(answer="Fictional film")

    monkeypatch.setattr(dialogue, "call", fake)
    rid = str(uuid4())
    external = dict(request, external_consent=True)
    assert (await admin.send_cmd("ai/chat", external, rid=rid))["answer"] == "Fictional film"
    await admin.send_cmd("ai/chat", external, 409, rid=rid)
    assert seen == [(dialogue.EXTERNAL, {"prompt": request["prompt"]})]
    local = dict(request, provider="qwen")
    late = asyncio.create_task(admin.send_cmd("ai/chat", local, 410))
    await asyncio.wait_for(entered.wait(), 4)
    try:
        await admin.send_cmd("ai/chat", local, 429)
        await admin.send_cmd("ai/ask", {"panel_id": caps["panel_id"], "action": "close"})
    finally:
        finish.set()
    await late
    assert seen[-1] == (dialogue.WORKER, {"prompt": request["prompt"]})
    assert len(seen) == 2


async def test_slot_and_failure(studio, measured_host, monkeypatch):
    engine = studio[2]
    assert compute.capacity("chat", (3071, 1)) == "low"
    assert compute.capacity("chat", (3072, 1)) == "sufficient"

    async def local(path, body, result):
        assert path == dialogue.LOCAL
        async with engine.begin() as conn:
            row = await DB(conn).one("SELECT kind FROM ops.compute_slot")
            assert row["kind"] == "chat"
            with pytest.raises(compute.Busy):
                await compute.acquire(DB(conn), "embedding")
        return result(answer="Synthetic")

    monkeypatch.setattr(dialogue, "call", local)
    prompt = dialogue.Input(prompt="Short film idea")
    reply = await dialogue.dispatch(prompt.model_dump_json().encode(), asyncio.Lock(), engine)
    assert dialogue.Output.model_validate_json(reply).answer == "Synthetic"
    async with engine.begin() as conn:
        assert (await DB(conn).one("SELECT kind FROM ops.compute_slot"))["kind"] is None

    async def failed(path, body, result):
        assert path == dialogue.WORKER
        raise OSError("provider text")

    monkeypatch.setattr(dialogue, "call", failed)
    with pytest.raises(Problem, match="chat_unavailable"):
        await dialogue.generate("qwen", prompt)
