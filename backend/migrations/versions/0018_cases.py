"""KHP3 0018 cases."""

from pathlib import Path

from alembic import op

revision = "0018_cases"
down_revision = "0017_cashbook"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
