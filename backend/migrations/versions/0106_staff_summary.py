"""Return aggregate shift time and current status within the existing summary scope."""

from alembic import op

revision = "0106_staff_summary"
down_revision = "0105_task_teams"


def upgrade() -> None:
    op.execute("""CREATE FUNCTION attendance.staff_status(subject uuid)
        RETURNS TABLE(person_id uuid,contract text,mode text,state text,last_day date,days bigint,minutes bigint)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
        WITH clock AS (SELECT (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date AS today)
        SELECT m.person_id,w.mode::text,recent.mode::text,
          CASE WHEN recent.started_at IS NOT NULL AND recent.ended_at IS NULL THEN
            CASE WHEN recent.started_at<statement_timestamp()-interval '16 hours' THEN 'Missing check-out' ELSE 'On shift' END
            WHEN recent.last_day=clock.today THEN 'Checked out' ELSE 'Off shift' END,
          recent.last_day,totals.days,totals.minutes
        FROM attendance.summary_scope m CROSS JOIN clock
        LEFT JOIN org.work_modes w ON w.person_id=m.person_id AND m.workspace_id=w.workspace_id AND w.effective @> clock.today
        LEFT JOIN LATERAL (
            SELECT s.mode,s.started_at,s.ended_at,
             (coalesce(s.ended_at,s.started_at) AT TIME ZONE 'Asia/Dhaka')::date AS last_day
            FROM attendance.shifts s WHERE s.workspace_id=m.workspace_id AND s.person_id=m.person_id AND NOT s.voided
            ORDER BY s.started_at DESC,s.id LIMIT 1
        ) recent ON true
        CROSS JOIN LATERAL (
           SELECT count(DISTINCT s.work_date) AS days,
            floor(coalesce(sum(extract(epoch FROM s.ended_at-s.started_at)),0)/60)::bigint AS minutes
           FROM attendance.shifts s WHERE s.workspace_id=m.workspace_id AND s.person_id=m.person_id
             AND s.work_date BETWEEN clock.today-29 AND clock.today AND NOT s.voided AND s.ended_at IS NOT NULL
        ) totals
        WHERE subject IS NULL OR m.person_id=subject
        $$""")
    op.execute("REVOKE ALL ON FUNCTION attendance.staff_status(uuid) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION attendance.staff_status(uuid) TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
