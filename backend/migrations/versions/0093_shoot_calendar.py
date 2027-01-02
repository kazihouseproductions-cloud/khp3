"""Let reviewed shooting calls target an existing project calendar."""

from alembic import op

revision = "0093_shoot_calendar"
down_revision = "0092_writer_items"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.shoot_calls ADD COLUMN calendar_id uuid,
        ADD CONSTRAINT call_calendar FOREIGN KEY(workspace_id,calendar_id)
        REFERENCES work.calendars(workspace_id,id)""")
    op.execute("GRANT UPDATE(calendar_id) ON work.shoot_calls TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
