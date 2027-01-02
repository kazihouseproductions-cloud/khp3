from uuid import UUID, uuid4

import pytest
from starlette.requests import Request
from test_access import admin_login, confirm, member, review
from test_projects import create, plan

from khp.core import COOKIE, DB, Context, load_user
from khp.vectors import Reference, authorize, normalized


def test_dimensions():
    good = [1.0] + [0.0] * 383
    assert normalized(good) == good
    for values in [
        good[:-1],
        good + [1.0],
        [float("nan")] + good[1:],
        [0.0] * 384,
        [1.0] * 384,
        [True] + good[1:],
    ]:
        with pytest.raises(ValueError):
            normalized(values)


async def test_fresh_authority(studio):
    admin = await admin_login(studio)
    viewer, p = await member(studio, admin, "artist")
    project = await create(admin, await plan(admin, "Images", person_ids=[p]))
    hidden = await create(admin, await plan(admin, "Internal"))

    async def task(project):
        return await admin.send_cmd(
            "spaces/" + project["space_id"] + "/tasks",
            {"title": "Night shot", "owner_id": None},
            201,
        )

    left, right = await task(project), await task(hidden)
    panel = (await viewer.read("ai/capabilities"))["panel_id"]

    async def preference(action, **fields):
        review = await viewer.send_cmd(
            "ai/proposals", {"action": action, "setting": "first", "panel_id": panel, **fields}
        )
        await viewer.send_cmd(
            "ai/proposals/" + review["id"] + "/confirm",
            {"panel_id": panel, "base_version": fields.get("base_version")},
        )
        return review["after"]

    value = await preference("save", value="deadline")
    async with studio[2].begin() as conn:
        w = (await DB(conn).one("SELECT id FROM org.workspaces"))["id"]
    gen = uuid4()

    def ref(kind, scope, source):
        return Reference(
            workspace=w,
            generation=gen,
            purpose=kind,
            scope=UUID(scope),
            source=UUID(source),
            revision=1,
        )

    one = ref("project", project["project_id"], left["id"])
    two = ref("project", hidden["project_id"], right["id"])
    pref = ref("preference", p, value["id"])

    async def check(client, candidates):
        async with studio[0].state.engine.begin() as conn:
            db = DB(conn)
            user = await load_user(db, w, client.cookies[COOKIE])
            ctx = Context(db, Request({"type": "http"}), user, {"id": w}, uuid4())
            return await authorize(ctx, gen, candidates)

    bad = [
        two.model_copy(update={"scope": one.scope}),
        one.model_copy(update={"generation": uuid4()}),
        pref.model_copy(update={"scope": uuid4()}),
        one.model_copy(update={"workspace": uuid4()}),
    ]
    assert await check(viewer, [one, two, pref, *bad]) == [one, pref]
    assert await check(admin, [one, two, pref, *bad]) == [one, two]
    await admin.send_cmd(
        "tasks/" + left["id"],
        {"base_version": "1", "changes": {"title": "Evening shot"}},
        method="PATCH",
    )
    assert await check(viewer, [one, two, pref]) == [pref]
    await preference("forget", preference_id=value["id"], base_version=value["version"])
    assert not await check(viewer, [pref])
    latest = one.model_copy(update={"revision": 2})
    assert await check(viewer, [latest]) == [latest]
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            project_id=project["project_id"],
            person_id=p,
            scope="node",
            effect="exclude",
        ),
    )
    assert not await check(viewer, [latest])
