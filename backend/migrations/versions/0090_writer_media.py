"""Keep unposted Cutroom images private and pin attachments to a document."""

from alembic import op

revision = "0090_writer_media"
down_revision = "0089_cut_sound"


def upgrade() -> None:
    op.execute("""ALTER TABLE media.review_objects ADD COLUMN writer_item_id uuid,
        ADD CHECK(writer_item_id IS NULL OR (feedback_id IS NULL AND kind='image'))""")
    op.execute("GRANT UPDATE(writer_item_id) ON media.review_objects TO khp_api")
    op.execute("""CREATE POLICY writer_images ON media.review_objects FOR SELECT TO khp_api
        USING(workspace_id=org.scope() AND kind='image' AND feedback_id IS NULL
         AND (owner_id=org.actor() OR writer_item_id IS NOT NULL)
         AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND
           d.workspace_id=org.scope() AND d.space_id=review_objects.space_id AND
           d.kind IN ('script','mood') AND space.tab_level(d.project_id,d.tab)>0))""")
    op.execute("""CREATE POLICY writer_access ON media.review_objects AS RESTRICTIVE FOR SELECT TO khp_api
        USING(EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND d.workspace_id=org.scope()
          AND (d.kind='cut' OR (d.kind IN ('script','mood') AND review_objects.kind='image'
            AND space.tab_level(d.project_id,d.tab)>0))))""")
    op.execute("""CREATE POLICY writer_attach ON media.review_objects FOR UPDATE TO khp_api
        USING(workspace_id=org.scope() AND owner_id=org.actor() AND feedback_id IS NULL
          AND kind='image' AND writer_item_id IS NULL)
        WITH CHECK(workspace_id=org.scope() AND owner_id=org.actor() AND feedback_id IS NULL
          AND writer_item_id IS NOT NULL AND kind='image' AND EXISTS(
            SELECT FROM studio.documents d WHERE d.id=document_id AND d.workspace_id=org.scope()
             AND d.space_id=review_objects.space_id AND d.kind IN ('script','mood')
             AND space.tab_level(d.project_id,d.tab)>0))""")
    op.execute("""ALTER POLICY attach ON media.review_objects USING(
       workspace_id=org.scope() AND owner_id=org.actor() AND feedback_id IS NULL AND writer_item_id IS NULL)""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
