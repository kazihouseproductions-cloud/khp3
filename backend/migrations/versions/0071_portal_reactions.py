"""Keep existing reactions and restore the two original Portal choices."""

from alembic import op

revision = "0071_portal_reactions"
down_revision = "0070_chat_slot"


def upgrade() -> None:
    op.execute(
        """ALTER TABLE chat.reactions
        DROP CONSTRAINT reactions_choice_check,
        ADD CONSTRAINT reactions_choice_check CHECK
        (choice IN ('like','love','celebrate','thanks','question','seen','done')) NOT VALID"""
    )
    op.execute("ALTER TABLE chat.reactions VALIDATE CONSTRAINT reactions_choice_check")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
