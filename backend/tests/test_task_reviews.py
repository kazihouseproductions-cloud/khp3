from datetime import timedelta
from uuid import uuid4

from test_access import admin_login, member
from test_auth import SECRET
from test_projects import create, plan

from khp.core import business_date


async def actors(studio):
    admin = await admin_login(studio)
    owner, p = await member(studio, admin, "owner")
    artist, q = await member(studio, admin, "artist")
    project = await create(admin, await plan(admin, "Project", person_ids=[p, q]))
    task = await admin.send_cmd(
        "spaces/" + project["space_id"] + "/tasks", {"title": "Capture", "owner_id": p}, 201
    )
    return admin, owner, artist, task, q


async def test_accept_and_decline(studio):
    admin, owner, artist, task, q = await actors(studio)
    path = "tasks/" + task["id"]
    send = path + "/handoffs"
    body = {"base_version": "1", "stage": "Ink", "recipient": q, "note": "Finish the lines"}
    await artist.send_cmd(send, {**body, "recipient": task["owner_id"]}, 403)
    await owner.send_cmd(send, {**body, "recipient": task["owner_id"]}, 422)
    result = await owner.send_cmd(send, body)
    ticket = result["ticket"]
    assert not result["stage"] and ticket["kind"] == "handoff"
    assert (await artist.read("reviews?type=handoff"))[0]["id"] == task["id"]
    assert not await artist.read("reviews?type=delivery")
    alert = (await artist.read("notifications"))[0]
    assert alert["task_id"] == task["id"] and not await admin.read("notifications")

    def dismiss(preferences):
        return {
            "surface": "home",
            "base_version": preferences["version"],
            "settings": {
                **preferences["settings"],
                "dismissed": [{"kind": "handoff", "id": ticket["id"]}],
            },
        }

    view = "me/preferences?surface=home"
    await owner.send_cmd("me/preferences", dismiss(await owner.read(view)), 404, method="PATCH")
    dismissal = dismiss(await artist.read(view))
    await artist.send_cmd("me/preferences", dismissal, method="PATCH")
    assert (await artist.read(view))["settings"]["dismissed"] == dismissal["settings"]["dismissed"]
    assert not (await owner.read(view))["settings"]["dismissed"]
    assert (await artist.read("notifications?unread=true"))[0]["id"] == alert["id"]
    await artist.send_cmd("notifications/read", {"visible_ids": [alert["id"]]})
    assert not await artist.read("notifications?unread=true")
    decide = "handoffs/" + ticket["id"] + "/decision"
    data = {"base_version": "2", "ticket_version": "1", "decision": "accept"}
    await admin.send_cmd(decide, data, 403)
    await artist.send_cmd(decide, {**data, "decision": "decline"}, 422)
    await artist.send_cmd(decide, {**data, "base_version": "1"}, 409)
    rid = str(uuid4())
    accepted = await artist.send_cmd(decide, data, rid=rid)
    assert accepted == await artist.send_cmd(decide, data, rid=rid)
    assert not (await artist.read(view))["settings"]["dismissed"]
    assert (
        accepted["stage"] == "Ink"
        and accepted["stage_owner_id"] == q
        and accepted["owner_id"] == task["owner_id"]
    )
    assert accepted["delivery"] is None and not accepted["ticket"] and not accepted["can_approve"]
    await artist.send_cmd(decide, data, 409)
    r = await artist.send_cmd(
        send, {**body, "base_version": "3", "recipient": task["owner_id"], "stage": "Final"}
    )
    declined = await owner.send_cmd(
        "handoffs/" + r["ticket"]["id"] + "/decision",
        {**data, "base_version": "4", "decision": "decline", "response": "Need revisions"},
    )
    assert declined["stage"] == "Ink" and declined["stage_owner_id"] == q and not declined["ticket"]


async def test_grants_revoke_and_conflicts(studio):
    admin, owner, artist, task, q = await actors(studio)
    lead = (await admin.read("bootstrap"))["viewer"]["id"]
    path = "tasks/" + task["id"]
    url = "projects/" + task["project_id"] + "/delegations"
    today = business_date()
    body = {
        "lead_id": lead,
        "delegate_id": q,
        "kinds": ["brief", "plan_final"],
        "starts": str(today),
        "ends": str(today + timedelta(days=4)),
        "current_password": SECRET,
    }
    ask = {
        "kind": "brief",
        "brief": "New instructions",
        "note": "Missing notes",
        "recipient": q,
        "base_version": "1",
    }
    await owner.send_cmd(path + "/reviews", ask, 403)
    await owner.send_cmd(url, {**body, "lead_id": task["owner_id"]}, 403)
    await admin.send_cmd(url, {**body, "kinds": ["approve"]}, 422)
    await admin.send_cmd(url, {**body, "current_password": "Incorrect"}, 403)
    rid = str(uuid4())
    grant = await admin.send_cmd(url, body, rid=rid)
    assert grant["effective"] and await admin.send_cmd(url, body, rid=rid) == grant
    await admin.send_cmd(url, body, 409)
    await artist.read(url, 403)
    assert not await admin.read(url + "?day=" + str(today + timedelta(days=5)))
    await owner.send_cmd(path + "/reviews", {**ask, "kind": "stage", "stage": "New"}, 422)
    await owner.send_cmd(path + "/reviews", {**ask, "kind": "review", "brief": None}, 403)

    async def propose(version):
        result = await owner.send_cmd(path + "/reviews", {**ask, "base_version": version})
        return "reviews/" + result["ticket"]["id"] + "/decision"

    approval = {"decision": "approve", "base_version": "2", "ticket_version": "1"}
    old = await propose("1")
    await artist.send_cmd(old, {**approval, "decision": "return"}, 422)
    await admin.send_cmd(
        path, {"base_version": "2", "changes": {"brief": "Different"}}, method="PATCH"
    )
    await artist.send_cmd(old, approval, 409)
    authorized = await propose("3")
    changed = await artist.send_cmd(authorized, {**approval, "base_version": "4"})
    assert (
        changed["brief"] == "New instructions"
        and not changed["delivery"]
        and not changed["can_approve"]
    )
    pending = await propose("5")
    stop = "delegations/" + grant["id"] + "/end"
    revoke = {"base_version": "1", "stop_date": str(today), "current_password": SECRET}
    await artist.send_cmd(stop, revoke, 403)
    assert not (await admin.send_cmd(stop, revoke))["effective"]
    await artist.send_cmd(pending, {**approval, "base_version": "6"}, 409)
    assert not await artist.read("reviews?type=review")
    assert not (await owner.read(path))["ticket"]
    assert not await admin.read(url + "?day=" + str(today))
    await owner.send_cmd(path + "/reviews", {**ask, "base_version": "6"}, 403)
