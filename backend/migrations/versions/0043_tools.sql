-- Independent project tab grants. No editor grant changes standalone file policy.
CREATE TABLE space.tool_switches(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,tool text NOT NULL CHECK(tool IN ('writer','flow')),
 enabled boolean NOT NULL,PRIMARY KEY(workspace_id,project_id,tool),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects
);
CREATE TABLE space.tool_groups(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 name varchar(120) NOT NULL,name_key text NOT NULL,preset text NOT NULL,retired_at timestamptz,
 PRIMARY KEY(workspace_id,project_id,id),FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects
);
CREATE UNIQUE INDEX position_names ON space.tool_groups(workspace_id,project_id,name_key) WHERE retired_at IS NULL;
CREATE TABLE space.tool_members(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,position_id uuid NOT NULL,person_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,project_id,position_id,person_id),
 FOREIGN KEY(workspace_id,project_id,position_id) REFERENCES space.tool_groups,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE space.module_grants(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,position_id uuid,person_id uuid,
 tab text NOT NULL,level text NOT NULL CHECK(level IN ('off','view','edit')),
 comment boolean NOT NULL,upload boolean NOT NULL,create_module boolean NOT NULL,
 share boolean NOT NULL,export boolean NOT NULL,
 UNIQUE NULLS NOT DISTINCT(workspace_id,project_id,position_id,person_id,tab),
 CHECK(num_nonnulls(position_id,person_id)=1),
 CHECK(level='edit' OR NOT (upload OR create_module)),
 CHECK(level<>'off' OR NOT (comment OR share OR export)),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,project_id,position_id) REFERENCES space.tool_groups,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE space.tool_history(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,actor uuid NOT NULL,request_id uuid NOT NULL,
 applied jsonb NOT NULL,at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,actor,request_id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE space.tool_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON space.tool_history FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope() AND actor=org.actor());
GRANT INSERT ON space.tool_history TO khp_api;
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['space.tool_switches','space.tool_groups','space.tool_members','space.module_grants']::regclass[] LOOP
    EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
    EXECUTE 'CREATE POLICY visible ON '||rel||' TO khp_api USING(workspace_id=org.scope() AND
       project_id=ANY(string_to_array(current_setting(''khp.projects'',true),'','')::uuid[]))';
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE(enabled) ON space.tool_switches TO khp_api;
GRANT SELECT,INSERT,UPDATE(name,name_key,preset,retired_at) ON space.tool_groups TO khp_api;
GRANT SELECT,INSERT,DELETE ON space.tool_members,space.module_grants TO khp_api;
