"""Allow whole document revisions, exact edit frames and storyboard ordering."""

from alembic import op

revision = "0099_project_links"
down_revision = "0098_personal_takes"


def upgrade() -> None:
    # Only replace the two old endpoint shape checks. Source references retain
    # their composite FK. A whole document must also have a real revision.
    op.execute("""DO $$
    DECLARE c name;
    BEGIN
      SELECT conname INTO STRICT c FROM pg_constraint WHERE contype='c'
        AND conrelid='studio.reference_links'::regclass
        AND pg_get_expr(conbin,conrelid) LIKE '%num_nonnulls(target_document, target_revision, target_source)%';
      EXECUTE format('ALTER TABLE studio.reference_links DROP CONSTRAINT %I',c);
      SELECT conname INTO STRICT c FROM pg_constraint WHERE contype='c'
        AND conrelid='studio.reference_links'::regclass
        AND pg_get_expr(conbin,conrelid) LIKE '%num_nonnulls(target_source, task_id, file_id)%';
      EXECUTE format('ALTER TABLE studio.reference_links DROP CONSTRAINT %I',c);
    END $$""")
    op.execute("CREATE SEQUENCE studio.reference_order")
    op.execute("GRANT USAGE ON SEQUENCE studio.reference_order TO khp_api")
    op.execute("""ALTER TABLE studio.reference_links
        ALTER COLUMN source_id DROP NOT NULL,
        DROP CONSTRAINT reference_links_category_check,
        ADD CONSTRAINT link_category CHECK(category IN
          ('reference','continuity','adaptation','cast','props','locations','artwork')),
        ADD CONSTRAINT link_end CHECK(
          (target_document IS NULL)=(target_revision IS NULL)
          AND (target_source IS NULL OR target_document IS NOT NULL)
          AND num_nonnulls(target_document,task_id,file_id)=1),
        ADD FOREIGN KEY(workspace_id,document_id,revision_id) REFERENCES studio.document_revisions,
        ADD FOREIGN KEY(workspace_id,target_document,target_revision) REFERENCES studio.document_revisions,
        ADD COLUMN start_frame integer CHECK(start_frame IS NULL OR (source_id IS NOT NULL AND start_frame>=0)),
        ADD COLUMN target_frame integer CHECK(target_frame IS NULL OR (target_source IS NOT NULL AND target_frame>=0)),
        ADD COLUMN position numeric NOT NULL DEFAULT nextval('studio.reference_order')""")
    op.execute("GRANT UPDATE(position) ON studio.reference_links TO khp_api")
    op.execute("ALTER TABLE studio.reference_history ADD COLUMN position numeric")
    op.execute("""CREATE UNIQUE INDEX unique_link_frame ON studio.reference_links(
        workspace_id,document_id,revision_id,source_id,start_frame,target_document,target_revision,
        target_source,target_frame,task_id,file_id,file_version,category) NULLS NOT DISTINCT WHERE NOT removed""")
    op.execute("DROP INDEX studio.one_reference")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
