"""Index stable project screenplay headings for breakdown and production links."""

from alembic import op

revision = "0077_screenplay_sources"
down_revision = "0076_discussion_links"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.sources DROP CONSTRAINT sources_kind_check,
        ADD CONSTRAINT sources_kind_check CHECK(kind IN ('shot','panel','scene'))""")
    # The generated constraint names depend on how PostgreSQL named
    # column and multi-column checks in the first installation.
    op.execute("""DO $$
        DECLARE rule record;
        BEGIN
          FOR rule IN SELECT conname FROM pg_constraint WHERE contype='c'
            AND conrelid='studio.source_versions'::regclass AND
            (pg_get_constraintdef(oid) LIKE '%parent_id IS NULL%'
             OR pg_get_constraintdef(oid) LIKE '%end_frame > first_frame%')
          LOOP
            EXECUTE format('ALTER TABLE studio.source_versions DROP CONSTRAINT %I',rule.conname);
          END LOOP;
        END $$""")
    op.execute("""ALTER TABLE studio.source_versions
        ADD CONSTRAINT source_parent_kind CHECK((kind='panel')=(parent_id IS NOT NULL)),
        ADD CONSTRAINT source_time_range CHECK(
            (kind='scene' AND first_frame=0 AND end_frame=0 AND fps=1) OR
            (kind IN ('shot','panel') AND end_frame>first_frame))""")
    # Reuse the immutable block UUID. Never index a personal script, a
    # deleted heading, notes, revision marks or a writer's private settings.
    op.execute("""CREATE TEMP TABLE khp_heading_backfill ON COMMIT DROP AS
        SELECT d.workspace_id,d.id document_id,h.id revision_id,
          CAST(block->>'id' AS uuid) source_id,
          row_number() OVER(PARTITION BY d.workspace_id,d.id,h.id ORDER BY n)-1 position,
          left(block->>'text',1000) label
        FROM studio.documents d
        JOIN studio.document_revisions h ON h.workspace_id=d.workspace_id AND h.document_id=d.id
        CROSS JOIN LATERAL jsonb_array_elements(h.content->'entries') WITH ORDINALITY AS e(block,n)
        WHERE d.kind='script' AND d.project_id IS NOT NULL AND h.content->>'format'='script/1'
          AND block->>'type'='Scene Heading'""")
    op.execute("""INSERT INTO studio.sources(workspace_id,document_id,id,kind)
      SELECT DISTINCT workspace_id,document_id,source_id,'scene' FROM khp_heading_backfill""")
    op.execute("""INSERT INTO studio.source_versions(workspace_id,document_id,revision_id,source_id,kind,position,label,first_frame,end_frame,fps)
      SELECT workspace_id,document_id,revision_id,source_id,'scene',position,label,0,0,1 FROM khp_heading_backfill""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
