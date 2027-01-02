ALTER TABLE work.tasks ADD COLUMN checklist_version bigint NOT NULL DEFAULT 1 CHECK(checklist_version>0);
CREATE TABLE work.checklist_items (
    workspace_id uuid NOT NULL, task_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(),
    label varchar(500) NOT NULL CHECK(length(trim(label))>0),
    position int CHECK(position>=0), checked_by uuid, checked_at timestamptz, removed_at timestamptz,
    version bigint NOT NULL DEFAULT 1 CHECK(version>0),
    CHECK ((checked_by IS NULL)=(checked_at IS NULL)), CHECK((position IS NULL)=(removed_at IS NOT NULL)),
    PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,task_id,position) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks,
    FOREIGN KEY(workspace_id,checked_by) REFERENCES org.memberships
);
CREATE TABLE work.extensions (
    workspace_id uuid NOT NULL, task_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(),
    requester uuid NOT NULL, owner_id uuid NOT NULL, CHECK(requester=owner_id),
    start_date date, due_date date NOT NULL, proposed_start date, proposed_due date NOT NULL,
    CHECK(due_date<proposed_due AND start_date<=due_date AND proposed_start<=proposed_due),
    reason varchar(1500) NOT NULL CHECK(length(trim(reason))>0), created_at timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','declined','withdrawn','closed')),
    version bigint NOT NULL DEFAULT 1 CHECK(version>0),
    decided_by uuid, decided_at timestamptz, response varchar(1500),
    CHECK((state='pending')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
    CHECK(state NOT IN ('approved','declined') OR decided_by<>requester),
    CHECK(state<>'declined' OR length(trim(coalesce(response,'')))>0),
    PRIMARY KEY(workspace_id,id), FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks,
    FOREIGN KEY(workspace_id,requester) REFERENCES org.memberships,
    FOREIGN KEY(workspace_id,decided_by) REFERENCES org.memberships
);
CREATE UNIQUE INDEX one_extension ON work.extensions(workspace_id,task_id) WHERE state='pending';
CREATE INDEX extension_history ON work.extensions(workspace_id,task_id,created_at);
ALTER TABLE work.checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.extensions ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON work.checklist_items USING(workspace_id=org.scope() AND EXISTS(
    SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id));
CREATE POLICY scope ON work.extensions USING(workspace_id=org.scope() AND EXISTS(
    SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id));
GRANT SELECT,INSERT,UPDATE ON work.checklist_items,work.extensions TO khp_api;
