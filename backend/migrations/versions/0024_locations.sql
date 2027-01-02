-- Ordering and listings are display data. Neither participates in project grants.
ALTER TABLE space.spaces ADD COLUMN people_version bigint NOT NULL DEFAULT 1 CHECK(people_version>0);
GRANT UPDATE(people_version) ON space.spaces TO khp_api;
CREATE TABLE space.people_order (
 workspace_id uuid NOT NULL, space_id uuid NOT NULL, person_id uuid NOT NULL, position int NOT NULL CHECK(position>0),
 PRIMARY KEY(workspace_id,space_id,person_id), UNIQUE(workspace_id,space_id,position),
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE space.team_listings (
 workspace_id uuid NOT NULL,team_id uuid NOT NULL, project_id uuid NOT NULL, added_by uuid NOT NULL,
 added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,team_id,project_id),FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams,
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,FOREIGN KEY(workspace_id,added_by) REFERENCES org.memberships
);
CREATE TABLE org.team_history (
 workspace_id uuid NOT NULL,team_id uuid NOT NULL,person_id uuid NOT NULL,actor uuid NOT NULL,request_id uuid NOT NULL,
 previous text NOT NULL CHECK(previous IN ('none','member','lead')),
 new_position text NOT NULL CHECK(new_position IN ('none','member','lead')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,actor,request_id), FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE space.people_order ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped ON space.people_order TO khp_api USING(workspace_id=org.scope());
ALTER TABLE space.team_listings ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped ON space.team_listings TO khp_api USING(workspace_id=org.scope());
ALTER TABLE org.team_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped ON org.team_history TO khp_api WITH CHECK(workspace_id=org.scope() AND actor=org.actor());
GRANT SELECT,INSERT,DELETE ON space.people_order,space.team_listings TO khp_api;
GRANT DELETE ON org.team_members TO khp_api;
GRANT INSERT ON org.team_history TO khp_api;
