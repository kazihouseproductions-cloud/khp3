CREATE TABLE work.drafts(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),author uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('task','capture','message','reply')),
 space_id uuid,project_id uuid,conversation_id uuid,reply_to uuid,
 body varchar(8000) NOT NULL,brief varchar(8000) NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'private' CHECK(state IN ('private','triage','consumed','discarded')),
 audience uuid[] NOT NULL DEFAULT '{}',task_id uuid,message_id uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
 FOREIGN KEY(workspace_id,conversation_id,reply_to) REFERENCES chat.messages(workspace_id,conversation_id,id),
 FOREIGN KEY(workspace_id,conversation_id,message_id) REFERENCES chat.messages(workspace_id,conversation_id,id),
 CHECK((kind IN ('task','capture'))=(space_id IS NOT NULL)),
 CHECK((kind IN ('message','reply'))=(conversation_id IS NOT NULL)),
 CHECK((kind='reply')=(reply_to IS NOT NULL)),
 CHECK(project_id IS NULL OR space_id IS NOT NULL),
 CHECK(task_id IS NULL OR space_id IS NOT NULL),
 CHECK(message_id IS NULL OR conversation_id IS NOT NULL),
 CHECK((state='consumed')=(num_nonnulls(task_id,message_id)=1)),
 CHECK(state<>'triage' OR (project_id IS NOT NULL AND author=ANY(audience))),
 CHECK((state IN ('consumed','discarded') AND body='' AND brief='') OR
       (state IN ('private','triage') AND length(trim(body))>0)),
 CHECK(space_id IS NULL OR length(body)<=240),
 CHECK(conversation_id IS NULL OR brief='')
);
CREATE INDEX owner_drafts ON work.drafts(workspace_id,author,updated_at DESC,id) WHERE state IN ('private','triage');
CREATE INDEX project_triage ON work.drafts(workspace_id,project_id,updated_at DESC,id) WHERE state='triage';
ALTER TABLE work.drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY draft_scope ON work.drafts TO khp_api USING(
 workspace_id=org.scope() AND
 (project_id IS NULL OR project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])) AND
 (conversation_id IS NULL OR EXISTS(SELECT FROM chat.conversations c WHERE c.id=conversation_id AND c.workspace_id=org.scope()))
 AND (author=org.actor() OR (org.actor()=ANY(audience) AND state IN ('triage','consumed')
    AND EXISTS(SELECT FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
    WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.manage)))
);
CREATE POLICY owner_insert ON work.drafts AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(
 author=org.actor() AND state='private' AND cardinality(audience)=0 AND
 (project_id IS NOT NULL OR space_id IS NULL OR EXISTS(
    SELECT FROM space.spaces s WHERE s.id=space_id AND s.workspace_id=org.scope() AND s.person_id=org.actor()))
);
CREATE POLICY unlocked ON work.drafts AS RESTRICTIVE FOR UPDATE TO khp_api
 USING(state IN ('private','triage')) WITH CHECK(author=org.actor() OR state='consumed');
GRANT SELECT,INSERT,UPDATE(state,body,brief,audience,task_id,message_id,version,updated_at) ON work.drafts TO khp_api;
