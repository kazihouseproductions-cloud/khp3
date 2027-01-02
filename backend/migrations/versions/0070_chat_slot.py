"""Allow the isolated local language model to reserve the single heavy compute slot."""

from alembic import op

revision = "0070_chat_slot"
down_revision = "0069_staff_changes"


def upgrade() -> None:
    op.execute(
        "ALTER TABLE ops.compute_slot DROP CONSTRAINT compute_slot_kind_check, ADD CONSTRAINT compute_slot_kind_check CHECK(kind IN ('preview','inspection','embedding','text_image','reference_image','chat'))"
    )


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
