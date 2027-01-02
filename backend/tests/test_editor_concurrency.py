"""Competing live edits from distinct sessions, against real transaction boundaries."""

import asyncio
from uuid import uuid4

import pytest
from test_access import admin_login, member
from test_groups import settings
from test_mood import BOX
from test_native_editors import channel
from test_projects import create, plan
from test_story import checkpoint
from test_studio import make_sheet, share

from khp.core import Problem


async def test_concurrent_general_editors(studio):
    owner = await admin_login(studio)
    peer, person = await member(studio, owner, "otherwriter")
    space = (await owner.read("bootstrap"))["general_space_id"]
    for kind in ("script", "word", "slides", "sheet"):
        doc = (
            await make_sheet(owner)
            if kind == "sheet"
            else await owner.send_cmd(
                "spaces/" + space + "/documents", {"kind": kind, "title": "Two " + kind}, 201
            )
        )
        await share(owner, doc["id"], person, "edit")
        path = "documents/" + doc["id"]
        initial = (await owner.read(path + "/checkpoints/" + doc["checkpoint_id"]))["content"]
        first = await channel(studio, owner, doc)
        second = await channel(studio, peer, doc)

        def change(label, kind=kind, initial=initial):
            if kind == "sheet":
                return {
                    "operation": "cell.set",
                    "row": initial["rows"][0],
                    "column": initial["columns"][0],
                    "value": label,
                }
            row = initial["entries"][0]
            if kind == "script":
                updated = {**row, "text": label}
            elif kind == "word":
                updated = {**row, "runs": [{"insert": label, "attributes": {}}]}
            else:
                updated = {**row, "body": label}
            return {
                "operation": "writer.splice",
                "after": None,
                "before": None,
                "remove": [row["id"]],
                "entries": [updated],
            }

        replies = await asyncio.gather(
            first(0, change("First")), second(0, change("Second")), return_exceptions=True
        )
        history = await owner.read(path + "/history")
        if kind == "sheet":
            assert len(history) == 2
            assert {row["accepted"]["value"] for row in history} == {"First", "Second"}
            assert history[0]["prior"]["value"] == history[1]["accepted"]["value"]
            latest = history[0]["accepted"]["value"]
        else:
            [error] = [e for e in replies if isinstance(e, Exception)]
            assert isinstance(error, Problem) and error.code == "head_changed"
            assert len(history) == 1
            retry = first if isinstance(replies[0], Exception) else second
            saved = await retry(1, change("First + Second"))
            assert [event["sequence"] for event in saved if event["type"] == "applied"] == [1, 2]
        revision = await checkpoint(owner, path, 2)
        saved = (await peer.read(path + "/checkpoints/" + revision))["content"]
        if kind == "sheet":
            assert next(iter(saved["values"].values()))["value"] == latest
        else:
            assert saved["entries"] == change("First + Second")["entries"]
        await share(owner, doc["id"], person, "remove")
        with pytest.raises(Problem):
            await second(2, change("Revoked"))
        await peer.read(path, 404)
        assert (await owner.read(path))["sequence"] == 2


async def test_concurrent_project_editors(studio):
    admin = await admin_login(studio)
    owner, p = await member(studio, admin, "director")
    peer, q = await member(studio, admin, "artist")
    project = await create(admin, await plan(admin, "Two editors", person_ids=[p, q]))
    tabs = ["writer/mood", "flow/story", "flow/edit"]
    for person in (p, q):
        await settings(
            admin,
            project["project_id"],
            target="participant",
            person_id=person,
            grants=[{"tab": tab, "level": "edit", "create_module": True} for tab in tabs],
        )
    rooms = []
    for family, slot, error in [
        ("writer", "mood", "position_changed"),
        ("flow", "story", "head_changed"),
        ("flow", "edit", "clip_changed"),
    ]:
        group = await owner.send_cmd(
            "spaces/" + project["space_id"] + "/document-groups",
            {"kind": family, "slots": [slot], "title": "Live " + slot},
            201,
        )
        [doc] = group["documents"]
        first = await channel(studio, owner, doc)
        second = await channel(studio, peer, doc)
        path = "documents/" + doc["id"]
        key = str(uuid4())
        if slot == "mood":
            start = {"operation": "mood.text", "id": key, "text": "River", "rectangle": BOX}
            proposals = [
                {"operation": "mood.move", "id": key, "rectangle": {**BOX, "x": x}}
                for x in (160, 240)
            ]
        elif slot == "story":
            start = {"operation": "shot.append", "id": key, "panel": str(uuid4()), "scene": "3"}
            proposals = [
                {
                    "operation": "shot.direction",
                    "id": key,
                    "scene": "3",
                    "direction": {"action": action},
                }
                for action in ("Walk", "Run")
            ]
        else:
            start = {
                "operation": "clip.append",
                "id": key,
                "label": "River",
                "track": 0,
                "start": 0,
            }
            proposals = [
                {"operation": "clip.move", "id": key, "start": x, "track": 0, "version": 1}
                for x in (12, 24)
            ]
        await first(0, start)
        replies = await asyncio.gather(
            first(1, proposals[0]), second(1, proposals[1]), return_exceptions=True
        )
        [failure] = [e for e in replies if isinstance(e, Exception)]
        assert isinstance(failure, Problem) and failure.code == error
        i = 0 if isinstance(replies[0], Exception) else 1
        revision = await checkpoint(owner, path, 2)
        saved = (await peer.read(path + "/checkpoints/" + revision))["content"]
        winner = proposals[1 - i]
        if slot == "story":
            assert saved["shots"][0]["direction"]["action"] == winner["direction"]["action"]
        elif slot == "mood":
            assert saved["nodes"][0]["rectangle"] == winner["rectangle"]
        else:
            assert saved["clips"][0]["start"] == winner["start"]
        retry = {**proposals[i]}
        if slot == "edit":
            retry["version"] = 2
        await (first if i == 0 else second)(2, retry)
        assert len(await peer.read(path + "/history")) == 3
        assert (await owner.read(path + "/checkpoints/" + revision))["content"] == saved
        rooms.append((path, second, retry))
    await settings(
        admin,
        project["project_id"],
        target="participant",
        person_id=q,
        grants=[{"tab": tab, "level": "off"} for tab in tabs],
    )
    for path, remote, retry in rooms:
        with pytest.raises(Problem):
            await remote(3, retry)
        await peer.read(path, 404)
        assert (await owner.read(path))["sequence"] == 3
