ALTER TABLE org.roles ADD COLUMN retired_at timestamptz;
CREATE UNIQUE INDEX role_name ON org.roles(workspace_id,lower(label)) WHERE retired_at IS NULL;
CREATE POLICY protect_admin ON org.roles AS RESTRICTIVE FOR UPDATE USING(key<>'admin') WITH CHECK(key<>'admin');
CREATE POLICY create_custom ON org.roles AS RESTRICTIVE FOR INSERT WITH CHECK(starts_with(key, 'custom-'));
GRANT INSERT, UPDATE(label,all_projects,manage,share,approve,supervise,attendance,retired_at) ON org.roles TO khp_api;
CREATE TABLE org.role_history (
    workspace_id uuid NOT NULL,role_id uuid NOT NULL,actor uuid NOT NULL,request_id uuid NOT NULL,
    prior jsonb,accepted jsonb,created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(workspace_id,role_id,actor,request_id),
    FOREIGN KEY(workspace_id,role_id) REFERENCES org.roles,
    FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE org.role_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_scope ON org.role_history USING(workspace_id=org.scope());
GRANT INSERT ON org.role_history TO khp_api;
