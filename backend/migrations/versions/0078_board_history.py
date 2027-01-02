"""Keep reversible personal edits under the same owner-only policies."""

from alembic import op

revision = "0078_board_history"
down_revision = "0077_screenplay_sources"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.personal_boards
        ADD COLUMN removed_at timestamptz,
        ADD COLUMN changed_at timestamptz,
        ADD COLUMN undo_head bigint,
        ADD COLUMN redo_head bigint""")
    op.execute("""ALTER TABLE work.board_changes
        ADD COLUMN inverse jsonb,
        ADD COLUMN label text,
        ADD COLUMN prior bigint""")
    op.execute("""GRANT UPDATE(removed_at, changed_at, undo_head, redo_head)
        ON work.personal_boards TO khp_api""")
    op.execute("""GRANT SELECT(board_id, version, inverse, label, prior)
        ON work.board_changes TO khp_api""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
