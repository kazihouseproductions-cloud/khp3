-- A planning week has independent draft and published snapshots in Dhaka time.
CREATE FUNCTION staff.leads(team uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM org.team_members t WHERE t.workspace_id=org.scope() AND t.team_id=team
        AND t.person_id=org.actor() AND t.lead)
$$;
CREATE FUNCTION staff.on_team(team uuid,person uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM org.team_members t JOIN org.memberships m USING(workspace_id,person_id)
   WHERE t.workspace_id=org.scope() AND t.team_id=team AND t.person_id=person AND m.active)
$$;
REVOKE ALL ON FUNCTION staff.leads(uuid),staff.on_team(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff.leads(uuid),staff.on_team(uuid,uuid) TO khp_api;

CREATE TABLE staff.shift_weeks (
 workspace_id uuid NOT NULL,team_id uuid NOT NULL,week date NOT NULL CHECK(extract(isodow FROM week)=1),
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),draft boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,team_id,week),FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams
);
CREATE TABLE staff.shift_history (
 workspace_id uuid NOT NULL,team_id uuid NOT NULL,week date NOT NULL,version bigint NOT NULL,
 draft boolean NOT NULL,author uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),snapshot jsonb NOT NULL,
 PRIMARY KEY(workspace_id,team_id,week,version),
 FOREIGN KEY(workspace_id,team_id,week) REFERENCES staff.shift_weeks,
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 CHECK(jsonb_typeof(snapshot)='array')
);
CREATE TABLE staff.planned_shifts (
 workspace_id uuid NOT NULL,team_id uuid NOT NULL,week date NOT NULL,version bigint NOT NULL,
 draft boolean NOT NULL,person_id uuid NOT NULL,day date NOT NULL,absence boolean NOT NULL,
 starts smallint NOT NULL,ends smallint NOT NULL,
 PRIMARY KEY(workspace_id,team_id,person_id,day,draft),
 FOREIGN KEY(workspace_id,team_id,week,version) REFERENCES staff.shift_history,
 FOREIGN KEY(workspace_id,team_id,person_id) REFERENCES org.team_members ON DELETE CASCADE,
 CHECK(day>=week AND day<week+7 AND starts>=0 AND ends<=1440 AND starts<ends),
 CHECK((absence AND starts=0 AND ends=1440) OR (NOT absence AND ends<1440)),
 EXCLUDE USING gist (workspace_id WITH =, person_id WITH =, day WITH =, int4range(starts::int,ends::int,'[)') WITH &&)
   WHERE (NOT draft)
);
CREATE INDEX team_week ON staff.planned_shifts(workspace_id,team_id,week,draft);
CREATE TABLE staff.notes (
 workspace_id uuid NOT NULL,team_id uuid NOT NULL,person_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 author uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),day date NOT NULL,
 body varchar(3000) NOT NULL CHECK(length(btrim(body))>0),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,FOREIGN KEY(workspace_id,author) REFERENCES org.memberships
);
CREATE INDEX team_notes ON staff.notes(workspace_id,team_id,person_id,day DESC,recorded_at DESC,id);
ALTER TABLE staff.shift_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.shift_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.planned_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY lead ON staff.shift_weeks TO khp_api USING(workspace_id=org.scope() AND staff.leads(team_id));
CREATE POLICY lead ON staff.shift_history TO khp_api USING(workspace_id=org.scope() AND staff.leads(team_id))
 WITH CHECK(workspace_id=org.scope() AND staff.leads(team_id) AND author=org.actor());
CREATE POLICY lead ON staff.planned_shifts TO khp_api USING(workspace_id=org.scope() AND staff.leads(team_id))
 WITH CHECK(workspace_id=org.scope() AND staff.leads(team_id) AND staff.on_team(team_id,person_id));
CREATE POLICY published ON staff.planned_shifts FOR SELECT TO khp_api
 USING(workspace_id=org.scope() AND person_id=org.actor() AND NOT draft);
CREATE POLICY lead ON staff.notes TO khp_api USING(workspace_id=org.scope() AND staff.leads(team_id) AND staff.on_team(team_id,person_id))
 WITH CHECK(workspace_id=org.scope() AND staff.leads(team_id) AND staff.on_team(team_id,person_id) AND author=org.actor());
GRANT SELECT,INSERT,UPDATE(version,draft) ON staff.shift_weeks TO khp_api;
GRANT SELECT,INSERT ON staff.shift_history,staff.notes TO khp_api;
GRANT SELECT,INSERT,DELETE ON staff.planned_shifts TO khp_api;

-- Enable the documented member summary for leads of additional teams as well as home departments.
CREATE OR REPLACE VIEW attendance.summary_scope WITH (security_barrier=true) AS
 WITH clock AS (SELECT (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date AS today)
 SELECT m.workspace_id,m.person_id FROM org.memberships m CROSS JOIN clock
 WHERE m.workspace_id=org.scope() AND m.active AND (
    m.person_id=org.actor() OR EXISTS(SELECT 1 FROM org.memberships a JOIN org.roles r ON r.workspace_id=a.workspace_id AND r.id=a.role_id
     WHERE a.workspace_id=org.scope() AND a.person_id=org.actor() AND a.active AND r.key='admin')
    OR EXISTS(SELECT 1 FROM org.reporting_lines l WHERE l.workspace_id=org.scope() AND l.person_id=m.person_id
      AND l.supervisor_id=org.actor() AND l.effective @> clock.today)
    OR EXISTS(SELECT 1 FROM org.team_members t WHERE t.workspace_id=org.scope() AND t.person_id=m.person_id AND staff.leads(t.team_id)));
