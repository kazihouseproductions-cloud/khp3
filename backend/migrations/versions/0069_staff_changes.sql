CREATE TABLE org.staff_changes(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,actor uuid NOT NULL,request_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),effective_date date NOT NULL,
 prior jsonb NOT NULL,replacement jsonb NOT NULL,
 PRIMARY KEY(workspace_id,request_id),CHECK(person_id<>actor),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
ALTER TABLE org.staff_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY record ON org.staff_changes FOR INSERT TO khp_api WITH CHECK(
 workspace_id=org.scope() AND actor=org.actor() AND attendance.monitor_allowed(true));
GRANT INSERT ON org.staff_changes TO khp_api;

-- The Admin reviewing this transfer can see the number and change token, never the case details.
CREATE FUNCTION staff.report_transfer(subject uuid,lead_id uuid,as_of date,apply_change boolean)
RETURNS TABLE(moved bigint,blocked bigint,token text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE recipient uuid;
BEGIN
 IF NOT attendance.monitor_allowed(true) OR subject=org.actor() OR (lead_id IS NOT NULL AND subject=lead_id)
    OR as_of<>(statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date
    OR (lead_id IS NOT NULL AND NOT staff.eligible(lead_id)) THEN RETURN; END IF;
 recipient=coalesce(lead_id,staff.recipient(subject,'Attendance correction',true));
 SELECT count(*),count(*) FILTER(WHERE recipient IS NULL),
   encode(sha256(convert_to(coalesce(string_agg(r.id::text||'/'||r.version::text||'/'||recipient::text,',' ORDER BY r.id),''),'UTF8')),'hex')
 INTO moved,blocked,token FROM staff.requests r WHERE r.workspace_id=org.scope() AND r.requester=subject
    AND NOT r.escalated AND r.kind IN ('Leave','Early leave','Equipment')
    AND r.state IN ('Pending','Submitted','In review','Needs information')
    AND r.reviewer IS DISTINCT FROM recipient;
 IF apply_change AND blocked=0 THEN
   DELETE FROM org.reporting_lines WHERE workspace_id=org.scope() AND person_id=subject AND lower(effective)=as_of;
   UPDATE org.reporting_lines SET effective=daterange(lower(effective),as_of,'[)')
    WHERE workspace_id=org.scope() AND person_id=subject AND effective @> as_of;
   IF lead_id IS NOT NULL THEN
    INSERT INTO org.reporting_lines VALUES(org.scope(),subject,lead_id,daterange(as_of,NULL,'[)'));
   END IF;
   UPDATE staff.requests r SET reviewer=recipient,version=r.version+1,changed_at=clock_timestamp(),action='transfer',explanation=NULL
    WHERE r.workspace_id=org.scope() AND r.requester=subject AND NOT r.escalated
    AND r.kind IN ('Leave','Early leave','Equipment')
    AND r.state IN ('Pending','Submitted','In review','Needs information') AND r.reviewer IS DISTINCT FROM recipient;
 END IF;
 RETURN NEXT;
END $$;
REVOKE EXECUTE ON FUNCTION staff.report_transfer(uuid,uuid,date,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff.report_transfer(uuid,uuid,date,boolean) TO khp_api;
