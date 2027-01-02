-- Credits belong to the project or one of its tasks. They never create grants.
ALTER TABLE space.projects ADD COLUMN credits_version bigint NOT NULL DEFAULT 1;
GRANT UPDATE(credits_version) ON space.projects TO khp_api;
CREATE TABLE work.credits (
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,task_id uuid,person_id uuid NOT NULL,
 label varchar(120) NOT NULL,role_name varchar(120) NOT NULL,position int NOT NULL,
 id uuid DEFAULT gen_random_uuid(),PRIMARY KEY(workspace_id,id),
 UNIQUE NULLS NOT DISTINCT(workspace_id,project_id,task_id,position),
 UNIQUE NULLS NOT DISTINCT(workspace_id,project_id,task_id,person_id,role_name),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE media.gallery_items (
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,space_id uuid NOT NULL,
 id uuid DEFAULT gen_random_uuid(),file_id uuid NOT NULL,version_id uuid NOT NULL,
 category text NOT NULL CHECK(category IN ('gallery','behind_the_scenes','player')),
 caption varchar(1000) NOT NULL,position int NOT NULL CHECK(position>=0),cover boolean NOT NULL DEFAULT false,
 version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),author uuid NOT NULL,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,project_id,version_id),
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships
);
CREATE UNIQUE INDEX project_cover ON media.gallery_items(workspace_id,project_id) WHERE cover;
CREATE INDEX gallery_order ON media.gallery_items(workspace_id,project_id,position,id);
CREATE TABLE work.production_history(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,request_id uuid NOT NULL,actor uuid NOT NULL,
 action text NOT NULL,changes jsonb NOT NULL,at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,actor,request_id), FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE work.credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.gallery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.production_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY credited ON work.credits TO khp_api USING(workspace_id=org.scope()
 AND project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])
 AND (task_id IS NULL OR EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL)));
CREATE POLICY gallery ON media.gallery_items TO khp_api USING(workspace_id=org.scope()
 AND project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])
 AND EXISTS(SELECT FROM media.file_versions v WHERE v.workspace_id=org.scope()
   AND v.id=gallery_items.version_id AND v.file_id=gallery_items.file_id));
CREATE POLICY record_change ON work.production_history FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope()
 AND actor=org.actor() AND project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[]));
GRANT SELECT,INSERT,DELETE ON work.credits TO khp_api;
GRANT SELECT,INSERT,UPDATE(category,caption,position,cover,version) ON media.gallery_items TO khp_api;
GRANT INSERT ON work.production_history TO khp_api;
