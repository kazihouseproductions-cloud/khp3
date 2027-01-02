"""KHP3 0007 task detail."""

from pathlib import Path

from alembic import op

revision = "0007_task_detail"
down_revision = "0006_reclamation"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
