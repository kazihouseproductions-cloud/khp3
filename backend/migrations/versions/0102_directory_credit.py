"""Expose the creator and creation time of visible directory items."""

from alembic import op

revision = "0102_directory_credit"
down_revision = "0101_document_media"


def upgrade() -> None:
    op.execute("""CREATE POLICY directory_creator ON space.entry_history FOR SELECT TO khp_api
        USING (workspace_id=org.scope() AND version=1 AND EXISTS(
           SELECT FROM space.entries e WHERE e.workspace_id=entry_history.workspace_id
           AND e.id=entry_history.entry_id))""")
    op.execute("""GRANT SELECT(workspace_id,entry_id,version,actor,recorded_at)
         ON space.entry_history TO khp_api""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
