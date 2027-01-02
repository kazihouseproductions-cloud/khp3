-- Append-only workspace views with private overrides. A null owner denotes the shared default.
CREATE TABLE space.layouts(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,owner_id uuid,version bigint NOT NULL CHECK(version>1),
 panels jsonb,hidden text[] NOT NULL DEFAULT '{}',actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE NULLS NOT DISTINCT(workspace_id,space_id,owner_id,version),
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 CHECK(owner_id IS NULL OR (owner_id=actor AND cardinality(hidden)=0)),
 CHECK(panels IS NULL OR jsonb_typeof(panels)='array')
);
CREATE TABLE space.org_charts(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,version bigint NOT NULL CHECK(version>1),
 cards jsonb NOT NULL CHECK(jsonb_typeof(cards)='array'),actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,space_id,version),FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE space.layouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE space.org_charts ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON space.layouts TO khp_api USING(workspace_id=org.scope()
 AND space.visible_space(space_id) AND (owner_id IS NULL OR owner_id=org.actor()));
CREATE POLICY visible ON space.org_charts TO khp_api USING(workspace_id=org.scope() AND space.visible_space(space_id));
CREATE POLICY authored ON space.layouts AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(actor=org.actor());
CREATE POLICY authored ON space.org_charts AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(actor=org.actor());
GRANT SELECT,INSERT ON space.layouts,space.org_charts TO khp_api;
