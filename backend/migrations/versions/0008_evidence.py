"""KHP3 0008 evidence."""

from pathlib import Path

from alembic import op

revision = "0008_evidence"
down_revision = "0007_task_detail"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
