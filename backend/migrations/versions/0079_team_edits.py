"""Retain archived teams and all roster changes in a reviewed transaction."""

from alembic import op

revision = "0079_team_edits"
down_revision = "0078_board_history"


def upgrade() -> None:
    op.execute("ALTER TABLE org.teams ADD COLUMN archived_at timestamptz")
    # A department transfer can affect two teams for each person. Preserve
    # the original actor and command ID on every affected membership.
    op.execute("""ALTER TABLE org.team_history
       DROP CONSTRAINT team_history_pkey,
       ADD PRIMARY KEY(workspace_id,actor,request_id,team_id,person_id),
       ADD COLUMN previous_home uuid, ADD COLUMN new_home uuid,
       ADD FOREIGN KEY(workspace_id,previous_home) REFERENCES org.teams,
       ADD FOREIGN KEY(workspace_id,new_home) REFERENCES org.teams""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
