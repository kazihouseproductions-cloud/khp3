ALTER TABLE studio.documents ADD UNIQUE(workspace_id,space_id,id);
CREATE TABLE studio.reference_links(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,project_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 document_id uuid NOT NULL,revision_id uuid NOT NULL,source_id uuid NOT NULL,
 target_document uuid,target_revision uuid,target_source uuid,task_id uuid,task_version bigint,file_id uuid,file_version uuid,
 category text NOT NULL CHECK(category IN ('reference','continuity','adaptation')),caption varchar(500) NOT NULL,
 actor uuid NOT NULL,version bigint NOT NULL DEFAULT 1,removed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,space_id,document_id) REFERENCES studio.documents(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,target_document) REFERENCES studio.documents(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,document_id,revision_id,source_id) REFERENCES studio.source_versions,
 FOREIGN KEY(workspace_id,target_document,target_revision,target_source) REFERENCES studio.source_versions,
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,file_id,file_version) REFERENCES media.file_versions,
 CHECK(num_nonnulls(target_document,target_revision,target_source) IN (0,3)),
 CHECK(num_nonnulls(task_id,task_version) IN (0,2)),CHECK(num_nonnulls(file_id,file_version) IN (0,2)),
 CHECK(num_nonnulls(target_source,task_id,file_id)=1),
 CHECK((document_id,revision_id,source_id) IS DISTINCT FROM (target_document,target_revision,target_source))
);
CREATE UNIQUE INDEX one_reference ON studio.reference_links(workspace_id,document_id,revision_id,source_id,
 target_document,target_revision,target_source,task_id,file_id,file_version,category) NULLS NOT DISTINCT WHERE NOT removed;
CREATE INDEX reference_project ON studio.reference_links(workspace_id,project_id,target_source) WHERE NOT removed;
ALTER TABLE studio.reference_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY both_ends ON studio.reference_links TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id)
 AND (target_document IS NULL OR EXISTS(SELECT FROM studio.documents d WHERE d.id=target_document))
 AND (task_id IS NULL OR EXISTS(SELECT FROM work.tasks t WHERE t.id=task_id AND t.recycled_at IS NULL))
 AND (file_id IS NULL OR EXISTS(SELECT FROM media.files f WHERE f.id=file_id)));
CREATE POLICY authored ON studio.reference_links AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(actor=org.actor());
CREATE TABLE studio.reference_history(
 workspace_id uuid NOT NULL,connection_id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,caption varchar(500) NOT NULL,
 removed boolean NOT NULL,at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,connection_id,version),
 FOREIGN KEY(workspace_id,connection_id) REFERENCES studio.reference_links,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE studio.reference_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY writer ON studio.reference_history FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope()
 AND actor=org.actor() AND EXISTS(SELECT FROM studio.reference_links r WHERE r.id=connection_id));
GRANT SELECT,INSERT,UPDATE(version,caption,removed) ON studio.reference_links TO khp_api;
GRANT INSERT ON studio.reference_history TO khp_api;
