"""Reviewed project transitions. An archived link survives. A recycled ancestor hides its branch."""

from dataclasses import replace
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter

from .core import Context, Ctx, Id, Model, Name, Result, check_version, fingerprint, require
from .policy import Policy
from .reviews import Impact, Paging, Proposal, page
from .security import normalize

router = APIRouter(tags=["projects"])


class Archive(Proposal):
    kind: Literal["archive", "unarchive"]
    project_id: Id


class Trash(Proposal):
    kind: Literal["recycle"]
    project_id: Id
    confirm_name: Name


class Relocate(Proposal):
    kind: Literal["move", "restore"]
    project_id: Id
    parent_id: Id | None
    name: Name


class RecycledProject(Model):
    id: UUID
    parent_id: UUID | None
    name: str
    version: str
    archived: bool


Transition = Archive | Trash | Relocate


@router.get("/admin/recycled-projects", operation_id="listRecycledProjects")
async def listing(ctx: Ctx, query: Paging) -> Result[list[RecycledProject]]:
    require(ctx.admin)
    rows = await ctx.db.all("""SELECT id,parent_id,name,version::text,previous_lifecycle='archived' archived
      FROM space.projects WHERE lifecycle='recycled' ORDER BY updated_at DESC,id""")
    return page(ctx, query, [RecycledProject(**r) for r in rows])


async def receipt_check(ctx: Context, policy: Policy, project: UUID) -> None:
    if project not in policy.projects and ctx.admin:
        await ctx.db.one(
            "SELECT 1 FROM space.projects WHERE id=:id AND lifecycle='recycled'", id=project
        )
    else:
        policy.project(ctx, project)


async def branch(ctx: Context, body: Transition) -> list[dict[str, Any]]:
    rows = await ctx.db.all(
        """WITH RECURSIVE branch AS (
    SELECT * FROM space.projects WHERE id=:p
    UNION ALL SELECT c.* FROM space.projects c JOIN branch b ON c.parent_id=b.id AND c.workspace_id=b.workspace_id
    WHERE c.lifecycle<>'recycled')
    SELECT b.*,s.id space_id FROM branch b JOIN space.spaces s ON b.id=s.project_id AND b.workspace_id=s.workspace_id
    ORDER BY (b.id=:p) DESC,b.id""",
        p=body.project_id,
    )
    require(rows, 404, "unavailable")
    return [dict(r) for r in rows]


