CREATE SCHEMA space;
GRANT USAGE ON SCHEMA space TO khp_api;
CREATE TABLE space.projects (
 workspace_id uuid NOT NULL REFERENCES org.workspaces, id uuid DEFAULT gen_random_uuid(), parent_id uuid,
 name varchar(120) NOT NULL, name_key text NOT NULL, description varchar(3000) NOT NULL DEFAULT '',
 position bigint NOT NULL CHECK(position>0), kind varchar(30) NOT NULL, production varchar(60) NOT NULL DEFAULT 'Custom',
 labels text[] NOT NULL DEFAULT '{}', runtime int CHECK(runtime>=0), season int, episode int,
 lifecycle text NOT NULL DEFAULT 'active' CHECK(lifecycle IN ('active','archived','recycled')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>0), created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id), FOREIGN KEY(workspace_id,parent_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,created_by) REFERENCES org.memberships, CHECK(parent_id<>id)
);
CREATE UNIQUE INDEX project_roots ON space.projects(workspace_id,name_key) WHERE parent_id IS NULL AND lifecycle='active';
CREATE UNIQUE INDEX project_children ON space.projects(workspace_id,parent_id,name_key) WHERE parent_id IS NOT NULL AND lifecycle='active';
CREATE INDEX project_order ON space.projects(workspace_id,parent_id,position);
CREATE TABLE space.spaces (
 workspace_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(), project_id uuid, team_id uuid, person_id uuid,
 PRIMARY KEY(workspace_id,id), CHECK(num_nonnulls(project_id,team_id,person_id)=1),
 UNIQUE(workspace_id,id,project_id), UNIQUE(workspace_id,project_id), UNIQUE(workspace_id,team_id), UNIQUE(workspace_id,person_id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects, FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE space.phases (
 workspace_id uuid NOT NULL, project_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(),
 label varchar(120) NOT NULL, position int NOT NULL, finish boolean NOT NULL,
 PRIMARY KEY(workspace_id,project_id,id), UNIQUE(workspace_id,project_id,position),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects
);
CREATE UNIQUE INDEX one_finish ON space.phases(workspace_id,project_id) WHERE finish;
CREATE FUNCTION space.require_board() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM space.phases WHERE workspace_id=NEW.workspace_id AND project_id=NEW.id AND finish)
 OR NOT EXISTS(SELECT 1 FROM space.spaces WHERE workspace_id=NEW.workspace_id AND project_id=NEW.id)
 THEN RAISE EXCEPTION 'Incomplete project' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER complete_board AFTER INSERT ON space.projects DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION space.require_board();
CREATE TABLE space.project_rules (
 workspace_id uuid NOT NULL, project_id uuid NOT NULL, person_id uuid, team_id uuid, issuer uuid NOT NULL,
 allowed boolean NOT NULL, branch boolean NOT NULL, id uuid DEFAULT gen_random_uuid(), ended_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,id), CHECK(num_nonnulls(person_id,team_id)=1),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects, FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams, FOREIGN KEY(workspace_id,issuer) REFERENCES org.memberships
);
CREATE UNIQUE INDEX person_rule ON space.project_rules(workspace_id,person_id,project_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX team_rule ON space.project_rules(workspace_id,team_id,project_id) WHERE ended_at IS NULL;
CREATE TABLE space.project_history (
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,
 event text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,project_id,version),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
INSERT INTO space.spaces(workspace_id,person_id) SELECT workspace_id,person_id FROM org.memberships;
INSERT INTO space.spaces(workspace_id,team_id) SELECT workspace_id,id FROM org.teams;
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['space.projects','space.spaces','space.phases','space.project_rules','space.project_history']::regclass[]
 LOOP
   EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
   EXECUTE 'CREATE POLICY scope ON '||rel||' USING (workspace_id=org.scope()) WITH CHECK (workspace_id=org.scope())';
 END LOOP;
END $$;
CREATE POLICY own ON space.spaces AS RESTRICTIVE USING(person_id IS NULL OR person_id=org.actor()) WITH CHECK(true);
GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA space TO khp_api;
GRANT UPDATE ON space.projects,space.project_rules TO khp_api;
