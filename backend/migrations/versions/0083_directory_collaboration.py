"""Scoped directory discussion and delegated folder actions."""

from alembic import op

revision = "0083_directory_collaboration"
down_revision = "0082_personal_document_links"


def upgrade() -> None:
    op.execute("""CREATE TABLE space.entry_grants(
        workspace_id uuid NOT NULL, space_id uuid NOT NULL, entry_id uuid NOT NULL,
        person_id uuid NOT NULL, issuer uuid NOT NULL,
        level text NOT NULL CHECK(level IN ('inherit','viewer','commenter','editor')),
        upload boolean NOT NULL, create_module boolean NOT NULL,
        PRIMARY KEY(workspace_id,entry_id,person_id),
        FOREIGN KEY(workspace_id,space_id,entry_id) REFERENCES space.entries(workspace_id,space_id,id),
        FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
        FOREIGN KEY(workspace_id,issuer) REFERENCES org.memberships
    )""")
    op.execute("""CREATE TABLE space.entry_comments(
        workspace_id uuid NOT NULL, space_id uuid NOT NULL, entry_id uuid NOT NULL,
        id uuid NOT NULL DEFAULT gen_random_uuid(), author uuid NOT NULL, request_id uuid NOT NULL,
        body varchar(4000) NOT NULL CHECK(length(trim(body))>0),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,author,request_id),
        FOREIGN KEY(workspace_id,space_id,entry_id) REFERENCES space.entries(workspace_id,space_id,id),
        FOREIGN KEY(workspace_id,author) REFERENCES org.memberships
    )""")
    op.execute(
        "CREATE INDEX entry_thread ON space.entry_comments(workspace_id,entry_id,created_at,id)"
    )
    op.execute("ALTER TABLE space.entry_grants ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE space.entry_comments ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY visible ON space.entry_grants TO khp_api USING(
         workspace_id=org.scope() AND space.visible_space(space_id))
         WITH CHECK(workspace_id=org.scope() AND space.visible_space(space_id) AND issuer=org.actor())""")
    op.execute("""CREATE POLICY visible ON space.entry_comments TO khp_api USING(
         workspace_id=org.scope() AND space.visible_space(space_id))
         WITH CHECK(workspace_id=org.scope() AND space.visible_space(space_id) AND author=org.actor())""")
    op.execute(
        "GRANT SELECT,INSERT,UPDATE(issuer,level,upload,create_module) ON space.entry_grants TO khp_api"
    )
    op.execute("GRANT SELECT,INSERT ON space.entry_comments TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
