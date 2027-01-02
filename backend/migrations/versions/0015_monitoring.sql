CREATE TABLE ops.worker_contact (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),last_seen timestamptz
);
INSERT INTO ops.worker_contact DEFAULT VALUES;
GRANT UPDATE(last_seen) ON ops.worker_contact TO khp_worker;
GRANT SELECT ON ops.worker_contact TO khp_api;

CREATE FUNCTION media.job_state(job uuid) RETURNS TABLE(attempts int,due timestamptz,claimed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT v.attempts,v.due,v.fence IS NOT NULL FROM media.verifications v
 WHERE v.workspace_id=org.scope() AND v.owner_id=org.actor() AND v.upload_id=job
$$;

CREATE FUNCTION media.queue_summary() RETURNS TABLE(
 pending bigint, running bigint, inspection_wait bigint, failed bigint, cleanup bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT count(*) FILTER(WHERE u.state='verifying' AND v.fence IS NULL),
        count(*) FILTER(WHERE u.state='verifying' AND v.fence IS NOT NULL),
        count(*) FILTER(WHERE u.state='verifying' AND u.failure='inspection_unavailable'),
        count(*) FILTER(WHERE u.state='failed'),
        (SELECT count(*) FROM media.discards)
 FROM media.verifications v JOIN media.upload_sessions u
 ON u.workspace_id=v.workspace_id AND u.id=v.upload_id WHERE v.workspace_id=org.scope()
 HAVING EXISTS(SELECT 1 FROM org.memberships m JOIN org.roles r ON r.id=m.role_id
               AND m.workspace_id=r.workspace_id WHERE m.person_id=org.actor()
               AND m.workspace_id=org.scope() AND m.active AND r.key='admin')
$$;
REVOKE ALL ON FUNCTION media.job_state(uuid),media.queue_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media.job_state(uuid),media.queue_summary() TO khp_api;
