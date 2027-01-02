"""Pin the three independent original storyboard passes in the revision ledger."""

from alembic import op

revision = "0073_story_passes"
down_revision = "0072_cutroom"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.media_bindings
        DROP CONSTRAINT media_bindings_slot_check,
        ADD CONSTRAINT media_bindings_slot_check
        CHECK (slot IN ('panel_image','panel_rough','panel_color')) NOT VALID""")
    op.execute("ALTER TABLE studio.media_bindings VALIDATE CONSTRAINT media_bindings_slot_check")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
