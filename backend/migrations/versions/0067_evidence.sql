-- Keep request evidence out of project files, searches and ordinary General listings.
DO $$
DECLARE previous name;
BEGIN
 SELECT conname INTO STRICT previous FROM pg_constraint
 WHERE conrelid='media.upload_sessions'::regclass AND contype='c'
 AND position('purpose' in pg_get_constraintdef(oid))>0;
 EXECUTE 'ALTER TABLE media.upload_sessions DROP CONSTRAINT '||quote_ident(previous);
END $$;
ALTER TABLE media.upload_sessions ADD CONSTRAINT valid_upload_purpose CHECK(
 purpose IN ('file','receipt','evidence') AND (purpose='file' OR target_file IS NULL));
ALTER TABLE staff.requests ADD UNIQUE(workspace_id,id,requester);
CREATE TABLE staff.request_evidence(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,owner_id uuid NOT NULL,upload_id uuid NOT NULL,
 version_id uuid NOT NULL DEFAULT gen_random_uuid(),name varchar(240) NOT NULL,case_id uuid,storage_key uuid NOT NULL UNIQUE,
 sha256 bytea NOT NULL CHECK(octet_length(sha256)=32),byte_count bigint NOT NULL CHECK(byte_count BETWEEN 1 AND 2000000000),
 PRIMARY KEY(workspace_id,version_id),UNIQUE(workspace_id,upload_id),
 FOREIGN KEY(workspace_id,space_id,upload_id) REFERENCES media.upload_sessions(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,case_id,owner_id) REFERENCES staff.requests(workspace_id,id,requester)
);
CREATE INDEX evidence_by_case ON staff.request_evidence(workspace_id,case_id);
ALTER TABLE staff.request_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY audience ON staff.request_evidence FOR SELECT TO khp_api
 USING(workspace_id=org.scope() AND (owner_id=org.actor() OR EXISTS(
  SELECT FROM staff.requests r WHERE r.id=case_id AND r.workspace_id=org.scope())));
CREATE POLICY attach ON staff.request_evidence FOR UPDATE TO khp_api
 USING(workspace_id=org.scope() AND owner_id=org.actor() AND case_id IS NULL)
 WITH CHECK(workspace_id=org.scope() AND owner_id=org.actor() AND case_id IS NOT NULL);
CREATE POLICY inspected ON staff.request_evidence FOR INSERT TO khp_worker
 WITH CHECK(workspace_id=org.scope() AND owner_id=org.actor() AND case_id IS NULL AND EXISTS(
 SELECT FROM media.upload_sessions u JOIN space.spaces s ON s.id=u.space_id AND s.workspace_id=u.workspace_id
 WHERE u.workspace_id=org.scope() AND u.id=upload_id AND s.person_id=org.actor()
 AND u.purpose='evidence' AND u.state='verifying'));
GRANT SELECT,UPDATE(case_id) ON staff.request_evidence TO khp_api;
GRANT USAGE ON SCHEMA staff TO khp_worker;
GRANT INSERT ON staff.request_evidence TO khp_worker;
CREATE OR REPLACE FUNCTION media.release_candidate() RETURNS trigger LANGUAGE plpgsql
 SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.fence IS NOT NULL AND NEW.fence IS NULL
    AND NOT EXISTS(SELECT FROM media.file_versions WHERE storage_key=OLD.fence)
    AND NOT EXISTS(SELECT FROM finance.receipt_objects WHERE storage_key=OLD.fence)
    AND NOT EXISTS(SELECT FROM staff.request_evidence WHERE storage_key=OLD.fence)
    AND NOT EXISTS(SELECT FROM media.upload_sessions WHERE workspace_id=NEW.workspace_id
        AND id=NEW.upload_id AND failure='quarantined') THEN
    INSERT INTO media.discards(area,key) VALUES ('objects',OLD.fence) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
