"""Persist the original project settings without replacing existing metadata."""

from alembic import op

revision = "0080_project_details"
down_revision = "0079_team_edits"


def upgrade() -> None:
    op.execute("""ALTER TABLE space.projects
        ADD COLUMN symbol varchar(8) NOT NULL DEFAULT '',
        ADD COLUMN color varchar(7) CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'),
        ADD COLUMN stage varchar(120) NOT NULL DEFAULT '',
        ADD COLUMN start_date date, ADD COLUMN due_date date,
        ADD COLUMN supervisor_id uuid, ADD COLUMN cover_id uuid,
        ADD FOREIGN KEY (workspace_id,supervisor_id) REFERENCES org.memberships,
        ADD FOREIGN KEY (workspace_id,cover_id) REFERENCES media.files(workspace_id,id),
        ADD CONSTRAINT project_dates CHECK (start_date IS NULL OR due_date IS NULL OR start_date<=due_date)""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
