-- Resolve membership, switch and the exact tab in that order, including on live room reads.
CREATE FUNCTION space.tab_level(project uuid,selected text) RETURNS int
 LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN NOT coalesce(project=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[]),false)
    OR NOT selected=ANY(ARRAY['writer/write','writer/outline','writer/documents','writer/mood','writer/review',
       'writer/production','writer/departments','writer/languages','writer/reports','writer/coverage',
       'writer/sheets','writer/word','writer/slides','writer/inventory','writer/pictures','writer/organizer',
       'flow/story','flow/edit','flow/upload','flow/review','flow/view'])
    OR EXISTS(SELECT FROM space.tool_switches WHERE project_id=project AND tool=split_part(selected,'/',1) AND NOT enabled)
    THEN 0 ELSE (SELECT coalesce(max(CASE WHEN g.tab<>selected THEN 0 WHEN g.level='edit' THEN 2
                 WHEN g.level='view' THEN 1 ELSE 0 END),1)
      FROM space.module_grants g WHERE g.project_id=project AND (g.person_id=org.actor() OR
        EXISTS(SELECT FROM space.tool_members m WHERE m.project_id=project AND m.person_id=org.actor()
        AND m.position_id=g.position_id))) END
$$;
REVOKE ALL ON FUNCTION space.tab_level(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION space.tab_level(uuid,text) TO khp_api;

CREATE TABLE studio.document_groups(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,project_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL,title varchar(120) NOT NULL,kind text NOT NULL CHECK(kind IN ('writer','flow')),
 version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships
);
ALTER TABLE studio.document_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY permitted ON studio.document_groups TO khp_api USING(workspace_id=org.scope() AND
  EXISTS(SELECT FROM unnest(CASE WHEN kind='writer' THEN ARRAY['writer/write','writer/outline','writer/documents',
   'writer/mood','writer/review','writer/production','writer/departments','writer/languages','writer/reports',
   'writer/coverage','writer/sheets','writer/word','writer/slides','writer/inventory','writer/pictures','writer/organizer']
   ELSE ARRAY['flow/story','flow/edit','flow/upload','flow/review','flow/view'] END) tab WHERE space.tab_level(project_id,tab)>0));
GRANT SELECT,INSERT,UPDATE(title,version) ON studio.document_groups TO khp_api;

DO $$
DECLARE fk name;
BEGIN
 SELECT conname INTO STRICT fk FROM pg_constraint WHERE conrelid='studio.documents'::regclass
   AND confrelid='space.spaces'::regclass AND contype='f';
 EXECUTE 'ALTER TABLE studio.documents DROP CONSTRAINT '||quote_ident(fk);
END $$;
ALTER TABLE studio.documents ADD COLUMN project_id uuid,ADD COLUMN group_id uuid, ADD COLUMN slot text,
 ADD COLUMN tab text NOT NULL DEFAULT 'writer/sheets',
 ADD COLUMN personal_id uuid GENERATED ALWAYS AS (CASE WHEN project_id IS NULL THEN owner_id END) STORED,
 ADD FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
 ADD FOREIGN KEY(workspace_id,space_id,personal_id) REFERENCES space.spaces(workspace_id,id,person_id),
 ADD FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 ADD FOREIGN KEY(workspace_id,space_id,group_id) REFERENCES studio.document_groups(workspace_id,space_id,id),
 ADD CHECK((group_id IS NULL)=(slot IS NULL)), ADD CHECK(group_id IS NULL OR project_id IS NOT NULL),
 ADD UNIQUE(workspace_id,group_id,slot),ADD CHECK(kind<>'sheet' OR tab='writer/sheets');
ALTER POLICY owner ON studio.documents USING(workspace_id=org.scope() AND owner_id=org.actor() AND project_id IS NULL);
ALTER POLICY shared_read ON studio.documents USING(workspace_id=org.scope() AND project_id IS NULL
 AND EXISTS(SELECT FROM studio.document_grants g WHERE g.document_id=documents.id AND g.person_id=org.actor() AND g.permission IN ('edit','view')));
ALTER POLICY shared_edit ON studio.documents USING(workspace_id=org.scope() AND project_id IS NULL
 AND EXISTS(SELECT FROM studio.document_grants g WHERE g.document_id=documents.id AND g.person_id=org.actor() AND g.permission='edit'));
CREATE POLICY project_read ON studio.documents FOR SELECT TO khp_api USING(workspace_id=org.scope()
 AND project_id IS NOT NULL AND space.tab_level(project_id,tab)>0);
CREATE POLICY project_create ON studio.documents FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope()
 AND project_id IS NOT NULL AND owner_id=org.actor() AND space.tab_level(project_id,tab)=2);
CREATE POLICY project_edit ON studio.documents FOR UPDATE TO khp_api USING(workspace_id=org.scope()
 AND project_id IS NOT NULL AND space.tab_level(project_id,tab)=2);
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['studio.document_revisions','studio.changes']::regclass[] LOOP
  EXECUTE 'ALTER POLICY writer ON '||rel||' WITH CHECK(workspace_id=org.scope() AND EXISTS(
     SELECT FROM studio.documents d WHERE d.id=document_id AND (
      (d.project_id IS NOT NULL AND space.tab_level(d.project_id,d.tab)=2)
      OR (d.project_id IS NULL AND (d.owner_id=org.actor() OR EXISTS(SELECT FROM studio.document_grants g
         WHERE g.document_id=d.id AND g.person_id=org.actor() AND g.permission=''edit''))))))';
 END LOOP;
END $$;
ALTER TABLE space.entries DROP CONSTRAINT entries_kind_check, ADD COLUMN group_id uuid, ADD COLUMN canonical boolean NOT NULL DEFAULT false,
 ADD CHECK(kind IN ('folder','note','url','task','file','document','group')), ADD CHECK((kind='group')=(group_id IS NOT NULL)),
 ADD FOREIGN KEY(workspace_id,space_id,group_id) REFERENCES studio.document_groups(workspace_id,space_id,id);
CREATE UNIQUE INDEX document_home ON space.entries(workspace_id,document_id) WHERE canonical;
CREATE UNIQUE INDEX group_home ON space.entries(workspace_id,group_id) WHERE canonical;
CREATE POLICY creative ON space.entries AS RESTRICTIVE TO khp_api USING(
   (document_id IS NULL OR EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id))
   AND (group_id IS NULL OR EXISTS(SELECT FROM studio.document_groups g WHERE g.id=group_id)));
