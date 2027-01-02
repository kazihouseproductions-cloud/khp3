-- The stable marker is projected directly from the call so generic marker writes cannot change it.
CREATE TABLE work.shoot_calls(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),document_id uuid NOT NULL,source_id uuid NOT NULL,
 revision_id uuid NOT NULL,day date NOT NULL,wall_time time NOT NULL,zone varchar(80) NOT NULL,
 starts_at timestamptz NOT NULL,minutes int NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
 shoot_order int NOT NULL CHECK(shoot_order>0),cancelled boolean NOT NULL DEFAULT false,version bigint NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,document_id,source_id),
 FOREIGN KEY(workspace_id,document_id,revision_id,source_id) REFERENCES studio.source_versions
);
CREATE INDEX call_days ON work.shoot_calls(workspace_id,day,document_id) WHERE NOT cancelled;
ALTER TABLE work.shoot_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON work.shoot_calls TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id AND d.kind='story'));
GRANT SELECT,INSERT,UPDATE(revision_id,day,wall_time,zone,starts_at,minutes,shoot_order,cancelled,version)
 ON work.shoot_calls TO khp_api;
