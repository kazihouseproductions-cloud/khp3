CREATE SCHEMA attendance;
GRANT USAGE ON SCHEMA attendance TO khp_api;
CREATE TABLE attendance.app_events(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 direction text NOT NULL CHECK(direction IN ('IN','OUT')),instant timestamptz NOT NULL,
 request_id uuid NOT NULL,session_id uuid NOT NULL REFERENCES auth.sessions,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,person_id,request_id),
 UNIQUE(workspace_id,person_id,id,direction),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE attendance.shifts(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 mode text NOT NULL CHECK(mode IN ('WFH','Studio')),
 started_at timestamptz NOT NULL,ended_at timestamptz,version bigint NOT NULL DEFAULT 1,
 work_date date GENERATED ALWAYS AS ((started_at AT TIME ZONE 'Asia/Dhaka')::date) STORED,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,person_id,id),
 CHECK(ended_at IS NULL OR ended_at>started_at),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 EXCLUDE USING gist(workspace_id WITH =,person_id WITH =,tstzrange(started_at,ended_at,'[)') WITH &&)
);
CREATE UNIQUE INDEX one_open ON attendance.shifts(workspace_id,person_id) WHERE ended_at IS NULL;
CREATE INDEX shift_dates ON attendance.shifts(workspace_id,person_id,work_date);
CREATE TABLE attendance.shift_events(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,shift_id uuid NOT NULL,direction text NOT NULL,
 app_event_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,shift_id,direction),UNIQUE(workspace_id,app_event_id),
 FOREIGN KEY(workspace_id,person_id,shift_id) REFERENCES attendance.shifts(workspace_id,person_id,id),
 FOREIGN KEY(workspace_id,person_id,app_event_id,direction) REFERENCES attendance.app_events(workspace_id,person_id,id,direction)
);

ALTER TABLE attendance.app_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance.shift_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY self ON attendance.app_events USING(workspace_id=org.scope() AND person_id=org.actor());
CREATE POLICY self ON attendance.shift_events USING(workspace_id=org.scope() AND person_id=org.actor());
CREATE POLICY self ON attendance.shifts FOR SELECT USING(workspace_id=org.scope() AND person_id=org.actor());
CREATE POLICY clock_in ON attendance.shifts FOR INSERT WITH CHECK(
 workspace_id=org.scope() AND person_id=org.actor() AND mode='WFH' AND ended_at IS NULL);
CREATE POLICY clock_out ON attendance.shifts FOR UPDATE USING(
 workspace_id=org.scope() AND person_id=org.actor() AND mode='WFH' AND ended_at IS NULL)
 WITH CHECK(workspace_id=org.scope() AND person_id=org.actor() AND mode='WFH' AND ended_at IS NOT NULL);
CREATE POLICY monitor ON attendance.shifts FOR SELECT USING(workspace_id=org.scope() AND EXISTS (
 SELECT 1 FROM org.memberships m JOIN org.roles r ON m.workspace_id=r.workspace_id AND m.role_id=r.id
 WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.attendance));
GRANT SELECT,INSERT ON attendance.shifts,attendance.app_events,attendance.shift_events TO khp_api;
GRANT UPDATE(ended_at,version) ON attendance.shifts TO khp_api;

-- A summary grant never exposes event rows or unrestricted history.
CREATE VIEW attendance.summary_scope WITH (security_barrier=true) AS
 WITH clock AS (SELECT (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date AS today)
 SELECT m.workspace_id,m.person_id FROM org.memberships m CROSS JOIN clock
 WHERE m.workspace_id=org.scope() AND m.active AND (
    m.person_id=org.actor() OR EXISTS(SELECT 1 FROM org.memberships a JOIN org.roles r ON r.workspace_id=a.workspace_id AND r.id=a.role_id
     WHERE a.workspace_id=org.scope() AND a.person_id=org.actor() AND a.active AND r.key='admin')
    OR EXISTS(SELECT 1 FROM org.reporting_lines l WHERE l.workspace_id=org.scope() AND l.person_id=m.person_id
      AND l.supervisor_id=org.actor() AND l.effective @> clock.today)
    OR EXISTS(SELECT 1 FROM org.team_members t WHERE t.workspace_id=org.scope() AND t.team_id=m.department_id
      AND t.person_id=org.actor() AND t.lead));
GRANT SELECT ON attendance.summary_scope TO khp_api;

CREATE FUNCTION attendance.summary(subject uuid)
RETURNS TABLE(contract text,current_mode text,finished bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH clock AS (SELECT (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date AS today)
 SELECT w.mode,
   (SELECT mode FROM attendance.shifts s WHERE s.workspace_id=org.scope() AND s.person_id=subject AND ended_at IS NULL),
   (SELECT count(*) FROM attendance.shifts s WHERE s.workspace_id=org.scope() AND s.person_id=subject
     AND s.ended_at IS NOT NULL AND s.work_date BETWEEN clock.today-29 AND clock.today)
 FROM attendance.summary_scope m CROSS JOIN clock
 LEFT JOIN org.work_modes w ON w.person_id=m.person_id AND m.workspace_id=w.workspace_id AND w.effective @> clock.today
 WHERE m.person_id=subject
$$;
REVOKE ALL ON FUNCTION attendance.summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION attendance.summary(uuid) TO khp_api;
