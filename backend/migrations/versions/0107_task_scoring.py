"""Versioned scoring dates and final-task overrides, independent of delivery deadlines."""

from alembic import op

revision = "0107_task_scoring"
down_revision = "0106_staff_summary"


def upgrade() -> None:
    op.execute("""CREATE TABLE staff.task_scoring(
        workspace_id uuid NOT NULL,person_id uuid NOT NULL,task_id uuid NOT NULL,round_id uuid NOT NULL,
        version bigint NOT NULL CHECK(version>1),scoring_due date,override smallint CHECK(override BETWEEN 0 AND 110),
        actor uuid NOT NULL CHECK(actor<>person_id),reason varchar(500) NOT NULL,
        result smallint CHECK(result BETWEEN 0 AND 110),created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(workspace_id,person_id,task_id,version),
        FOREIGN KEY(workspace_id,task_id,round_id) REFERENCES work.delivery_rounds(workspace_id,task_id,id),
        FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
        FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
    )""")
    op.execute("ALTER TABLE staff.task_scoring ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY scoped ON staff.task_scoring TO khp_api
      USING(workspace_id=org.scope() AND person_id IN (SELECT s.person_id FROM attendance.summary_scope s)
       AND EXISTS(SELECT FROM work.delivery_rounds d WHERE d.workspace_id=task_scoring.workspace_id
          AND d.id=task_scoring.round_id AND d.owner_id=task_scoring.person_id))
      WITH CHECK(workspace_id=org.scope() AND actor=org.actor()
       AND person_id IN (SELECT s.person_id FROM attendance.summary_scope s)
       AND EXISTS(SELECT FROM work.delivery_rounds d WHERE d.workspace_id=task_scoring.workspace_id
          AND d.id=task_scoring.round_id AND d.owner_id=task_scoring.person_id))""")
    op.execute("GRANT SELECT,INSERT ON staff.task_scoring TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
