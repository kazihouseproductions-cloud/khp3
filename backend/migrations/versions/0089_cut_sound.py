"""Attach bounded audio inspection metadata to ordinary protected file versions."""

from alembic import op

revision = "0089_cut_sound"
down_revision = "0088_feedback_task"


def upgrade() -> None:
    op.execute("""ALTER TABLE media.file_versions ADD COLUMN sound jsonb
        CHECK(sound IS NULL OR (jsonb_typeof(sound)='object' AND movie IS NULL AND still IS NULL))""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