async def validate(ctx: Context, policy: Policy, body: Transition) -> Impact:
    root = body.project_id
    if isinstance(body, Archive):
        policy.project(ctx, root)
        require(ctx.user["manage"])
    else:
        require(ctx.admin)
    rows = await branch(ctx, body)
    current = rows[0]
    restore = body.kind == "restore"
    if restore:
        require(current["lifecycle"] == "recycled", 409, "not_recycled")
    else:
        policy.project(ctx, root)
    check_version(current["version"], body.base_version)
    affected = {r["id"] for r in rows}
    require(ctx.admin or all(policy.visible(n, ctx.person) for n in affected))
    parent = current["parent_id"]
    name = current["name"]
    if isinstance(body, Archive):
        require(
            current["lifecycle"] == ("active" if body.kind == "archive" else "archived"),
            409,
            "archive_changed",
        )
        require(not parent or not policy.projects[parent]["archived"], 409, "archived_ancestor")
    elif isinstance(body, Trash):
        require(body.confirm_name == name, 422, "name_confirmation_required")
    else:
        parent, name = body.parent_id, body.name
        require(parent not in affected, 409, "project_cycle")
        if parent:
            require(not policy.project(ctx, parent)["archived"], 409, "archived_destination")
        require(
            not any(
                p != root and row["parent_id"] == parent and row["name_key"] == normalize(name)
                for p, row in policy.projects.items()
            ),
            409,
            "sibling_name_taken",
        )
        require(
            restore or (parent, name) != (current["parent_id"], current["name"]), 422, "unchanged"
        )
    after = replace(policy, projects={**policy.projects, **{r["id"]: r for r in rows}})
    after.projects[root] = {**current, "parent_id": parent, "name": name}
    effects = [f"{len(rows)} projects including the selected project."]
    if isinstance(body, Relocate):
        effects.append("Destination · " + after.path(root))
    if isinstance(body, Archive):
        effects.append("Existing links remain available under current access rules.")
    if isinstance(body, Trash):
        effects.append(
            "The branch and its work will be hidden until Admin restores it. Keep all source records."
        )
    # Restore is Admin-only. Inspect the assignments under the proposed scope only during this review.
    if restore:
        await ctx.db.run(
            "SELECT set_config('khp.projects',:ids,true)", ids=",".join(map(str, affected))
        )
    tasks = await ctx.db.all(
        """SELECT t.project_id,t.id,t.version,a.person_id FROM work.tasks t
          LEFT JOIN work.task_assignees a ON t.workspace_id=a.workspace_id AND t.id=a.task_id AND a.ended_at IS NULL
          WHERE t.project_id=ANY(:ids) AND t.completed_at IS NULL AND t.recycled_at IS NULL ORDER BY t.id,a.person_id""",
        ids=list(affected),
    )
    if restore:
        await ctx.db.run(
            "SELECT set_config('khp.projects',:ids,true)", ids=",".join(map(str, policy.projects))
        )
    effects.append(f"{len({r['id'] for r in tasks})} unfinished tasks.")
    if isinstance(body, Relocate):
        for task in tasks:
            if task["person_id"]:
                require(
                    after.visible(task["project_id"], task["person_id"]),
                    409,
                    "transfer_assignments_first",
                )
    if not isinstance(body, Archive):
        for person, member in policy.people.items():
            before = {n for n in affected if policy.visible(n, person)}
            future = (
                set()
                if isinstance(body, Trash)
                else {n for n in affected if after.visible(n, person)}
            )
            if before != future:
                effects.append(
                    f"{member['display_name']} · gain {len(future - before)}, lose {len(before - future)}"
                )
    token = fingerprint(
        [
            [(r["id"], r["version"]) for r in rows],
            [tuple(t) for t in tasks],
            policy.projects[parent]["version"] if parent else ctx.workspace["roots"],
        ]
    ).hex()
    return Impact(
        title=body.kind.title() + " " + current["name"],
        effects=effects,
        change_token=token,
        requires_password=not isinstance(body, Archive),
    )


async def transition(ctx: Context, body: Transition) -> dict[str, Any]:
    from .projects import history

    old = (await branch(ctx, body))[0]
    parent = body.parent_id if isinstance(body, Relocate) else old["parent_id"]
    name = body.name if isinstance(body, Relocate) else old["name"]
    state = {
        "archive": "archived",
        "unarchive": "active",
        "restore": old["previous_lifecycle"],
        "move": old["lifecycle"],
        "recycle": "recycled",
    }[body.kind]
    row = await ctx.db.one(
        """UPDATE space.projects SET parent_id=:parent,name=:name,name_key=:key,
      previous_lifecycle=CASE WHEN :state='recycled' THEN lifecycle END,lifecycle=:state,
      position=CASE WHEN parent_id IS DISTINCT FROM CAST(:parent AS uuid) OR lifecycle='recycled' THEN
          (SELECT coalesce(max(p.position),0)+1 FROM space.projects p WHERE p.parent_id IS NOT DISTINCT FROM CAST(:parent AS uuid))
          ELSE position END,version=version+1,updated_at=now() WHERE id=:id RETURNING id,version""",
        id=body.project_id,
        parent=parent,
        name=name,
        key=normalize(name),
        state=state,
    )
    await history(ctx, body.project_id, body.kind)
    await ctx.db.run(
        """INSERT INTO space.project_transitions(workspace_id,project_id,version,actor,request_id,operation,
        old_parent,new_parent,old_name,new_name,old_state,new_state)
        VALUES(org.scope(),:id,:v,org.actor(),:rid,:op,:was,:parent,:prior,:name,:old,:state)""",
        id=body.project_id,
        v=row["version"],
        rid=ctx.request_id,
        op=body.kind,
        was=old["parent_id"],
        parent=parent,
        prior=old["name"],
        name=name,
        old=old["lifecycle"],
        state=state,
    )
    for container in {parent, old["parent_id"]}:
        if container:
            await ctx.db.run(
                "UPDATE space.projects SET version=version+1,updated_at=now() WHERE id=:id",
                id=container,
            )
            await history(ctx, container, "child." + body.kind)
        else:
            await ctx.db.run("UPDATE org.workspaces SET roots=roots+1 WHERE id=org.scope()")
    return {**row, "space_id": old["space_id"]}
