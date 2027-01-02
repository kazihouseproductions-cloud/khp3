"""Version-specific artwork planning. Batch estimate lines share one locked ledger revision."""

from alembic import op

revision = "0084_picture_breakdowns"
down_revision = "0083_directory_collaboration"


def upgrade() -> None:
    op.execute("""CREATE TABLE work.picture_breakdowns(
        workspace_id uuid NOT NULL, project_id uuid NOT NULL, space_id uuid NOT NULL,
        file_id uuid NOT NULL, version_id uuid NOT NULL, revision bigint NOT NULL CHECK(revision>0),
        actor uuid NOT NULL, request_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        items jsonb NOT NULL CHECK(jsonb_typeof(items)='array' AND jsonb_array_length(items)<=80
           AND NOT jsonb_path_exists(items, '$[*].cost')),
        PRIMARY KEY(workspace_id,version_id,revision), UNIQUE(workspace_id,actor,request_id,version_id),
        FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
        FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
        FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
    )""")
    op.execute("""CREATE INDEX by_picture_project ON work.picture_breakdowns
                   (workspace_id,project_id,version_id,revision DESC)""")
    op.execute("ALTER TABLE work.picture_breakdowns ENABLE ROW LEVEL SECURITY")
    visible = """workspace_id=org.scope() AND space.visible_space(space_id)
       AND EXISTS(SELECT FROM media.file_versions v WHERE v.id=version_id
                   AND v.file_id=picture_breakdowns.file_id AND v.still IS NOT NULL)"""
    op.execute(
        f"""CREATE POLICY visible ON work.picture_breakdowns FOR SELECT TO khp_api USING({visible})"""
    )
    op.execute(f"""CREATE POLICY record ON work.picture_breakdowns FOR INSERT TO khp_api
                 WITH CHECK(actor=org.actor() AND {visible})""")
    op.execute("GRANT SELECT,INSERT ON work.picture_breakdowns TO khp_api")
    # A single confirmed save may price multiple areas or retire a previous rectangle.
    # A task estimate still has exactly one line for the revision (area_id IS NULL).
    op.execute("""ALTER TABLE finance.estimates
        DROP CONSTRAINT estimates_workspace_id_project_id_revision_key,
        ADD CONSTRAINT estimate_per_area UNIQUE NULLS NOT DISTINCT(workspace_id,project_id,revision,area_id)""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
