CREATE TABLE ops.batches (
    workspace_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(), actor uuid NOT NULL, space_id uuid NOT NULL,
    version bigint NOT NULL DEFAULT 1 CHECK(version>0), policy bigint NOT NULL,
    state text NOT NULL DEFAULT 'review' CHECK(state IN ('review','committed','discarded')),
    draft jsonb NOT NULL, digest bytea NOT NULL CHECK(octet_length(digest)=32),
    created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
    request_id uuid,
    PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,actor,space_id,id),
    FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
    FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
    FOREIGN KEY(workspace_id,actor,request_id) REFERENCES ops.command_receipts DEFERRABLE INITIALLY DEFERRED,
    CHECK((state='committed')=(request_id IS NOT NULL))
);
CREATE TABLE ops.batch_items (
    workspace_id uuid NOT NULL, actor uuid NOT NULL, space_id uuid NOT NULL, batch_id uuid NOT NULL,
    row_id uuid NOT NULL, task_id uuid NOT NULL,
    PRIMARY KEY(workspace_id,actor,space_id,row_id),
    UNIQUE(workspace_id,task_id),
    FOREIGN KEY(workspace_id,actor,space_id,batch_id) REFERENCES ops.batches(workspace_id,actor,space_id,id),
    FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id)
);
CREATE INDEX batch_results ON ops.batch_items(workspace_id,batch_id);
ALTER TABLE ops.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE ops.batch_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON ops.batches USING (workspace_id=org.scope() AND actor=org.actor());
CREATE POLICY own ON ops.batch_items USING (workspace_id=org.scope() AND actor=org.actor());
GRANT SELECT,INSERT,UPDATE ON ops.batches TO khp_api;
GRANT SELECT,INSERT ON ops.batch_items TO khp_api;
