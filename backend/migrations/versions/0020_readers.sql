-- External device credentials and addresses never enter these tables.
GRANT USAGE ON SCHEMA attendance TO khp_ingest;
CREATE FUNCTION attendance.source() RETURNS uuid LANGUAGE sql STABLE AS
 $$SELECT nullif(current_setting('khp.reader',true),'')::uuid$$;
CREATE TABLE attendance.readers(
 workspace_id uuid NOT NULL REFERENCES org.workspaces, id uuid PRIMARY KEY,
 office text NOT NULL CHECK(office IN ('Ogopogo','Mayapur')),serial varchar(96) NOT NULL UNIQUE,
 enabled boolean NOT NULL DEFAULT false,UNIQUE(workspace_id,office),UNIQUE(workspace_id,id)
);
CREATE TABLE attendance.sync_requests(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),actor uuid NOT NULL,
 finished_at timestamptz,frozen_at timestamptz,PRIMARY KEY(reader_id,id),
 FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE UNIQUE INDEX one_request ON attendance.sync_requests(reader_id) WHERE finished_at IS NULL AND frozen_at IS NULL;
CREATE TABLE attendance.sync_runs(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,id uuid NOT NULL,request_id uuid,attempt int NOT NULL,
 read_at timestamptz NOT NULL,started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 before_count int NOT NULL,after_count int NOT NULL,scanned int NOT NULL,total int NOT NULL,capacity int,
 accepted int NOT NULL DEFAULT 0,duplicates int NOT NULL DEFAULT 0,next_part int NOT NULL DEFAULT 0,
 state text NOT NULL DEFAULT 'partial' CHECK(state IN ('partial','complete','failed')),failure text,finished_at timestamptz,
 PRIMARY KEY(reader_id,id),CHECK(accepted+duplicates<=total),
 CHECK(state<>'complete' OR (accepted+duplicates=total AND before_count=scanned AND after_count=scanned)),
 FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id),
 FOREIGN KEY(reader_id,request_id) REFERENCES attendance.sync_requests
);
CREATE INDEX read_times ON attendance.sync_runs(reader_id,read_at DESC);
CREATE UNIQUE INDEX requested_run ON attendance.sync_runs(reader_id,request_id) WHERE request_id IS NOT NULL;
CREATE TABLE attendance.sync_batches(
 reader_id uuid NOT NULL,run_id uuid NOT NULL,id uuid NOT NULL,ordinal int NOT NULL,
 digest text NOT NULL CHECK(length(digest)=64),marker text NOT NULL CHECK(marker IN ('rows','failed','complete')),
 accepted int NOT NULL,duplicates int NOT NULL,received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(reader_id,id),UNIQUE(reader_id,run_id,ordinal),
 CHECK(accepted>=0 AND duplicates>=0 AND accepted+duplicates<=500),
 FOREIGN KEY(reader_id,run_id) REFERENCES attendance.sync_runs
);
CREATE TABLE attendance.punch_events(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 run_id uuid NOT NULL,pin varchar(16) NOT NULL CHECK(pin ~ '^[0-9]{1,16}$'),
 raw_local timestamp(0) NOT NULL,instant timestamptz NOT NULL,raw_state smallint NOT NULL CHECK(raw_state BETWEEN 0 AND 255),
 verification smallint NOT NULL CHECK(verification BETWEEN 0 AND 255),
 first_received timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(reader_id,id),UNIQUE(reader_id,pin,raw_local,raw_state),
 CHECK(instant=raw_local AT TIME ZONE 'Asia/Dhaka'),
 FOREIGN KEY(reader_id,run_id) REFERENCES attendance.sync_runs,
 FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id)
);
CREATE INDEX evidence_time ON attendance.punch_events(reader_id,instant DESC,id);
CREATE TABLE attendance.reader_exceptions(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,event_id uuid NOT NULL,run_id uuid NOT NULL,
 verification smallint NOT NULL,reason text NOT NULL CHECK(reason IN ('unverified','verification_changed','future')),
 PRIMARY KEY(reader_id,event_id,run_id,reason,verification),
 FOREIGN KEY(reader_id,event_id) REFERENCES attendance.punch_events,
 FOREIGN KEY(reader_id,run_id) REFERENCES attendance.sync_runs,
 FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id)
);

CREATE FUNCTION attendance.monitor_allowed(admin_only boolean) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM org.memberships m JOIN org.roles r ON m.role_id=r.id AND m.workspace_id=r.workspace_id
 WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active
 AND CASE WHEN admin_only THEN r.key='admin' ELSE r.attendance END)
