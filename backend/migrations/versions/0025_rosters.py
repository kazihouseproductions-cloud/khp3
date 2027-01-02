"""KHP3 0025 rosters."""

from pathlib import Path

from alembic import op

revision = "0025_rosters"
down_revision = "0024_locations"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
