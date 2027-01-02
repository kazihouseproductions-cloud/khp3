import asyncio

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, member
from test_media import enqueue, part

from khp import compute
from khp.config import database_url
from khp.core import DB
from khp.worker import claim, finish, process_one, pulse


def test_reserve_includes_measured_low_and_current_sample(monkeypatch):
    monkeypatch.delenv("KHP_INFERENCE_FLOOR_MIB", raising=False)
    assert compute.capacity("embedding", (6000, 0)) == "unmeasured"
    monkeypatch.setenv("KHP_INFERENCE_FLOOR_MIB", "3584")
    assert compute.capacity("text_image", (3584, 0)) == "sufficient"
    assert compute.capacity("text_image", (3583, 0)) == "low"
    assert compute.capacity("reference_image", (5800, 0)) == "low"
    assert compute.capacity("embedding", None) == "unmeasured"
    assert compute.capacity("preview", None) == "sufficient"
    monkeypatch.setenv("KHP_INFERENCE_FLOOR_MIB", "4608")
    assert compute.capacity("reference_image", (4608, 0)) == "sufficient"
    assert compute.capacity("embedding", (1535, 0)) == "low"


async def test_safe_takeover(studio, measured_host):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "artist")
    await b.read("admin/status", 403)
    space = (await a.read("bootstrap"))["general_space_id"]
    uid = (
        await a.send_cmd(
            "uploads", {"space_id": space, "name": "Local.bin", "purpose": "file", "length": 3}, 201
        )
    )["id"]
    await part(a, uid, 0, b"abc")
    await enqueue(a, uid)
    worker = create_async_engine(database_url("WORKER"))

    async def contend():
        try:
            async with worker.begin() as conn:
                return await compute.acquire(DB(conn), "embedding")
        except compute.Busy:
            return None

    try:
        await pulse(worker)
        contenders = await asyncio.gather(*(contend() for _ in range(4)))
        [first] = [x for x in contenders if x]
        status = await a.read("admin/status")
        assert status["compute"] == "reserved" and status["inference_capacity"] == "reference_image"
        assert not await process_one(
            worker, studio[0].state.settings, lambda _: pytest.fail("occupied")
        )
        assert (await a.read("jobs/" + uid))["attempts"] == 0
        async with studio[2].begin() as conn:
            await DB(conn).run("UPDATE ops.compute_slot SET pulse=now()-interval '31 seconds'")
        assert (await a.read("admin/status"))["compute"] == "unconfirmed"
        assert not await contend()
        async with studio[2].begin() as conn:
            await DB(conn).run("UPDATE ops.compute_slot SET until_at=now()-interval '1 second'")
        job = await claim(worker)
        assert job and job.reservation.epoch > first.epoch
        async with first.running(worker), worker.begin() as conn:
            assert not await first.current(DB(conn))
        assert not await contend()
        async with studio[2].begin() as conn:
            await DB(conn).run("UPDATE ops.compute_slot SET until_at=now()-interval '1 second'")
        later = await contend()
        assert later and later.epoch > job.reservation.epoch
        await finish(worker, job, None, "obsolete")
        assert (await a.read("uploads/" + uid))["state"] == "verifying"
        async with later.running(worker):
            assert (await a.read("admin/status"))["compute"] == "reserved"
        assert (await a.read("admin/status"))["compute"] == "idle"
    finally:
        await worker.dispose()


async def test_pressure_disallows_inference_but_leaves_claims_safe(
    studio, measured_host, monkeypatch
):
    worker = create_async_engine(database_url("WORKER"))
    try:
        monkeypatch.setenv("KHP_INFERENCE_FLOOR_MIB", "3000")
        async with worker.begin() as conn:
            with pytest.raises(compute.Busy):
                await compute.acquire(DB(conn), "text_image")
            token = await compute.acquire(DB(conn), "embedding")
        async with token.running(worker):
            monkeypatch.setattr(compute, "memory", lambda: (4096, 500000))
            async with asyncio.timeout(12):
                while not token.pressure:
                    await asyncio.sleep(0.2)
            assert not token.lost
            token.uncertain = True
        async with worker.begin() as conn:
            with pytest.raises(compute.Busy):
                await compute.acquire(DB(conn), "preview")
    finally:
        await worker.dispose()
