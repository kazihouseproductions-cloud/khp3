"""Read only verified file versions attached to a shared personal document."""

from alembic import op

revision = "0101_document_media"
down_revision = "0100_discussion_sources"


def upgrade() -> None:
    op.execute("""CREATE TABLE studio.private_media(
        workspace_id uuid NOT NULL,document_id uuid NOT NULL,space_id uuid NOT NULL,
        file_id uuid NOT NULL,version_id uuid NOT NULL,
        PRIMARY KEY(workspace_id,document_id,file_id,version_id),
        FOREIGN KEY(workspace_id,space_id,document_id)
            REFERENCES studio.documents(workspace_id,space_id,id),
        FOREIGN KEY(workspace_id,space_id,file_id,version_id)
            REFERENCES media.file_versions(workspace_id,space_id,file_id,id))""")
    op.execute(
        "CREATE INDEX private_version ON studio.private_media(workspace_id,file_id,version_id)"
    )
    # Existing verified attachments can predate the new journal hooks. Only
    # trust the relational bindings, never arbitrary IDs in a JSON field.
    for source in ("takes", "media_bindings"):
        op.execute(f"""INSERT INTO studio.private_media
            SELECT p.workspace_id,p.document_id,p.space_id,p.file_id,p.version_id
            FROM studio.{source} p JOIN studio.documents d ON d.workspace_id=p.workspace_id
            AND d.id=p.document_id AND d.project_id IS NULL ON CONFLICT DO NOTHING""")
    op.execute("ALTER TABLE studio.private_media ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY document_reader ON studio.private_media FOR SELECT TO khp_api
        USING(workspace_id=org.scope() AND EXISTS(SELECT FROM studio.documents d
          WHERE d.workspace_id=private_media.workspace_id AND d.id=private_media.document_id
          AND d.project_id IS NULL))""")
    op.execute("""CREATE POLICY document_owner ON studio.private_media FOR INSERT TO khp_api
        WITH CHECK(workspace_id=org.scope() AND EXISTS(SELECT FROM studio.documents d
          WHERE d.workspace_id=private_media.workspace_id AND d.id=private_media.document_id
          AND d.project_id IS NULL AND d.owner_id=org.actor()))""")
    op.execute("GRANT SELECT,INSERT ON studio.private_media TO khp_api")
    op.execute("""CREATE POLICY shared_attachment ON media.file_versions FOR SELECT TO khp_api
        USING(workspace_id=org.scope() AND EXISTS(SELECT FROM studio.private_media a
          WHERE a.workspace_id=file_versions.workspace_id AND a.file_id=file_versions.file_id
          AND a.version_id=file_versions.id))""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
