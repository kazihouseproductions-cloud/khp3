from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import DB


def edit(team, name, people=None, links=None, kind="group"):
    return {
        "kind": "team.edit",
        "team_kind": kind,
        "team_id": team,
        "name": name,
        "roster": [{"person_id": p, "position": role} for p, role in (people or {}).items()],
        "listings": [{"project_id": p, "listed": v} for p, v in (links or {}).items()],
    }


async def test_reviewed_team_form(studio):
    admin = await admin_login(studio)
    lead, p = await member(studio, admin, "animator", "supervisor")
    artist, q = await member(studio, admin, "artist")
    project = await create(admin, await plan(admin, "Private scene", person_ids=[p]))
    film = project["project_id"]
    draft = edit(None, "Paint", {p: "lead", q: "member"}, {film: True})
    version = (await admin.read("admin/organization"))["version"]
    await artist.send_cmd("access-reviews", {**draft, "base_version": version}, 403)
    proposal = await review(admin, **draft)
    assert not await admin.read("divisions")
    rid = str(uuid4())
    result = await confirm(admin, proposal, rid)
    assert result == await confirm(admin, proposal, rid)
    team = (await admin.read("divisions"))[0]["id"]
    path = "divisions/" + team
    assert (await lead.read(path))["projects"][0]["id"] == film
    assert (await lead.read(path))["can_order"]
    assert not (await artist.read(path))["projects"]
    await artist.read("projects/" + film, 404)
    version = (await admin.read("admin/organization"))["version"]
    archive = {"kind": "team.archive", "team_id": team}
    await admin.send_cmd("access-reviews", {**archive, "base_version": version}, 409)
    invalid = edit(team, "Unexpected", {q: "lead", str(uuid4()): "member"})
    await admin.send_cmd("access-reviews", {**invalid, "base_version": version}, 422)
    assert not (await artist.read(path))["can_order"]
    stale = await review(admin, **edit(team, "Old name"))
    await confirm(
        admin,
        await review(admin, **edit(team, "Clean up", {p: "member", q: "lead"}, {film: False})),
    )
    await confirm(admin, stale, status=409)
    assert (await lead.read(path))["name"] == "Clean up"
    assert not (await lead.read(path))["projects"]
    assert not (await lead.read(path))["can_order"]
    assert (await artist.read(path))["can_order"]
    await confirm(admin, await review(admin, **edit(team, "Clean up", {p: "none", q: "none"})))
    await artist.read(path, 404)
    await confirm(admin, await review(admin, **archive))
    await admin.read(path, 404)
    assert not await admin.read("divisions")
    assert not await admin.read("spaces?kind=division")
    version = (await admin.read("admin/organization"))["version"]
    await admin.send_cmd(
        "access-reviews",
        {
            "base_version": version,
            "kind": "team.save",
            "membership": {"team_id": team, "person_id": p, "position": "member"},
        },
        404,
    )
    async with studio[2].begin() as conn:
        assert (await DB(conn).one("SELECT count(*) n FROM org.team_history"))["n"] == 6


async def test_home_transfer_checks_open_assignments(studio):
    admin = await admin_login(studio)
    artist, p = await member(studio, admin, "artist")
    other, q = await member(studio, admin, "editor")
    initial = edit(None, "Paint", {p: "member", q: "member"}, kind="department")
    await confirm(admin, await review(admin, **initial))
    team = (await admin.read("divisions"))[0]["id"]
    film = await create(admin, await plan(admin, "Team scene", department_ids=[team]))
    project = film["project_id"]
    await artist.read("projects/" + project)
    await admin.send_cmd(
        "spaces/" + film["space_id"] + "/tasks", {"title": "Time the shot", "owner_id": p}, 201
    )
    move = edit(None, "Layout", {q: "member", p: "member"}, kind="department")
    version = (await admin.read("admin/organization"))["version"]
    await admin.send_cmd("access-reviews", {**move, "base_version": version}, 409)
    assert len(await admin.read("divisions")) == 1
    assert (await admin.read("admin/accounts/" + q))["department_id"] == team
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            project_id=project,
            person_id=p,
            scope="node",
            effect="allow",
        ),
    )
    proposal = await review(admin, **move)
    assert any("Lose" in effect and "Team scene" in effect for effect in proposal["effects"])
    await confirm(admin, proposal)
    replacement = (await admin.read("admin/accounts/" + q))["department_id"]
    assert replacement and replacement != team
    assert (await admin.read("admin/accounts/" + p))["department_id"] == replacement
    await other.read("projects/" + project, 404)
    await artist.read("projects/" + project)
    await other.read("divisions/" + team, 404)
    version = (await admin.read("admin/organization"))["version"]
    await admin.send_cmd(
        "access-reviews", {"base_version": version, "kind": "team.archive", "team_id": team}, 409
    )
    async with studio[2].begin() as conn:
        assert (await DB(conn).one("SELECT count(*) n FROM org.team_history"))["n"] == 6
