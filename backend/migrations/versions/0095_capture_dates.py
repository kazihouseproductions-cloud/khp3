"""Allow scheduled private drafts and assignment from the author's personal desk."""

from alembic import op

revision = "0095_capture_dates"
down_revision = "0094_cutroom_links"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.drafts ADD COLUMN start_date date, ADD COLUMN due_date date,
        ADD CONSTRAINT valid_draft_range CHECK(start_date <= due_date),
        ADD CONSTRAINT private_draft_dates CHECK(
          (kind='task' AND state IN ('private','triage')) OR (start_date IS NULL AND due_date IS NULL)
        )""")
    # A task draft without a destination lives in its author's private space.
    # Moving it is allowed only as part of consuming it into a real project task.
    op.execute("""CREATE FUNCTION work.guard_draft_destination() RETURNS trigger
       LANGUAGE plpgsql SET search_path=pg_catalog AS $$
       BEGIN
         IF (OLD.space_id,OLD.project_id) IS DISTINCT FROM (NEW.space_id,NEW.project_id)
            AND NOT (OLD.kind='task' AND OLD.author=org.actor() AND OLD.state='private'
              AND OLD.project_id IS NULL AND NEW.state='consumed'
              AND NEW.project_id IS NOT NULL AND NEW.task_id IS NOT NULL)
         THEN RAISE EXCEPTION 'Invalid draft destination' USING ERRCODE='23514';
         END IF;
         RETURN NEW;
       END $$""")
    op.execute("""CREATE TRIGGER draft_destination BEFORE UPDATE OF space_id,project_id ON work.drafts
          FOR EACH ROW EXECUTE FUNCTION work.guard_draft_destination()""")
    op.execute("""GRANT SELECT(start_date,due_date),INSERT(start_date,due_date),
          UPDATE(space_id,project_id,start_date,due_date) ON work.drafts TO khp_api""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
