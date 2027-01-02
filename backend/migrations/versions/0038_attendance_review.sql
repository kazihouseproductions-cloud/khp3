-- Durable facts and reviewed changes have independent lifecycles.
CREATE TABLE attendance.reader_assignments(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 pin varchar(16) NOT NULL CHECK(pin ~ '^[0-9]{1,16}$'),effective daterange NOT NULL CHECK(NOT isempty(effective)),
 person_id uuid,actor uuid NOT NULL,reason text NOT NULL,recorded_at timestamptz DEFAULT clock_timestamp() NOT NULL,
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 EXCLUDE USING gist(reader_id WITH =,pin WITH =,effective WITH &&)
);
CREATE TABLE attendance.reader_policies(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 effective daterange NOT NULL CHECK(NOT isempty(effective)),in_event uuid NOT NULL,out_event uuid NOT NULL,
 in_code smallint NOT NULL,out_code smallint NOT NULL CHECK(out_code<>in_code),
 witness_id uuid NOT NULL,FOREIGN KEY(workspace_id,witness_id) REFERENCES org.memberships,
 actor uuid NOT NULL,reason text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id),
 FOREIGN KEY(reader_id,in_event) REFERENCES attendance.punch_events,FOREIGN KEY(reader_id,out_event) REFERENCES attendance.punch_events,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,EXCLUDE USING gist(reader_id WITH =,effective WITH &&)
);
ALTER TABLE attendance.shifts ADD COLUMN voided boolean NOT NULL DEFAULT false;
ALTER TABLE attendance.shifts ADD COLUMN adjustment_id uuid;
DO $$
DECLARE existing name;
BEGIN
 SELECT conname INTO STRICT existing FROM pg_constraint WHERE conrelid='attendance.shifts'::regclass AND contype='x';
 EXECUTE 'ALTER TABLE attendance.shifts DROP CONSTRAINT '||quote_ident(existing);
END $$;
DROP INDEX attendance.one_open;
ALTER TABLE attendance.shifts ADD CONSTRAINT active_shifts EXCLUDE USING gist(
 workspace_id WITH =,person_id WITH =,tstzrange(started_at,ended_at,'[)') WITH &&) WHERE (NOT voided);
CREATE UNIQUE INDEX one_open ON attendance.shifts(workspace_id,person_id) WHERE ended_at IS NULL AND NOT voided;
CREATE TABLE attendance.punch_decisions(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,event_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 revision bigint NOT NULL,action text NOT NULL CHECK(action IN ('confirm','exclude','reverse')),prior_id uuid,
 direction text CHECK(direction IN ('IN','OUT')),person_id uuid,shift_id uuid,shift_version bigint,
 assignment_id uuid,policy_id uuid,reason text NOT NULL,actor uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(workspace_id,id),
 UNIQUE(reader_id,event_id,revision),UNIQUE(reader_id,event_id,id),
 FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id),
 FOREIGN KEY(reader_id,event_id) REFERENCES attendance.punch_events,
 FOREIGN KEY(reader_id,event_id,prior_id) REFERENCES attendance.punch_decisions(reader_id,event_id,id),
 FOREIGN KEY(workspace_id,assignment_id) REFERENCES attendance.reader_assignments,
 FOREIGN KEY(workspace_id,policy_id) REFERENCES attendance.reader_policies,
 FOREIGN KEY(workspace_id,person_id,shift_id) REFERENCES attendance.shifts(workspace_id,person_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 CHECK(action<>'confirm' OR (direction IS NOT NULL AND person_id IS NOT NULL AND shift_id IS NOT NULL
 AND assignment_id IS NOT NULL AND policy_id IS NOT NULL)),CHECK(action<>'reverse' OR prior_id IS NOT NULL)
);
CREATE TABLE attendance.attendance_adjustments(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,shift_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor uuid NOT NULL,reason text NOT NULL,case_id uuid,reconciliation text,reverses uuid,version bigint NOT NULL,
 old_start timestamptz NOT NULL,old_end timestamptz,new_start timestamptz NOT NULL,new_end timestamptz,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,case_id),UNIQUE(workspace_id,reverses),
 UNIQUE(workspace_id,shift_id,version),UNIQUE(workspace_id,shift_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,FOREIGN KEY(workspace_id,case_id) REFERENCES staff.requests,
 FOREIGN KEY(workspace_id,shift_id,reverses) REFERENCES attendance.attendance_adjustments(workspace_id,shift_id,id),
 FOREIGN KEY(workspace_id,person_id,shift_id) REFERENCES attendance.shifts(workspace_id,person_id,id),
 CHECK(num_nonnulls(reverses,case_id,reconciliation)=1),CHECK(person_id<>actor)
);
ALTER TABLE attendance.shifts ADD FOREIGN KEY(workspace_id,id,adjustment_id)
 REFERENCES attendance.attendance_adjustments(workspace_id,shift_id,id);
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['attendance.reader_assignments','attendance.reader_policies','attendance.punch_decisions',
    'attendance.attendance_adjustments']::regclass[] LOOP
    EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
    EXECUTE 'CREATE POLICY admin ON '||rel||' TO khp_api USING(workspace_id=org.scope() AND attendance.monitor_allowed(true))
       WITH CHECK(workspace_id=org.scope() AND attendance.monitor_allowed(true) AND actor=org.actor())';
    EXECUTE 'GRANT SELECT,INSERT ON '||rel||' TO khp_api';
 END LOOP;
