CREATE TABLE studio.feedback (
 workspace_id uuid NOT NULL, document_id uuid NOT NULL,revision_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 author uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),published_at timestamptz,
 version bigint NOT NULL DEFAULT 1,category text NOT NULL CHECK(category IN ('note','correction','question')),
 body varchar(4000) NOT NULL,first_frame int NOT NULL,end_frame int NOT NULL,
 clip_id uuid,take_id uuid,source_first int,audience uuid[] NOT NULL DEFAULT '{}',
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,document_id,id,author),
 FOREIGN KEY(workspace_id,document_id,revision_id) REFERENCES studio.document_revisions,
 FOREIGN KEY(workspace_id,document_id,clip_id,take_id) REFERENCES studio.takes,
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 CHECK(num_nonnulls(clip_id,take_id,source_first) IN (0,3)),
 CHECK(first_frame>=0 AND end_frame>first_frame AND end_frame<=86400 AND source_first>=0),
 CHECK((published_at IS NULL AND cardinality(audience)=0) OR (published_at IS NOT NULL AND author=ANY(audience)))
);
CREATE INDEX feedback_range ON studio.feedback(workspace_id,document_id,revision_id,first_frame);
CREATE TABLE studio.feedback_versions(
 workspace_id uuid NOT NULL, feedback_id uuid NOT NULL,version bigint NOT NULL,snapshot jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,feedback_id,version),FOREIGN KEY(workspace_id,feedback_id) REFERENCES studio.feedback
);
CREATE TABLE studio.feedback_replies(
 workspace_id uuid NOT NULL,feedback_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),parent_id uuid,
 body text NOT NULL,author uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,feedback_id,id),FOREIGN KEY(workspace_id,feedback_id) REFERENCES studio.feedback,
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,feedback_id,parent_id) REFERENCES studio.feedback_replies
);
CREATE TABLE studio.dispatch_policies(
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,actor uuid NOT NULL,mode text NOT NULL CHECK(mode IN ('manual','immediate','hour')),
 version bigint NOT NULL,PRIMARY KEY(workspace_id,document_id,actor),
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents, FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE studio.dispatch_jobs(
 workspace_id uuid NOT NULL,feedback_id uuid NOT NULL,document_id uuid NOT NULL,actor uuid NOT NULL,version bigint NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),state text NOT NULL CHECK(state IN ('pending','manual','delivered','canceled','blocked')),
 mode text NOT NULL CHECK(mode IN ('manual','immediate','hour')),due timestamptz,
 intent text NOT NULL CHECK(intent IN ('message','task')),assignee uuid,conversation_id uuid,
 task_id uuid,message_id uuid,completed_at timestamptz,
 PRIMARY KEY(workspace_id,feedback_id), UNIQUE(workspace_id,id),UNIQUE(workspace_id,task_id),UNIQUE(workspace_id,message_id),
 FOREIGN KEY(workspace_id,document_id,feedback_id,actor) REFERENCES studio.feedback(workspace_id,document_id,id,author),
 FOREIGN KEY(workspace_id,feedback_id,version) REFERENCES studio.feedback_versions,
 FOREIGN KEY(workspace_id,assignee) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks,
 FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
 FOREIGN KEY(workspace_id,conversation_id,message_id) REFERENCES chat.messages(workspace_id,conversation_id,id),
 CHECK((intent='message')=(conversation_id IS NOT NULL)),CHECK(intent='task' OR assignee IS NULL),
 CHECK((state='delivered')=(num_nonnulls(task_id,message_id)=1)), CHECK(num_nonnulls(task_id,message_id)<=1)
);
CREATE INDEX dispatch_due ON studio.dispatch_jobs(due) WHERE state='pending';
ALTER TABLE studio.feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY audience ON studio.feedback TO khp_api USING(workspace_id=org.scope()
 AND (author=org.actor() OR org.actor()=ANY(audience)) AND EXISTS(
 SELECT 1 FROM studio.documents d WHERE d.id=document_id AND d.kind='cut'
 AND space.tab_level(d.project_id,'flow/review')>0 AND space.tab_level(d.project_id,'flow/view')>0))
 WITH CHECK(workspace_id=org.scope() AND author=org.actor() AND EXISTS(
 SELECT 1 FROM studio.documents d WHERE d.id=document_id AND d.kind='cut'
 AND space.tab_level(d.project_id,'flow/review')>0 AND space.tab_level(d.project_id,'flow/view')>0));
ALTER TABLE studio.feedback_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY audience ON studio.feedback_replies TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT 1 FROM studio.feedback WHERE id=feedback_id AND published_at IS NOT NULL))
 WITH CHECK(workspace_id=org.scope() AND author=org.actor() AND EXISTS(
 SELECT 1 FROM studio.feedback WHERE id=feedback_id AND published_at IS NOT NULL));
ALTER TABLE studio.feedback_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY creator ON studio.feedback_versions TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT 1 FROM studio.feedback WHERE id=feedback_id AND author=org.actor()));
ALTER TABLE studio.dispatch_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON studio.dispatch_policies TO khp_api USING(workspace_id=org.scope() AND actor=org.actor()
 AND EXISTS(SELECT 1 FROM studio.documents d WHERE d.id=document_id));
-- Keep the author queue accessible for cancellation after source revocation. No note text here.
ALTER TABLE studio.dispatch_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY author ON studio.dispatch_jobs TO khp_api USING(workspace_id=org.scope() AND actor=org.actor());
GRANT SELECT,INSERT,UPDATE ON studio.feedback,studio.dispatch_jobs,studio.dispatch_policies TO khp_api;
GRANT SELECT,INSERT ON studio.feedback_versions,studio.feedback_replies TO khp_api;
-- A scheduled transaction can claim one due cause only. It re-enters the ordinary author policies to read any data.
CREATE FUNCTION studio.due_feedback(w uuid) RETURNS TABLE(actor_id uuid,note_id uuid,cause_id uuid)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT j.actor,j.feedback_id,j.id FROM studio.dispatch_jobs j WHERE j.workspace_id=w
 AND j.state='pending' AND j.due<=now() ORDER BY j.due,j.id LIMIT 1 FOR UPDATE SKIP LOCKED
$$;
REVOKE EXECUTE ON FUNCTION studio.due_feedback(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION studio.due_feedback(uuid) TO khp_api;