$$;

ALTER TABLE attendance.readers ENABLE ROW LEVEL SECURITY;
CREATE POLICY connected ON attendance.readers TO khp_ingest USING(id=attendance.source() AND enabled);
CREATE POLICY visible ON attendance.readers FOR SELECT TO khp_api
 USING(workspace_id=org.scope() AND attendance.monitor_allowed(false));
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['attendance.sync_requests','attendance.sync_runs','attendance.sync_batches',
    'attendance.punch_events','attendance.reader_exceptions']::regclass[] LOOP
  EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
  EXECUTE 'CREATE POLICY source ON '||rel||' TO khp_ingest USING(reader_id=attendance.source()
     AND EXISTS(SELECT FROM attendance.readers WHERE enabled AND id=attendance.source()))';
 END LOOP;
END $$;
CREATE POLICY request_status ON attendance.sync_requests FOR SELECT TO khp_api
 USING(workspace_id=org.scope() AND attendance.monitor_allowed(true));
CREATE POLICY queue ON attendance.sync_requests FOR INSERT TO khp_api
 WITH CHECK(workspace_id=org.scope() AND actor=org.actor() AND attendance.monitor_allowed(true));
CREATE POLICY runs ON attendance.sync_runs FOR SELECT TO khp_api USING(workspace_id=org.scope() AND attendance.monitor_allowed(true));
CREATE POLICY evidence ON attendance.punch_events FOR SELECT TO khp_api USING(workspace_id=org.scope() AND attendance.monitor_allowed(true));
CREATE POLICY exceptions ON attendance.reader_exceptions FOR SELECT TO khp_api USING(workspace_id=org.scope() AND attendance.monitor_allowed(true));

GRANT SELECT ON attendance.readers TO khp_ingest;
GRANT SELECT,UPDATE(finished_at) ON attendance.sync_requests TO khp_ingest;
GRANT SELECT,INSERT,UPDATE(accepted,duplicates,state,next_part,failure,finished_at) ON attendance.sync_runs TO khp_ingest;
GRANT SELECT,INSERT ON attendance.sync_batches,attendance.punch_events,attendance.reader_exceptions TO khp_ingest;
GRANT SELECT(id,workspace_id,office,enabled) ON attendance.readers TO khp_api;
GRANT SELECT,INSERT ON attendance.sync_requests TO khp_api;
GRANT SELECT ON attendance.sync_runs,attendance.punch_events,attendance.reader_exceptions TO khp_api;

-- Report lag from read time. Replaying an old spool must never reset a stale clock.
CREATE VIEW attendance.reader_health WITH (security_barrier=true) AS
 SELECT r.id,r.office,r.enabled,last.read_at AS last_attempt,last.state AS last_state,
    good.read_at AS last_success,last.capacity,last.after_count AS used,
    (SELECT max(received_at) FROM attendance.sync_batches WHERE reader_id=r.id AND marker='rows') AS last_batch,
    (SELECT max(instant) FROM attendance.punch_events WHERE reader_id=r.id) AS latest_punch,
    (SELECT coalesce(sum(total-accepted-duplicates),0)::bigint FROM attendance.sync_runs
        WHERE reader_id=r.id AND state='partial') AS pending,
    (SELECT count(*) FROM attendance.punch_events WHERE reader_id=r.id) AS unresolved
 FROM attendance.readers r
 LEFT JOIN LATERAL (SELECT read_at,state,capacity,after_count FROM attendance.sync_runs
        WHERE reader_id=r.id ORDER BY read_at DESC,started_at DESC LIMIT 1) last ON true
 LEFT JOIN LATERAL (SELECT read_at FROM attendance.sync_runs
        WHERE reader_id=r.id AND state='complete' ORDER BY read_at DESC LIMIT 1) good ON true
 WHERE r.workspace_id=org.scope() AND attendance.monitor_allowed(false);
GRANT SELECT ON attendance.reader_health TO khp_api;

CREATE FUNCTION attendance.collection_enabled() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM attendance.readers WHERE workspace_id=org.scope() AND enabled)
$$;
REVOKE ALL ON FUNCTION attendance.collection_enabled() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION attendance.collection_enabled() TO khp_api;
REVOKE ALL ON FUNCTION attendance.source(),attendance.monitor_allowed(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION attendance.source() TO khp_ingest;
GRANT EXECUTE ON FUNCTION attendance.monitor_allowed(boolean) TO khp_api;
