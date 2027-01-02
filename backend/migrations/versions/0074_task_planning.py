"""Keep planned participation separate from assignments and the finance ledger."""

from alembic import op

revision = "0074_task_planning"
down_revision = "0073_story_passes"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.tasks
        ADD COLUMN stage_number integer NOT NULL DEFAULT 0 CHECK(stage_number>=0),
        ADD COLUMN stage_color varchar(7) CHECK(stage_color ~ '^#[0-9a-fA-F]{6}$'),
        ADD COLUMN contributors uuid[] NOT NULL DEFAULT '{}'
          CHECK(cardinality(contributors)<=50 AND array_position(contributors,NULL) IS NULL)""")
    op.execute(
        "ALTER TABLE finance.estimates ADD COLUMN cleared boolean NOT NULL DEFAULT false CHECK(NOT cleared OR amount=0)"
    )
    op.execute("""CREATE TABLE work.stage_outputs(
        workspace_id uuid NOT NULL, project_id uuid NOT NULL, task_id uuid NOT NULL,
        closing boolean NOT NULL,stage_number integer NOT NULL CHECK(stage_number>=0), stage varchar(120),
        level varchar(80), people uuid[] NOT NULL, hours numeric(10,2), footage numeric(12,3),
        actor uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(workspace_id,task_id,stage_number),
        FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id),
        FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships)""")
    op.execute("ALTER TABLE work.stage_outputs ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY visible ON work.stage_outputs TO khp_api
        USING(workspace_id=org.scope() AND EXISTS(SELECT FROM work.tasks t
          WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL))
        WITH CHECK(workspace_id=org.scope() AND actor=org.actor() AND EXISTS(SELECT FROM work.tasks t
          WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL))""")
    op.execute("GRANT SELECT,INSERT ON work.stage_outputs TO khp_api")
    op.execute("""ALTER TABLE work.review_tickets
        ADD COLUMN request_type text CHECK(request_type IN ('teammate','change')),
        ADD COLUMN teammate_id uuid,
        ADD CHECK(request_type IS NULL OR kind='review'),
        ADD CHECK((request_type IS NOT DISTINCT FROM 'teammate')=(teammate_id IS NOT NULL)),
        ADD FOREIGN KEY(workspace_id,teammate_id) REFERENCES org.memberships""")
    op.execute("""ALTER TABLE work.delegations ADD COLUMN task_id uuid,
        ADD CHECK(task_id IS NULL OR kinds=ARRAY['plan_final']),
        ADD FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id)""")
    op.execute("""CREATE UNIQUE INDEX task_final_delegate ON work.delegations(workspace_id,task_id)
        WHERE task_id IS NOT NULL AND ended_at IS NULL""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
