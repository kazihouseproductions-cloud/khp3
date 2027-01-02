"""KHP3 0051 bindings."""

from pathlib import Path

from alembic import op

revision = "0051_bindings"
down_revision = "0050_stills"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
