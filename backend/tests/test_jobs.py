from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_media import enqueue, part
from test_projects import create, plan

from khp.config import database_url
from khp.core import DB
from khp.worker import Invalid, process_one, pulse, reclaim


async def test_service_and_jobs(studio):
    app, _, owner = studio
    a = await admin_login(studio)
    b, _ = await member(studio, a, "editor")
    await b.read("admin/status", 403)
    initial = await a.read("admin/status")
    assert initial["worker"] == "unknown"
    assert initial["wal"] == "disabled" and initial["last_wal"] is None
    assert initial["last_snapshot"] is None and initial["backup"] == "unknown"
    worker = create_async_engine(database_url("WORKER"))
    try:
        await pulse(worker)
        assert (await a.read("admin/status"))["worker"] == "recent"
        space = (await b.read("bootstrap"))["general_space_id"]
        upload = await b.send_cmd(
            "uploads",
            {"purpose": "file", "space_id": space, "name": "Private.txt", "length": 6},
            201,
        )
        key = upload["id"]
        route = "jobs/" + key
        await b.read(route, 404)
        await part(b, key, 0, b"Sample")
        await enqueue(b, key)
        assert (await b.read(route))["state"] == "queued"
        await a.read(route, 404)

        def missing(_):
            raise OSError("scanner unavailable")

        await process_one(worker, app.state.settings, missing)
        info = await b.read(route)
        assert info["state"] == "waiting" and info["attempts"] == 1 and info["next_attempt"]
        async with owner.begin() as conn:
            await DB(conn).run("UPDATE ops.worker_contact SET last_seen=now()-interval '5 minutes'")
        summary = await a.read("admin/status")
        assert (
            summary["worker"] == "stale" and summary["inspection_wait"] == summary["pending"] == 1
        )
        assert (
            key not in str(summary)
            and "Private.txt" not in str(summary)
            and space not in str(summary)
        )
        assert summary["storage"] == "above_reserve" and summary["backup"] == "unknown"
        await b.read("admin/jobs", 403)
        jobs = await a.read("admin/jobs?state=waiting")
        assert len(jobs) == 1 and jobs[0]["retryable"] and key not in str(jobs)
        assert "Private.txt" not in str(jobs) and space not in str(jobs)
        path = "admin/jobs/" + jobs[0]["id"] + "/retry"
        request = {"base_version": jobs[0]["version"], "reason": "Scanner service restarted"}
        await b.send_cmd(path, request, 403)
        await a.send_cmd(path, {**request, "base_version": "2"}, 409)
        rid = str(uuid4())
        receipt = await a.send_cmd(path, request, rid=rid)
        assert receipt == await a.send_cmd(path, request, rid=rid)
        await a.send_cmd(path, request, 409)
        assert await process_one(worker, app.state.settings, lambda _: None)
        assert (await b.read(route))["state"] == "published"
        assert not await a.read("admin/jobs")
        await a.send_cmd(path, request, 409)
    finally:
        await worker.dispose()


async def test_no_retry_for_invalid_or_revoked_source(studio):
    app, _, _ = studio
    a = await admin_login(studio)
    b, person = await member(studio, a, "contributor")
    project = await create(a, await plan(a, "Film", person_ids=[person]))

    async def grant(allowed):
        await confirm(
            a,
            await review(
                a,
                kind="entry.grants",
                person_id=person,
                project_id=project["project_id"],
                upload=allowed,
            ),
        )

    await grant(True)
    worker = create_async_engine(database_url("WORKER"))

    def unavailable(_):
        raise OSError("offline")

    def reject(_):
        raise Invalid("quarantined")

    async def send(name, scanner):
        item = await b.send_cmd(
            "uploads",
            {"space_id": project["space_id"], "purpose": "file", "name": name, "length": 4},
            201,
        )
        await part(b, item["id"], 0, b"test")
        await enqueue(b, item["id"])
        assert await process_one(worker, app.state.settings, scanner)

    async def reject_retry(job):
        await a.send_cmd(
            "admin/jobs/" + job["id"] + "/retry",
            {"base_version": job["version"], "reason": "Try again"},
            409,
        )

    try:
        await send("Bad", reject)
        await reclaim(worker, app.state.settings)
        failed = (await a.read("admin/jobs?state=failed"))[0]
        assert not failed["retryable"]
        await reject_retry(failed)
        await send("Waiting", unavailable)
        waiting = (await a.read("admin/jobs?state=waiting"))[0]
        await grant(False)
        await reject_retry(waiting)
        await grant(True)
        await send("Waiting", lambda _: None)
        await reject_retry(waiting)
    finally:
        await worker.dispose()
