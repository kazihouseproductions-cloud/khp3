CREATE SCHEMA chat;
GRANT USAGE ON SCHEMA chat TO khp_api;
CREATE TABLE chat.conversations (
    workspace_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),project_id uuid,team_id uuid,
    first_id uuid,second_id uuid,sequence bigint NOT NULL DEFAULT 0 CHECK(sequence>=0),
    PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,project_id),UNIQUE(workspace_id,team_id),
    UNIQUE(workspace_id,first_id,second_id),
    CHECK(num_nonnulls(project_id,team_id,first_id)=1 AND (first_id IS NULL)=(second_id IS NULL) AND first_id<second_id),
    FOREIGN KEY(workspace_id,first_id) REFERENCES org.memberships,
    FOREIGN KEY(workspace_id,second_id) REFERENCES org.memberships,
    FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
    FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams
);
INSERT INTO chat.conversations(workspace_id,project_id,team_id)
    SELECT workspace_id,project_id,team_id FROM space.spaces WHERE person_id IS NULL;
CREATE FUNCTION chat.channel() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
    IF NEW.person_id IS NULL THEN
        INSERT INTO chat.conversations(workspace_id,project_id,team_id) VALUES(NEW.workspace_id,NEW.project_id,NEW.team_id);
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION chat.channel() FROM PUBLIC;
CREATE TRIGGER make_channel AFTER INSERT ON space.spaces FOR EACH ROW EXECUTE FUNCTION chat.channel();

CREATE TABLE chat.messages (
    workspace_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),conversation_id uuid NOT NULL,sequence bigint NOT NULL,
    author uuid NOT NULL,body varchar(8000) NOT NULL CHECK(length(trim(body))>0),reply_to uuid,thread_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),edited_at timestamptz,retracted_at timestamptz,
    version bigint NOT NULL DEFAULT 1 CHECK(version>0),
    PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,conversation_id,sequence),UNIQUE(workspace_id,conversation_id,id),
    FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
    FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
    CHECK((reply_to IS NULL)=(thread_id IS NULL) AND sequence>0),
    FOREIGN KEY(workspace_id,conversation_id,reply_to) REFERENCES chat.messages(workspace_id,conversation_id,id),
    FOREIGN KEY(workspace_id,conversation_id,thread_id) REFERENCES chat.messages(workspace_id,conversation_id,id)
);
CREATE TABLE chat.message_revisions (
    workspace_id uuid NOT NULL,conversation_id uuid NOT NULL,message_id uuid NOT NULL,version bigint NOT NULL,
    previous_body varchar(8000) NOT NULL,changed_by uuid NOT NULL,changed_at timestamptz NOT NULL DEFAULT now(),reason varchar(500),
    PRIMARY KEY(workspace_id,message_id,version),
    FOREIGN KEY(workspace_id,conversation_id,message_id) REFERENCES chat.messages(workspace_id,conversation_id,id),
    FOREIGN KEY(workspace_id,changed_by) REFERENCES org.memberships
);
CREATE TABLE chat.read_cursors (
    workspace_id uuid NOT NULL,conversation_id uuid NOT NULL,person_id uuid NOT NULL,through bigint NOT NULL CHECK(through>=0),
    PRIMARY KEY(workspace_id,conversation_id,person_id),
    FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
    FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE chat.read_marks (
    workspace_id uuid NOT NULL,conversation_id uuid NOT NULL,person_id uuid NOT NULL,sequence bigint NOT NULL,
    PRIMARY KEY(workspace_id,conversation_id,person_id,sequence),
    FOREIGN KEY(workspace_id,conversation_id,sequence) REFERENCES chat.messages(workspace_id,conversation_id,sequence),
    FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE TABLE chat.notifications (
    workspace_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),person_id uuid NOT NULL,conversation_id uuid NOT NULL,
    message_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    read_at timestamptz,dismissed_at timestamptz,
    PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,person_id,message_id),
    FOREIGN KEY(workspace_id,conversation_id,message_id) REFERENCES chat.messages(workspace_id,conversation_id,id),
    FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE INDEX alert_inbox ON chat.notifications(workspace_id,person_id,created_at DESC,id) WHERE dismissed_at IS NULL;
ALTER TABLE chat.conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY audience ON chat.conversations USING(workspace_id=org.scope() AND
    (org.actor() IN (first_id,second_id)
     OR project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])
     OR team_id IN (SELECT team_id FROM org.team_members WHERE workspace_id=org.scope() AND person_id=org.actor())));
ALTER TABLE chat.messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY audience ON chat.messages USING(workspace_id=org.scope() AND
    EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=conversation_id))
    WITH CHECK(workspace_id=org.scope() AND author=org.actor() AND
    EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=conversation_id));
ALTER TABLE chat.message_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY author ON chat.message_revisions FOR INSERT
    WITH CHECK(workspace_id=org.scope() AND changed_by=org.actor());
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['chat.read_marks','chat.read_cursors','chat.notifications']::regclass[] LOOP
    EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
    EXECUTE 'CREATE POLICY own ON '||rel||' USING(workspace_id=org.scope() AND person_id=org.actor() AND
        EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=conversation_id))';
 END LOOP;
END $$;
CREATE POLICY deliver ON chat.notifications FOR INSERT WITH CHECK(workspace_id=org.scope()
    AND EXISTS(SELECT FROM chat.messages m WHERE m.id=message_id AND m.workspace_id=org.scope() AND m.author=org.actor()));
GRANT SELECT,INSERT,UPDATE(sequence) ON chat.conversations TO khp_api;
GRANT SELECT,INSERT,UPDATE(body,edited_at,retracted_at,version) ON chat.messages TO khp_api;
GRANT INSERT ON chat.message_revisions TO khp_api;
GRANT SELECT,INSERT,UPDATE(through) ON chat.read_cursors TO khp_api;
GRANT SELECT,INSERT,DELETE ON chat.read_marks TO khp_api;
GRANT SELECT,INSERT,UPDATE(read_at,dismissed_at) ON chat.notifications TO khp_api;
