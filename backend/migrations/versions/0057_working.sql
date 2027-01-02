CREATE TABLE media.working_folders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, space_id uuid NOT NULL,
 project_id uuid NOT NULL, enabled boolean NOT NULL DEFAULT false, last_scan timestamptz,
 UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id)
);
CREATE TABLE media.drive_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, space_id uuid NOT NULL,
 folder_id uuid NOT NULL, name varchar(240) NOT NULL, name_key text NOT NULL,
 marker bytea NOT NULL, byte_count bigint NOT NULL CHECK(byte_count BETWEEN 1 AND 2000000000),
 observed_at timestamptz NOT NULL DEFAULT now(), version bigint NOT NULL DEFAULT 1,
 state text NOT NULL DEFAULT 'copying' CHECK(state IN ('copying','review','kept','submitted','discarded')),
 sha256 bytea CHECK(octet_length(sha256)=32), upload_id uuid, reviewer uuid,
 FOREIGN KEY(workspace_id,space_id,folder_id) REFERENCES media.working_folders(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,upload_id) REFERENCES media.upload_sessions(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,reviewer) REFERENCES org.memberships,
 CHECK((state='submitted')=(upload_id IS NOT NULL)),
 CHECK(state IN ('copying','discarded') OR sha256 IS NOT NULL)
);
CREATE UNIQUE INDEX distinct_save ON media.drive_changes(folder_id,name_key,marker) WHERE state<>'discarded';
CREATE TABLE media.drive_parts (
 change_id uuid NOT NULL REFERENCES media.drive_changes, start_byte bigint NOT NULL CHECK(start_byte>=0),
 length int NOT NULL CHECK(length BETWEEN 1 AND 4194304), key uuid UNIQUE NOT NULL,
 sha256 bytea CHECK(octet_length(sha256)=32), PRIMARY KEY(change_id,start_byte)
);
ALTER TABLE media.working_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.drive_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.drive_parts ENABLE ROW LEVEL SECURITY;
CREATE POLICY monitor ON media.working_folders TO khp_worker USING(true);
CREATE POLICY monitor ON media.drive_changes TO khp_worker USING(true);
CREATE POLICY monitor ON media.drive_parts TO khp_worker USING(true);
CREATE POLICY operator ON media.working_folders TO khp_api USING(enabled AND workspace_id=org.scope() AND EXISTS(
 SELECT FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
 JOIN space.upload_grants u ON u.workspace_id=m.workspace_id AND u.person_id=m.person_id
 WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.key='admin'
 AND u.project_id=working_folders.project_id AND u.allowed));
CREATE POLICY operator ON media.drive_changes TO khp_api USING(workspace_id=org.scope() AND
 EXISTS(SELECT FROM media.working_folders WHERE id=folder_id));
CREATE POLICY operator ON media.drive_parts TO khp_api USING(EXISTS(SELECT FROM media.drive_changes WHERE id=change_id));
GRANT SELECT ON media.working_folders,media.drive_changes,media.drive_parts TO khp_api,khp_worker;
GRANT UPDATE(last_scan) ON media.working_folders TO khp_worker;
GRANT INSERT ON media.drive_changes,media.drive_parts TO khp_worker;
GRANT UPDATE(sha256) ON media.drive_parts TO khp_worker;
GRANT UPDATE(state,sha256) ON media.drive_changes TO khp_worker;
GRANT UPDATE(state,reviewer,upload_id,version) ON media.drive_changes TO khp_api;
CREATE FUNCTION media.drop_working_parts() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.state IN ('kept','discarded') AND OLD.state IN ('copying','review') THEN
    INSERT INTO media.discards(area,key) SELECT 'parts',key FROM media.drive_parts WHERE change_id=NEW.id ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION media.drop_working_parts() FROM PUBLIC;
CREATE TRIGGER drop_working_parts AFTER UPDATE OF state ON media.drive_changes FOR EACH ROW EXECUTE FUNCTION media.drop_working_parts();
CREATE OR REPLACE FUNCTION media.reserved() RETURNS bigint LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT (SELECT coalesce(sum(byte_count*2),0)::bigint FROM media.upload_sessions WHERE workspace_id=org.scope()
 AND (state='verifying' OR (state='receiving' AND expires_at>now()))) +
 (SELECT coalesce(sum(byte_count),0)::bigint FROM media.drive_changes WHERE workspace_id=org.scope() AND state IN ('copying','review'))
$$;
GRANT EXECUTE ON FUNCTION media.reserved() TO khp_worker;
