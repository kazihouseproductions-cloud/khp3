-- Project publication is independent from working saves and autosave revisions.
CREATE TABLE studio.publications(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),document_id uuid NOT NULL,
 revision_id uuid NOT NULL,kind text NOT NULL CHECK(kind='project'),actor uuid NOT NULL,
 audience uuid[] NOT NULL CHECK(cardinality(audience)>0),policy bigint NOT NULL,request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),withdrawn_at timestamptz,withdrawn_by uuid,
 reason varchar(500),PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,actor,request_id),
 FOREIGN KEY(workspace_id,document_id,revision_id) REFERENCES studio.document_revisions,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,FOREIGN KEY(workspace_id,withdrawn_by) REFERENCES org.memberships,
 CHECK(num_nonnulls(withdrawn_at,withdrawn_by,reason) IN (0,3))
);
CREATE UNIQUE INDEX active_publication ON studio.publications(workspace_id,document_id,kind) WHERE withdrawn_at IS NULL;
ALTER TABLE studio.publications ENABLE ROW LEVEL SECURITY;
CREATE POLICY eligible ON studio.publications TO khp_api USING(workspace_id=org.scope() AND EXISTS(
    SELECT FROM studio.documents d WHERE d.id=document_id AND d.project_id IS NOT NULL));
CREATE POLICY actor ON studio.publications AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(actor=org.actor());
CREATE POLICY withdraw ON studio.publications AS RESTRICTIVE FOR UPDATE TO khp_api USING(withdrawn_at IS NULL)
 WITH CHECK(withdrawn_by=org.actor() AND withdrawn_at IS NOT NULL);
GRANT SELECT,INSERT,UPDATE(withdrawn_at,withdrawn_by,reason) ON studio.publications TO khp_api;
