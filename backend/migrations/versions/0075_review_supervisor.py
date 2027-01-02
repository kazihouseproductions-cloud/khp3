"""The task review contact is a preference, separate from reporting lines."""

from alembic import op

revision = "0075_review_supervisor"
down_revision = "0074_task_planning"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.tasks ADD COLUMN review_supervisor_id uuid,
        ADD CHECK(review_supervisor_id IS NULL OR project_id IS NOT NULL),
        ADD FOREIGN KEY(workspace_id, review_supervisor_id) REFERENCES org.memberships""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
