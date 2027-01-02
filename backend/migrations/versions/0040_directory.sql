-- An entry organizes the workspace. Removing one never deletes a source.
CREATE FUNCTION space.visible_space(selected uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM space.spaces s WHERE s.workspace_id=org.scope() AND s.id=selected AND (
    s.person_id=org.actor() OR s.project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])
    OR (s.team_id IS NOT NULL AND (
       EXISTS(SELECT FROM org.team_members t WHERE t.workspace_id=s.workspace_id AND t.team_id=s.team_id AND t.person_id=org.actor())
       OR EXISTS(SELECT FROM org.memberships m JOIN org.roles r ON r.id=m.role_id AND r.workspace_id=m.workspace_id
          WHERE m.workspace_id=s.workspace_id AND m.person_id=org.actor() AND m.active AND r.key='admin')))))
$$;
REVOKE ALL ON FUNCTION space.visible_space(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION space.visible_space(uuid) TO khp_api;
ALTER TABLE studio.documents ADD UNIQUE(workspace_id,space_id,id);
CREATE TABLE space.entries(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 parent_id uuid,kind text NOT NULL CHECK(kind IN ('folder','note','url','task','file','document')),
 name varchar(120) NOT NULL,name_key text NOT NULL,position bigint NOT NULL CHECK(position>0),
 body varchar(8000),url varchar(2048),task_id uuid,file_id uuid,document_id uuid,
 recycled_at timestamptz,version bigint NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,space_id,parent_id) REFERENCES space.entries(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,file_id) REFERENCES media.files,
 FOREIGN KEY(workspace_id,space_id,document_id) REFERENCES studio.documents(workspace_id,space_id,id),
 CHECK(parent_id<>id AND version>0),CHECK((kind='note')=(body IS NOT NULL)),
 CHECK((kind='url')=(url IS NOT NULL)),CHECK((kind='task')=(task_id IS NOT NULL)),
 CHECK((kind='file')=(file_id IS NOT NULL)),CHECK((kind='document')=(document_id IS NOT NULL))
);
CREATE UNIQUE INDEX directory_names ON space.entries(workspace_id,space_id,parent_id,name_key)
 NULLS NOT DISTINCT WHERE recycled_at IS NULL;
CREATE INDEX directory_order ON space.entries(workspace_id,space_id,parent_id,position);
CREATE TABLE space.entry_history(
 workspace_id uuid NOT NULL,entry_id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,
 request_id uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),snapshot jsonb NOT NULL,
 PRIMARY KEY(workspace_id,entry_id,version), FOREIGN KEY(workspace_id,entry_id) REFERENCES space.entries,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE FUNCTION space.record_entry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO space.entry_history(workspace_id,entry_id,version,actor,request_id,snapshot)
 VALUES(NEW.workspace_id,NEW.id,NEW.version,org.actor(),current_setting('khp.directory_command')::uuid,to_jsonb(NEW));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION space.record_entry() FROM PUBLIC;
CREATE TRIGGER remember_entry AFTER INSERT OR UPDATE ON space.entries FOR EACH ROW EXECUTE FUNCTION space.record_entry();
ALTER TABLE space.entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE space.entry_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON space.entries TO khp_api USING(workspace_id=org.scope() AND space.visible_space(space_id));
GRANT SELECT,INSERT,UPDATE(parent_id,name,name_key,position,body,url,recycled_at,version,updated_at) ON space.entries TO khp_api;
