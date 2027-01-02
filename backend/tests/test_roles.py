from test_access import admin_login, confirm, member, review
from test_auth import SECRET
from test_projects import create, plan


async def test_reviewed_capabilities(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    result = await create(a, await plan(a, "Restricted"))
    target = "projects/" + result["project_id"]
    access = target + "/access?person_id=" + p
    await b.read(access, 403)
    assert not (await a.read(access))[0]["visible"]
    roles = {r["key"]: r["id"] for r in await a.read("admin/roles")}
    initial = {
        "kind": "role.save",
        "label": "Reviewer",
        "manage": True,
        "approve": True,
        "supervise": False,
        "share": False,
        "all_projects": True,
        "attendance": False,
    }
    version = (await a.read("admin/organization"))["version"]
    await a.send_cmd(
        "access-reviews", {**initial, "base_version": version, "role_id": roles["admin"]}, 403
    )
    await a.send_cmd("access-reviews", {**initial, "base_version": version, "manage": False}, 422)
    await b.send_cmd("access-reviews", {**initial, "base_version": version}, 403)
    await confirm(a, await review(a, **initial))
    new = next(r for r in await a.read("admin/roles") if r["label"] == "Reviewer")
    assert new["key"].startswith("custom-")
    await confirm(a, await review(a, kind="role.assign", person_id=p, role_id=new["id"]))
    await a.send_cmd(
        "access-reviews",
        {
            **initial,
            "role_id": new["id"],
            "label": "Old screen",
            "base_version": new["policy_version"],
        },
        409,
    )
    await b.read("bootstrap", 401)
    await b.login(SECRET, "artist")
    assert (await b.read("bootstrap"))["viewer"]["approve"]
    assert (await a.read(access))[0]["reasons"] == ["All projects"]
    await b.read(target)
    remove = {"kind": "role.retire", "role_id": new["id"]}
    await a.send_cmd(
        "access-reviews",
        {**remove, "base_version": (await a.read("admin/organization"))["version"]},
        409,
    )
    edit = await review(a, **{**initial, "role_id": new["id"], "all_projects": False})
    assert any("Lose" in effect for effect in edit["effects"])
    await confirm(a, edit)
    await confirm(a, edit, status=409)
    await b.read(target, 401)
    await b.login(SECRET, "artist")
    await b.read(target, 404)
    await confirm(a, await review(a, kind="role.assign", person_id=p, role_id=roles["contributor"]))
    await confirm(a, await review(a, **remove))
    assert not any(r["id"] == new["id"] for r in await a.read("admin/roles"))
