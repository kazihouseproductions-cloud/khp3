"""KHP3 0038 attendance review."""

from pathlib import Path

from alembic import op

revision = "0038_attendance_review"
down_revision = "0037_personal_boards"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
