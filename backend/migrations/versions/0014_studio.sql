CREATE SCHEMA studio;
GRANT USAGE ON SCHEMA studio TO khp_api;
CREATE TABLE studio.documents (
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),space_id uuid NOT NULL,
 owner_id uuid NOT NULL,title varchar(120) NOT NULL,kind text NOT NULL CHECK(kind='sheet'),
 version bigint NOT NULL DEFAULT 1,generation int NOT NULL DEFAULT 1,sequence bigint NOT NULL DEFAULT 0,
 head uuid NOT NULL,source_document uuid,source_revision uuid,content jsonb NOT NULL,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,id,owner_id),
 FOREIGN KEY(workspace_id,space_id,owner_id) REFERENCES space.spaces(workspace_id,id,person_id),
 CHECK ((source_document IS NULL)=(source_revision IS NULL))
);
CREATE TABLE studio.document_grants (
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,owner_id uuid NOT NULL,person_id uuid NOT NULL,
 permission text NOT NULL CHECK(permission IN ('view','edit','remove')),
 version bigint NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,document_id,person_id),
 FOREIGN KEY(workspace_id,document_id,owner_id) REFERENCES studio.documents(workspace_id,id,owner_id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships, CHECK(person_id<>owner_id)
);
CREATE TABLE studio.document_revisions (
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),previous uuid,
 number bigint NOT NULL,generation int NOT NULL,sequence bigint NOT NULL,
 author uuid NOT NULL,label varchar(120),content jsonb NOT NULL,digest bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,document_id,id), UNIQUE(workspace_id,document_id,number),
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents,
 FOREIGN KEY(workspace_id,document_id,previous) REFERENCES studio.document_revisions,
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships
);
ALTER TABLE studio.documents ADD FOREIGN KEY(workspace_id,id,head) REFERENCES studio.document_revisions DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE studio.documents ADD FOREIGN KEY(workspace_id,source_document,source_revision) REFERENCES studio.document_revisions;
CREATE TABLE studio.changes (
 workspace_id uuid NOT NULL,document_id uuid NOT NULL,generation int NOT NULL,sequence bigint NOT NULL,
 change_id uuid NOT NULL,actor uuid NOT NULL,base_sequence bigint NOT NULL,operation text NOT NULL,
 target text NOT NULL,prior jsonb NOT NULL,accepted jsonb NOT NULL,fingerprint bytea NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,document_id,generation,sequence),
 UNIQUE(workspace_id,document_id,generation,change_id),
 FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 CHECK(base_sequence>=0 AND base_sequence<sequence)
);
CREATE INDEX studio_values ON studio.changes(workspace_id,document_id,generation,target,sequence);
ALTER TABLE studio.document_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY participant ON studio.document_grants FOR SELECT USING(
 workspace_id=org.scope() AND org.actor() IN (person_id,owner_id));
CREATE POLICY owner ON studio.document_grants FOR ALL USING(workspace_id=org.scope() AND owner_id=org.actor());
ALTER TABLE studio.documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner ON studio.documents FOR ALL USING(workspace_id=org.scope() AND owner_id=org.actor());
CREATE POLICY shared_read ON studio.documents FOR SELECT USING(
 workspace_id=org.scope() AND EXISTS(SELECT 1 FROM studio.document_grants g
 WHERE g.document_id=documents.id AND g.person_id=org.actor() AND g.permission IN ('view','edit')));
CREATE POLICY shared_edit ON studio.documents FOR UPDATE USING(
 workspace_id=org.scope() AND EXISTS(SELECT 1 FROM studio.document_grants g
 WHERE g.document_id=documents.id AND g.person_id=org.actor() AND g.permission='edit'));
ALTER TABLE studio.document_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio.changes ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['studio.document_revisions','studio.changes']::regclass[] LOOP
  EXECUTE 'CREATE POLICY reader ON '||rel||' FOR SELECT USING(workspace_id=org.scope() AND EXISTS
    (SELECT 1 FROM studio.documents d WHERE d.id=document_id))';
  EXECUTE 'CREATE POLICY writer ON '||rel||' FOR INSERT WITH CHECK(workspace_id=org.scope() AND EXISTS
    (SELECT 1 FROM studio.documents d WHERE d.id=document_id AND (d.owner_id=org.actor()
    OR EXISTS (SELECT 1 FROM studio.document_grants g WHERE g.document_id=d.id AND g.person_id=org.actor() AND g.permission=''edit''))))';
 END LOOP;
END $$;
GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA studio TO khp_api;
GRANT UPDATE(permission,version,updated_at) ON studio.document_grants TO khp_api;
GRANT UPDATE(content,sequence,title,head,version) ON studio.documents TO khp_api;
