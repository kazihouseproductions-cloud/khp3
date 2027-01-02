-- One session-bound export queue. A comparison contains only reviewed summaries.
ALTER TABLE media.document_exports
 ALTER COLUMN document_id DROP NOT NULL, ALTER COLUMN revision_id DROP NOT NULL,
 DROP CONSTRAINT document_exports_format_check,
 ADD COLUMN subjects uuid[], ADD COLUMN comparison jsonb;
CREATE POLICY own_comparison ON media.document_exports TO khp_api USING(
 format='xlsx' AND workspace_id=org.scope() AND actor=org.actor()
 AND policy=(SELECT policy FROM org.workspaces WHERE id=org.scope())
 AND NOT EXISTS(SELECT FROM unnest(subjects) subject WHERE NOT EXISTS(
   SELECT FROM attendance.summary_scope s WHERE s.person_id=subject)));
-- A day boundary can end a reporting line even without an administrative edit.
ALTER FUNCTION media.live_document_export(uuid) RENAME TO live_revision_export;
CREATE FUNCTION media.live_document_export(job uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT media.live_revision_export(job) OR EXISTS(
 SELECT 1 FROM media.document_exports x JOIN org.workspaces w ON w.id=x.workspace_id AND w.policy=x.policy
 JOIN auth.accounts a ON a.person_id=x.actor JOIN auth.sessions s ON s.id=x.session_id AND s.account_id=a.id
 JOIN org.memberships m ON m.workspace_id=x.workspace_id AND m.person_id=a.person_id
 WHERE x.id=job AND x.format='xlsx' AND x.expires_at>statement_timestamp()
 AND (x.created_at AT TIME ZONE 'Asia/Dhaka')::date=(statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date
 AND NOT a.suspended AND m.active AND s.revoked_at IS NULL AND NOT s.restricted AND s.expires_at>statement_timestamp()
 AND s.credential_version=a.credential_version AND s.generation=a.generation)
$$;
REVOKE ALL ON FUNCTION media.live_document_export(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media.live_document_export(uuid) TO khp_worker;
CREATE FUNCTION media.clear_report() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.format='xlsx' AND NEW.state IN ('expired','failed','ready') THEN NEW.comparison=NULL; END IF;
 RETURN NEW;
END $$;
ALTER TABLE media.document_exports ADD CONSTRAINT report_shape CHECK(
 (format IN ('json','csv') AND document_id IS NOT NULL AND revision_id IS NOT NULL AND subjects IS NULL AND comparison IS NULL)
 OR (format='xlsx' AND document_id IS NULL AND revision_id IS NULL AND subjects IS NOT NULL
  AND cardinality(subjects) BETWEEN 2 AND 20 AND ((comparison IS NOT NULL AND jsonb_typeof(comparison)='object' AND state='queued')
   OR (comparison IS NULL AND state IN ('failed','expired','ready')))));
CREATE TRIGGER clear_report BEFORE UPDATE OF state ON media.document_exports
 FOR EACH ROW EXECUTE FUNCTION media.clear_report();
