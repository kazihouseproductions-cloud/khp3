"""Keep verified SceneFlow review media out of ordinary project files."""

from alembic import op

revision = "0085_feedback_media"
down_revision = "0084_picture_breakdowns"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.feedback ADD COLUMN markup jsonb,
       ADD CHECK(markup IS NULL OR (jsonb_typeof(markup)='object' AND clip_id IS NOT NULL))""")
    op.execute("""ALTER TABLE media.upload_sessions DROP CONSTRAINT valid_upload_purpose,
       ADD COLUMN feedback_document_id uuid,
       ADD FOREIGN KEY(workspace_id,feedback_document_id) REFERENCES studio.documents(workspace_id,id),
       ADD CONSTRAINT valid_upload_purpose CHECK(
         purpose IN ('file','receipt','evidence','feedback') AND (purpose='file' OR target_file IS NULL)
         AND ((purpose='feedback')=(feedback_document_id IS NOT NULL)))""")
    op.execute("""CREATE TABLE media.review_objects(
        workspace_id uuid NOT NULL,space_id uuid NOT NULL,owner_id uuid NOT NULL,upload_id uuid NOT NULL,
        version_id uuid NOT NULL DEFAULT gen_random_uuid(),name varchar(240) NOT NULL,
        kind text NOT NULL CHECK(kind IN ('audio','image')),document_id uuid NOT NULL,feedback_id uuid,
        storage_key uuid NOT NULL UNIQUE,sha256 bytea NOT NULL CHECK(octet_length(sha256)=32),
        byte_count bigint NOT NULL CHECK(byte_count BETWEEN 1 AND 67108864),
        PRIMARY KEY(workspace_id,version_id),UNIQUE(workspace_id,upload_id),
        FOREIGN KEY(workspace_id,space_id,upload_id) REFERENCES media.upload_sessions(workspace_id,space_id,id),
        FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
        FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents,
        FOREIGN KEY(workspace_id,document_id,feedback_id,owner_id) REFERENCES studio.feedback(workspace_id,document_id,id,author)
    )""")
    op.execute("CREATE INDEX review_assets ON media.review_objects(workspace_id,feedback_id)")
    op.execute("ALTER TABLE media.review_objects ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY audience ON media.review_objects FOR SELECT TO khp_api USING(
        workspace_id=org.scope() AND EXISTS(SELECT FROM studio.documents d
          WHERE d.id=document_id AND d.workspace_id=org.scope() AND d.space_id=review_objects.space_id
          AND space.tab_level(d.project_id,'flow/review')>0 AND space.tab_level(d.project_id,'flow/view')>0)
        AND (owner_id=org.actor() OR EXISTS(SELECT FROM studio.feedback f
             WHERE f.workspace_id=org.scope() AND f.id=feedback_id AND f.published_at IS NOT NULL
             AND CAST(review_objects.version_id AS text) IN (f.markup->'image'->>'version_id',
                 f.markup->'frame_image'->>'version_id',f.markup->'audio'->>'version_id'))))""")
    op.execute("""CREATE POLICY attach ON media.review_objects FOR UPDATE TO khp_api
        USING(workspace_id=org.scope() AND owner_id=org.actor() AND feedback_id IS NULL)
        WITH CHECK(workspace_id=org.scope() AND owner_id=org.actor() AND feedback_id IS NOT NULL)""")
    op.execute("""CREATE POLICY scanned ON media.review_objects FOR INSERT TO khp_worker
        WITH CHECK(workspace_id=org.scope() AND owner_id=org.actor() AND feedback_id IS NULL
         AND EXISTS(SELECT FROM media.upload_sessions u WHERE u.workspace_id=org.scope()
         AND u.id=upload_id AND u.owner_id=org.actor() AND u.space_id=review_objects.space_id
         AND u.purpose='feedback' AND u.feedback_document_id=review_objects.document_id AND u.state='verifying'))""")
    op.execute("GRANT SELECT,UPDATE(feedback_id) ON media.review_objects TO khp_api")
    op.execute("GRANT INSERT ON media.review_objects TO khp_worker")
    op.execute("""CREATE OR REPLACE FUNCTION media.release_candidate() RETURNS trigger LANGUAGE plpgsql
       SECURITY DEFINER SET search_path=pg_catalog AS $$
       BEGIN
       IF OLD.fence IS NOT NULL AND NEW.fence IS NULL
          AND NOT EXISTS(SELECT FROM media.file_versions WHERE storage_key=OLD.fence)
          AND NOT EXISTS(SELECT FROM finance.receipt_objects WHERE storage_key=OLD.fence)
          AND NOT EXISTS(SELECT FROM staff.request_evidence WHERE storage_key=OLD.fence)
          AND NOT EXISTS(SELECT FROM media.review_objects WHERE storage_key=OLD.fence)
          AND NOT EXISTS(SELECT FROM media.upload_sessions WHERE workspace_id=NEW.workspace_id
                 AND id=NEW.upload_id AND failure='quarantined') THEN
           INSERT INTO media.discards(area,key) VALUES ('objects',OLD.fence) ON CONFLICT DO NOTHING;
       END IF;
       RETURN NEW;
       END $$""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
