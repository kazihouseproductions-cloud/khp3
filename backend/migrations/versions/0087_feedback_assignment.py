"""Retain SceneFlow review labels and an audience-scoped person on the author revision."""

from alembic import op

revision = "0087_feedback_assignment"
down_revision = "0086_feedback_status"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.feedback
        ADD COLUMN assignee_id uuid,
        ADD COLUMN department varchar(36) CHECK(department IS NULL OR length(trim(department))>0),
        ADD FOREIGN KEY(workspace_id,assignee_id) REFERENCES org.memberships,
        ADD CHECK(assignee_id IS NULL OR published_at IS NULL OR assignee_id=ANY(audience))""")
    op.execute("""CREATE INDEX feedback_reviewer ON studio.feedback(workspace_id,document_id,assignee_id)
        WHERE removed_at IS NULL AND assignee_id IS NOT NULL""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
