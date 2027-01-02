ALTER TABLE space.phases ADD COLUMN color text NOT NULL DEFAULT '#567491' CHECK(color ~ '^#[0-9a-fA-F]{6}$');
ALTER TABLE space.projects ADD COLUMN workflow_version bigint NOT NULL DEFAULT 1;
ALTER TABLE space.phases ADD CONSTRAINT unique_phase_label EXCLUDE USING btree
    (workspace_id WITH =,project_id WITH =,(lower(label)) WITH =) DEFERRABLE INITIALLY DEFERRED;

CREATE FUNCTION space.check_board() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM space.phases WHERE workspace_id=OLD.workspace_id AND project_id=OLD.project_id AND finish)
 OR NOT EXISTS (SELECT 1 FROM space.phases WHERE workspace_id=OLD.workspace_id AND project_id=OLD.project_id AND NOT finish)
 THEN RAISE EXCEPTION 'Both open and completion phases required' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER check_board AFTER DELETE OR UPDATE ON space.phases
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION space.check_board();

CREATE TABLE space.project_briefs(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,revision bigint NOT NULL CHECK(revision>0),
 author uuid NOT NULL,body text NOT NULL CHECK(length(body) BETWEEN 1 AND 30000),
 published_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,project_id,revision),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships
);
CREATE TABLE space.workflow_history(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,version bigint NOT NULL,
 actor uuid NOT NULL,request_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 prior jsonb NOT NULL,accepted jsonb NOT NULL,
 PRIMARY KEY(workspace_id,project_id,version),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE space.project_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE space.workflow_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON space.project_briefs USING(workspace_id=org.scope() AND
 project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[]));
CREATE POLICY visible ON space.workflow_history USING(workspace_id=org.scope() AND
 project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[]));
GRANT SELECT,INSERT ON space.project_briefs,space.workflow_history TO khp_api;
GRANT UPDATE(label,position,color,finish),DELETE ON space.phases TO khp_api;
