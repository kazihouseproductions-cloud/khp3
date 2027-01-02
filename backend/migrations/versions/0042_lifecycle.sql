-- Archived names remain reserved and existing links keep working.
ALTER TABLE space.projects ADD COLUMN previous_lifecycle text CHECK(previous_lifecycle IN ('active','archived'));
UPDATE space.projects SET previous_lifecycle='active' WHERE lifecycle='recycled';
ALTER TABLE space.projects ADD CHECK((lifecycle='recycled')=(previous_lifecycle IS NOT NULL));
CREATE UNIQUE INDEX unrecycled_siblings ON space.projects(workspace_id,parent_id,name_key)
 NULLS NOT DISTINCT WHERE lifecycle<>'recycled';
DROP INDEX space.project_children, space.project_roots;
CREATE TABLE space.project_transitions(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,
 request_id uuid NOT NULL,operation text NOT NULL,old_parent uuid,new_parent uuid,old_name text NOT NULL,
 new_name text NOT NULL,old_state text NOT NULL,new_state text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,project_id,version),FOREIGN KEY(workspace_id,project_id,version) REFERENCES space.project_history,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE space.project_transitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY authored ON space.project_transitions FOR INSERT TO khp_api
 WITH CHECK(workspace_id=org.scope() AND actor=org.actor());
GRANT INSERT ON space.project_transitions TO khp_api;
