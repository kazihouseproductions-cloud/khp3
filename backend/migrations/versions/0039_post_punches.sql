-- The collector may complete a run. Only a worker can consume its candidate queue.
ALTER TABLE attendance.punch_decisions ADD COLUMN automatic boolean NOT NULL DEFAULT false,
 ALTER COLUMN actor DROP NOT NULL,ADD CHECK((actor IS NULL)=automatic),
 ADD CHECK(NOT automatic OR (action='confirm' AND revision=1 AND prior_id IS NULL));
ALTER TABLE ops.outbox ALTER COLUMN actor DROP NOT NULL,
 ADD CHECK(actor IS NOT NULL OR kind='attendance.changed');
CREATE INDEX run_events ON attendance.punch_events(reader_id,run_id);
CREATE INDEX mapped_readers ON attendance.reader_assignments(workspace_id,person_id);
CREATE TABLE attendance.posting_queue(
 workspace_id uuid NOT NULL,reader_id uuid NOT NULL,event_id uuid NOT NULL,instant timestamptz NOT NULL,
 PRIMARY KEY(reader_id,event_id),FOREIGN KEY(reader_id,event_id) REFERENCES attendance.punch_events,
 FOREIGN KEY(workspace_id,reader_id) REFERENCES attendance.readers(workspace_id,id)
);
CREATE INDEX posting_order ON attendance.posting_queue(instant,reader_id,event_id);
CREATE FUNCTION attendance.queue_punches() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO attendance.posting_queue
 SELECT e.workspace_id,e.reader_id,e.id,e.instant FROM attendance.punch_events e
 JOIN attendance.reader_assignments a ON a.reader_id=e.reader_id AND a.pin=e.pin
   AND a.effective @> e.raw_local::date AND a.person_id IS NOT NULL AND a.recorded_at<=e.instant
 JOIN attendance.reader_policies p ON p.reader_id=e.reader_id AND p.effective @> e.raw_local::date
   AND p.recorded_at<=e.instant AND e.raw_state IN (p.in_code,p.out_code)
 WHERE e.reader_id=NEW.reader_id AND e.run_id=NEW.id AND e.first_received>=e.instant
 AND e.workspace_id=NEW.workspace_id ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION attendance.queue_punches() FROM PUBLIC;
CREATE TRIGGER queue_punches AFTER UPDATE OF state ON attendance.sync_runs
 FOR EACH ROW WHEN(OLD.state='partial' AND NEW.state='complete') EXECUTE FUNCTION attendance.queue_punches();

-- A consumed but ineligible event stays in the Admin evidence queue. Never reinterpret it on retry.
CREATE FUNCTION attendance.post_punch() RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 item attendance.posting_queue;
 ev record;
 active attendance.shifts;
 chosen uuid;
