"""Preserve superseded reader mappings without changing recorded punches."""

from alembic import op

revision = "0108_assignment_history"
down_revision = "0107_task_scoring"


def upgrade() -> None:
    # Previously confirmed decisions keep their assignment FK. Empty ranges no
    # longer participate in matching or the cross-assignment exclusion constraint.
    op.execute("""ALTER TABLE attendance.reader_assignments
      DROP CONSTRAINT reader_assignments_effective_check,
      ADD COLUMN prior_effective daterange,
      ADD COLUMN replaces uuid,
      ADD FOREIGN KEY (workspace_id,replaces) REFERENCES attendance.reader_assignments(workspace_id,id),
      ADD UNIQUE(workspace_id,replaces),
      ADD CHECK((NOT isempty(effective) AND prior_effective IS NULL) OR
        (isempty(effective) AND prior_effective IS NOT NULL AND NOT isempty(prior_effective)))""")
    op.execute("""CREATE FUNCTION attendance.retire_mapping(reader uuid,assignment uuid,code text)
      RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
        UPDATE attendance.reader_assignments a SET prior_effective=effective,effective='empty'::daterange
          WHERE a.workspace_id=org.scope() AND attendance.monitor_allowed(true)
            AND a.reader_id=reader AND a.id=assignment AND a.pin=code AND a.prior_effective IS NULL
          RETURNING true
      $$""")
    op.execute("REVOKE ALL ON FUNCTION attendance.retire_mapping(uuid,uuid,text) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION attendance.retire_mapping(uuid,uuid,text) TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
