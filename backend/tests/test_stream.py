import asyncio
from hashlib import sha256

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from test_access import admin_login, confirm, member, review
from test_media import enqueue, part
from test_projects import create, plan

from khp import files
from khp.config import database_url
from khp.worker import process_one


@pytest.mark.parametrize("lost", ["project", "session"])
async def test_revoked_while_sending(studio, monkeypatch, lost):
    app = studio[0]
    admin = await admin_login(studio)
    b, person = await member(studio, admin, "artist")
    project = await create(admin, await plan(admin, "Shot", person_ids=[person]))
    target = project["project_id"]
    await confirm(
        admin,
        await review(admin, kind="entry.grants", project_id=target, person_id=person, upload=True),
    )
    data = b"Frame" * 200000
    upload = await b.send_cmd(
        "uploads",
        {
            "name": "shot.mov",
            "space_id": project["space_id"],
            "purpose": "file",
            "length": len(data),
            "sha256": sha256(data).hexdigest(),
        },
        201,
    )
    await part(b, upload["id"], 0, data)
    await enqueue(b, upload["id"])
    worker = create_async_engine(database_url("WORKER"))
    try:
        await process_one(worker, app.state.settings, lambda path: None)
    finally:
        await worker.dispose()
    published = await b.read("uploads/" + upload["id"])
    path = f"files/{published['file_id']}/versions/{published['version_id']}/content"
    monkeypatch.setattr(files, "RECHECK_BYTES", 262144)
    assert (await b.get(path)).content == data
    stopped = asyncio.Event()
    resume = asyncio.Event()
    real = files.can_continue

    async def waiting(*args):
        stopped.set()
        await asyncio.wait_for(resume.wait(), 12)
        return await real(*args)

    monkeypatch.setattr(files, "can_continue", waiting)
    request = asyncio.create_task(b.get(path, headers={"Range": "bytes=0-899999"}))
    await asyncio.wait_for(stopped.wait(), 10)
    try:
        if lost == "project":
            await confirm(
                admin,
                await review(
                    admin,
                    kind="project.rules",
                    project_id=target,
                    person_id=person,
                    scope="node",
                    effect="exclude",
                ),
            )
        else:
            await b.send_cmd("session/logout")
    finally:
        resume.set()
    with pytest.raises(ConnectionAbortedError, match="Transfer authorization ended"):
        await request
    await b.read(path, 404 if lost == "project" else 401)
