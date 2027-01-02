"""Retain Cutroom task links on the project task, including while it is recycled."""

from alembic import op

revision = "0094_cutroom_links"
down_revision = "0093_shoot_calendar"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.tasks ADD COLUMN cutroom_key text
       CHECK(cutroom_key IS NULL OR (project_id IS NOT NULL AND cutroom_key ~ '^[0-9a-f]{64}$'))""")
    op.execute("""CREATE UNIQUE INDEX cutroom_row_per_project
        ON work.tasks(workspace_id,project_id,cutroom_key) WHERE cutroom_key IS NOT NULL""")
    op.execute("GRANT SELECT(cutroom_key),INSERT(cutroom_key) ON work.tasks TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
