CREATE TABLE chat.reactions (
 workspace_id uuid NOT NULL,message_id uuid NOT NULL,person_id uuid NOT NULL,choice text NOT NULL,
 PRIMARY KEY(workspace_id,message_id,person_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES chat.messages,FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 CHECK(choice IN ('like','love','celebrate','thanks','question'))
);
CREATE TABLE chat.saved_items (
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,kind text NOT NULL,
 message_id uuid,conversation_id uuid,task_id uuid,id uuid DEFAULT gen_random_uuid(),saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id), UNIQUE NULLS NOT DISTINCT(workspace_id,person_id,kind,message_id,conversation_id,task_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES chat.messages, FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
 FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks, FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 CHECK(num_nonnulls(message_id,conversation_id,task_id)=1 AND (kind='message')=(message_id IS NOT NULL)
 AND (kind='conversation')=(conversation_id IS NOT NULL) AND (kind='task')=(task_id IS NOT NULL))
);
CREATE TABLE chat.message_tasks (
 workspace_id uuid NOT NULL,message_id uuid NOT NULL,task_id uuid NOT NULL,source_version bigint NOT NULL,
 converted boolean NOT NULL,creator uuid NOT NULL, PRIMARY KEY(workspace_id,message_id,task_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES chat.messages, FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks,
 FOREIGN KEY(workspace_id,creator) REFERENCES org.memberships
);
CREATE UNIQUE INDEX one_conversion ON chat.message_tasks(workspace_id,message_id) WHERE converted;
CREATE UNIQUE INDEX converted_task ON chat.message_tasks(workspace_id,task_id) WHERE converted;
CREATE TABLE chat.message_media (
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,message_id uuid NOT NULL,file_id uuid NOT NULL,
 version_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,message_id,file_id,version_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES chat.messages,
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions
);
CREATE TABLE chat.mentions (
 workspace_id uuid NOT NULL,message_id uuid NOT NULL,person_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,message_id,person_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES chat.messages,FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
ALTER TABLE chat.saved_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON chat.saved_items TO khp_api USING(workspace_id=org.scope() AND person_id=org.actor() AND
 (EXISTS(SELECT FROM chat.messages m WHERE m.workspace_id=org.scope() AND m.id=message_id AND m.retracted_at IS NULL)
 OR EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=saved_items.conversation_id)
 OR EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL)));
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['chat.reactions','chat.message_tasks','chat.message_media','chat.mentions']::regclass[]
 LOOP
  EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
  EXECUTE 'CREATE POLICY audience ON '||rel||' USING(workspace_id=org.scope() AND EXISTS(
      SELECT FROM chat.messages m WHERE m.workspace_id=org.scope() AND m.id=message_id AND m.retracted_at IS NULL))';
 END LOOP;
END $$;
CREATE POLICY current_task ON chat.message_tasks AS RESTRICTIVE TO khp_api USING(
 EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL));
CREATE POLICY current_file ON chat.message_media AS RESTRICTIVE TO khp_api USING(
 EXISTS(SELECT FROM media.file_versions f WHERE f.workspace_id=org.scope() AND f.id=version_id AND f.file_id=message_media.file_id));
CREATE POLICY own_insert ON chat.reactions AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(person_id=org.actor());
CREATE POLICY own_delete ON chat.reactions AS RESTRICTIVE FOR DELETE TO khp_api USING(person_id=org.actor());
GRANT SELECT,INSERT,DELETE ON chat.reactions,chat.saved_items TO khp_api;
GRANT SELECT,INSERT ON chat.message_tasks,chat.message_media,chat.mentions TO khp_api;
