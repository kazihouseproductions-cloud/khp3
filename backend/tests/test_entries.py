import asyncio
from uuid import uuid4

from test_access import admin_login, member
from test_projects import create, plan

from khp.core import DB


async def test_directory_recycle_and_shortcuts(studio):
    a = await admin_login(studio)
    b, p = await member(studio, a, "artist")
    c, _ = await member(studio, a, "outside")
    room = (await create(a, await plan(a, "Film", person_ids=[p])))["space_id"]
    base = "spaces/" + room
    entries = base + "/entries"
    bin_path = base + "/recycle-bin"
    await c.read(entries, 404)
    await b.read(bin_path, 403)
    folder = {"kind": "folder", "name": "Shots"}
    await b.send_cmd(entries, folder, 403)
    rid = str(uuid4())
    first = await a.send_cmd(entries, folder, 201, rid)
    assert first == await a.send_cmd(entries, folder, 201, rid)
    assert (await a.read("receipts/" + rid))["directory_id"] == first["directory_id"]
    [entry] = await b.read(entries)
    assert entry["creator"] == (await a.read("bootstrap"))["viewer"]["id"]
    assert entry["created_at"] and entry["updated_at"] and "snapshot" not in entry
    await a.send_cmd(entries, {**folder, "name": "SHOTS"}, 409)
    await a.send_cmd(entries, {"name": "Unsafe", "kind": "url", "url": "javascript:alert()"}, 422)
    await a.send_cmd(entries, {"name": "Link", "kind": "url", "url": "https://example.org"}, 201)
    personal = "spaces/" + (await b.read("bootstrap"))["general_space_id"]
    private = await b.send_cmd(personal + "/tasks", {"title": "private", "owner_id": p}, 201)
    task = await a.send_cmd(base + "/tasks", {"title": "Paint", "owner_id": p}, 201)
    body = {"kind": "task", "name": "Reference", "parent_id": first["directory_id"]}
    await a.send_cmd(entries, {**body, "target_id": private["id"]}, 404)
    await a.send_cmd(entries, {**body, "target_id": task["id"]}, 201)
    [ref] = await b.read(entries + "?parent_id=" + first["directory_id"])
    assert not ref["can_edit"] and ref["path"][0]["name"] == "Shots"
    assert ref["target_id"] == task["id"]
    remove = {"id": first["directory_id"], "kind": "folder", "base_version": "1", "reason": "Merge"}
    await a.send_cmd(bin_path, remove)
    lifted = (await b.read(entries + "?kind=task"))[0]
    assert lifted["parent_id"] is None and lifted["version"] == "2"
    await a.send_cmd(bin_path, {**remove, "id": ref["id"], "kind": "task", "base_version": "2"})
    assert (await b.read("tasks/" + task["id"]))["title"] == "Paint"
    assert len(await a.read(bin_path)) == 2
    await a.send_cmd(entries, folder, 201)
    restore = bin_path + "/" + first["directory_id"] + "/restore"
    args = {"base_version": "2", "parent_id": None, "name": "Shots"}
    await a.send_cmd(restore, args, 409)
    await a.send_cmd(restore, {**args, "name": "Old shots"})
    await b.read("receipts/" + rid, 404)
    async with studio[2].begin() as conn:
        assert (
            len(
                await DB(conn).all(
                    "SELECT 1 FROM space.entry_history WHERE entry_id=:e", e=ref["id"]
                )
            )
            == 3
        )


async def test_move_versions_cycles_and_collisions(studio):
    a = await admin_login(studio)
    b, _ = await member(studio, a, "private")
    base = "spaces/" + (await b.read("bootstrap"))["general_space_id"]
    entries = base + "/entries"
    move = base + "/entry-moves"
    await a.read(entries, 404)

    async def new(name, parent_id=None, **kw):
        fields = kw or {"kind": "folder"}
        return (await b.send_cmd(entries, {"name": name, "parent_id": parent_id, **fields}, 201))[
            "directory_id"
        ]

    upper = await new("Upper")
    dest = await new("Target", upper)
    one = await new("Notes", kind="note", body="v1")
    two = await new("Notes", dest, kind="note", body="other")
    await a.send_cmd("entries/" + one, {"name": "guess", "base_version": "1"}, 404, method="PATCH")

    def select(item):
        return {"id": item, "parent_id": None, "base_version": "1"}

    fields = {"entries": [select(upper)], "destination": dest, "before": None, "after": two}
    await b.send_cmd(move, fields, 409)
    fields["entries"] = [select(one)]
    await b.send_cmd(move, fields, 409)
    await b.send_cmd("entries/" + two, {"base_version": "1", "name": "Other"}, method="PATCH")
    await b.send_cmd(
        "entries/" + two, {"base_version": "1", "body": "conflict"}, 409, method="PATCH"
    )
    await b.send_cmd(move, {**fields, "after": None}, 409)
    rid = str(uuid4())
    x, y = await asyncio.gather(*(b.send_cmd(move, fields, rid=rid) for _ in range(2)))
    assert x == y
    await b.send_cmd(move, fields, 409)
    children = await b.read(entries + "?parent_id=" + dest)
    assert [r["id"] for r in children] == [two, one]
    assert children[1]["version"] == "2" and len(children[1]["path"]) == 2
    await new("Notes", upper)
    await b.send_cmd(
        base + "/recycle-bin",
        {"id": dest, "base_version": "1", "kind": "folder", "reason": "Lift"},
        409,
    )
    assert children == await b.read(entries + "?parent_id=" + dest)


