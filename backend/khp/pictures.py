"""Original picture breakdowns. Artwork, task changes and private pricing commit together."""

import json
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal, Self
from uuid import UUID, uuid4

from fastapi import APIRouter
from pydantic import Field, StringConstraints, model_validator

from . import ledger, tasks
from .core import (
    Context,
    Ctx,
    Day,
    Id,
    Model,
    Name,
    Receipt,
    Result,
    Version,
    check_version,
    require,
)
from .cost_policy import level
from .policy import Policy, load_policy
from .reviews import Paging, page

router = APIRouter(tags=["pictures"])
Unit = Annotated[float, Field(ge=0, le=1)]
Estimate = Annotated[float, Field(ge=0, le=1e9)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1200)]
Point = Annotated[list[Unit], Field(min_length=2, max_length=2)]


class Scene(Model):
    board: Id
    scene: Id


class BoardPicture(Model):
    board: Id
    image: Id


class Assignment(Model):
    owner_id: Id
    phase_id: Id
    due_date: Day | None = None


class GroupTask(Assignment):
    title: Name
    note: Note = ""


class Area(Model):
    id: Id
    title: Name
    note: Note = ""
    department: str = Field(default="", max_length=80)
    category: Literal["Character", "Prop", "Location", "Set", "Costume", "Artwork", "Other"] = (
        "Artwork"
    )
    x: Unit
    y: Unit
    w: Unit
    h: Unit
    points: list[Point] | None = Field(default=None, min_length=3, max_length=200)
    scene: Scene | None = None
    hours: Estimate | None = None
    task: Id | None = None
    cost: Estimate | None = None

    @model_validator(mode="after")
    def valid_area(self) -> Self:
        x, y, w, h = self.x, self.y, self.w, self.h
        if min(w, h) < 0.005 or max(x + w, y + h) > 1.000001:
            raise ValueError("Draw the area within the picture")
        if self.points:
            twice = 0.0
            for i, (u, v) in enumerate(self.points):
                if not (
                    x - 0.000001 <= u <= x + w + 0.000001 and y - 0.000001 <= v <= y + h + 0.000001
                ):
                    raise ValueError("The outline extends beyond the area")
                a, b = self.points[i - 1]
                twice += a * v - b * u
            if abs(twice) <= 0.00004:
                raise ValueError("Draw an outline with area")
        if self.cost is not None and Decimal(str(self.cost)) * 100 % 1 != 0:
            raise ValueError("Use at most two decimal places for BDT")
        return self


class AreaInput(Area):
    create: Assignment | None = None
    group: bool = False


class SavePicture(Model):
    revision: int = Field(ge=0, le=2**63 - 2)
    ledger_version: Version | None = None
    items: list[AreaInput] = Field(max_length=80)
    source: BoardPicture | None = None
    group: GroupTask | None = None

    @model_validator(mode="after")
    def plan(self) -> Self:
        if len({a.id for a in self.items}) != len(self.items):
            raise ValueError("Use unique area IDs")
        if any(sum(map(bool, (a.task, a.group, a.create))) > 1 for a in self.items):
            raise ValueError("Choose only one assignment")
        if any(a.group for a in self.items) != bool(self.group):
            raise ValueError("Check the group task details")
        return self


class Breakdown(Model):
    id: UUID
    file_id: UUID
    revision: int
    number: int
    created_at: datetime
    actor: UUID
    items: list[Area]
    ledger_version: str | None = None


class PictureSource(Model):
    id: str
    document_id: UUID
    source_id: UUID
    heading: str | None = None
    file_id: UUID | None = None
    version_id: UUID | None = None


# Resolve only readable, saved locations in the current project. No document content
# or personal project shortcuts are returned by this endpoint.
SCENES = """SELECT d.id document_id,s.source_id,s.label heading,s.position
 FROM studio.documents d JOIN studio.source_versions s ON s.workspace_id=d.workspace_id
     AND s.document_id=d.id AND s.revision_id=d.head
 WHERE d.project_id=:p AND d.kind='script' AND s.kind='scene'"""
