CREATE TABLE chat.subscriptions (
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,id uuid NOT NULL,
 conversation_id uuid NOT NULL,thread_id uuid,phrase varchar(120),destination_id uuid,
 version bigint NOT NULL DEFAULT 1,changed_at timestamptz NOT NULL DEFAULT now(),removed_at timestamptz,
 PRIMARY KEY(workspace_id,person_id,id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
 FOREIGN KEY(workspace_id,destination_id) REFERENCES chat.conversations,
 FOREIGN KEY(workspace_id,conversation_id,thread_id) REFERENCES chat.messages(workspace_id,conversation_id,id),
 CHECK(conversation_id<>destination_id), CHECK(phrase IS NULL OR length(trim(phrase))>0),
 CHECK(num_nonnulls(thread_id,phrase,destination_id)>0 AND (thread_id IS NULL OR (phrase IS NULL AND destination_id IS NULL)))
);
CREATE UNIQUE INDEX active_watches ON chat.subscriptions(workspace_id,person_id,conversation_id,thread_id,phrase,destination_id)
 NULLS NOT DISTINCT WHERE removed_at IS NULL;
CREATE TABLE chat.alert_settings (
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,conversation_id uuid NOT NULL,
 version bigint NOT NULL,mode text NOT NULL CHECK(mode IN ('all','mentions','watched','mute')),
 PRIMARY KEY(workspace_id,person_id,conversation_id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations
);
ALTER TABLE chat.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner ON chat.subscriptions TO khp_api USING(workspace_id=org.scope() AND person_id=org.actor()
 AND EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=conversation_id)
 AND (destination_id IS NULL OR EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=destination_id)));
ALTER TABLE chat.alert_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner ON chat.alert_settings TO khp_api USING(workspace_id=org.scope() AND person_id=org.actor()
 AND EXISTS(SELECT FROM chat.conversations c WHERE c.workspace_id=org.scope() AND c.id=conversation_id));
GRANT SELECT,INSERT,UPDATE(thread_id,phrase,version,changed_at,removed_at) ON chat.subscriptions TO khp_api;
GRANT SELECT,INSERT,UPDATE(version,mode) ON chat.alert_settings TO khp_api;

-- Check the recipient's preference in the triggering transaction without exposing private rules to senders.
CREATE FUNCTION chat.apply_alert_setting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE preference text;
BEGIN
 SELECT mode INTO preference FROM chat.alert_settings s WHERE s.workspace_id=NEW.workspace_id
  AND s.conversation_id=NEW.conversation_id AND s.person_id=NEW.person_id;
 IF preference IS NULL OR preference='all' THEN RETURN NEW; END IF;
 IF preference='mute' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM chat.mentions m WHERE m.workspace_id=NEW.workspace_id AND m.message_id=NEW.message_id
    AND m.person_id=NEW.person_id) THEN RETURN NEW; END IF;
 IF preference='watched' AND EXISTS(
    SELECT FROM chat.subscriptions s JOIN chat.messages m ON m.workspace_id=s.workspace_id AND m.id=NEW.message_id
    LEFT JOIN chat.messages root ON root.workspace_id=s.workspace_id AND root.id=s.thread_id
    WHERE s.workspace_id=NEW.workspace_id AND s.conversation_id=NEW.conversation_id
      AND s.person_id=NEW.person_id AND s.removed_at IS NULL AND s.destination_id IS NULL
      AND ((s.thread_id=m.thread_id AND root.retracted_at IS NULL)
          OR strpos(lower(m.body),lower(s.phrase))>0)) THEN RETURN NEW; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION chat.apply_alert_setting() FROM PUBLIC;
CREATE TRIGGER apply_alert_setting BEFORE INSERT ON chat.notifications FOR EACH ROW EXECUTE FUNCTION chat.apply_alert_setting();
