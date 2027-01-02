-- Only the operator records logical archives after synchronizing their private inventory.
CREATE TABLE ops.backup_runs (
 workspace_id uuid NOT NULL REFERENCES org.workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 snapshot_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 schema_version text NOT NULL CHECK(length(schema_version) BETWEEN 1 AND 100),
 manifest_sha256 bytea NOT NULL CHECK(octet_length(manifest_sha256)=32),
 retired_at timestamptz,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,manifest_sha256),
 CHECK(snapshot_at<=recorded_at)
);
CREATE INDEX current_backup ON ops.backup_runs(workspace_id,snapshot_at DESC)
 WHERE retired_at IS NULL;
ALTER TABLE ops.backup_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY status_read ON ops.backup_runs FOR SELECT TO khp_api
 USING (workspace_id=org.scope() AND retired_at IS NULL AND EXISTS(
   SELECT 1 FROM org.memberships m JOIN org.roles r
   ON r.workspace_id=m.workspace_id AND r.id=m.role_id
   WHERE m.person_id=org.actor() AND m.workspace_id=org.scope() AND m.active AND r.key='admin'
 ));
GRANT SELECT(snapshot_at) ON ops.backup_runs TO khp_api;
