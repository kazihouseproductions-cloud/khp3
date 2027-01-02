-- Operator IDs cannot be exchanged for upload or download access.
ALTER TABLE media.verifications ADD COLUMN operator_id uuid NOT NULL DEFAULT gen_random_uuid(),
 ADD UNIQUE(workspace_id,operator_id);
CREATE FUNCTION media.operator_jobs() RETURNS TABLE(id uuid,created_at timestamptz,attempts int,reason text,state text,
 version text,retryable boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT j.operator_id,u.created_at,j.attempts,
 CASE WHEN u.failure IN ('inspection_unavailable','quarantined','head_changed','checksum','part_corrupt','access_changed')
      THEN u.failure::text ELSE 'verification_failed' END,
 CASE WHEN u.state='failed' THEN 'failed' ELSE 'waiting' END,
 j.attempts::text, u.state='verifying' AND u.failure='inspection_unavailable' AND j.fence IS NULL
   AND j.finished_at IS NULL AND j.due>now()
 FROM media.verifications j JOIN media.upload_sessions u ON u.workspace_id=j.workspace_id AND u.id=j.upload_id
 WHERE j.workspace_id=org.scope() AND (u.state='failed' OR (u.state='verifying' AND u.failure='inspection_unavailable'))
 AND EXISTS(SELECT FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
   WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.key='admin')
$$;
CREATE FUNCTION media.retry_source(job uuid) RETURNS TABLE(owner_id uuid,project_id uuid,attempts int,eligible boolean)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT j.owner_id,s.project_id,j.attempts, u.failure='inspection_unavailable' AND u.state='verifying'
 AND j.finished_at IS NULL AND j.fence IS NULL AND j.due>clock_timestamp() AND u.owner_id=j.owner_id
 AND u.received=u.byte_count AND (s.person_id=u.owner_id OR (s.project_id IS NOT NULL AND
   (u.purpose='receipt' OR EXISTS(SELECT FROM space.upload_grants g WHERE g.workspace_id=s.workspace_id
     AND g.project_id=s.project_id AND g.person_id=u.owner_id AND g.allowed))))
 AND (u.purpose='receipt' OR (f.id IS NOT DISTINCT FROM u.target_file AND f.head IS NOT DISTINCT FROM u.expected_head))
 AND (SELECT sum(p.length)=u.byte_count AND min(p.start_byte)=0 AND max(p.start_byte+p.length)=u.byte_count
   FROM media.upload_parts p WHERE p.workspace_id=u.workspace_id AND p.upload_id=u.id)
 FROM media.verifications j JOIN media.upload_sessions u ON u.workspace_id=j.workspace_id AND u.id=j.upload_id
 JOIN space.spaces s ON s.workspace_id=u.workspace_id AND s.id=u.space_id
 LEFT JOIN media.files f ON f.workspace_id=s.workspace_id AND f.space_id=s.id AND f.name_key=u.name_key
 WHERE j.workspace_id=org.scope() AND j.operator_id=job
 AND EXISTS(SELECT FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
   WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.key='admin')
 FOR UPDATE OF j,u
$$;
CREATE FUNCTION media.request_retry(job uuid,expected int) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH valid AS (SELECT attempts FROM media.retry_source(job) WHERE eligible AND attempts=expected),
 changed AS (UPDATE media.verifications SET due=clock_timestamp()
  WHERE workspace_id=org.scope() AND operator_id=job AND fence IS NULL AND finished_at IS NULL
   AND attempts=(SELECT attempts FROM valid) AND due>clock_timestamp() RETURNING 1)
 SELECT EXISTS(SELECT FROM changed)
$$;
REVOKE ALL ON FUNCTION media.operator_jobs(),media.retry_source(uuid),media.request_retry(uuid,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media.operator_jobs(),media.retry_source(uuid),media.request_retry(uuid,int) TO khp_api;
