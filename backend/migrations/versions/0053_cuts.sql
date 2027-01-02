-- Match the two multi-column checks by definition. 0046 did not name them explicitly.
DO $$
DECLARE existing record;
BEGIN
 FOR existing IN SELECT conname FROM pg_constraint WHERE conrelid='studio.documents'::regclass
   AND contype='c' AND (strpos(pg_get_constraintdef(oid),'flow/story')>0
   OR (strpos(pg_get_constraintdef(oid),'slot')>0 AND strpos(pg_get_constraintdef(oid),'story')>0))
 LOOP EXECUTE 'ALTER TABLE studio.documents DROP CONSTRAINT '||quote_ident(existing.conname); END LOOP;
END $$;
ALTER TABLE studio.documents ADD CONSTRAINT editor_kind CHECK(
 kind='sheet' OR (project_id IS NOT NULL AND ((kind='story' AND tab='flow/story') OR (kind='cut' AND tab='flow/edit')))),
 ADD CONSTRAINT editor_slot CHECK(slot IS NULL OR slot=CASE kind WHEN 'sheet' THEN 'sheets' WHEN 'story' THEN 'story' WHEN 'cut' THEN 'edit' END);
CREATE TABLE studio.takes(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,document_id uuid NOT NULL,clip_id uuid NOT NULL,id uuid NOT NULL,
 file_id uuid NOT NULL,version_id uuid NOT NULL,actor uuid NOT NULL,first_frame integer NOT NULL,end_frame integer NOT NULL,
 alpha text NOT NULL CHECK(alpha IN ('opaque','straight','premultiplied')),
 created_at timestamptz NOT NULL DEFAULT now(),CHECK(0<=first_frame AND first_frame<end_frame AND end_frame<=1440),
 PRIMARY KEY(workspace_id,document_id,clip_id,id),UNIQUE(workspace_id,id),
 FOREIGN KEY(workspace_id,space_id,document_id) REFERENCES studio.documents(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE studio.takes ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON studio.takes TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT 1 FROM studio.documents d WHERE d.id=document_id AND d.kind='cut')
 AND EXISTS(SELECT 1 FROM media.file_versions v WHERE v.id=version_id AND v.file_id=takes.file_id AND v.movie IS NOT NULL))
 WITH CHECK(workspace_id=org.scope() AND actor=org.actor()
 AND EXISTS(SELECT 1 FROM studio.documents d WHERE d.id=document_id AND d.kind='cut'
   AND space.tab_level(d.project_id,'flow/edit')=2 AND space.tab_level(d.project_id,'flow/upload')=2)
 AND EXISTS(SELECT 1 FROM media.file_versions v WHERE v.id=version_id AND v.file_id=takes.file_id
  AND (v.movie->>'frames')::int>=end_frame));
GRANT SELECT,INSERT ON studio.takes TO khp_api;
