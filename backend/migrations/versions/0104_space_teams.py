"""Original People teams and their managed project positions."""

from alembic import op

revision = "0104_space_teams"
down_revision = "0103_division_details"


def upgrade() -> None:
    op.execute("""CREATE TABLE space.crews(
        workspace_id uuid NOT NULL,space_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
        name_key text NOT NULL,details jsonb NOT NULL,retired_at timestamptz,
        PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,space_id,id),
        FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces(workspace_id,id)
    )""")
    op.execute("""CREATE UNIQUE INDEX crew_names ON space.crews(workspace_id,space_id,name_key)
        WHERE retired_at IS NULL""")
    op.execute("ALTER TABLE space.crews ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY visible ON space.crews TO khp_api
        USING(workspace_id=org.scope() AND space.visible_space(space_id))""")
    op.execute("GRANT SELECT,INSERT,UPDATE(name_key,details,retired_at) ON space.crews TO khp_api")
    op.execute("""ALTER TABLE space.tool_groups ADD COLUMN crew_id uuid,
        ADD FOREIGN KEY(workspace_id,crew_id) REFERENCES space.crews(workspace_id,id)""")
    op.execute("""CREATE INDEX crew_positions ON space.tool_groups(workspace_id,project_id,crew_id)
        WHERE crew_id IS NOT NULL AND retired_at IS NULL""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
