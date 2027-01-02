CREATE TABLE work.plans (
 workspace_id uuid NOT NULL,space_id uuid NOT NULL, project_id uuid NOT NULL,
 id uuid DEFAULT gen_random_uuid(),author uuid NOT NULL,name varchar(120) NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),updated_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','pending','returned','approved','published')),
 reviewer uuid,review_id uuid,review_version bigint,delegation_id uuid,response varchar(1500),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,reviewer) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,project_id,delegation_id,reviewer) REFERENCES work.delegations(workspace_id,project_id,id,delegate_id),
 CHECK(author<>reviewer),
 CHECK((reviewer IS NULL)=(review_id IS NULL) AND (review_version IS NULL)=(review_id IS NULL)),
 CHECK((state IN ('draft','published') OR reviewer IS NOT NULL) AND (state<>'draft' OR reviewer IS NULL))
);
CREATE INDEX plans_space ON work.plans(workspace_id,space_id,state,author);
CREATE UNIQUE INDEX routed_plan ON work.plans(workspace_id,review_id) WHERE review_id IS NOT NULL;
CREATE TABLE work.plan_items (
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,plan_id uuid NOT NULL,item_id uuid NOT NULL,
 position int NOT NULL, parent_item_id uuid, title varchar(240) NOT NULL, brief varchar(8000) NOT NULL,
 owner_id uuid,start_date date,due_date date,task_id uuid,task_version bigint,
 PRIMARY KEY(workspace_id,plan_id,item_id),UNIQUE(workspace_id,plan_id,position),
 UNIQUE(workspace_id,plan_id,task_id),
 FOREIGN KEY(workspace_id,space_id,plan_id) REFERENCES work.plans(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,plan_id,parent_item_id) REFERENCES work.plan_items DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
 CHECK(start_date<=due_date), CHECK((task_id IS NULL)=(task_version IS NULL)),
 CHECK(item_id<>parent_item_id)
);
CREATE TABLE work.plan_history (
 workspace_id uuid NOT NULL,plan_id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,
 request_id uuid NOT NULL, action text NOT NULL, snapshot jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,plan_id,version), FOREIGN KEY(workspace_id,plan_id) REFERENCES work.plans,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
ALTER TABLE work.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.plan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.plan_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped ON work.plans TO khp_api USING(workspace_id=org.scope()
 AND project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])
 AND (author=org.actor() OR state='published' OR (reviewer=org.actor() AND state IN ('pending','approved','returned'))));
CREATE POLICY create_plan ON work.plans AS RESTRICTIVE FOR INSERT TO khp_api
 WITH CHECK(author=org.actor() AND state='draft');
CREATE POLICY change_plan ON work.plans AS RESTRICTIVE FOR UPDATE TO khp_api
 USING(state<>'published') WITH CHECK(author=org.actor() OR reviewer=org.actor());
CREATE POLICY items ON work.plan_items TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM work.plans p WHERE p.workspace_id=org.scope() AND p.id=plan_id));
CREATE POLICY record_history ON work.plan_history FOR INSERT TO khp_api WITH CHECK(workspace_id=org.scope()
 AND actor=org.actor());
GRANT SELECT,INSERT,UPDATE(name,version,state,updated_at,reviewer,review_id,review_version,delegation_id,response)
 ON work.plans TO khp_api;
GRANT SELECT,INSERT,DELETE ON work.plan_items TO khp_api;
GRANT INSERT ON work.plan_history TO khp_api;
