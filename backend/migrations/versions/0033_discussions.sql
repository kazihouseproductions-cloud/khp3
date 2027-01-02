CREATE TABLE chat.discussions(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,task_id uuid NOT NULL,task_version bigint NOT NULL CHECK(task_version>0),
 id uuid DEFAULT gen_random_uuid(),audience uuid[] NOT NULL,author uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),CHECK(author=ANY(audience)),
 FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships
);
CREATE INDEX task_discussions ON chat.discussions(workspace_id,task_id,created_at);
CREATE TABLE chat.comments(
 workspace_id uuid NOT NULL,discussion_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),reply_to uuid,
 author uuid NOT NULL,body varchar(8000) NOT NULL CHECK(length(trim(body))>0),version bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),resolved_by uuid,resolved_at timestamptz,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,discussion_id,id),CHECK(reply_to<>id),
 FOREIGN KEY(workspace_id,discussion_id) REFERENCES chat.discussions,
 FOREIGN KEY(workspace_id,discussion_id,reply_to) REFERENCES chat.comments(workspace_id,discussion_id,id),
 FOREIGN KEY(workspace_id,author) REFERENCES org.memberships, FOREIGN KEY(workspace_id,resolved_by) REFERENCES org.memberships,
 CHECK((resolved_by IS NULL)=(resolved_at IS NULL))
);
CREATE INDEX discussion_order ON chat.comments(workspace_id,discussion_id,created_at,id);
CREATE TABLE chat.discussion_deliveries(
 workspace_id uuid NOT NULL,discussion_id uuid NOT NULL,comment_id uuid NOT NULL,conversation_id uuid NOT NULL,
 message_id uuid NOT NULL,root_id uuid NOT NULL,origin text NOT NULL CHECK(origin IN ('comment','message')),
 PRIMARY KEY(workspace_id,comment_id),UNIQUE(workspace_id,message_id),
 FOREIGN KEY(workspace_id,discussion_id,comment_id) REFERENCES chat.comments(workspace_id,discussion_id,id),
 FOREIGN KEY(workspace_id,conversation_id,message_id) REFERENCES chat.messages(workspace_id,conversation_id,id),
 FOREIGN KEY(workspace_id,conversation_id,root_id) REFERENCES chat.messages(workspace_id,conversation_id,id)
);
CREATE UNIQUE INDEX shared_root ON chat.discussion_deliveries(workspace_id,discussion_id,conversation_id) WHERE message_id=root_id;
ALTER TABLE chat.discussions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat.discussion_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY local_scope ON chat.discussions TO khp_api USING(workspace_id=org.scope() AND org.actor()=ANY(audience)
 AND EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL));
CREATE POLICY comment_scope ON chat.comments TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM chat.discussions d WHERE d.workspace_id=org.scope() AND d.id=discussion_id));
CREATE POLICY comment_by_actor ON chat.comments AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(author=org.actor());
CREATE POLICY delivery_scope ON chat.discussion_deliveries TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM chat.discussions d WHERE d.workspace_id=org.scope() AND d.id=discussion_id)
 AND EXISTS(SELECT FROM chat.messages m WHERE m.workspace_id=org.scope() AND m.id=message_id));
GRANT SELECT,INSERT ON chat.discussions,chat.comments,chat.discussion_deliveries TO khp_api;
GRANT UPDATE(version,resolved_by,resolved_at) ON chat.comments TO khp_api;
