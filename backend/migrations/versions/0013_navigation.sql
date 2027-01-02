ALTER TABLE org.people ADD COLUMN profile_version bigint NOT NULL DEFAULT 1;
CREATE TABLE work.preferences (
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,surface text NOT NULL CHECK(surface='home'),
 version bigint NOT NULL CHECK(version>0),settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'),
 PRIMARY KEY(workspace_id,person_id,surface),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE work.recent_items (
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,project_id uuid,task_id uuid,
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(num_nonnulls(project_id,task_id)=1),
 UNIQUE NULLS NOT DISTINCT(workspace_id,person_id,project_id,task_id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks
);
CREATE INDEX recent_order ON work.recent_items (workspace_id,person_id,opened_at DESC);
ALTER TABLE work.preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.recent_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON work.preferences USING(workspace_id=org.scope() AND person_id=org.actor());
CREATE POLICY own ON work.recent_items USING(workspace_id=org.scope() AND person_id=org.actor());
GRANT SELECT,INSERT,UPDATE ON work.preferences,work.recent_items TO khp_api;
GRANT DELETE ON work.recent_items TO khp_api;

ALTER TABLE ops.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY record ON ops.audit_log FOR INSERT WITH CHECK(true);
CREATE POLICY admin_read ON ops.audit_log FOR SELECT USING(
    workspace_id=org.scope() AND EXISTS (
        SELECT 1 FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
        WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.key='admin'
    )
);
