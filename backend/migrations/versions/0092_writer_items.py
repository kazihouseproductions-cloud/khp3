"""Allow revision-pinned production items without frame ranges."""

from alembic import op

revision = "0092_writer_items"
down_revision = "0091_board_sources"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.sources DROP CONSTRAINT sources_kind_check,
        ADD CONSTRAINT sources_kind_check CHECK(kind IN ('shot','panel','scene','card','asset'))""")
    op.execute("""ALTER TABLE studio.source_versions DROP CONSTRAINT source_time_range,
        ADD CONSTRAINT source_time_range CHECK(
          (kind IN ('scene','card','asset') AND first_frame=0 AND end_frame=0 AND fps=1)
          OR (kind IN ('shot','panel') AND end_frame>first_frame))""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
