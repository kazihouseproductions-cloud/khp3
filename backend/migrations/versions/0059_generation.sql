GRANT USAGE ON SCHEMA ai TO khp_worker;
CREATE TABLE ai.image_jobs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL,actor uuid NOT NULL,
 document_id uuid NOT NULL,node_id uuid NOT NULL,generation int NOT NULL,
 inputs jsonb NOT NULL,signature bytea NOT NULL CHECK(octet_length(signature)=32),policy bigint NOT NULL,
 profile text NOT NULL CHECK(profile ~ '^[a-f0-9]{64}$'),seed bigint NOT NULL CHECK(seed>=0),
 prior uuid, file_id uuid NOT NULL,version_id uuid UNIQUE DEFAULT gen_random_uuid() NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','ready','failed','stale')),
 reason text,queued_at timestamptz NOT NULL DEFAULT now(),
 lease uuid UNIQUE,due timestamptz,attempts int NOT NULL DEFAULT 0,
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 CHECK((state='running')=(lease IS NOT NULL AND due IS NOT NULL))
);
CREATE UNIQUE INDEX image_node ON ai.image_jobs(workspace_id,document_id,node_id) WHERE state IN ('queued','running');
CREATE UNIQUE INDEX image_person ON ai.image_jobs(workspace_id,actor) WHERE state IN ('queued','running');
CREATE TABLE media.board_images(
 id uuid PRIMARY KEY REFERENCES ai.image_jobs,
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL UNIQUE,
 storage_key uuid NOT NULL UNIQUE,byte_count int NOT NULL CHECK(byte_count BETWEEN 1 AND 4194304),
 sha256 bytea NOT NULL CHECK(octet_length(sha256)=32),
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents
);
ALTER TABLE ai.image_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.board_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON ai.image_jobs FOR SELECT TO khp_api USING(workspace_id=org.scope() AND
 EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND d.kind='mood'));
CREATE POLICY new_job ON ai.image_jobs FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope() AND actor=org.actor()
 AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND d.kind='mood' AND space.tab_level(d.project_id,d.tab)=2));
CREATE POLICY visible ON media.board_images FOR SELECT TO khp_api USING(workspace_id=org.scope() AND
 EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND d.kind='mood'));
CREATE POLICY runner ON ai.image_jobs TO khp_worker USING(true);
GRANT SELECT,INSERT ON ai.image_jobs TO khp_api;
GRANT SELECT ON media.board_images TO khp_api;
GRANT SELECT,UPDATE(state,reason,lease,due,attempts) ON ai.image_jobs TO khp_worker;
CREATE FUNCTION ai.image_quota() RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT count(*)<10 AND count(*) FILTER(WHERE actor=org.actor())=0 FROM ai.image_jobs
 WHERE workspace_id=org.scope() AND state IN ('queued','running')
$$;
REVOKE EXECUTE ON FUNCTION ai.image_quota() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai.image_quota() TO khp_api;
CREATE FUNCTION ai.mood_board(token uuid) RETURNS TABLE(content jsonb,space_id uuid,sequence bigint)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT d.content,d.space_id,d.sequence FROM ai.image_jobs j JOIN studio.documents d
 ON d.workspace_id=j.workspace_id AND d.id=j.document_id AND d.generation=j.generation
 JOIN org.workspaces w ON w.id=d.workspace_id AND w.policy=j.policy
 JOIN space.upload_grants u ON u.workspace_id=w.id AND u.project_id=d.project_id AND u.person_id=j.actor AND u.allowed
 WHERE j.lease=token AND j.state='running' AND j.due>clock_timestamp() AND j.workspace_id=org.scope()
 AND j.actor=org.actor() AND d.kind='mood' AND space.tab_level(d.project_id,d.tab)=2
 AND EXISTS(SELECT FROM space.module_grants g WHERE g.workspace_id=w.id AND g.project_id=d.project_id AND g.tab=d.tab
    AND g.level='edit' AND g.upload AND (g.person_id=j.actor OR EXISTS(
       SELECT FROM space.tool_members m WHERE m.workspace_id=w.id AND m.project_id=g.project_id
       AND m.position_id=g.position_id AND m.person_id=j.actor)))
 FOR UPDATE OF d
$$;
-- The worker can only set the output and rendered input versions of the leased generator.
CREATE FUNCTION ai.attach_image(token uuid,expected bigint,size int,checksum bytea) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job ai.image_jobs; board record; idx int; before jsonb; after_node jsonb; location text[];
BEGIN
 SELECT * INTO job FROM ai.image_jobs WHERE lease=token AND state='running' AND due>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO board FROM ai.mood_board(token);
 IF NOT FOUND OR board.sequence<>expected THEN RETURN false; END IF;
 SELECT ordinality-1,value INTO idx,before FROM jsonb_array_elements(board.content->'nodes') WITH ORDINALITY
 WHERE value->>'id'=job.node_id::text AND value->>'kind'='generator';
 IF NOT FOUND OR (before->'output'->>'version_id')::uuid IS DISTINCT FROM job.prior THEN RETURN false; END IF;
 after_node:=before || jsonb_build_object('output',jsonb_build_object('file_id',job.file_id,'version_id',job.version_id),
      'rendered',job.inputs);
 location:=ARRAY['nodes',idx::text];
 UPDATE studio.documents SET sequence=expected+1,content=jsonb_set(content,location,after_node)
   WHERE workspace_id=job.workspace_id AND id=job.document_id;
 INSERT INTO media.board_images VALUES(job.id,job.workspace_id,job.document_id,job.file_id,job.version_id,token,size,checksum);
 INSERT INTO studio.changes(workspace_id,document_id,generation,sequence,change_id,actor,base_sequence,
   operation,target,prior,accepted,fingerprint)
 VALUES(job.workspace_id,job.document_id,job.generation,expected+1,job.id,job.actor,expected,'mood.result','mood/'||job.node_id,
   jsonb_build_object('value',jsonb_build_object('id',job.node_id,'node',before),'sequence',expected),
   jsonb_build_object('value',jsonb_build_object('id',job.node_id,'node',after_node),'sequence',expected+1),job.signature);
 UPDATE ai.image_jobs SET state='ready',lease=NULL,due=NULL WHERE id=job.id;
 RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION ai.mood_board(uuid),ai.attach_image(uuid,bigint,int,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai.mood_board(uuid),ai.attach_image(uuid,bigint,int,bytea) TO khp_worker;
CREATE FUNCTION ai.release_output() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.lease IS NOT NULL AND NEW.lease IS DISTINCT FROM OLD.lease AND NEW.state<>'ready' THEN
    INSERT INTO media.discards(area,key) VALUES('objects',OLD.lease) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION ai.release_output() FROM PUBLIC;
CREATE TRIGGER release_image AFTER UPDATE OF lease ON ai.image_jobs FOR EACH ROW EXECUTE FUNCTION ai.release_output();
