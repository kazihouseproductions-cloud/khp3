-- Cursor IDs are opaque references. The database position never leaves this service.
CREATE TABLE ops.live_cursors (
 workspace_id uuid NOT NULL, person_id uuid NOT NULL, session_id uuid NOT NULL REFERENCES auth.sessions ON DELETE CASCADE,
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), policy bigint NOT NULL CHECK(policy>0),
 position bigint NOT NULL CHECK(position>=0), issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE INDEX cursors_by_member ON ops.live_cursors(workspace_id,person_id,issued_at DESC,id);
ALTER TABLE ops.live_cursors ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal ON ops.live_cursors TO khp_api USING(workspace_id=org.scope() AND person_id=org.actor());
GRANT SELECT,INSERT,DELETE ON ops.live_cursors TO khp_api;
