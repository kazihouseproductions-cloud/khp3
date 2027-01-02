-- Optional local index. Store only typed identities and versions, never text or queries.
CREATE TABLE ai.task_points(
 workspace_id uuid NOT NULL, generation uuid NOT NULL, project_id uuid NOT NULL, source uuid NOT NULL,
 revision bigint NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','active','excluded')),
 PRIMARY KEY(workspace_id,generation,project_id,source,revision),
 FOREIGN KEY(workspace_id,source) REFERENCES work.tasks, FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects
);
ALTER TABLE ai.task_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY source_visible ON ai.task_points FOR SELECT TO khp_api USING(workspace_id=org.scope() AND state='active'
 AND EXISTS(SELECT FROM work.tasks t WHERE t.id=source AND t.version=revision AND t.project_id=task_points.project_id AND t.recycled_at IS NULL));
CREATE POLICY worker ON ai.task_points TO khp_worker USING(true);
GRANT SELECT ON ai.task_points TO khp_api;
GRANT SELECT,INSERT,DELETE,UPDATE(state) ON ai.task_points TO khp_worker;
CREATE FUNCTION ai.current_titles() RETURNS TABLE(workspace_id uuid,project_id uuid,source uuid,revision bigint,title text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE branches AS (
   SELECT p.workspace_id,p.id FROM space.projects p WHERE p.parent_id IS NULL AND p.lifecycle<>'recycled'
   UNION ALL SELECT p.workspace_id,p.id FROM space.projects p JOIN branches b
      ON p.workspace_id=b.workspace_id AND p.parent_id=b.id WHERE p.lifecycle<>'recycled')
 SELECT t.workspace_id,t.project_id,t.id,t.version,t.title::text FROM work.tasks t JOIN branches b
 ON b.id=t.project_id AND b.workspace_id=t.workspace_id WHERE t.recycled_at IS NULL AND t.personal_id IS NULL
$$;
REVOKE EXECUTE ON FUNCTION ai.current_titles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ai.current_titles() TO khp_worker;