IMAGES = """SELECT d.id document_id,CAST(n->>'id' AS uuid) source_id,v.file_id,v.id version_id
 FROM studio.documents d CROSS JOIN LATERAL jsonb_array_elements(
     CASE WHEN d.kind='mood' THEN d.content->'nodes' END) n
 JOIN media.file_versions v ON v.workspace_id=d.workspace_id AND v.space_id=d.space_id
     AND v.id=CAST(n->'image'->>'version_id' AS uuid) AND v.file_id=CAST(n->'image'->>'file_id' AS uuid)
 WHERE d.project_id=:p AND d.kind='mood' AND n->>'kind'='image' AND v.still IS NOT NULL"""


@router.get("/projects/{project}/picture-sources", operation_id="listPictureSources")
async def sources(ctx: Ctx, project: Id, query: Paging) -> Result[list[PictureSource]]:
    (await load_policy(ctx)).project(ctx, project)
    rows = await ctx.db.all(SCENES + " ORDER BY document_id,position,source_id", p=project)
    images = await ctx.db.all(IMAGES + " ORDER BY document_id,source_id", p=project)
    return page(
        ctx,
        query,
        [
            PictureSource(
                id=f"{r['document_id']}/{r['source_id']}",
                **{k: v for k, v in r.items() if k != "position"},
            )
            for r in [*rows, *images]
        ],
    )


async def costs(ctx: Context, project: UUID, items: list[dict[str, Any]]) -> dict[str, Decimal]:
    ids = [UUID(row["pin"]) for row in items if row.get("pin")]
    if not ids:
        return {}
    rows = await ctx.db.all(
        """SELECT DISTINCT ON(area_id) area_id,amount,cleared FROM finance.estimates
        WHERE project_id=:p AND area_id=ANY(CAST(:ids AS uuid[])) ORDER BY area_id,revision DESC""",
        p=project,
        ids=ids,
    )
    return {str(row["area_id"]): row["amount"] for row in rows if not row["cleared"]}


@router.get("/projects/{project}/picture-breakdowns", operation_id="listPictureBreakdowns")
async def breakdowns(ctx: Ctx, project: Id, query: Paging) -> Result[list[Breakdown]]:
    (await load_policy(ctx)).project(ctx, project)
    rows = await ctx.db.all(
        """SELECT DISTINCT ON(b.version_id) b.version_id AS id,b.file_id,b.revision,
      b.created_at,b.actor,b.items,v.number FROM work.picture_breakdowns b JOIN media.file_versions v
      ON b.workspace_id=v.workspace_id AND b.version_id=v.id AND b.file_id=v.file_id
      WHERE b.project_id=:p ORDER BY b.version_id,b.revision DESC""",
        p=project,
    )
    current = [i for r in rows for i in r["items"]]
    allowed = ctx.user["manage"] and await level(ctx, project) in ("manage", "review")
    prices = await costs(ctx, project, current) if allowed else {}
    version = None
    if allowed:
        version = str(
            (
                await ctx.db.one(
                    "SELECT version FROM finance.project_ledgers WHERE project_id=:p", p=project
                )
            )["version"]
        )
    scenes = (
        {(str(s["document_id"]), str(s["source_id"])) for s in await ctx.db.all(SCENES, p=project)}
        if any(i.get("scene") for i in current)
        else set()
    )
    ids = {UUID(i["task"]) for i in current if i.get("task")}
    visible = (
        {
            str(t["id"])
            for t in await ctx.db.all(
                "SELECT id FROM work.tasks WHERE project_id=:p AND recycled_at IS NULL AND id=ANY(CAST(:ids AS uuid[]))",
                p=project,
                ids=list(ids),
            )
        }
        if ids
        else set()
    )
    result = []
    for r in rows:
        items = []
        for i in r["items"]:
            data = dict(i)
            amount = prices.get(data.pop("pin", None))
            if amount is not None:
                data["cost"] = float(amount)
            if (s := data.get("scene")) and (s["board"], s["scene"]) not in scenes:
                data.pop("scene")
            if data.get("task") not in visible:
                data.pop("task", None)
            items.append(Area.model_validate(data))
        result.append(Breakdown(**{**dict(r), "items": items}, ledger_version=version))
    return page(ctx, query, result)


