ALTER TABLE studio.documents DROP CONSTRAINT documents_kind_check,
 ADD CHECK(kind='sheet' OR (kind='story' AND tab='flow/story' AND project_id IS NOT NULL)),
 ADD CHECK(slot IS NULL OR slot=CASE kind WHEN 'sheet' THEN 'sheets' WHEN 'story' THEN 'story' END);

CREATE TABLE studio.sources (
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('shot','panel')),
 PRIMARY KEY(workspace_id,document_id,id),UNIQUE(workspace_id,document_id,id,kind),
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents
);
CREATE TABLE studio.source_versions (
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,revision_id uuid NOT NULL,source_id uuid NOT NULL,
 kind text NOT NULL,parent_id uuid,position int NOT NULL CHECK(position>=0),label text NOT NULL,
 first_frame int NOT NULL CHECK(first_frame>=0),end_frame int NOT NULL CHECK(end_frame>first_frame),
 fps int NOT NULL CHECK(fps BETWEEN 1 AND 120),
 PRIMARY KEY(workspace_id,document_id,revision_id,source_id),
 UNIQUE NULLS NOT DISTINCT (workspace_id,document_id,revision_id,parent_id,position),
 FOREIGN KEY(workspace_id,document_id,source_id,kind) REFERENCES studio.sources(workspace_id,document_id,id,kind),
 FOREIGN KEY(workspace_id,document_id,revision_id) REFERENCES studio.document_revisions,
 FOREIGN KEY(workspace_id,document_id,revision_id,parent_id) REFERENCES studio.source_versions,
 CHECK((kind='shot')=(parent_id IS NULL))
);
CREATE INDEX source_pins ON studio.source_versions(workspace_id,document_id,source_id,revision_id);
CREATE TABLE studio.selections (
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),document_id uuid NOT NULL,
 revision_id uuid NOT NULL,source_id uuid NOT NULL,actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 kind text NOT NULL CHECK(kind IN ('whole','frame','range')),loop boolean NOT NULL,
 first_frame int NOT NULL CHECK(first_frame>=0),end_frame int NOT NULL CHECK(end_frame>first_frame),
 fps int NOT NULL CHECK(fps BETWEEN 1 AND 120),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,document_id,revision_id,source_id) REFERENCES studio.source_versions,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 CHECK(kind<>'frame' OR end_frame=first_frame+1)
);
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['studio.sources','studio.source_versions','studio.selections']::regclass[] LOOP
  EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
  EXECUTE 'CREATE POLICY visible ON '||rel||' FOR SELECT TO khp_api USING(
    workspace_id=org.scope() AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id))';
  EXECUTE 'GRANT SELECT,INSERT ON '||rel||' TO khp_api';
  IF rel<>'studio.selections'::regclass THEN
   EXECUTE 'CREATE POLICY editor ON '||rel||' FOR INSERT TO khp_api WITH CHECK(
      workspace_id=org.scope() AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id
        AND space.tab_level(d.project_id,d.tab)=2))';
  END IF;
 END LOOP;
END $$;
CREATE POLICY choose ON studio.selections FOR INSERT TO khp_api WITH CHECK(
 workspace_id=org.scope() AND actor=org.actor() AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id));
