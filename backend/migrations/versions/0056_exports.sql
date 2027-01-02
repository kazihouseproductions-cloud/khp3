CREATE TABLE media.document_exports(
 workspace_id uuid NOT NULL,actor uuid NOT NULL,session_id uuid NOT NULL REFERENCES auth.sessions,
 document_id uuid NOT NULL,revision_id uuid NOT NULL,policy bigint NOT NULL,format text NOT NULL CHECK(format IN ('csv','json')),
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 storage_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','ready','failed','expired')),
 byte_count bigint CHECK(byte_count>0),CHECK(state<>'ready' OR byte_count IS NOT NULL),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,document_id,revision_id) REFERENCES studio.document_revisions
);
CREATE INDEX export_pending ON media.document_exports(state,created_at);
ALTER TABLE media.document_exports ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON media.document_exports TO khp_api USING(workspace_id=org.scope() AND actor=org.actor()
 AND policy=(SELECT policy FROM org.workspaces WHERE id=org.scope())
 AND EXISTS(SELECT 1 FROM studio.documents d WHERE d.id=document_id AND
    ((d.project_id IS NULL AND d.owner_id=org.actor()) OR EXISTS(SELECT 1 FROM space.module_grants g
      WHERE g.project_id=d.project_id AND g.tab=d.tab AND g.export AND
       (g.person_id=org.actor() OR EXISTS(SELECT 1 FROM space.tool_members m WHERE m.position_id=g.position_id
          AND m.project_id=d.project_id AND m.person_id=org.actor()))))));
GRANT SELECT,INSERT ON media.document_exports TO khp_api;
CREATE POLICY export_runner ON media.document_exports TO khp_worker USING(true);
GRANT SELECT,UPDATE(state,byte_count) ON media.document_exports TO khp_worker;

CREATE FUNCTION media.live_document_export(job uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM media.document_exports x JOIN org.workspaces w ON w.id=x.workspace_id AND w.policy=x.policy
  JOIN auth.accounts a ON a.person_id=x.actor JOIN auth.sessions s ON s.id=x.session_id AND s.account_id=a.id
  JOIN org.memberships m ON m.workspace_id=x.workspace_id AND m.person_id=a.person_id
  JOIN studio.documents d ON d.workspace_id=w.id AND d.id=x.document_id
  WHERE x.id=job AND x.expires_at>statement_timestamp() AND NOT a.suspended AND m.active AND s.revoked_at IS NULL
  AND NOT s.restricted AND s.expires_at>statement_timestamp() AND s.credential_version=a.credential_version AND s.generation=a.generation
  AND ((d.project_id IS NULL AND d.owner_id=x.actor) OR (
    NOT EXISTS(SELECT 1 FROM space.tool_switches z WHERE z.workspace_id=w.id AND z.project_id=d.project_id
      AND z.tool=split_part(d.tab,'/',1) AND NOT z.enabled)
    AND EXISTS(SELECT 1 FROM space.module_grants g WHERE g.workspace_id=w.id AND g.project_id=d.project_id AND g.tab=d.tab
       AND g.export AND (g.person_id=x.actor OR EXISTS(SELECT 1 FROM space.tool_members tm
         WHERE tm.workspace_id=w.id AND tm.position_id=g.position_id AND tm.project_id=g.project_id AND tm.person_id=x.actor))))))
$$;
CREATE FUNCTION media.document_payload(job uuid) RETURNS TABLE(content jsonb,digest bytea)
 LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT r.content,r.digest FROM media.document_exports x JOIN studio.document_revisions r
  ON r.workspace_id=x.workspace_id AND r.document_id=x.document_id AND r.id=x.revision_id
  JOIN studio.documents d ON d.workspace_id=r.workspace_id AND d.id=r.document_id
 WHERE x.id=job AND x.state='queued' AND media.live_document_export(job)
   AND x.actor=org.actor() AND x.workspace_id=org.scope() AND
   (d.project_id IS NULL OR d.project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[]))
$$;
REVOKE EXECUTE ON FUNCTION media.live_document_export(uuid),media.document_payload(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media.live_document_export(uuid),media.document_payload(uuid) TO khp_worker;
CREATE TRIGGER expire_export AFTER UPDATE OF state ON media.document_exports
 FOR EACH ROW EXECUTE FUNCTION finance.discard_export();
