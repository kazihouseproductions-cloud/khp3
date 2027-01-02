import asyncio
import json
from uuid import UUID, uuid4

import pytest
from test_access import admin_login, member
from test_studio import make_sheet, share

from khp.core import COOKIE, Problem
from khp.live import authorize
from khp.sheet_live import Change, Join, exchange, frames


async def test_sheet_edits(studio):
    engine = studio[0].state.engine
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, q = await member(studio, a, "viewer")
    sheet = await make_sheet(a)
    key = sheet["id"]
    path = "documents/" + key
    snapshot = (await a.read(path + "/checkpoints/" + sheet["checkpoint_id"]))["content"]
    first, second = snapshot["rows"][:2]
    column = snapshot["columns"][0]

    async def send(browser, room=None, frame=None):
        token = browser.cookies[COOKIE]
        actor = await authorize(engine, token, None)
        return await exchange(engine, token, actor[1], room, frame)

    join = Join(type="join", v=1, document=UUID(key), generation=1, sequence=0)
    with pytest.raises(Problem):
        await send(b, None, join)
    await share(a, key, p, "edit")
    await share(a, key, q, "view")
    ra, _ = await send(a, None, join)
    rb, _ = await send(b, None, join)
    rc, status = await send(c, None, join)
    assert not status[-1]["edit"]

    def edit(room, row, value):
        return frames.validate_json(
            json.dumps(
                {
                    "type": "change",
                    "v": 1,
                    "room": str(room.id),
                    "generation": 1,
                    "baseSequence": 0,
                    "changeId": str(uuid4()),
                    "edit": {"operation": "cell.set", "row": row, "column": column, "value": value},
                }
            )
        )

    with pytest.raises(Problem):
        await send(c, rc, edit(rc, first, "Denied"))
    initial = edit(ra, first, "One")
    _, updates = await send(a, ra, initial)
    assert updates[0]["type"] == "accepted" and updates[0]["sequence"] == 1
    await asyncio.gather(
        send(a, ra, edit(ra, second, "Different")), send(b, rb, edit(rb, first, "Two"))
    )
    _, received = await send(c, rc)
    assert [e["sequence"] for e in received if e["type"] == "applied"] == [1, 2, 3]
    # Reconnect with a new server-issued room handle and repeat the original lost request.
    resumed, replayed = await send(
        a, None, join.model_copy(update={"type": "resume", "sequence": 1})
    )
    assert [r["sequence"] for r in replayed if r["type"] == "applied"] == [2, 3]
    duplicate = initial.model_copy(update={"room": resumed.id})
    _, ack = await send(a, resumed, duplicate)
    assert len(ack) == 1 and ack[0]["sequence"] == 1
    with pytest.raises(Problem):
        await send(
            a,
            resumed,
            edit(resumed, first, "Reused").model_copy(update={"changeId": initial.changeId}),
        )
    with pytest.raises(Problem):
        await send(a, resumed, edit(resumed, str(uuid4()), "Missing row"))
    with pytest.raises(Problem):
        await send(a, resumed, initial)
    history = await b.read(path + "/history")
    assert len(history) == 3
    assert [row["accepted"]["value"] for row in history if first in row["target"]] == ["Two", "One"]
    saved = await a.send_cmd(path + "/revisions", {"generation": 1, "sequence": 3}, 201)
    values = (await c.read(path + "/revisions/" + saved["id"]))["content"]["values"]
    assert values["cell/" + first + "/" + column]["value"] == "Two"
    assert values["cell/" + second + "/" + column]["value"] == "Different"
    extra = Change.model_validate_json(
        json.dumps(
            {
                "type": "change",
                "v": 1,
                "room": str(rb.id),
                "generation": 1,
                "baseSequence": 3,
                "changeId": str(uuid4()),
                "edit": {"operation": "row.append", "id": str(uuid4())},
            }
        )
    )
    await send(b, rb, extra)
    await share(a, key, q, "remove")
    with pytest.raises(Problem):
        await send(c, rc)
    await share(a, key, p, "view")
    with pytest.raises(Problem):
        await send(b, rb, extra)
    assert (await a.read(path))["sequence"] == 4
    order = snapshot["columns"][::-1]

    def reorder(ids):
        return Change.model_validate_json(
            json.dumps(
                {
                    "type": "change",
                    "v": 1,
                    "room": str(resumed.id),
                    "generation": 1,
                    "baseSequence": 4,
                    "changeId": str(uuid4()),
                    "edit": {"operation": "column.order", "columns": ids},
                }
            )
        )

    for invalid in [order[:-1], [order[0]] * len(order)]:
        with pytest.raises(Problem):
            await send(a, resumed, reorder(invalid))
    await send(a, resumed, reorder(order))
    rev = await a.send_cmd(path + "/revisions", {"generation": 1, "sequence": 5}, 201)
    result = (await a.read(path + "/revisions/" + rev["id"]))["content"]
    assert result["values"]["column-order"]["value"] == ",".join(order)
    assert result["values"]["cell/" + first + "/" + column]["value"] == "Two"
    copy = await a.send_cmd(
        path + "/copies",
        {"space_id": sheet["space_id"], "revision_id": rev["id"], "title": "Plan copy"},
        201,
    )
    duplicate = (await a.read("documents/" + copy["id"] + "/checkpoints/" + copy["checkpoint_id"]))[
        "content"
    ]
    assert duplicate["columns"] != snapshot["columns"]
    assert duplicate["values"]["column-order"]["value"] == ",".join(reversed(duplicate["columns"]))
