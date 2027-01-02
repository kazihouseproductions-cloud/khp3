CREATE SCHEMA media;
GRANT USAGE ON SCHEMA media TO khp_api,khp_worker;
GRANT USAGE ON SCHEMA org,space,auth,ops TO khp_worker;
GRANT SELECT ON org.memberships,org.people,org.reporting_lines,org.roles,org.team_members,space.projects,
 space.spaces,space.project_rules,org.workspaces TO khp_worker;
GRANT SELECT(person_id,suspended) ON auth.accounts TO khp_worker;
GRANT UPDATE(event_no) ON org.workspaces TO khp_worker;
GRANT INSERT ON ops.audit_log,ops.outbox TO khp_worker;
CREATE TABLE space.upload_grants (
 workspace_id uuid NOT NULL, project_id uuid NOT NULL, person_id uuid NOT NULL,
 issuer uuid NOT NULL, allowed boolean NOT NULL, PRIMARY KEY(workspace_id,project_id,person_id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships, FOREIGN KEY(workspace_id,issuer) REFERENCES org.memberships
);
CREATE TABLE media.files (
 workspace_id uuid NOT NULL, space_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(),
 name varchar(240) NOT NULL,name_key text NOT NULL, head uuid, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,space_id,id),UNIQUE(workspace_id,id),UNIQUE(workspace_id,space_id,name_key),
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces
);
CREATE TABLE media.upload_sessions (
 workspace_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),owner_id uuid NOT NULL,space_id uuid NOT NULL,
 name varchar(240) NOT NULL,name_key text NOT NULL,byte_count bigint NOT NULL CHECK(byte_count BETWEEN 1 AND 2000000000),
 media_type varchar(128) NOT NULL, received bigint NOT NULL DEFAULT 0 CHECK(received BETWEEN 0 AND byte_count),
 target_file uuid,expected_head uuid,checksum bytea,attempt uuid,attempt_end timestamptz,
 state text NOT NULL DEFAULT 'receiving' CHECK(state IN ('receiving','verifying','published','failed','canceled')),
 failure varchar(48),created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 version bigint NOT NULL DEFAULT 1,PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
 CHECK((target_file IS NULL)=(expected_head IS NULL))
);
CREATE INDEX owner_uploads ON media.upload_sessions(workspace_id,owner_id,created_at);
CREATE TABLE media.upload_parts (
 workspace_id uuid NOT NULL, upload_id uuid NOT NULL, start_byte bigint NOT NULL CHECK(start_byte>=0),
 length int NOT NULL CHECK(length BETWEEN 1 AND 4194304), key uuid NOT NULL UNIQUE, sha256 bytea NOT NULL CHECK(octet_length(sha256)=32),
 PRIMARY KEY(workspace_id,upload_id,start_byte), FOREIGN KEY(workspace_id,upload_id) REFERENCES media.upload_sessions,
 EXCLUDE USING gist(workspace_id WITH =,upload_id WITH =,int8range(start_byte,start_byte+length) WITH &&)
);
CREATE TABLE media.file_versions (
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,file_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 number int NOT NULL CHECK(number>0),upload_id uuid NOT NULL,creator uuid NOT NULL,storage_key uuid NOT NULL UNIQUE,
 sha256 bytea NOT NULL CHECK(octet_length(sha256)=32),byte_count bigint NOT NULL CHECK(byte_count BETWEEN 1 AND 2000000000),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,space_id,file_id,id),
 UNIQUE(workspace_id,space_id,file_id,number),UNIQUE(workspace_id,upload_id),
 FOREIGN KEY(workspace_id,space_id,file_id) REFERENCES media.files,
 FOREIGN KEY(workspace_id,space_id,upload_id) REFERENCES media.upload_sessions(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,creator) REFERENCES org.memberships
);
ALTER TABLE media.files ADD FOREIGN KEY(workspace_id,space_id,id,head) REFERENCES media.file_versions;
ALTER TABLE media.upload_sessions ADD FOREIGN KEY(workspace_id,space_id,target_file,expected_head) REFERENCES media.file_versions;
CREATE TABLE media.verifications (
 workspace_id uuid NOT NULL,upload_id uuid NOT NULL,owner_id uuid NOT NULL,
 attempts int NOT NULL DEFAULT 0, due timestamptz NOT NULL DEFAULT now(),fence uuid,finished_at timestamptz,
 PRIMARY KEY(workspace_id,upload_id),FOREIGN KEY(workspace_id,upload_id) REFERENCES media.upload_sessions,
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships
);
CREATE INDEX due_verifications ON media.verifications(due) WHERE finished_at IS NULL;
CREATE FUNCTION media.reserved() RETURNS bigint LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(sum(byte_count*2),0)::bigint FROM media.upload_sessions WHERE workspace_id=org.scope()
 AND (state='verifying' OR (state='receiving' AND expires_at>now()))
$$;
REVOKE ALL ON FUNCTION media.reserved() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media.reserved() TO khp_api;
ALTER TABLE space.upload_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON space.upload_grants USING(workspace_id=org.scope());
ALTER TABLE media.upload_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON media.upload_sessions USING(workspace_id=org.scope() AND owner_id=org.actor());
ALTER TABLE media.upload_parts ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON media.upload_parts USING(workspace_id=org.scope() AND
  EXISTS(SELECT 1 FROM media.upload_sessions WHERE workspace_id=org.scope() AND id=upload_id));
ALTER TABLE media.files ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON media.files USING(workspace_id=org.scope() AND space_id IN
   (SELECT id FROM space.spaces WHERE person_id=org.actor() OR project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])));
ALTER TABLE media.file_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON media.file_versions USING(workspace_id=org.scope() AND
    EXISTS(SELECT 1 FROM media.files f WHERE f.workspace_id=org.scope() AND f.id=file_id));
GRANT SELECT,INSERT,UPDATE ON space.upload_grants,media.upload_sessions TO khp_api;
GRANT SELECT,INSERT ON media.upload_parts TO khp_api;
GRANT INSERT ON media.verifications TO khp_api;
GRANT SELECT ON media.files,media.file_versions TO khp_api;
GRANT SELECT ON media.upload_parts,space.upload_grants TO khp_worker;
GRANT SELECT,UPDATE ON media.upload_sessions,media.verifications TO khp_worker;
GRANT SELECT,INSERT ON media.file_versions TO khp_worker;
GRANT SELECT,INSERT,UPDATE ON media.files TO khp_worker;
