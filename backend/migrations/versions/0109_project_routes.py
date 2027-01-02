"""Source-only message routes and an explicit watch for all messages."""

from alembic import op

revision = "0109_project_routes"
down_revision = "0108_assignment_history"


def upgrade() -> None:
    # Preserve the existing unique index, including its nulls-not-distinct behavior.
    op.execute("""DO $$ DECLARE old_check name; BEGIN
      SELECT conname INTO STRICT old_check FROM pg_constraint WHERE conrelid='chat.subscriptions'::regclass
        AND contype='c' AND pg_get_constraintdef(oid) LIKE '%num_nonnulls%';
      EXECUTE format('ALTER TABLE chat.subscriptions DROP CONSTRAINT %I',old_check);
    END $$""")
    op.execute("""ALTER TABLE chat.subscriptions ADD CHECK(thread_id IS NULL OR
      (phrase IS NULL AND destination_id IS NULL))""")
    op.execute("""CREATE OR REPLACE FUNCTION chat.apply_alert_setting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
      AND ((s.thread_id IS NULL AND s.phrase IS NULL) OR (s.thread_id=m.thread_id AND root.retracted_at IS NULL)
          OR strpos(lower(m.body),lower(s.phrase))>0)) THEN RETURN NEW; END IF;
 RETURN NULL;
END $$;""")
    op.execute("""CREATE TABLE chat.project_routes(
      workspace_id uuid NOT NULL, id uuid NOT NULL, actor uuid NOT NULL, conversation_id uuid NOT NULL,
      destination_id uuid NOT NULL, phrase varchar(120), changed_at timestamptz NOT NULL DEFAULT now(),
      removed_at timestamptz, version bigint NOT NULL DEFAULT 1,
      PRIMARY KEY(workspace_id,id), CHECK(conversation_id<>destination_id),
      FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
      FOREIGN KEY(workspace_id,conversation_id) REFERENCES chat.conversations,
      FOREIGN KEY(workspace_id,destination_id) REFERENCES chat.conversations)""")
    op.execute("""CREATE UNIQUE INDEX active_project_routes ON chat.project_routes
      (workspace_id,conversation_id,destination_id,lower(phrase)) NULLS NOT DISTINCT WHERE removed_at IS NULL""")
    op.execute("ALTER TABLE chat.project_routes ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY visible ON chat.project_routes TO khp_api USING(workspace_id=org.scope()
      AND EXISTS(SELECT FROM chat.conversations c WHERE c.id=conversation_id AND c.project_id IS NOT NULL)
      AND EXISTS(SELECT FROM chat.conversations c WHERE c.id=destination_id AND c.project_id IS NOT NULL))""")
    op.execute("GRANT SELECT,INSERT,UPDATE(removed_at,version) ON chat.project_routes TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
