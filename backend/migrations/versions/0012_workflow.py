"""KHP3 0012 workflow."""

from pathlib import Path

from alembic import op

revision = "0012_workflow"
down_revision = "0011_roles"


def upgrade() -> None:
    op.get_bind().exec_driver_sql(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
