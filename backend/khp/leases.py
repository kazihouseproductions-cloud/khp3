"""Short property claims, serialized with commits by the document row lock."""

import secrets
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncEngine

from .core import DB, digest, require
from .participants import Maintain, Reserve

EPOCH = uuid4()  # The deployment has exactly one API process.
MOVES = {
    ("shot", "order"): "shot.move",
    ("panel", "order"): "panel.move",
    ("panel", "timing"): "panel.retime",
    ("clip", "timing"): "clip.move",
    ("node", "geometry"): "mood.move",
}
PROTECTED = {op: group for group, op in MOVES.items()} | {
    "clip.select": ("clip", "timing"),
    "clip.remove": ("clip", "timing"),
    "clip.details": ("clip", "timing"),
    "clip.audio": ("clip", "timing"),
    "clip.layout": ("clip", "timing"),
    "clip.info": ("clip", "timing"),
    "shot.remove": ("shot", "order"),
    "panel.remove": ("panel", "order"),
    "take.append": ("clip", "timing"),
    "take.details": ("clip", "timing"),
    "take.files": ("clip", "timing"),
    "mood.remove": ("node", "geometry"),
}


async def disconnect(engine: AsyncEngine, room: UUID) -> None:
    async with engine.begin() as conn:
        await DB(conn).run("SELECT studio.release_connection(:room)", room=room)


async def reserve(db: DB, row: RowMapping, frame: Reserve) -> dict[str, Any]:
    kind = frame.target.kind
    op = MOVES.get((kind, frame.property))
    require(op and frame.target.exists(row["content"]), 409, "missing_target")
    require(frame.baseSequence <= row["sequence"], 409, "sequence_gap")
    # A peer editing the caption or prompt is independent of a move.
    changed = await db.optional(
        """SELECT 1 FROM studio.changes WHERE document_id=:doc
      AND generation=:gen AND sequence>:base AND operation=:op AND target=:target LIMIT 1""",
        doc=row["id"],
        gen=row["generation"],
        base=frame.baseSequence,
        op=op,
        target=f"{'mood' if kind == 'node' else op}/{frame.target.id}",
    )
    require(not changed, 409, "position_changed")
    await db.run("SELECT studio.expire_claims(:e)", e=EPOCH)
    token = secrets.token_urlsafe(32)
    result = await db.optional(
        """INSERT INTO studio.edit_leases(workspace_id,space_id,document_id,
      generation,kind,object_id,property,holder,room,gesture,epoch,policy,expires_at,proof)
      SELECT org.scope(),:space,:doc,:generation,:kind,:obj,:prop,org.actor(),:room,:gesture,
      :epoch,policy,clock_timestamp()+interval '8 seconds',:proof FROM org.workspaces WHERE id=org.scope()
      ON CONFLICT DO NOTHING RETURNING gesture""",
        space=row["space_id"],
        doc=row["id"],
        generation=row["generation"],
        kind=kind,
        obj=frame.target.id,
        prop=frame.property,
        room=frame.room,
        gesture=frame.gesture,
        epoch=EPOCH,
        proof=digest(token),
    )
    if not result:
        return {"type": "busy", "gesture": str(frame.gesture)}
    return {"type": "reserved", "gesture": str(frame.gesture), "reservation": token}


CURRENT = """holder=org.actor() AND room=:room AND gesture=:gesture AND epoch=:epoch
 AND policy=(SELECT policy FROM org.workspaces WHERE id=org.scope())
 AND proof=:proof AND expires_at>clock_timestamp()"""


async def maintain(db: DB, frame: Maintain) -> dict[str, Any]:
    renew = frame.type == "renew"
    action = (
        "UPDATE studio.edit_leases SET expires_at=clock_timestamp()+interval '8 seconds'"
        if renew
        else "DELETE FROM studio.edit_leases"
    )
    held = await db.optional(
        action + " WHERE " + CURRENT + " RETURNING gesture",
        room=frame.room,
        gesture=frame.gesture,
        epoch=EPOCH,
        proof=digest(frame.reservation),
    )
    return {
        "type": ("reserved" if renew else "released") if held else "expired",
        "gesture": str(frame.gesture),
    }


async def guard(
    db: DB,
    row: RowMapping,
    operation: str,
    key: UUID,
    room: UUID | None = None,
    gesture: UUID | None = None,
    reservation: str | None = None,
    base: int | None = None,
) -> None:
    """Check non-pointer commands too. Only a successful matching drop consumes its claim."""
    group = PROTECTED.get(operation)
    if not group:
        require(reservation is None, 409, "invalid_reservation")
        return
    kind, prop = group
    params = {
        "doc": row["id"],
        "space": row["space_id"],
        "gen": row["generation"],
        "obj": key,
        "kind": kind,
        "prop": prop,
    }
    target = """document_id=:doc AND space_id=:space AND generation=:gen AND object_id=:obj
         AND kind=:kind AND property=:prop"""
    if reservation:
        require(operation == MOVES[group], 409, "wrong_operation")
        used = await db.optional(
            "DELETE FROM studio.edit_leases WHERE "
            + target
            + " AND "
            + CURRENT
            + " RETURNING gesture",
            **params,
            room=room,
            gesture=gesture,
            proof=digest(reservation),
            epoch=EPOCH,
        )
        require(used, 409, "expired_reservation")
    else:
        active = await db.optional(
            "SELECT 1 FROM studio.edit_leases WHERE "
            + target
            + """
          AND epoch=:epoch AND expires_at>clock_timestamp()
          AND policy=(SELECT policy FROM org.workspaces WHERE id=org.scope())""",
            **params,
            epoch=EPOCH,
        )
        require(not active, 409, "target_busy")
    if operation == "mood.move" and base is not None:
        # Content revisions deliberately exclude geometry, so check geometry separately.
        require(
            not await db.optional(
                """SELECT 1 FROM studio.changes WHERE document_id=:doc
          AND generation=:gen AND sequence>:base AND operation='mood.move' AND target=:target LIMIT 1""",
                doc=row["id"],
                gen=row["generation"],
                base=base,
                target="mood/" + str(key),
            ),
            409,
            "position_changed",
        )
