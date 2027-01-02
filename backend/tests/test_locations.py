from uuid import uuid4

from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import DB


async def membership(a, team, person, position):
    data = {"team_id": team, "person_id": person, "position": position}
    return await confirm(a, await review(a, kind="team.save", membership=data))


async def test_private_spaces_and_listing_authority(studio):
    a = await admin_login(studio)
    await confirm(a, await review(a, kind="team.save", name="Animation", team_kind="group"))
    team = (await a.read("divisions"))[0]["id"]
    b, p = await member(studio, a, "lead")
    c, q = await member(studio, a, "artist")
    url = "divisions/" + team
    await b.read(url, 404)
    await a.read("spaces/" + (await b.read("bootstrap"))["general_space_id"], 404)
    await membership(a, team, p, "lead")
    await membership(a, team, q, "member")
    view = await b.read(url)
    assert not (await a.read(url))["conversation_id"]
    assert (await c.read("spaces?tool=chat"))[0]["conversation_id"] == view["conversation_id"]
    assert len((await b.read("conversations/" + view["conversation_id"]))["audience"]) == 2
    assert view["can_order"] and not (await c.read(url))["can_order"]
    assert len(await b.read("spaces?kind=division&search=ANIM")) == 1
    assert len(await a.read("spaces?tool=sheets")) == 1
    project = await create(a, await plan(a, "Private film", person_ids=[p]))
    path = "projects/" + project["project_id"]
    listing = {
        "kind": "division.listings",
        "division_id": team,
        "listed": True,
        "project_id": project["project_id"],
        "base_version": (await b.read(url))["policy_version"],
    }
    await c.send_cmd("access-reviews", listing, 403)
    proposal = await b.send_cmd("access-reviews", listing)
    rid = str(uuid4())
    saved = await confirm(b, proposal, rid)
    assert saved["space_id"] == view["id"] and saved == await confirm(b, proposal, rid)
    assert (await b.read(url))["projects"][0]["id"] == project["project_id"]
    assert not (await c.read(url))["projects"]
    await c.read(path, 404)
    await c.read("spaces/" + project["space_id"], 404)
    await membership(a, team, p, "member")
    await b.read("receipts/" + rid, 404)
    await confirm(b, proposal, rid, status=403)
    await membership(a, team, q, "none")
    await c.read(url, 404)
    await c.read("conversations/" + view["conversation_id"], 404)
    async with studio[2].begin() as conn:
        assert (await DB(conn).one("SELECT count(*) n FROM org.team_history"))["n"] == 4


async def test_roster_order_and_inherited_grants(studio):
    a = await admin_login(studio)
    await confirm(a, await review(a, kind="team.save", name="Paint", team_kind="department"))
    team = (await a.read("divisions"))[0]["id"]
    b, p = await member(studio, a, "artist", department=team)
    c, q = await member(studio, a, "designer")
    project = await create(a, await plan(a, "Series", department_ids=[team]))
    heading = "projects/" + project["project_id"]
    await c.read(heading, 404)
    await membership(a, team, q, "member")
    await c.read(heading)
    room = "spaces/" + project["space_id"]
    initial = await a.read(room)
    order = room + "/people-order"
    body = {
        "person_ids": list(reversed([r["id"] for r in initial["people"]])),
        "base_version": initial["people_version"],
    }
    await b.send_cmd(order, body, 403, method="PUT")
    await a.send_cmd(order, {**body, "person_ids": [p, p]}, 422, method="PUT")
    await a.send_cmd(order, {**body, "person_ids": [p]}, 409, method="PUT")
    rid = str(uuid4())
    first = await a.send_cmd(order, body, rid=rid, method="PUT")
    assert first == await a.send_cmd(order, body, rid=rid, method="PUT")
    await a.send_cmd(order, body, 409, method="PUT")
    assert [r["id"] for r in (await c.read(room))["people"]] == body["person_ids"]
    assert [r["id"] for r in await b.read(heading + "/people")] == body["person_ids"]
    await a.send_cmd(
        "access-reviews",
        {
            "kind": "team.save",
            "base_version": initial["policy_version"],
            "membership": {"team_id": team, "person_id": p, "position": "none"},
        },
        409,
    )
    await membership(a, team, q, "none")
    await c.read(heading, 404)
    assert q not in [r["id"] for r in (await a.read(room))["people"]]
    assert (await b.read(heading))["id"] == project["project_id"]


async def test_division_details_and_private_hiding(studio):
    admin = await admin_login(studio)
    await confirm(admin, await review(admin, kind="team.save", name="Dailies", team_kind="group"))
    team = (await admin.read("divisions"))[0]["id"]
    lead, p = await member(studio, admin, "lead")
    artist, q = await member(studio, admin, "artist")
    await membership(admin, team, p, "lead")
    await membership(admin, team, q, "member")
    url = "divisions/" + team
    endpoint = url + "/details"
    view = await lead.read(url)
    body = {
        "base_version": "1",
        "policy_version": view["policy_version"],
        "description": "Lighting work",
        "symbol": "L",
        "color": "#6262af",
        "show_score": False,
        "code": "LT",
        "supervisor_id": q,
    }
    await artist.send_cmd(endpoint, body, 403, method="PUT")
    await lead.send_cmd(endpoint, {**body, "cover_id": str(uuid4())}, 404, method="PUT")
    await lead.send_cmd(endpoint, {**body, "supervisor_id": str(uuid4())}, 409, method="PUT")
    key = str(uuid4())
    first = await lead.send_cmd(endpoint, body, rid=key, method="PUT")
    assert first == await lead.send_cmd(endpoint, body, rid=key, method="PUT")
    await lead.send_cmd(endpoint, body, 409, method="PUT")
    shown = (await artist.read(url))["division_details"]
    assert shown["version"] == "2" and not shown["show_score"] and shown["supervisor_id"] == q
    assert not (await artist.read(url))["can_plan_shifts"]
    prefs = "me/preferences"
    personal = await artist.read(prefs + "?surface=home")
    choice = {
        "surface": "home",
        "base_version": personal["version"],
        "settings": {**personal["settings"], "hiddenDivisions": [team]},
    }
    await artist.send_cmd(prefs, choice, method="PATCH")
    assert (await artist.read(prefs + "?surface=home"))["settings"]["hiddenDivisions"] == [team]
    assert not (await lead.read(prefs + "?surface=home"))["settings"]["hiddenDivisions"]
    await membership(admin, team, q, "none")
    assert not (await lead.read(url))["division_details"]["supervisor_id"]
    assert not (await artist.read(prefs + "?surface=home"))["settings"]["hiddenDivisions"]
    await artist.send_cmd(prefs, {**choice, "base_version": "2"}, 404, method="PATCH")
