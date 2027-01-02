"""KHP3 0039 post punches."""

from pathlib import Path

from alembic import op

revision = "0039_post_punches"
down_revision = "0038_attendance_review"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