END $$;
CREATE POLICY physical ON attendance.shifts FOR INSERT TO khp_api WITH CHECK(
 workspace_id=org.scope() AND attendance.monitor_allowed(true) AND mode='Studio' AND person_id<>org.actor());
CREATE POLICY reviewed ON attendance.shifts FOR UPDATE TO khp_api USING(
 workspace_id=org.scope() AND attendance.monitor_allowed(true) AND person_id<>org.actor());
GRANT UPDATE(started_at,voided,adjustment_id) ON attendance.shifts TO khp_api;
CREATE FUNCTION attendance.no_self_adjust() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF (NEW.started_at,NEW.voided,NEW.adjustment_id) IS DISTINCT FROM (OLD.started_at,OLD.voided,OLD.adjustment_id)
    AND (NEW.person_id=org.actor() OR NOT attendance.monitor_allowed(true))
 THEN RAISE EXCEPTION 'Review required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER no_self_adjust BEFORE UPDATE ON attendance.shifts FOR EACH ROW EXECUTE FUNCTION attendance.no_self_adjust();
REVOKE ALL ON FUNCTION attendance.no_self_adjust() FROM PUBLIC;

-- Confirm approval without exposing a private request or its narrative to a reader administrator.
CREATE FUNCTION attendance.approved(request uuid,subject uuid,day date) RETURNS bigint
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT r.version FROM staff.requests r WHERE r.workspace_id=org.scope() AND attendance.monitor_allowed(true)
 AND r.id=request AND r.requester=subject AND r.kind='Attendance correction' AND r.state='Approved'
 AND r.details->>'date'=to_char(day,'YYYY-MM-DD')
$$;
REVOKE ALL ON FUNCTION attendance.approved(uuid,uuid,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION attendance.approved(uuid,uuid,date) TO khp_api;

CREATE OR REPLACE FUNCTION attendance.summary(subject uuid)
RETURNS TABLE(contract text,current_mode text,finished bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH clock AS (SELECT (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date AS today)
 SELECT w.mode,
   (SELECT mode FROM attendance.shifts s WHERE s.workspace_id=org.scope() AND s.person_id=subject AND ended_at IS NULL AND NOT voided),
   (SELECT count(*) FROM attendance.shifts s WHERE s.workspace_id=org.scope() AND s.person_id=subject
     AND NOT voided AND s.ended_at IS NOT NULL AND s.work_date BETWEEN clock.today-29 AND clock.today)
 FROM attendance.summary_scope m CROSS JOIN clock
 LEFT JOIN org.work_modes w ON w.person_id=m.person_id AND m.workspace_id=w.workspace_id AND w.effective @> clock.today
 WHERE m.person_id=subject
$$;

CREATE VIEW attendance.reader_status WITH (security_barrier=true) AS
 SELECT h.id,EXISTS(SELECT FROM attendance.reader_policies p WHERE p.reader_id=h.id
    AND p.effective @> (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date) verified,
  h.unresolved-(SELECT count(*) FROM (SELECT DISTINCT ON (event_id) action FROM attendance.punch_decisions d
    WHERE d.reader_id=h.id ORDER BY event_id,revision DESC) v WHERE v.action<>'reverse') unresolved,
  (1+(SELECT count(*) FROM attendance.reader_assignments a WHERE a.reader_id=h.id)
   +(SELECT count(*) FROM attendance.reader_policies p WHERE p.reader_id=h.id)
   +(SELECT count(*) FROM attendance.punch_decisions d WHERE d.reader_id=h.id))::text version
 FROM attendance.reader_health h WHERE attendance.monitor_allowed(false);
GRANT SELECT ON attendance.reader_status TO khp_api;
