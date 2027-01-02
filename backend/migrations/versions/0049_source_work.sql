CREATE TABLE work.task_sources(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),space_id uuid NOT NULL,
 document_id uuid NOT NULL,source_id uuid NOT NULL,revision_id uuid NOT NULL,task_id uuid NOT NULL,
 relation text NOT NULL CHECK(relation IN ('primary','related')),projected jsonb NOT NULL,
 protected text[] NOT NULL,task_version bigint NOT NULL,actor uuid NOT NULL,
 version bigint NOT NULL DEFAULT 1,ended boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,space_id,document_id) REFERENCES studio.documents(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,document_id,revision_id,source_id) REFERENCES studio.source_versions,
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id)
);
CREATE UNIQUE INDEX one_task_source ON work.task_sources(workspace_id,task_id,document_id,source_id) WHERE NOT ended;
CREATE UNIQUE INDEX one_primary_task ON work.task_sources(workspace_id,document_id,source_id) WHERE NOT ended AND relation='primary';
CREATE UNIQUE INDEX one_controller ON work.task_sources(workspace_id,task_id) WHERE NOT ended AND relation='primary';
CREATE TABLE work.source_history(
 workspace_id uuid NOT NULL,id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,
 request_id uuid NOT NULL,snapshot jsonb NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id,version),FOREIGN KEY(workspace_id,id) REFERENCES work.task_sources,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE work.task_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.source_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY both_ends ON work.task_sources TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id)
 AND EXISTS(SELECT FROM work.tasks t WHERE t.id=task_id AND t.recycled_at IS NULL));
CREATE POLICY writer ON work.source_history FOR INSERT TO khp_api WITH CHECK(
 workspace_id=org.scope() AND org.actor()=actor AND EXISTS(SELECT FROM work.task_sources r WHERE r.id=source_history.id));
GRANT SELECT,INSERT,UPDATE(revision_id,projected,protected,task_version,version,ended) ON work.task_sources TO khp_api;
GRANT INSERT ON work.source_history TO khp_api;
