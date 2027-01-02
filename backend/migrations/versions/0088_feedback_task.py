"""Remember which published note caused a reviewed shot task."""

from alembic import op

revision = "0088_feedback_task"
down_revision = "0087_feedback_assignment"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.task_sources
        ADD COLUMN feedback_id uuid,
        ADD COLUMN feedback_version bigint,
        ADD FOREIGN KEY(workspace_id,feedback_id) REFERENCES studio.feedback,
        ADD CHECK((feedback_id IS NULL)=(feedback_version IS NULL) AND feedback_version>0)""")
    op.execute("""CREATE UNIQUE INDEX one_feedback_task ON work.task_sources(workspace_id,feedback_id)
        WHERE feedback_id IS NOT NULL AND NOT ended""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
