from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_bindings import upload
from test_image_sequences import picture
from test_projects import create, plan


async def test_project_appearance_and_schedule(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "lead", "supervisor")
    c, q = await member(studio, a, "artist")
    film = await create(a, await plan(a, "The opening", person_ids=[p]))
    other = await create(a, await plan(a, "Other", person_ids=[q]))
    for scope, person in [(film, p), (other, q)]:
        await confirm(
            a,
            await review(
                a,
                kind="entry.grants",
                person_id=person,
                project_id=scope["project_id"],
                upload=True,
            ),
        )
    path = "projects/" + film["project_id"]
    urls = "project-reviews"
    first = await a.read(path)
    file = await upload(studio, b, film["space_id"], "Main.png", picture())
    private = await upload(studio, c, other["space_id"], "Outside.png", picture())
    details = {
        **first["details"],
        "symbol": "KL",
        "color": "#023b58",
        "stage": "Blocking",
        "start_date": "2027-01-10",
        "due_date": "2027-01-20",
        "supervisor_id": p,
        "cover_id": file["file_id"],
    }
    draft = {
        "kind": "edit",
        "project_id": film["project_id"],
        "base_version": first["version"],
        "structure": "Short film",
        "name": "The new opening",
        "details": details,
        "metadata": {
            "description": "River and boat",
            "production": "Film",
            "labels": ["Art", "Layout"],
            "runtime": 7,
        },
    }
    await c.read(path, 404)
    for invalid in [
        {"color": "blue"},
        {"due_date": "2027-01-02"},
        {"supervisor_id": q},
        {"cover_id": private["file_id"]},
        {"episode": 2},
    ]:
        await a.send_cmd(urls, {**draft, "details": {**details, **invalid}}, 422)
    assert (await a.read(path))["version"] == first["version"]
    proposal = await a.send_cmd(urls, draft)
    assert proposal["requires_password"] and "Main.png" in str(proposal)
    rid = str(uuid4())
    result = await create(a, proposal, rid=rid)
    assert await create(a, proposal, rid=rid) == result
    current = await b.read(path)
    assert current["details"] == details
    assert current["structure"] == "Short film" and current["name"] == "The new opening"
    assert int(current["version"]) == int(first["version"]) + 1
    [listing] = await b.read("projects?purpose=directory")
    assert listing["color"] == details["color"] and listing["symbol"] == "KL"
    assert listing["supervisor_id"] == p
    await a.send_cmd(urls, draft, 409)
    legacy = {**draft, "base_version": current["version"], "structure": "Project"}
    del legacy["details"], legacy["name"]
    await create(a, await a.send_cmd(urls, legacy))
    assert (await a.read(path))["details"] == details
    await confirm(
        a,
        await review(
            a,
            kind="project.rules",
            person_id=p,
            project_id=film["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    assert (await a.read(path))["details"]["supervisor_id"] is None
    await b.read(path, 404)