def region(file: UUID, version: UUID, row: dict[str, Any]) -> ledger.Region:
    x, y, right, bottom = (
        round(n * 10000) for n in (row["x"], row["y"], row["x"] + row["w"], row["y"] + row["h"])
    )
    return ledger.Region(
        file_id=file,
        version_id=version,
        label=row["title"],
        x=x,
        y=y,
        width=right - x,
        height=bottom - y,
    )


async def price(
    ctx: Context,
    project: UUID,
    file: UUID,
    version: UUID,
    body: SavePicture,
    previous: list[dict[str, Any]],
    items: list[dict[str, Any]],
) -> None:
    """Never put a price in shared history. Replaced geometry retires its immutable pin."""
    pending = {a.id: Decimal(str(a.cost)) for a in body.items if a.cost is not None}
    if not pending and not any(i.get("pin") for i in previous):
        return
    manager = await level(ctx, project) == "manage"
    require(manager or not pending)
    current = await costs(ctx, project, previous) if manager else {}
    after = {row["id"]: row for row in items}
    changes: list[tuple[UUID, ledger.Region, Decimal | None]] = []
    for old in previous:
        if not (key := old.get("pin")):
            continue
        new = after.get(old["id"])
        same = new is not None and region(file, version, old) == region(file, version, new)
        if not manager:
            require(same)
            assert new
            new["pin"] = key
            continue
        amount = pending.get(UUID(old["id"]))
        if same and amount is not None:
            assert new
            new["pin"] = key
            pending.pop(UUID(old["id"]))
            if amount != current.get(key):
                changes.append((UUID(key), region(file, version, new), amount))
        elif key in current:
            changes.append((UUID(key), region(file, version, old), None))
    for uid, amount in pending.items():
        pin = uuid4()
        row = after[str(uid)]
        row["pin"] = str(pin)
        changes.append((pin, region(file, version, row), amount))
    if not changes:
        return
    if any(i.get("pin") for i in previous):
        require(body.ledger_version, 409, "version_changed")
    n = await ledger.lock(ctx, project, body.ledger_version)
    for pin, area, value in changes:
        await ledger.bind_area(ctx, project, pin, area)
        estimate = ledger.ImageEstimate(
            base_version=str(n - 1),
            quantity="1",
            unit="item",
            unit_price=format(value or Decimal(0), "f"),
            reason="Picture breakdown",
            area=area,
        )
        await ledger.append_estimate(ctx, project, pin, estimate, n, cleared=value is None)
    await ledger.ledger_event(ctx, project, n, "savePictureBreakdown", version)


async def create_task(
    ctx: Context,
    policy: Policy,
    space: UUID,
    assignment: Assignment,
    title: str,
    note: str,
    checks: list[str],
    picture: str,
) -> UUID:
    task = tasks.CreateTask(
        owner_id=assignment.owner_id,
        phase_id=assignment.phase_id,
        due_date=assignment.due_date,
        title=title,
        brief=note,
        checklist=checks,
    )
    result = await tasks.insert_task(ctx, policy, space, task)
    await tasks.record_history(
        ctx, result, "createTask", "0", {}, {**task.model_dump(mode="json"), "picture": picture}
    )
    return result.id


async def link_activity(
    ctx: Context,
    project: UUID,
    old: list[dict[str, Any]],
    new: list[dict[str, Any]],
    created: set[UUID],
    picture: str,
) -> None:
    # A change to a private price alone never updates a shared task.
    def links(rows: list[dict[str, Any]], uid: str) -> list[dict[str, Any]]:
        return [{k: v for k, v in i.items() if k != "pin"} for i in rows if i.get("task") == uid]

    for uid in sorted({i["task"] for i in old + new if i.get("task")}):
        if UUID(uid) in created:
            continue
        before, after = links(old, uid), links(new, uid)
        if before == after:
            continue
        row = await ctx.db.optional(
            "SELECT version FROM work.tasks WHERE id=:id AND project_id=:p AND recycled_at IS NULL FOR UPDATE",
            id=UUID(uid),
            p=project,
        )
        if not row:
            require(not after, 404, "unavailable")
            continue
        change = "Unlinked" if not after else "Updated" if before else "Linked"
        node = await tasks.update(ctx, UUID(uid), {})
        await tasks.record_history(
            ctx,
            node,
            "savePictureBreakdown",
            str(row["version"]),
            {},
            {"picture": picture, "change": change},
        )


