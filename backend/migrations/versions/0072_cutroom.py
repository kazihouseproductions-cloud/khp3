"""Add native Cutroom document kinds to existing Studio access and history."""

from alembic import op

revision = "0072_cutroom"
down_revision = "0071_portal_reactions"


def upgrade() -> None:
    op.execute("""ALTER TABLE studio.documents DROP CONSTRAINT editor_kind,
        DROP CONSTRAINT editor_slot,
        ADD CONSTRAINT editor_kind CHECK(
          (kind='sheet' AND tab='writer/sheets') OR
          (kind='script' AND tab='writer/write') OR
          (kind='word' AND tab='writer/word') OR
          (kind='slides' AND tab='writer/slides') OR
          (project_id IS NOT NULL AND ((kind='story' AND tab='flow/story') OR
           (kind='cut' AND tab='flow/edit') OR (kind='mood' AND tab='writer/mood')))
        ) NOT VALID,
        ADD CONSTRAINT editor_slot CHECK(slot IS NULL OR slot=CASE kind
          WHEN 'sheet' THEN 'sheets' WHEN 'script' THEN 'write' WHEN 'cut' THEN 'edit'
          ELSE kind END) NOT VALID""")
    op.execute("ALTER TABLE studio.documents VALIDATE CONSTRAINT editor_kind")
    op.execute("ALTER TABLE studio.documents VALIDATE CONSTRAINT editor_slot")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
