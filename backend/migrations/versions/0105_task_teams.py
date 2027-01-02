"""Keep the optional People team classification separate from task ownership."""

from alembic import op

revision = "0105_task_teams"
down_revision = "0104_space_teams"


def upgrade() -> None:
    op.execute("ALTER TABLE work.tasks ADD COLUMN production_department varchar(65)")
    op.execute("""CREATE TABLE work.crew_assignments(
        workspace_id uuid NOT NULL,space_id uuid NOT NULL,task_id uuid NOT NULL,crew_id uuid NOT NULL,
        PRIMARY KEY(workspace_id,task_id),
        FOREIGN KEY(workspace_id,space_id,crew_id) REFERENCES space.crews(workspace_id,space_id,id),
        FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id)
    )""")
    op.execute("CREATE INDEX by_crew ON work.crew_assignments(workspace_id,crew_id)")
    op.execute("ALTER TABLE work.crew_assignments ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY current_task ON work.crew_assignments TO khp_api
        USING(workspace_id=org.scope() AND EXISTS(
          SELECT FROM work.tasks t WHERE t.workspace_id=crew_assignments.workspace_id
          AND t.id=crew_assignments.task_id AND t.space_id=crew_assignments.space_id))""")
    op.execute("GRANT SELECT,INSERT,DELETE ON work.crew_assignments TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
