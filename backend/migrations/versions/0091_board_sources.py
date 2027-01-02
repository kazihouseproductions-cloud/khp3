"""Index saved project board cards without copying conversations into tasks."""

from alembic import op

revision = "0091_board_sources"
down_revision = "0090_writer_media"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.sources DROP CONSTRAINT sources_kind_check,
        ADD CONSTRAINT sources_kind_check CHECK(kind IN ('shot','panel','scene','card'))""")
    op.execute("""ALTER TABLE studio.source_versions DROP CONSTRAINT source_time_range,
        ADD CONSTRAINT source_time_range CHECK(
          (kind IN ('scene','card') AND first_frame=0 AND end_frame=0 AND fps=1)
          OR (kind IN ('shot','panel') AND end_frame>first_frame))""")
    op.execute("""CREATE TEMP TABLE khp_saved_cards ON COMMIT DROP AS
        SELECT d.workspace_id,d.id document_id,h.id revision_id,
          CAST(node->>'id' AS uuid) source_id,n-1 position,
          left(coalesce(nullif(node->>'text',''),'Board card '||n),1000) label
        FROM studio.documents d
        JOIN studio.document_revisions h ON h.workspace_id=d.workspace_id AND h.document_id=d.id
        CROSS JOIN LATERAL jsonb_array_elements(h.content->'nodes') WITH ORDINALITY AS e(node,n)
        WHERE d.kind='mood' AND d.project_id IS NOT NULL AND h.content->>'format'='mood/1'""")
    op.execute("""INSERT INTO studio.sources(workspace_id,document_id,id,kind)
      SELECT DISTINCT workspace_id,document_id,source_id,'card' FROM khp_saved_cards""")
    op.execute("""INSERT INTO studio.source_versions(workspace_id,document_id,revision_id,source_id,kind,position,label,first_frame,end_frame,fps)
      SELECT workspace_id,document_id,revision_id,source_id,'card',position,label,0,0,1 FROM khp_saved_cards""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