@router.put("/files/{file}/versions/{version}/breakdown", operation_id="savePictureBreakdown")
async def save(ctx: Ctx, file: Id, version: Id, body: SavePicture) -> Result[Receipt]:
    policy = await load_policy(ctx)
    info = await ctx.db.one(
        """SELECT s.project_id,v.space_id,v.number,f.name FROM media.file_versions v
       JOIN space.spaces s ON s.id=v.space_id AND s.workspace_id=v.workspace_id
       JOIN media.files f ON f.id=v.file_id AND f.workspace_id=v.workspace_id
       WHERE v.id=:v AND v.file_id=:f AND v.still IS NOT NULL AND s.project_id IS NOT NULL""",
        v=version,
        f=file,
    )
    project, space = info["project_id"], info["space_id"]
    policy.destination(ctx, project)
    inputs = (file, version, body.model_dump(mode="json"))
    if receipt := await ctx.previous("savePictureBreakdown", inputs):
        return ctx.result(receipt, receipt)
    previous = await ctx.db.optional(
        """SELECT revision,items FROM work.picture_breakdowns
        WHERE version_id=:v AND file_id=:f ORDER BY revision DESC LIMIT 1""",
        v=version,
        f=file,
    )
    check_version(previous["revision"] if previous else 0, str(body.revision))
    old = list(previous["items"]) if previous else []
    if body.source:
        require(
            await ctx.db.optional(
                IMAGES + " AND d.id=:b AND CAST(n->>'id' AS uuid)=:i AND v.id=:v AND v.file_id=:f",
                p=project,
                b=body.source.board,
                i=body.source.image,
                v=version,
                f=file,
            ),
            409,
            "board_image_changed",
        )
    scenes = {(a.scene.board, a.scene.scene) for a in body.items if a.scene}
    if scenes:
        require(
            scenes
            <= {(r["document_id"], r["source_id"]) for r in await ctx.db.all(SCENES, p=project)},
            404,
            "unavailable",
        )
    picture = f"{info['name']} · v{info['number']}"
    created: set[UUID] = set()
    group = None
    if body.group:
        group = await create_task(
            ctx,
            policy,
            space,
            body.group,
            body.group.title,
            body.group.note,
            [a.title for a in body.items if a.group],
            picture,
        )
        created.add(group)
    items = []
    for area in body.items:
        data = area.model_dump(mode="json", exclude={"create", "group", "cost"}, exclude_none=True)
        if area.create:
            key = await create_task(
                ctx, policy, space, area.create, area.title, area.note, [], picture
            )
            created.add(key)
            data["task"] = str(key)
        elif area.group:
            data["task"] = str(group)
        items.append(data)
    await link_activity(ctx, project, old, items, created, picture)
    await price(ctx, project, file, version, body, old, items)
    revision = body.revision + 1
    await ctx.db.run(
        """INSERT INTO work.picture_breakdowns(workspace_id,project_id,space_id,file_id,version_id,
        revision,actor,request_id,items) VALUES(org.scope(),:p,:s,:f,:v,:n,org.actor(),:r,CAST(:items AS jsonb))""",
        p=project,
        s=space,
        f=file,
        v=version,
        n=revision,
        r=ctx.request_id,
        items=json.dumps(items),
    )
    receipt = await ctx.commit_record(
        "savePictureBreakdown",
        inputs,
        subject=file,
        project_id=project,
        space_id=space,
        version=str(revision),
        previous_version=str(body.revision),
    )
    return ctx.result(receipt, receipt)
