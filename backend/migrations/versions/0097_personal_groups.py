"""Keep private Cutroom and SceneFlow groups inside their owner's General space."""

from alembic import op

revision = "0097_personal_groups"
down_revision = "0096_draft_plans"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.document_groups ALTER COLUMN project_id DROP NOT NULL,
        ADD COLUMN personal_id uuid GENERATED ALWAYS AS
            (CASE WHEN project_id IS NULL THEN owner_id END) STORED,
        ADD CONSTRAINT group_personal_space FOREIGN KEY(workspace_id,space_id,personal_id)
            REFERENCES space.spaces(workspace_id,id,person_id)""")
    op.execute("""CREATE POLICY private_group ON studio.document_groups TO khp_api
        USING (workspace_id=org.scope() AND project_id IS NULL AND owner_id=org.actor())
        WITH CHECK (workspace_id=org.scope() AND project_id IS NULL AND owner_id=org.actor())""")
    # 0044 used an automatically assigned check name. Keep its slot pairing,
    # identity, space and uniqueness checks and remove just the project restriction.
    op.execute("""DO $$
    DECLARE restriction name;
    BEGIN
      SELECT conname INTO STRICT restriction FROM pg_constraint
      WHERE conrelid='studio.documents'::regclass AND contype='c'
        AND translate(pg_get_expr(conbin,conrelid),'() ','')='group_idISNULLORproject_idISNOTNULL';
      EXECUTE format('ALTER TABLE studio.documents DROP CONSTRAINT %I',restriction);
    END $$""")
    op.execute("""ALTER TABLE studio.documents DROP CONSTRAINT editor_kind,
        ADD CONSTRAINT editor_kind CHECK(
          (kind='sheet' AND tab='writer/sheets') OR
          (kind='script' AND tab='writer/write') OR
          (kind='word' AND tab='writer/word') OR
          (kind='slides' AND tab='writer/slides') OR
          (kind='story' AND tab='flow/story') OR
          (kind='cut' AND tab='flow/edit') OR
          (kind='mood' AND tab='writer/mood')
        ) NOT VALID""")
    op.execute("ALTER TABLE studio.documents VALIDATE CONSTRAINT editor_kind")
    # Project policies still resolve the exact tab. Private sources and timing
    # leases require the same document permission as the journal writer.
    for table in ("sources", "source_versions", "edit_leases"):
        lease = (
            "holder=org.actor() AND d.generation=edit_leases.generation"
            " AND d.space_id=edit_leases.space_id AND "
            if table == "edit_leases"
            else ""
        )
        op.execute(f"""CREATE POLICY private_writer ON studio.{table} FOR INSERT TO khp_api
            WITH CHECK(workspace_id=org.scope() AND EXISTS(
              SELECT FROM studio.documents d WHERE {lease}d.id=document_id
              AND d.project_id IS NULL AND (d.owner_id=org.actor() OR EXISTS(
                SELECT FROM studio.document_grants g WHERE g.document_id=d.id
                AND g.person_id=org.actor() AND g.permission='edit'))))""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
