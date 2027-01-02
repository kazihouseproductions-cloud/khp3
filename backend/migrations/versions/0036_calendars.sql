-- A calendar never owns a task date, planned shift or attendance event.
CREATE TABLE work.calendars(
 workspace_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),space_id uuid NOT NULL,owner_id uuid NOT NULL,
 label varchar(120) NOT NULL,color varchar(7) NOT NULL CHECK(color ~ '^#[0-9a-fA-F]{6}$'),
 archived boolean NOT NULL DEFAULT false,version bigint NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships
);
CREATE UNIQUE INDEX names ON work.calendars(workspace_id,space_id,lower(label)) WHERE NOT archived;
CREATE TABLE work.markers(
 workspace_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),calendar_id uuid NOT NULL,
 title varchar(240) NOT NULL,day date NOT NULL,wall_time time,zone varchar(80) NOT NULL,
 starts_at timestamptz,reminder_minutes int CHECK(reminder_minutes BETWEEN 0 AND 40320),
 due_at timestamptz,occurrence_id uuid NOT NULL DEFAULT gen_random_uuid(),version bigint NOT NULL DEFAULT 1,
 removed boolean NOT NULL DEFAULT false,PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,calendar_id) REFERENCES work.calendars,
 CHECK((wall_time IS NULL)=(starts_at IS NULL)),CHECK((reminder_minutes IS NULL)=(due_at IS NULL))
);
CREATE INDEX marker_dates ON work.markers(workspace_id,calendar_id,day) WHERE NOT removed;
CREATE INDEX marker_due ON work.markers(workspace_id,due_at) WHERE NOT removed AND due_at IS NOT NULL;
CREATE TABLE work.reminder_states(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,marker_id uuid NOT NULL,occurrence_id uuid NOT NULL,
 snoozed_until timestamptz,dismissed_at timestamptz,PRIMARY KEY(workspace_id,person_id,marker_id,occurrence_id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,marker_id) REFERENCES work.markers,
 CHECK(num_nonnulls(snoozed_until,dismissed_at)=1)
);
CREATE TABLE work.calendar_history(
 workspace_id uuid NOT NULL,actor uuid NOT NULL,request_id uuid NOT NULL,subject uuid NOT NULL,
 action text NOT NULL,changes jsonb NOT NULL,at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,actor,request_id),FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE staff.planned_shifts ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE work.calendars ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.markers ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.reminder_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.calendar_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped ON work.calendars TO khp_api USING(workspace_id=org.scope() AND
 space_id=ANY(string_to_array(current_setting('khp.calendar_spaces',true),',')::uuid[]));
CREATE POLICY scoped ON work.markers TO khp_api USING(workspace_id=org.scope() AND
 EXISTS(SELECT 1 FROM work.calendars c WHERE c.workspace_id=org.scope() AND c.id=calendar_id));
CREATE POLICY personal ON work.reminder_states TO khp_api USING(workspace_id=org.scope() AND person_id=org.actor()
 AND EXISTS(SELECT 1 FROM work.markers m WHERE m.workspace_id=org.scope() AND m.id=marker_id));
CREATE POLICY audit ON work.calendar_history FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope() AND actor=org.actor());
GRANT SELECT,INSERT,UPDATE(label,color,archived,version) ON work.calendars TO khp_api;
GRANT SELECT,INSERT,UPDATE(title,day,wall_time,zone,starts_at,reminder_minutes,due_at,occurrence_id,version,removed)
 ON work.markers TO khp_api;
GRANT SELECT,INSERT,UPDATE(snoozed_until,dismissed_at) ON work.reminder_states TO khp_api;
GRANT INSERT ON work.calendar_history TO khp_api;
