CREATE SCHEMA work;
GRANT USAGE ON SCHEMA work TO khp_api;
ALTER TABLE space.spaces ADD UNIQUE(workspace_id,id,person_id);
CREATE TABLE work.tasks (
 workspace_id uuid NOT NULL, space_id uuid NOT NULL, project_id uuid, personal_id uuid, phase_id uuid,
 id uuid DEFAULT gen_random_uuid(), parent_id uuid, version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 title varchar(240) NOT NULL CHECK(length(trim(title))>0), brief varchar(8000) NOT NULL DEFAULT '',
 priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
 blocker varchar(1000) NOT NULL DEFAULT '', type varchar(80), level varchar(80),
 estimated_hours numeric(10,2) CHECK(estimated_hours>=0), footage numeric(12,3) CHECK(footage>=0),
 progress_override smallint CHECK(progress_override BETWEEN 0 AND 100),
 start_date date, due_date date, CHECK(start_date<=due_date),
 created_by uuid NOT NULL, updated_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, recycled_at timestamptz,
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,space_id,id), CHECK(parent_id<>id),
 CHECK(num_nonnulls(project_id,personal_id)=1 AND (phase_id IS NULL)=(project_id IS NULL)),
 FOREIGN KEY(workspace_id,space_id,personal_id) REFERENCES space.spaces(workspace_id,id,person_id),
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,project_id,phase_id) REFERENCES space.phases,
 FOREIGN KEY(workspace_id,space_id,parent_id) REFERENCES work.tasks(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,created_by) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,updated_by) REFERENCES org.memberships
);
CREATE INDEX tasks_due ON work.tasks(workspace_id,project_id,due_date,id) WHERE recycled_at IS NULL;
CREATE INDEX tasks_by_parent ON work.tasks(workspace_id,space_id,parent_id);
CREATE TABLE work.task_assignees (
 workspace_id uuid NOT NULL, task_id uuid NOT NULL, person_id uuid NOT NULL, primary_owner boolean NOT NULL,
 assigned_by uuid NOT NULL, assigned_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
 id uuid DEFAULT gen_random_uuid(), PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships, FOREIGN KEY(workspace_id,assigned_by) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks
);
CREATE UNIQUE INDEX assignee ON work.task_assignees(workspace_id,person_id,task_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX primary_owner ON work.task_assignees(workspace_id,task_id) WHERE ended_at IS NULL AND primary_owner;
CREATE FUNCTION work.assignment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM work.task_assignees a JOIN work.tasks t ON t.id=a.task_id AND a.workspace_id=t.workspace_id
    WHERE a.workspace_id=NEW.workspace_id AND a.task_id=NEW.task_id AND a.ended_at IS NULL
    GROUP BY a.workspace_id,a.task_id HAVING NOT bool_or(a.primary_owner)
        OR bool_or(t.personal_id IS NOT NULL AND t.personal_id<>a.person_id))
 THEN RAISE EXCEPTION 'Invalid assignment' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER assignment_guard AFTER INSERT OR UPDATE ON work.task_assignees
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION work.assignment_guard();
CREATE TABLE work.task_history (
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,version bigint NOT NULL,base_version bigint NOT NULL,
 request_id uuid NOT NULL,actor uuid NOT NULL,action varchar(60) NOT NULL,prior jsonb NOT NULL,
 accepted jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,task_id,version),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships, FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks
);
CREATE TABLE work.delivery_rounds (
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),number int NOT NULL,
 submitter uuid NOT NULL,owner_id uuid NOT NULL,due_date date NOT NULL,note varchar(4000) NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','returned')),
 submitted_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,task_id,number),
 UNIQUE(workspace_id,task_id,id),FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks,
 FOREIGN KEY(workspace_id,submitter) REFERENCES org.memberships,FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
 CHECK(length(trim(note))>0)
);
CREATE UNIQUE INDEX one_submission ON work.delivery_rounds(workspace_id,task_id) WHERE state='pending';
CREATE TABLE work.delivery_decisions (
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,round_id uuid NOT NULL,reviewer uuid NOT NULL,
 approved boolean NOT NULL,feedback varchar(4000) NOT NULL,self_approval boolean NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,round_id),
 CHECK(approved OR length(trim(feedback))>0),CHECK(approved OR NOT self_approval),
 FOREIGN KEY(workspace_id,task_id,round_id) REFERENCES work.delivery_rounds(workspace_id,task_id,id),
 FOREIGN KEY(workspace_id,reviewer) REFERENCES org.memberships
);
ALTER TABLE work.tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON work.tasks USING (workspace_id=org.scope() AND
 (personal_id=org.actor() OR project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])));
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['work.task_history','work.task_assignees','work.delivery_rounds','work.delivery_decisions']::regclass[]
 LOOP
   EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
   EXECUTE 'CREATE POLICY scope ON '||rel||' USING (workspace_id=org.scope() AND EXISTS(SELECT 1 FROM work.tasks t
      WHERE t.id=task_id AND t.workspace_id=org.scope()))';
 END LOOP;
END $$;
GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA work TO khp_api;
GRANT UPDATE ON work.tasks,work.task_assignees,work.delivery_rounds TO khp_api;

-- Fixed all-project scalar only. No project parameter or arbitrary filter.
CREATE FUNCTION work.workload() RETURNS TABLE(person_id uuid,total bigint)
 LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 WITH RECURSIVE live AS (
   SELECT id FROM space.projects WHERE workspace_id=org.scope() AND parent_id IS NULL AND lifecycle='active'
   UNION ALL SELECT c.id FROM space.projects c JOIN live l ON c.parent_id=l.id
       WHERE c.workspace_id=org.scope() AND c.lifecycle='active'
 ) SELECT a.person_id,count(DISTINCT a.task_id) FROM work.task_assignees a
 JOIN work.tasks t ON t.workspace_id=a.workspace_id AND t.id=a.task_id JOIN live l ON l.id=t.project_id
 WHERE a.workspace_id=org.scope() AND a.ended_at IS NULL AND t.recycled_at IS NULL AND t.completed_at IS NULL
 AND EXISTS(SELECT 1 FROM org.memberships WHERE workspace_id=org.scope() AND person_id=org.actor() AND active)
 GROUP BY a.person_id
$$;
REVOKE ALL ON FUNCTION work.workload() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION work.workload() TO khp_api;