BEGIN
 SELECT * INTO item FROM attendance.posting_queue ORDER BY instant,reader_id,event_id LIMIT 1;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM org.workspaces WHERE id=item.workspace_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(item.reader_id::text,0));
 DELETE FROM attendance.posting_queue WHERE reader_id=item.reader_id AND event_id=item.event_id;
 IF NOT FOUND THEN RETURN true; END IF;

 SELECT a.person_id,a.id assignment,p.id policy,
  CASE e.raw_state WHEN p.in_code THEN 'IN' WHEN p.out_code THEN 'OUT' END direction
 INTO ev FROM attendance.punch_events e
 JOIN attendance.readers r ON r.id=e.reader_id AND r.enabled
 JOIN attendance.sync_runs b ON b.reader_id=e.reader_id AND b.id=e.run_id AND b.state='complete'
 JOIN attendance.reader_assignments a ON a.reader_id=e.reader_id AND a.pin=e.pin
    AND a.effective @> e.raw_local::date AND a.recorded_at<=e.instant
 JOIN attendance.reader_policies p ON p.reader_id=e.reader_id AND p.effective @> e.raw_local::date
    AND p.recorded_at<=e.instant
 JOIN org.memberships m ON m.workspace_id=e.workspace_id AND m.person_id=a.person_id AND m.active
 JOIN auth.accounts u ON u.person_id=m.person_id AND NOT u.suspended
 JOIN org.work_modes w ON w.workspace_id=m.workspace_id AND w.person_id=m.person_id
    AND w.effective @> e.raw_local::date AND w.mode='Studio'
 WHERE e.reader_id=item.reader_id AND e.id=item.event_id AND e.workspace_id=item.workspace_id
    AND e.instant<=clock_timestamp() AND e.instant<=e.first_received FOR UPDATE OF m;
 IF NOT FOUND OR ev.direction IS NULL OR EXISTS(
   SELECT FROM attendance.punch_decisions WHERE reader_id=item.reader_id AND event_id=item.event_id
 ) OR EXISTS(
   SELECT FROM attendance.reader_exceptions WHERE reader_id=item.reader_id AND event_id=item.event_id
   AND reason<>'unverified'
 ) THEN RETURN true; END IF;

 SELECT * INTO active FROM attendance.shifts
 WHERE workspace_id=item.workspace_id AND person_id=ev.person_id AND NOT voided
 ORDER BY started_at DESC LIMIT 1 FOR UPDATE;
 IF (active.id IS NOT NULL AND (active.started_at>=item.instant OR active.ended_at>=item.instant))
   OR (ev.direction='IN' AND active.id IS NOT NULL AND active.ended_at IS NULL)
   OR (ev.direction='OUT' AND (active.id IS NULL OR active.mode<>'Studio' OR active.ended_at IS NOT NULL))
 THEN RETURN true; END IF;

 -- A tie, or an unresolved observation during an open shift, makes pairing ambiguous.
 IF EXISTS(
    SELECT FROM attendance.reader_assignments a JOIN attendance.punch_events e
     ON e.reader_id=a.reader_id AND e.pin=a.pin AND a.effective @> e.raw_local::date
    LEFT JOIN LATERAL (SELECT action FROM attendance.punch_decisions d WHERE d.reader_id=e.reader_id
      AND d.event_id=e.id ORDER BY revision DESC LIMIT 1) last ON true
    WHERE a.workspace_id=item.workspace_id AND a.person_id=ev.person_id
      AND e.instant BETWEEN CASE WHEN ev.direction='OUT' THEN active.started_at ELSE item.instant END AND item.instant
      AND (e.reader_id,e.id)<>(item.reader_id,item.event_id)
      AND (last.action IS NULL OR last.action='reverse')
 ) THEN RETURN true; END IF;

 IF ev.direction='IN' THEN
    INSERT INTO attendance.shifts(workspace_id,person_id,mode,started_at)
     VALUES(item.workspace_id,ev.person_id,'Studio',item.instant) RETURNING * INTO active;
 ELSE
    UPDATE attendance.shifts SET ended_at=item.instant,version=version+1
     WHERE workspace_id=item.workspace_id AND id=active.id RETURNING * INTO active;
 END IF;
 INSERT INTO attendance.punch_decisions(workspace_id,reader_id,event_id,revision,action,direction,person_id,
    shift_id,shift_version,assignment_id,policy_id,reason,automatic)
 VALUES(item.workspace_id,item.reader_id,item.event_id,1,'confirm',ev.direction,ev.person_id,active.id,
    active.version,ev.assignment,ev.policy,'Verified reader and effective assignment',true) RETURNING id INTO chosen;
 INSERT INTO ops.audit_log(workspace_id,action,outcome,target)
    VALUES(item.workspace_id,'attendance.automatic','committed',chosen);
 WITH next AS (UPDATE org.workspaces SET event_no=event_no+1 WHERE id=item.workspace_id RETURNING event_no)
 INSERT INTO ops.outbox(workspace_id,sequence,kind,subject)
    SELECT item.workspace_id,event_no,'attendance.changed',chosen FROM next;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION attendance.post_punch() FROM PUBLIC;
GRANT USAGE ON SCHEMA attendance TO khp_worker;
GRANT EXECUTE ON FUNCTION attendance.post_punch() TO khp_worker;
