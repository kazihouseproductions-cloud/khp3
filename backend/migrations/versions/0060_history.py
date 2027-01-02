"""KHP3 0060 history."""

from pathlib import Path

from alembic import op

revision = "0060_history"
down_revision = "0059_generation"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
