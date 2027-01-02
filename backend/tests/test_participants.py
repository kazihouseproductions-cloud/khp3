import asyncio
import json
from uuid import uuid4

import pytest
from test_mood import BOX, setup_mood
from test_story import room_for

from khp.core import COOKIE, DB, Problem
from khp.live import authorize
from khp.participants import Presence
from khp.sheet_live import exchange, frames


async def join(studio, client, doc, hub):
    engine = studio[0].state.engine
    token = client.cookies[COOKIE]
    session = (await authorize(engine, token, None))[1]

    async def send(room, kind=None, **fields):
        if kind:
            body = {"type": kind, "v": 1, **fields}
            if room:
                body["room"] = str(room.id)
            if kind != "leave":
                body["generation"] = 1
            frame = frames.validate_json(json.dumps(body))
        else:
            frame = None
        return await exchange(engine, token, session, room, frame, hub)

    room, _ = await send(None, "join", document=doc["id"], sequence=1)

    async def act(kind=None, **fields):
        _, events = await send(room, kind, **fields)
        return {e["type"]: e for e in events}

    return room, act


async def test_authorized_presence_and_leases(studio):
    _, b, c, _, doc = await setup_mood(studio)
    note = str(uuid4())
    await (await room_for(studio, b, doc))("mood.text", note, rectangle=BOX, text="Original")
    hub = Presence()
    r, left = await join(studio, b, doc, hub)
    _, right = await join(studio, c, doc, hub)
    target = {"id": note, "kind": "node"}
    await right("selection", target=target)
    [peer] = (await left())["presence"]["peers"]
    assert peer["selection"]["id"] == note and peer["name"]
    assert set(peer) == {"name", "selection", "moving"}
    assert not await left()
    with pytest.raises(Problem):
        await left("selection", target={**target, "id": str(uuid4())})
    hub.peers[r.id].last -= 46
    assert (await right())["presence"]["peers"] == []
    await left("heartbeat")
    assert len((await right())["presence"]["peers"]) == 1

    async def claim(act):
        return await act(
            "reserve", target=target, property="geometry", gesture=str(uuid4()), baseSequence=1
        )

    a, z = await asyncio.gather(claim(left), claim(right))
    if "reserved" not in a:
        a, z, left, right = z, a, right, left
    assert "reserved" in a and "busy" in z
    grant = {k: a["reserved"][k] for k in ("reservation", "gesture")}
    assert "reserved" in await left("renew", **grant)
    assert "expired" in await right("release", **grant)
    move = {"id": note, "operation": "mood.move", "rectangle": {**BOX, "x": 322}}
    drop = {
        "baseSequence": 1,
        "edit": move,
        "changeId": grant["gesture"],
        "reservation": grant["reservation"],
    }
    for command, code in [
        (drop, "expired_reservation"),
        ({"changeId": str(uuid4()), "baseSequence": 1, "edit": move}, "target_busy"),
    ]:
        with pytest.raises(Problem) as err:
            await right("change", **command)
        assert err.value.code == code
    await right(
        "change",
        changeId=str(uuid4()),
        baseSequence=1,
        edit={"operation": "mood.text", "text": "New", "id": note},
    )
    accepted = (await left("change", **drop))["accepted"]
    assert accepted["sequence"] == 3 and accepted["value"]["node"]["text"] == "New"
    assert grant["reservation"] not in json.dumps(accepted)
    assert (await left("change", **drop))["accepted"] == accepted
    with pytest.raises(Problem) as stale:
        await claim(right)
    assert stale.value.code == "position_changed"

    async def again(act):
        return (
            await act(
                "reserve", target=target, property="geometry", gesture=str(uuid4()), baseSequence=3
            )
        )["reserved"]

    older = await again(left)
    async with studio[2].begin() as conn:
        await DB(conn).run("UPDATE studio.edit_leases SET expires_at=now()-interval '1 second'")
    await again(right)
    with pytest.raises(Problem) as expired:
        await left(
            "change",
            **{
                **drop,
                "baseSequence": 3,
                "changeId": older["gesture"],
                "reservation": older["reservation"],
            },
        )
    assert expired.value.code == "expired_reservation"
    await right("leave")
    last = await again(left)
    assert "released" in await left(
        "release", gesture=last["gesture"], reservation=last["reservation"]
    )
    await left("leave")
    assert not hub.peers
