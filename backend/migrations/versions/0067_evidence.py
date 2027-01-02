"""KHP3 0067 evidence."""

from pathlib import Path

from alembic import op

revision = "0067_evidence"
down_revision = "0066_reports"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
