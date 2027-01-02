"""Regression tests for the original directory and task form on real PostgreSQL."""

from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan


async def test_original_directory(studio):
    a = await admin_login(studio)
    b, person = await member(studio, a, "designer")
    other, _ = await member(studio, a, "outside", "freelancer")
    root = await create(a, await plan(a, "Production", person_ids=[person], description="Layout"))
    child = await create(a, await plan(a, "Private", root["project_id"]))
    path = "projects?purpose=directory&scope=all"
    assert await other.read(path) == []
    visible = await b.read(path)
    assert len(visible) == 1 and visible[0]["name"] == "Production"
    assert "Private" not in str(visible)
    assert not visible[0].get("rules") and not visible[0]["can_upload"]
    await b.read("projects?purpose=access", 403)
    await other.read("projects?purpose=access", 403)
    access = await a.read("projects?purpose=access")
    assert access[0]["rules"][0]["person_id"] == person
    assert access[0]["rules"][0]["allowed"] is True
    assert visible[0]["total"] == 0 and not visible[0]["can_create_child"]
    assert person in [p["id"] for p in visible[0]["participants"]]
    await b.read("projects/" + child["project_id"], 404)
    request = "spaces/" + root["space_id"] + "/tasks"
    columns = visible[0]["phases"]
    assert len(columns) == 3
    fields = {
        "title": "One frame",
        "owner_id": person,
        "phase_id": columns[1]["id"],
        "blocker": "Review",
        "checklist": ["Spacing", "Silhouette"],
    }
    await b.send_cmd(request, fields, 403)
    await a.send_cmd(request, {**fields, "phase_id": columns[-1]["id"]}, 422)
    await a.send_cmd(request, {**fields, "checklist": ["Valid", " "]}, 422)
    assert (await b.read(path))[0]["total"] == 0
    await a.send_cmd(
        request,
        {**fields, "references": [{"file_id": str(uuid4()), "version_id": str(uuid4())}]},
        404,
    )
    assert (await b.read(path))[0]["total"] == 0
    key = str(uuid4())
    saved = await a.send_cmd(request, fields, 201, key)
    assert (await a.send_cmd(request, fields, 201, key))["id"] == saved["id"]
    task = await b.read("tasks/" + saved["id"])
    assert task["blocker"] == "Review" and task["phase_id"] == columns[1]["id"]
    assert [c["label"] for c in task["checklist"]] == fields["checklist"]
    row = (await b.read(path))[0]
    assert row["total"] == row["mine"] == row["unplanned"] == 1
    assert row["completed"] == 0 and row["last_activity"]
    assert "Silhouette" not in str(row) and "One frame" not in str(row)
    assert len(await a.read(path + "&limit=1")) == 1

    original = await b.read("me/preferences?surface=home")
    body = {
        "base_version": original["version"],
        "surface": "home",
        "settings": {**original["settings"], "compact": True, "stars": [root["project_id"]]},
    }
    await b.send_cmd(
        "me/preferences",
        {**body, "settings": {**body["settings"], "stars": [child["project_id"]]}},
        404,
        method="PATCH",
    )
    await b.send_cmd("me/preferences", body, method="PATCH")
    assert (await b.read("me/preferences?surface=home"))["settings"]["stars"] == [
        root["project_id"]
    ]
    assert not (await a.read("me/preferences?surface=home"))["settings"]["compact"]


async def test_original_project_settings_and_panels(studio):
    a = await admin_login(studio)
    b, user = await member(studio, a, "animator")
    saved = await create(a, await plan(a, "Scene", person_ids=[user]))
    path = "projects/" + saved["project_id"]
    original = await a.read(path)
    metadata = {
        "description": "Blocking",
        "production": "2D animation",
        "labels": ["Animation", "Sound"],
        "runtime": 12,
    }
    command = {
        "kind": "edit",
        "project_id": saved["project_id"],
        "base_version": original["version"],
        "structure": "Series",
        "metadata": metadata,
    }
    await b.send_cmd("project-reviews", command, 403)
    await a.send_cmd("project-reviews", {**command, "structure": "Season"}, 422)
    await a.send_cmd(
        "project-reviews",
        {**command, "metadata": {**metadata, "labels": ["Sound", " sound "]}},
        422,
    )
    review = await a.send_cmd("project-reviews", command)
    assert (await a.read(path))["description"] == ""
    assert "Blocking" in str(review["effects"])
    await create(a, review)
    await a.send_cmd("project-reviews", command, 409)
    current = await b.read(path)
    assert current["structure"] == "Series"
    assert all(current[key] == value for key, value in metadata.items())
    url = "spaces/" + original["space_id"] + "/layout"
    kinds = ["creative", "files", "tasks", "thread"]
    panels = [
        {
            "id": str(uuid4()),
            "kind": kind,
            "source_id": original["space_id"],
            "folded": kind == "files",
            "width": "full" if i < 2 else "half",
        }
        for i, kind in enumerate(kinds)
    ]
    change = {"base_version": "1", "shared_version": "1", "audience": "personal", "panels": panels}
    await b.send_cmd(url, change, method="PUT")
    own = await b.read(url)
    assert [p["kind"] for p in own["panels"]] == kinds
    assert own["panels"][1]["folded"] and not own["inherited"]
    assert (await a.read(url))["inherited"]
    await b.send_cmd(url, change, 409, method="PUT")
