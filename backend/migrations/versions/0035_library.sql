CREATE TABLE media.library_items(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),author uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('note','url','file')),label varchar(120) NOT NULL,detail varchar(4000) NOT NULL,
 url varchar(2048),file_id uuid,version_id uuid,cover_file uuid,cover_version uuid,
 version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
 FOREIGN KEY(workspace_id,space_id,cover_file,cover_version) REFERENCES media.file_versions,
 CHECK((kind='url')=(url IS NOT NULL)),CHECK((kind='file')=(file_id IS NOT NULL)),
 CHECK((file_id IS NULL)=(version_id IS NULL)),CHECK((cover_version IS NULL)=(cover_file IS NULL)),
 CHECK(kind<>'note' OR length(trim(detail))>0)
);
CREATE INDEX library_order ON media.library_items(workspace_id,space_id,created_at,id);
CREATE TABLE media.resource_links(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,item_id uuid NOT NULL,item_version bigint NOT NULL,
 usage text NOT NULL CHECK(usage IN ('reference','use')),author uuid NOT NULL,
 PRIMARY KEY(workspace_id,space_id,item_id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces, FOREIGN KEY(workspace_id,item_id) REFERENCES media.library_items
);
CREATE TABLE media.collections(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),kind text NOT NULL,
 title varchar(120) NOT NULL,caption varchar(1000) NOT NULL,version bigint NOT NULL DEFAULT 1,
 author uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),CHECK(kind IN ('folder','comparison','pictures')),
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships, FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces
);
CREATE TABLE media.collection_items(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,collection_id uuid NOT NULL,
 position int NOT NULL,item_id uuid,file_id uuid,version_id uuid,
 PRIMARY KEY(workspace_id,collection_id,position),
 UNIQUE NULLS NOT DISTINCT(workspace_id,collection_id,item_id,file_id,version_id),
 FOREIGN KEY(workspace_id,space_id,collection_id) REFERENCES media.collections(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,item_id) REFERENCES media.library_items(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
 CHECK((file_id IS NULL)=(version_id IS NULL) AND num_nonnulls(item_id,file_id)=1)
);
CREATE TABLE chat.file_votes(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL,person_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,file_id,version_id,person_id),
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE media.library_history(
 workspace_id uuid NOT NULL,actor uuid NOT NULL,request_id uuid NOT NULL,subject uuid NOT NULL,
 action text NOT NULL,changes jsonb NOT NULL,at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,actor,request_id),FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE media.library_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY author ON media.library_history FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope() AND actor=org.actor());
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['media.library_items','media.resource_links','media.collections','media.collection_items']::regclass[] LOOP
    EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
    EXECUTE 'CREATE POLICY visible ON '||rel||' TO khp_api USING(workspace_id=org.scope() AND space_id IN
    (SELECT id FROM space.spaces WHERE workspace_id=org.scope() AND (person_id=org.actor() OR
    project_id=ANY(string_to_array(current_setting(''khp.projects'',true),'','')::uuid[]))))';
 END LOOP;
END $$;
CREATE POLICY source ON media.resource_links AS RESTRICTIVE TO khp_api USING(
 EXISTS(SELECT FROM media.library_items i WHERE i.id=item_id AND i.workspace_id=org.scope()));
ALTER TABLE chat.file_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON chat.file_votes TO khp_api USING(workspace_id=org.scope() AND EXISTS(
 SELECT FROM media.file_versions v WHERE v.workspace_id=org.scope() AND v.file_id=file_votes.file_id AND v.id=version_id));
CREATE POLICY own_insert ON chat.file_votes AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(person_id=org.actor());
CREATE POLICY own_delete ON chat.file_votes AS RESTRICTIVE FOR DELETE TO khp_api USING(person_id=org.actor());
GRANT SELECT,INSERT,UPDATE(label,detail,version,cover_file,cover_version) ON media.library_items TO khp_api;
GRANT SELECT,INSERT ON media.resource_links TO khp_api;
GRANT SELECT,INSERT,UPDATE(title,caption,version) ON media.collections TO khp_api;
GRANT SELECT,INSERT,DELETE ON media.collection_items,chat.file_votes TO khp_api;
GRANT INSERT ON media.library_history TO khp_api;
