-- A completed delivery remains part of history when a new review cycle starts.
ALTER TABLE work.tasks ADD COLUMN delivery_floor int NOT NULL DEFAULT 0 CHECK(delivery_floor>=0);
CREATE TABLE work.dependencies(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,task_id uuid NOT NULL,predecessor_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,task_id,predecessor_id), CHECK(task_id<>predecessor_id),
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,predecessor_id) REFERENCES work.tasks(workspace_id,space_id,id)
);
CREATE INDEX task_successors ON work.dependencies(workspace_id,space_id,predecessor_id);
CREATE TABLE work.task_references(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,task_id uuid NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,task_id,file_id,version_id),
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions
);
ALTER TABLE work.dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.task_references ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON work.dependencies TO khp_api USING(workspace_id=org.scope() AND
 EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL)
 AND EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=predecessor_id AND t.recycled_at IS NULL));
CREATE POLICY visible ON work.task_references TO khp_api USING(workspace_id=org.scope() AND
 EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL)
 AND EXISTS(SELECT FROM media.file_versions v WHERE v.workspace_id=org.scope()
    AND v.file_id=task_references.file_id AND v.id=task_references.version_id));
GRANT SELECT,INSERT,DELETE ON work.dependencies,work.task_references TO khp_api;
