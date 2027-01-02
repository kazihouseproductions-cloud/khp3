"""KHP3 0015 monitoring."""

from pathlib import Path

from alembic import op

revision = "0015_monitoring"
down_revision = "0014_studio"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
