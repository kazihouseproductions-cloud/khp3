from uuid import uuid4

from test_auth import SECRET, Browser


async def admin_login(studio):
    app, temp, _ = studio
    admin = Browser(app)
    await admin.login(temp)
    await admin.replace()
    return admin


async def review(admin, **values):
    org = await admin.read("admin/organization")
    return await admin.send_cmd("access-reviews", {"base_version": org["version"], **values})


async def confirm(admin, plan, rid=None, status=200):
    return await admin.send_cmd(
        f"access-reviews/{plan['review_id']}/confirm",
        {"current_password": SECRET, "base_version": plan["base_version"]},
        rid=rid,
        status=status,
    )


async def member(
    studio, admin, name, role="contributor", department=None, supervisor=None, mode="Studio"
):
    roles = await admin.read("admin/roles")
    plan = await review(
        admin,
        kind="account.create",
        username=name,
        role_id=next(r["id"] for r in roles if r["key"] == role),
        display_name=name.title(),
        work_mode=mode,
        effective_date="2026-01-01",
        email=None,
        department_id=department,
        supervisor_id=supervisor,
    )
    rid = str(uuid4())
    result = await confirm(admin, plan, rid)
    repeated = await confirm(admin, plan, rid)
    assert "temporary_password" not in repeated and repeated["person_id"] == result["person_id"]
    b = Browser(studio[0])
    await b.login(result["temporary_password"], name)
    await b.replace()
    return b, result["person_id"]


async def test_account_recovery(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    await b.read("admin/accounts", 403)
    await b.read("admin/roles", 403)
    account = await a.read("admin/accounts/" + p)
    assert account["recovery"] == "admin" and not account["temporary"]
    reset = {
        "base_version": account["version"],
        "identity_verified": True,
        "reason": "Verified in person",
        "current_password": SECRET,
    }
    await a.send_cmd(
        f"admin/accounts/{p}/temporary-password", {**reset, "identity_verified": False}, 422
    )
    await a.send_cmd(
        f"admin/accounts/{p}/temporary-password", {**reset, "current_password": "wrong"}, 403
    )
    rid = str(uuid4())
    secret = await a.send_cmd(f"admin/accounts/{p}/temporary-password", reset, rid=rid)
    assert "temporary_password" not in await a.send_cmd(
        f"admin/accounts/{p}/temporary-password", reset, rid=rid
    )
    await b.read("me/sessions", 401)
    await b.login(SECRET, "artist", 401)
    await b.login(secret["temporary_password"], "artist")
    await b.replace()
    owner = (await a.read("session"))["person_id"]
    await a.send_cmd(f"admin/accounts/{owner}/temporary-password", reset, 403)
    plan = await review(
        a, kind="account.status", person_id=p, active=False, reason="Synthetic suspension"
    )
    await confirm(a, plan)
    await b.read("me/sessions", 401)
    await a.send_cmd(f"admin/accounts/{p}/temporary-password", reset, 403)
    await b.login(SECRET, "artist", 401)
    assert "temporary_password" not in str(await a.read("admin/audit"))


async def test_privilege_change(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "synthetic")
    roles = {r["key"]: r["id"] for r in await a.read("admin/roles")}

    async def promote():
        return await review(a, kind="role.assign", person_id=p, role_id=roles["admin"])

    stale = await promote()
    await confirm(a, await review(a, kind="team.save", team_kind="group", name="Group"))
    await confirm(a, stale, status=409)
    await b.read("admin/accounts", 403)
    await confirm(a, await promote())
    await b.read("bootstrap", 401)
    await b.login(SECRET, "synthetic")
    await b.read("admin/accounts")
    await confirm(a, await review(a, kind="role.assign", person_id=p, role_id=roles["contributor"]))
    await b.read("bootstrap", 401)
    account = await a.read("admin/accounts/" + p)
    assert account["recovery"] == "operator"
    await a.send_cmd(
        f"admin/accounts/{p}/temporary-password",
        {
            "base_version": account["version"],
            "identity_verified": True,
            "reason": "Verified",
            "current_password": SECRET,
        },
        403,
    )
