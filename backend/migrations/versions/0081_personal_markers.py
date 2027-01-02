"""A project tag never changes the audience of a personal calendar event."""

from alembic import op

revision = "0081_personal_markers"
down_revision = "0080_project_details"


def upgrade() -> None:
    op.execute("""ALTER TABLE work.markers
        ADD COLUMN project_space_id uuid,
        ADD FOREIGN KEY (workspace_id,project_space_id) REFERENCES space.spaces(workspace_id,id)""")
    op.execute("GRANT UPDATE (calendar_id,project_space_id) ON work.markers TO khp_api")
    op.execute("""CREATE POLICY marker_project ON work.markers AS RESTRICTIVE TO khp_api USING (
        project_space_id IS NULL OR project_space_id = ANY (
        string_to_array(current_setting('khp.calendar_spaces',true),',')::uuid[]))""")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
