-- The responsible artist for a stage need not be the primary task assignee.
ALTER TABLE work.tasks ADD COLUMN stage varchar(120), ADD COLUMN stage_owner_id uuid,
 ADD FOREIGN KEY(workspace_id,stage_owner_id) REFERENCES org.memberships,
 ADD UNIQUE(workspace_id,project_id,id);
CREATE TABLE work.delegations (
 workspace_id uuid NOT NULL, project_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(),
 lead_id uuid NOT NULL, delegate_id uuid NOT NULL, kinds text[] NOT NULL,
 starts date NOT NULL, ends date NOT NULL, stop_date date, ended_at timestamptz, ended_by uuid,
 version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,project_id,id,delegate_id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects,
 FOREIGN KEY(workspace_id,lead_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,delegate_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,ended_by) REFERENCES org.memberships,
 CHECK(lead_id<>delegate_id AND starts<=ends AND cardinality(kinds)>0
       AND kinds<@ARRAY['brief','stage','review','plan_final'] AND array_position(kinds,NULL) IS NULL),
 CHECK((ended_at IS NULL)=(ended_by IS NULL) AND (stop_date IS NULL)=(ended_at IS NULL))
);
ALTER TABLE work.delegations ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON work.delegations TO khp_api USING(workspace_id=org.scope()
 AND project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[]));
GRANT SELECT,INSERT,UPDATE(stop_date,ended_at,ended_by,version) ON work.delegations TO khp_api;

-- Both proposals have exactly one recipient and a version-pinned decision.
CREATE TABLE work.review_tickets (
 workspace_id uuid NOT NULL, project_id uuid NOT NULL,task_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(),
 sender uuid NOT NULL,recipient uuid NOT NULL,delegation_id uuid,
 kind text NOT NULL CHECK(kind IN ('handoff','brief','stage','review','plan_final')),
 proposed varchar(8000),note varchar(1500) NOT NULL, prior_value varchar(8000),prior_owner uuid,prior_stage_owner uuid,
 target_version bigint NOT NULL CHECK(target_version>0),version bigint NOT NULL DEFAULT 1,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','returned','superseded','revoked')),
 created_at timestamptz NOT NULL DEFAULT now(),decided_at timestamptz,response varchar(1500),
 PRIMARY KEY(workspace_id,id),CHECK(sender<>recipient),CHECK((state='pending')=(decided_at IS NULL)),
 CHECK((kind IN ('handoff','brief','stage'))=(proposed IS NOT NULL)),
 CHECK(kind NOT IN ('handoff','stage') OR length(trim(proposed)) BETWEEN 1 AND 120),
 FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id),
 FOREIGN KEY(workspace_id,sender) REFERENCES org.memberships,FOREIGN KEY(workspace_id,recipient) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,project_id,delegation_id,recipient) REFERENCES work.delegations(workspace_id,project_id,id,delegate_id)
);
CREATE UNIQUE INDEX current_ticket ON work.review_tickets(workspace_id,task_id) WHERE state='pending';
CREATE INDEX delegated_review ON work.review_tickets(workspace_id,delegation_id) WHERE state='pending';
ALTER TABLE work.review_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible ON work.review_tickets TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL));
GRANT SELECT,INSERT,UPDATE(state,version,decided_at,response) ON work.review_tickets TO khp_api;
CREATE FUNCTION work.supersede_tickets() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 UPDATE work.review_tickets SET state='superseded',decided_at=now(),version=version+1
 WHERE workspace_id=NEW.workspace_id AND task_id=NEW.id AND target_version<>NEW.version AND state='pending';
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION work.supersede_tickets() FROM PUBLIC;
CREATE TRIGGER supersede_tickets AFTER UPDATE OF version ON work.tasks
 FOR EACH ROW EXECUTE FUNCTION work.supersede_tickets();

CREATE TABLE work.alerts (
 workspace_id uuid NOT NULL, task_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 person_id uuid NOT NULL, author uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,dismissed_at timestamptz,PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks, FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE INDEX work_inbox ON work.alerts(workspace_id,person_id,created_at) WHERE dismissed_at IS NULL;
ALTER TABLE work.alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY recipient ON work.alerts TO khp_api USING(workspace_id=org.scope() AND person_id=org.actor()
 AND EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL));
CREATE POLICY create_alert ON work.alerts FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope() AND author=org.actor()
 AND EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL));
GRANT SELECT,INSERT,UPDATE(read_at,dismissed_at) ON work.alerts TO khp_api;
CREATE OR REPLACE VIEW staff.inbox WITH (security_invoker=true) AS
 SELECT n.id,n.conversation_id,n.message_id,NULL::uuid AS case_id,n.created_at,n.read_at,m.author,NULL::uuid AS task_id
 FROM chat.notifications n JOIN chat.messages m ON m.workspace_id=n.workspace_id AND m.id=n.message_id
 WHERE n.dismissed_at IS NULL AND m.retracted_at IS NULL
 UNION ALL
 SELECT a.id,NULL::uuid,NULL::uuid,a.case_id,a.created_at,a.read_at,a.author,NULL::uuid
 FROM staff.alerts a WHERE a.dismissed_at IS NULL
 UNION ALL
 SELECT a.id,NULL::uuid,NULL::uuid,NULL::uuid,a.created_at,a.read_at,a.author,a.task_id
 FROM work.alerts a WHERE a.dismissed_at IS NULL;
