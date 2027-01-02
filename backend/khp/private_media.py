"""Record exact owner-verified versions alongside accepted editor changes."""

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import RowMapping

from .core import DB


async def bind_private(db: DB, row: RowMapping, versions: Iterable[tuple[UUID, UUID]]) -> None:
    if row["project_id"]:
        return
    pairs = set(versions)
    if not pairs:
        return
    # Retain previous pins for revision history. The reader still needs
    # current access to the document on every metadata and content read.
    await db.run(
        """INSERT INTO studio.private_media(workspace_id,document_id,space_id,file_id,version_id)
        SELECT org.scope(),:doc,:space,f,v
        FROM unnest(CAST(:files AS uuid[]),CAST(:versions AS uuid[])) AS refs(f,v)
        ON CONFLICT DO NOTHING""",
        doc=row["id"],
        space=row["space_id"],
        files=[f for f, _ in pairs],
        versions=[v for _, v in pairs],
    )
