"""Allow an owner to select inspected takes in their personal SceneFlow file."""

from alembic import op

revision = "0098_personal_takes"
down_revision = "0097_personal_groups"


def upgrade() -> None:
    op.execute("""CREATE POLICY private_take ON studio.takes FOR INSERT TO khp_api
        WITH CHECK(workspace_id=org.scope() AND actor=org.actor()
          AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND d.kind='cut'
            AND d.space_id=takes.space_id AND d.project_id IS NULL AND d.owner_id=org.actor())
          AND EXISTS(SELECT FROM media.file_versions v WHERE v.id=version_id AND v.file_id=takes.file_id
            AND v.space_id=takes.space_id AND (v.movie->>'frames')::int>=end_frame))""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
