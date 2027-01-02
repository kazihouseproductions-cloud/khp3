"""Keep a selected source on the existing document attachment."""

from alembic import op

revision = "0100_discussion_sources"
down_revision = "0099_project_links"


def upgrade() -> None:
    for kind in ("message", "comment"):
        op.execute(f"""ALTER TABLE chat.{kind}_documents
            ADD COLUMN revision_id uuid,
            ADD COLUMN source_id uuid,
            ADD COLUMN frame integer,
            ADD CHECK ((source_id IS NULL)=(revision_id IS NULL)),
            ADD CHECK (frame IS NULL OR (source_id IS NOT NULL AND frame>=0)),
            ADD FOREIGN KEY(workspace_id,document_id,revision_id,source_id)
              REFERENCES studio.source_versions(workspace_id,document_id,revision_id,source_id)""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
