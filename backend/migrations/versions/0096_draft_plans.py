"""Typed plan details for reviewed QBoard drafts."""

from alembic import op

revision = "0096_draft_plans"
down_revision = "0095_capture_dates"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.drafts ADD COLUMN transfer_key text, ADD COLUMN plan jsonb,
        ADD CONSTRAINT draft_transfer CHECK(transfer_key IS NULL OR (
          transfer_key ~ '^[a-f0-9]{64}$' AND project_id IS NOT NULL AND kind='task')),
        ADD CONSTRAINT draft_plan CHECK(plan IS NULL OR (transfer_key IS NOT NULL
          AND jsonb_typeof(plan)='object' AND state IN ('private','triage')))""")
    op.execute("""CREATE UNIQUE INDEX draft_transfer_once ON work.drafts(workspace_id,author,project_id,transfer_key)
       WHERE transfer_key IS NOT NULL AND state <> 'discarded'""")
    op.execute(
        "GRANT SELECT(transfer_key,plan),INSERT(transfer_key,plan),UPDATE(plan) ON work.drafts TO khp_api"
    )


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
