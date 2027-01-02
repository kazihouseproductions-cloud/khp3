-- A plan is private. Identical complete sections may be reused in one document.
CREATE TABLE media.playback_plans(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),actor uuid NOT NULL,
 document_id uuid NOT NULL,revision_id uuid NOT NULL,sequence_id uuid NOT NULL,
 policy bigint NOT NULL,frames int NOT NULL CHECK(frames BETWEEN 1 AND 86400),
 playhead int NOT NULL CHECK(playhead>=0 AND playhead<frames),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '1 day',
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,id,document_id),UNIQUE(workspace_id,id,actor),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,document_id,revision_id) REFERENCES studio.document_revisions
);
CREATE TABLE media.preview_sections(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),document_id uuid NOT NULL,
 signature bytea NOT NULL,recipe jsonb NOT NULL,storage_key uuid UNIQUE,byte_count int,
 attempts int NOT NULL DEFAULT 0,lease uuid,due timestamptz NOT NULL DEFAULT now(),
 failure text CHECK(failure IN ('render_failed','storage_low','source_unavailable')),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,id,document_id),UNIQUE(workspace_id,document_id,signature),
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents,
 CHECK((storage_key IS NULL)=(byte_count IS NULL)),CHECK(byte_count BETWEEN 1 AND 12582912)
);
CREATE TABLE media.plan_windows(
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,plan_id uuid NOT NULL,section_id uuid NOT NULL,
 first_frame int NOT NULL,urgent boolean NOT NULL,
 PRIMARY KEY(workspace_id,plan_id,first_frame),
 FOREIGN KEY(workspace_id,plan_id,document_id) REFERENCES media.playback_plans(workspace_id,id,document_id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,section_id,document_id) REFERENCES media.preview_sections(workspace_id,id,document_id)
);
CREATE INDEX preview_demand ON media.plan_windows(workspace_id,section_id);
CREATE TABLE media.preparations(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),plan_id uuid NOT NULL,
 actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),canceled_at timestamptz,
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,plan_id,actor)
 REFERENCES media.playback_plans(workspace_id,id,actor) ON DELETE CASCADE
);
CREATE INDEX preparation_demand ON media.preparations(workspace_id,plan_id) WHERE canceled_at IS NULL;
ALTER TABLE media.playback_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.preview_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.plan_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.preparations ENABLE ROW LEVEL SECURITY;
CREATE POLICY viewer ON media.playback_plans TO khp_api USING(workspace_id=org.scope() AND actor=org.actor()
 AND policy=(SELECT policy FROM org.workspaces WHERE id=org.scope()) AND expires_at>clock_timestamp()
 AND EXISTS(SELECT 1 FROM studio.documents d WHERE d.id=document_id AND d.kind='cut'
   AND space.tab_level(d.project_id,'flow/view')>0));
CREATE POLICY viewer ON media.preview_sections TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT 1 FROM studio.documents d WHERE d.id=document_id AND d.kind='cut' AND space.tab_level(d.project_id,'flow/view')>0));
CREATE POLICY viewer ON media.plan_windows TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT 1 FROM media.playback_plans p WHERE p.id=plan_id));
CREATE POLICY viewer ON media.preparations TO khp_api USING(workspace_id=org.scope() AND actor=org.actor()
 AND EXISTS(SELECT 1 FROM media.playback_plans p WHERE p.id=plan_id));
GRANT SELECT,INSERT ON media.playback_plans,media.plan_windows,media.preview_sections,media.preparations TO khp_api;
GRANT UPDATE(canceled_at) ON media.preparations TO khp_api;
CREATE POLICY renderer ON media.preview_sections TO khp_worker USING(true);
CREATE POLICY renderer ON media.plan_windows TO khp_worker USING(true);
CREATE POLICY renderer ON media.playback_plans TO khp_worker USING(true);
CREATE POLICY renderer ON media.preparations TO khp_worker USING(true);
GRANT SELECT ON media.playback_plans,media.preview_sections,media.plan_windows,media.preparations TO khp_worker;
GRANT UPDATE,DELETE ON media.preview_sections TO khp_worker;
GRANT DELETE ON media.playback_plans TO khp_worker;
CREATE FUNCTION media.expire_render() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.lease IS NOT NULL AND (TG_OP='DELETE' OR (NEW.lease IS DISTINCT FROM OLD.lease AND NEW.storage_key IS DISTINCT FROM OLD.lease)) THEN
    INSERT INTO media.discards(area,key,due) VALUES('objects',OLD.lease,now()+interval '5 minutes') ON CONFLICT DO NOTHING;
 END IF;
 IF TG_OP='DELETE' AND OLD.storage_key IS NOT NULL THEN
    INSERT INTO media.discards(area,key) VALUES('objects',OLD.storage_key) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION media.expire_render() FROM PUBLIC;
CREATE TRIGGER expire_render AFTER UPDATE OR DELETE ON media.preview_sections FOR EACH ROW EXECUTE FUNCTION media.expire_render();
