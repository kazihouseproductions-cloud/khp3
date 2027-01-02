-- The clock may report risk of missing data, never the reader ID, raw event or PIN.
CREATE FUNCTION attendance.collection_summary() RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN count(*)=0 THEN 'not_connected'
  WHEN bool_or(last.state IS DISTINCT FROM 'complete' OR last.read_at IS NULL
      OR last.read_at <= statement_timestamp()-interval '15 minutes') THEN 'delayed'
  WHEN bool_or(NOT EXISTS (SELECT FROM attendance.reader_policies p WHERE p.reader_id=r.id
      AND p.effective @> (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date)) THEN 'unverified'
  ELSE 'current' END
 FROM attendance.readers r LEFT JOIN LATERAL (
    SELECT state,read_at FROM attendance.sync_runs WHERE reader_id=r.id
      ORDER BY read_at DESC NULLS LAST,started_at DESC LIMIT 1) last ON true
 WHERE r.workspace_id=org.scope() AND r.enabled
$$;
REVOKE ALL ON FUNCTION attendance.collection_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION attendance.collection_summary() TO khp_api;

CREATE INDEX shift_origin ON attendance.punch_decisions(workspace_id,shift_id) WHERE action='confirm' AND direction='IN';
-- An event may have been reversed or reassigned. The latest decision wins.
CREATE VIEW attendance.shift_offices WITH (security_barrier=true) AS
 SELECT d.shift_id,r.office FROM attendance.punch_decisions d
 JOIN attendance.readers r ON r.id=d.reader_id AND r.workspace_id=d.workspace_id
 WHERE d.workspace_id=org.scope() AND attendance.monitor_allowed(false)
 AND d.action='confirm' AND d.direction='IN'
 AND NOT EXISTS(SELECT FROM attendance.punch_decisions later
  WHERE later.reader_id=d.reader_id AND later.event_id=d.event_id AND later.revision>d.revision);
GRANT SELECT ON attendance.shift_offices TO khp_api;
