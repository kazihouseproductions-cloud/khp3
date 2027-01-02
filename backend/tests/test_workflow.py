import asyncio
from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan


async def test_briefs_and_board(studio):
    admin = await admin_login(studio)
    artist, person = await member(studio, admin, "artist")
    first = await create(admin, await plan(admin, "Film", person_ids=[person]))
    foreign = await create(admin, await plan(admin, "Second"))
    outside = "projects/" + foreign["project_id"]
    project = "projects/" + first["project_id"]
    brief = project + "/brief"
    proposal = {"base_version": None, "text": "Daylight"}
    await artist.read(outside + "/brief", 404)
    await artist.send_cmd(brief + "/versions", proposal, 403)
    assert await artist.read(brief) is None
    rid = str(uuid4())
    published = await admin.send_cmd(brief + "/versions", proposal, 201, rid)
    assert (await artist.read(brief)) == published
    results = await asyncio.gather(
        *[
            admin.post(
                brief + "/versions",
                json={"base_version": "1", "text": value},
                headers={"X-Request-ID": str(uuid4())},
            )
            for value in ["Twilight", "Night"]
        ]
    )
    assert sorted(r.status_code for r in results) == [201, 409]
    assert await admin.send_cmd(brief + "/versions", proposal, 201, rid) == published
    assert (await admin.read(brief + "?version=1"))["text"] == "Daylight"
    assert (await artist.read(brief))["version"] == "2"
    await artist.read(brief + "?version=3", 404)
    config = project + "/workflow"

    def change(board):
        return {
            "base_version": board["version"],
            "occupancy": board["occupancy"],
            "remap": [],
            "phases": [{k: v for k, v in col.items() if k != "tasks"} for col in board["phases"]],
        }

    initial = change(await artist.read(config))
    await artist.send_cmd(config, initial, 403, method="PUT")
    foreign_phase = (await admin.read(outside + "/workflow"))["phases"][0]["id"]
    create_path = "spaces/" + first["space_id"] + "/tasks"
    tasks = [
        await admin.send_cmd(create_path, {"title": title, "owner_id": person}, 201)
        for title in ["Key", "Color"]
    ]
    await admin.send_cmd(config, initial, 409, method="PUT")
    edit = change(await admin.read(config))
    todo, work, finish = edit["phases"]
    revised = [work, {**todo, "id": None, "label": "Light"}, finish]
    edit["phases"] = revised
    await admin.send_cmd(config, edit, 422, method="PUT")
    edit["remap"] = [{"source": todo["id"], "destination_index": 2}]
    await admin.send_cmd(config, edit, 409, method="PUT")
    edit["remap"][0]["destination_index"] = 1
    await admin.send_cmd(
        config, {**edit, "phases": [work, {**work, "id": None}, finish]}, 422, method="PUT"
    )
    await admin.send_cmd(
        config,
        {**edit, "phases": [work, {**work, "id": None, "label": "Light", "finish": True}, finish]},
        422,
        method="PUT",
    )
    assert change(await admin.read(config)) == {**initial, "occupancy": edit["occupancy"]}
    key = str(uuid4())
    saved = await admin.send_cmd(config, edit, rid=key, method="PUT")
    assert saved["version"] == "2" and saved["phases"][1]["tasks"] == 2
    assert await admin.send_cmd(config, edit, rid=key, method="PUT") == saved
    for item in tasks:
        task = "tasks/" + item["id"]
        current = await artist.read(task)
        assert current["version"] == "2" and current["phase_id"] == saved["phases"][1]["id"]
        assert not current["completed_at"]
        assert any(row["action"] == "saveWorkflow" for row in await artist.read(task + "/history"))
    target = "tasks/" + tasks[0]["id"] + "/moves"
    move = {"base_version": "2", "workflow_version": "2", "phase_id": work["id"]}
    await artist.send_cmd(target, move, 403)
    await admin.send_cmd(target, {**move, "workflow_version": "1"}, 409)
    await admin.send_cmd(target, {**move, "phase_id": foreign_phase}, 404)
    await admin.send_cmd(target, {**move, "phase_id": finish["id"]}, 409)
    result = await admin.send_cmd(target, move)
    assert result["phase_id"] == work["id"] and result["delivery"] is None
    await admin.send_cmd(target, move, 409)
