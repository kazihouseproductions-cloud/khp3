"""Owner-only organizational link for a General document."""

from alembic import op

revision = "0082_personal_document_links"
down_revision = "0081_personal_markers"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.documents
        ADD COLUMN linked_project_id uuid,
        ADD FOREIGN KEY (workspace_id,linked_project_id) REFERENCES space.projects(workspace_id,id),
        ADD CHECK (linked_project_id IS NULL OR (project_id IS NULL AND group_id IS NULL))""")
    op.execute("GRANT UPDATE (linked_project_id) ON studio.documents TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
