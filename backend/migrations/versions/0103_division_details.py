"""Division appearance and delivery display options, separate from membership."""

from alembic import op

revision = "0103_division_details"
down_revision = "0102_directory_credit"


def upgrade() -> None:
    op.execute("""CREATE TABLE space.division_details(
        workspace_id uuid NOT NULL,space_id uuid NOT NULL,
        version bigint NOT NULL DEFAULT 1 CHECK (version>0),
        symbol text NOT NULL DEFAULT '',code text NOT NULL DEFAULT '',description text NOT NULL DEFAULT '',
        color text,show_score boolean NOT NULL DEFAULT true,supervisor_id uuid,cover_id uuid,
        PRIMARY KEY(workspace_id,space_id),
        FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces(workspace_id,id),
        FOREIGN KEY(workspace_id,supervisor_id) REFERENCES org.memberships(workspace_id,person_id)
    )""")
    op.execute("ALTER TABLE space.division_details ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY division_scope ON space.division_details TO khp_api
        USING (workspace_id=org.scope() AND space.visible_space(space_id)
          AND EXISTS(SELECT 1 FROM space.spaces s WHERE s.workspace_id=org.scope() AND s.id=space_id AND s.team_id IS NOT NULL))""")
    op.execute("""GRANT SELECT,INSERT,UPDATE(version,symbol,code,description,color,show_score,supervisor_id,cover_id)
        ON space.division_details TO khp_api""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