async def test_reviewed_folder_permissions_and_comments(studio):
    from test_access import confirm, review

    admin = await admin_login(studio)
    b, p = await member(studio, admin, "artist")
    outsider, q = await member(studio, admin, "outside")
    project = await create(admin, await plan(admin, "Film", person_ids=[p]))
    space = project["space_id"]
    url = "spaces/" + space + "/entries"
    folder = (await admin.send_cmd(url, {"kind": "folder", "name": "Boards"}, 201))["directory_id"]
    note = {"kind": "note", "body": "Panel one", "name": "Direction", "parent_id": folder}
    item = (await admin.send_cmd(url, note, 201))["directory_id"]
    thread = "entries/" + item + "/comments"
    text = {"text": "Check the eyeline"}
    request = {
        "kind": "directory.grant",
        "space_id": space,
        "entry_id": folder,
        "entry_version": "1",
        "person_id": p,
        "level": "commenter",
    }

    async def read(browser, key):
        return next(r for r in await browser.read(url + "?scope=tree") if r["id"] == key)

    await outsider.send_cmd(thread, text, 404)
    await b.send_cmd(thread, text, 403)
    version = (await read(admin, folder))["policy_version"]
    await admin.send_cmd(
        "access-reviews", {**request, "base_version": version, "person_id": q}, 422
    )
    await b.send_cmd("access-reviews", {**request, "base_version": version}, 403)
    grant = await review(admin, **request)
    assert not (await read(b, item))["permissions"]["comment"]
    rid = str(uuid4())
    saved = await confirm(admin, grant, rid)
    assert saved == await confirm(admin, grant, rid)
    assert (await read(admin, folder))["grants"][0]["person_id"] == p
    child = await read(b, item)
    assert child["permissions"]["comment"] and not child["can_edit"]
    assert not (await read(b, folder))["grants"]
    rid = str(uuid4())
    receipt = await b.send_cmd(thread, text, 201, rid)
    assert receipt == await b.send_cmd(thread, text, 201, rid)
    assert (await b.read("receipts/" + rid))["directory_id"] == item
    [post] = (await read(admin, item))["comments"]
    assert post["text"] == text["text"] and post["author"] == p
    await b.send_cmd(url, {**note, "name": "Background"}, 403)
    await confirm(admin, await review(admin, **{**request, "entry_id": item, "level": "viewer"}))
    await b.send_cmd(thread, text, 403)
    await b.read("receipts/" + rid, 404)
    await confirm(
        admin,
        await review(
            admin, **{**request, "entry_version": "2", "level": "editor", "create_module": True}
        ),
    )
    assert (await read(b, folder))["permissions"]["create_module"]
    await b.send_cmd(url, {**note, "name": "Background"}, 201)
    await b.send_cmd(url, {**note, "name": "Unscoped", "parent_id": None}, 403)
    await b.send_cmd(
        "entries/" + item, {"base_version": "2", "name": "Blocked"}, 403, method="PATCH"
    )
    await confirm(
        admin,
        await review(
            admin, **{**request, "entry_id": item, "entry_version": "2", "level": "inherit"}
        ),
    )
    await b.send_cmd("entries/" + item, {"base_version": "3", "name": "Updated"}, method="PATCH")
    assert (await read(admin, item))["name"] == "Updated"
    await confirm(
        admin,
        await review(
            admin,
            kind="project.rules",
            person_id=p,
            project_id=project["project_id"],
            scope="node",
            effect="exclude",
        ),
    )
    await b.read(url, 404)
    await b.send_cmd(thread, text, 404)
    await b.read("receipts/" + rid, 404)


async def test_move_and_edit_are_one_version(studio):
    user = await admin_login(studio)
    base = "spaces/" + (await user.read("bootstrap"))["general_space_id"]
    entries = base + "/entries"
    move = base + "/entry-moves"

    async def add(name, **fields):
        return (await user.send_cmd(entries, dict(name=name, **fields), 201))["directory_id"]

    folder = await add("Revisions", kind="folder")
    note = await add("Review", kind="note", body="Draft")
    link = await add("Old", kind="url", url="https://example.org/v1")
    ref = await add("Final", kind="folder", parent_id=folder)

    def change(key, **fields):
        return {
            "entries": [{"id": key, "parent_id": None, "base_version": "1", "fields": fields}],
            "destination": folder,
            "after": None,
            "before": ref,
        }

    original = await user.read(entries)
    await user.send_cmd(move, change(note, name="Final", body="Lost"), 409)
    await user.send_cmd(move, change(note, name="Bad", url="https://example.org"), 422)
    await user.send_cmd(move, change(link, name="Wrong", url="file:///not-allowed"), 422)
    assert await user.read(entries) == original
    body = change(note, name="Reviewed", body="Approved")
    rid = str(uuid4())
    result = await user.send_cmd(move, body, rid=rid)
    assert await user.send_cmd(move, body, rid=rid) == result
    [moved, _] = await user.read(entries + "?parent_id=" + folder)
    assert moved["version"] == "2" and moved["body"] == "Approved"
    assert moved["creator"] == next(r["creator"] for r in original if r["id"] == note)
    await user.send_cmd(move, body, 409)
    await user.send_cmd(
        move, {**change(link, name="Updated", url="https://example.org/v2"), "before": note}
    )
    rows = await user.read(entries + "?parent_id=" + folder)
    assert [r["id"] for r in rows] == [link, note, ref]
    assert (rows[0]["name"], rows[0]["url"], rows[0]["version"]) == (
        "Updated",
        "https://example.org/v2",
        "2",
    )
    assert (rows[1]["name"], rows[1]["body"], rows[1]["version"]) == ("Reviewed", "Approved", "3")
