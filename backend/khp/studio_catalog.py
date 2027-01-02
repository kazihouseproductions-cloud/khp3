"""Register a stable directory reference without treating display names as identity."""

from typing import Literal
from uuid import UUID

from .core import Context
from .security import normalize


async def register_entry(
    ctx: Context,
    space: UUID,
    kind: Literal["document", "group"],
    key: UUID,
    title: str,
    parent: UUID | None = None,
) -> None:
    if parent:
        from .entries import ancestry, authorize_entry, tree

        rows = await tree(ctx, space)
        ancestry(rows, parent)
        await authorize_entry(ctx, space, rows, parent, "document")
    await ctx.db.run(
        "SELECT set_config('khp.directory_command',:rid,true)", rid=str(ctx.request_id)
    )
    for label in (title, title[:80] + " · " + str(key)):
        created = await ctx.db.optional(
            """INSERT INTO space.entries(workspace_id,space_id,parent_id,name,name_key,kind,position,document_id,group_id,canonical)
        SELECT org.scope(),:s,:parent,:title,:name,:kind,coalesce(max(position),0)+1,:doc,:group,true
        FROM space.entries WHERE space_id=:s AND parent_id IS NOT DISTINCT FROM CAST(:parent AS uuid)
        AND recycled_at IS NULL ON CONFLICT DO NOTHING RETURNING id""",
            s=space,
            parent=parent,
            title=label,
            name=normalize(label),
            kind=kind,
            doc=key if kind == "document" else None,
            group=key if kind == "group" else None,
        )
        if created:
            return
    from .core import Problem

    raise Problem(409, "name_conflict")


async def rename_entry(
    ctx: Context, kind: Literal["group", "document"], key: UUID, title: str
) -> None:
    await ctx.db.run(
        "SELECT set_config('khp.directory_command',:rid,true)", rid=str(ctx.request_id)
    )
    # The alias can carry a suffix where several records have the same display title.
    row = await ctx.db.optional(
        """SELECT id,space_id,parent_id FROM space.entries
         WHERE canonical AND kind=:kind AND coalesce(document_id,group_id)=:key""",
        kind=kind,
        key=key,
    )
    if row:
        collision = await ctx.db.optional(
            """SELECT 1 FROM space.entries WHERE space_id=:s AND id<>:id
            AND parent_id IS NOT DISTINCT FROM CAST(:parent AS uuid) AND name_key=:name AND recycled_at IS NULL""",
            id=row["id"],
            s=row["space_id"],
            parent=row["parent_id"],
            name=normalize(title),
        )
        label = title[:80] + " · " + str(key) if collision else title
        await ctx.db.run(
            """UPDATE space.entries SET name=:n,name_key=:name,version=version+1,updated_at=now()
                        WHERE id=:id""",
            id=row["id"],
            n=label,
            name=normalize(label),
        )
