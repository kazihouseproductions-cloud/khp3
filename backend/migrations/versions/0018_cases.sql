CREATE SCHEMA staff;
GRANT USAGE ON SCHEMA staff TO khp_api;
CREATE TABLE org.routing_settings(
 workspace_id uuid PRIMARY KEY REFERENCES org.workspaces,operations uuid NOT NULL,substitute uuid,
 version bigint NOT NULL DEFAULT 1, CHECK(operations<>substitute),
 FOREIGN KEY(workspace_id,operations) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,substitute) REFERENCES org.memberships
);
ALTER TABLE org.routing_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON org.routing_settings USING(workspace_id=org.scope());
GRANT SELECT ON org.routing_settings TO khp_api;

CREATE FUNCTION staff.eligible(person uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
   JOIN auth.accounts a ON a.person_id=m.person_id
   WHERE m.workspace_id=org.scope() AND m.person_id=person AND m.active AND NOT a.suspended
     AND r.supervise AND r.retired_at IS NULL)
$$;
CREATE FUNCTION staff.route(sender uuid,kind text,escalated boolean,ops uuid,sub uuid) RETURNS uuid
 LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(
   (SELECT l.supervisor_id FROM org.reporting_lines l WHERE l.workspace_id=org.scope()
    AND l.person_id=sender AND l.effective @> (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date
    AND NOT escalated AND kind IN ('Leave','Early leave','Equipment') AND staff.eligible(l.supervisor_id)),
   CASE WHEN ops<>sender AND staff.eligible(ops) THEN ops WHEN sub<>sender AND staff.eligible(sub) THEN sub END)
$$;
CREATE FUNCTION staff.recipient(sender uuid,kind text,escalated boolean) RETURNS uuid
 LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT staff.route(sender,kind,escalated,
  (SELECT operations FROM org.routing_settings WHERE workspace_id=org.scope()),
  (SELECT substitute FROM org.routing_settings WHERE workspace_id=org.scope()))
$$;
CREATE TABLE staff.requests(
 workspace_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),requester uuid NOT NULL,reviewer uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('Leave','Early leave','Equipment','Bug report','Attendance correction')),
 details jsonb NOT NULL CHECK(jsonb_typeof(details)='object'),state text NOT NULL
  CHECK(state IN ('Pending','Submitted','In review','Needs information','Resolved','Approved','Declined','Withdrawn')),
 resume text CHECK(resume IN ('Pending','Submitted','In review')),escalated boolean NOT NULL DEFAULT false,
 version bigint NOT NULL DEFAULT 1,changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 action text NOT NULL DEFAULT 'submit',explanation text, PRIMARY KEY(workspace_id,id),CHECK(requester<>reviewer),
 CHECK((state='Needs information')=(resume IS NOT NULL)),
 FOREIGN KEY(workspace_id,requester) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,reviewer) REFERENCES org.memberships
);
CREATE INDEX case_queue ON staff.requests(workspace_id,reviewer,state,changed_at);
CREATE INDEX case_sent ON staff.requests(workspace_id,requester,changed_at);
CREATE TABLE staff.request_events(
 workspace_id uuid NOT NULL,case_id uuid NOT NULL,version bigint NOT NULL,actor uuid NOT NULL,
 action text NOT NULL,previous text,state text NOT NULL,reviewer uuid NOT NULL,explanation text,created_at timestamptz NOT NULL,
 PRIMARY KEY(workspace_id,case_id,version),FOREIGN KEY(workspace_id,case_id) REFERENCES staff.requests,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE staff.alerts(
 workspace_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),case_id uuid NOT NULL,version bigint NOT NULL,
 person_id uuid NOT NULL,author uuid NOT NULL,created_at timestamptz NOT NULL,read_at timestamptz,dismissed_at timestamptz,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,person_id,case_id,version),
 FOREIGN KEY(workspace_id,case_id,version) REFERENCES staff.request_events,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
CREATE INDEX case_alerts ON staff.alerts(workspace_id,person_id,created_at DESC);
ALTER TABLE staff.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.request_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY audience ON staff.requests FOR SELECT USING(workspace_id=org.scope() AND
  (requester=org.actor() OR (reviewer=org.actor() AND staff.eligible(org.actor()))));
CREATE POLICY submit ON staff.requests FOR INSERT WITH CHECK(workspace_id=org.scope() AND requester=org.actor()
  AND reviewer=staff.recipient(requester,kind,false) AND NOT escalated AND version=1);
CREATE POLICY audience ON staff.request_events FOR SELECT USING(workspace_id=org.scope()
  AND EXISTS(SELECT FROM staff.requests r WHERE r.id=case_id AND r.workspace_id=org.scope()));
CREATE POLICY personal ON staff.alerts USING(workspace_id=org.scope() AND person_id=org.actor()
  AND EXISTS(SELECT FROM staff.requests r WHERE r.id=case_id AND r.workspace_id=org.scope()));
GRANT SELECT,INSERT ON staff.requests TO khp_api;
GRANT SELECT ON staff.request_events TO khp_api;
GRANT SELECT,UPDATE(read_at,dismissed_at) ON staff.alerts TO khp_api;

CREATE FUNCTION staff.record_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO staff.request_events VALUES (NEW.workspace_id,NEW.id,NEW.version,org.actor(),NEW.action,OLD.state,
 NEW.state,NEW.reviewer,NEW.explanation,NEW.changed_at);
 IF OLD.reviewer IS DISTINCT FROM NEW.reviewer THEN
   UPDATE staff.alerts SET dismissed_at=NEW.changed_at WHERE workspace_id=NEW.workspace_id AND case_id=NEW.id
    AND person_id=OLD.reviewer AND dismissed_at IS NULL;
 END IF;
 INSERT INTO staff.alerts(workspace_id,case_id,version,person_id,author,created_at)
 SELECT NEW.workspace_id,NEW.id,NEW.version,recipient,org.actor(),NEW.changed_at
 FROM unnest(ARRAY[NEW.requester,NEW.reviewer]) recipient WHERE recipient<>org.actor();
 RETURN NEW;
END $$;
CREATE TRIGGER record_case AFTER INSERT OR UPDATE ON staff.requests FOR EACH ROW EXECUTE FUNCTION staff.record_event();

-- Update without handing the former reviewer a post-transfer projection.
CREATE FUNCTION staff.advance(subject uuid,expected bigint,command text,result text,prior text,note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE staff.requests r SET version=version+1,changed_at=clock_timestamp(),state=result,resume=prior,
   action=command,explanation=note,escalated=(escalated OR command='escalate'),
   reviewer=CASE WHEN command IN ('escalate','reopen')
     THEN staff.recipient(requester,kind,escalated OR command='escalate') ELSE reviewer END
 WHERE r.workspace_id=org.scope() AND r.id=subject AND r.version=expected AND
   ((requester=org.actor() AND command IN ('answer','withdraw','reopen')) OR
    (reviewer=org.actor() AND staff.eligible(org.actor()) AND command IN ('ask','start','escalate','resolve','approve','decline')));
 RETURN FOUND;
END $$;

-- The Admin can compare and apply routing changes without reading other people's cases.
CREATE FUNCTION staff.plan_routes(ops uuid,sub uuid,apply_change boolean)
RETURNS TABLE(moved bigint,blocked bigint,token text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM org.memberships m JOIN org.roles r ON m.workspace_id=r.workspace_id AND m.role_id=r.id
   WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.key='admin')
  OR NOT staff.eligible(ops) OR (sub IS NOT NULL AND (ops=sub OR NOT staff.eligible(sub))) THEN
   RETURN;
 END IF;
 WITH affected AS (SELECT r.id,r.version,r.reviewer,staff.route(r.requester,r.kind,r.escalated,ops,sub) AS destination
    FROM staff.requests r WHERE r.workspace_id=org.scope() AND r.state IN ('Pending','Submitted','In review','Needs information'))
 SELECT count(*),count(*) FILTER(WHERE destination IS NULL),
   encode(sha256(convert_to(coalesce(string_agg(id::text||'/'||version::text||'/'||destination::text,',' ORDER BY id),''),'UTF8')),'hex')
 INTO moved,blocked,token FROM affected WHERE destination IS DISTINCT FROM reviewer;
 IF apply_change AND blocked=0 THEN
   INSERT INTO org.routing_settings(workspace_id,operations,substitute) VALUES(org.scope(),ops,sub)
    ON CONFLICT(workspace_id) DO UPDATE SET operations=ops,substitute=sub,version=org.routing_settings.version+1;
   UPDATE staff.requests r SET reviewer=staff.route(r.requester,r.kind,r.escalated,ops,sub),version=r.version+1,
      changed_at=clock_timestamp(),action='transfer',explanation=NULL
   WHERE r.workspace_id=org.scope() AND r.state IN ('Pending','Submitted','In review','Needs information')
      AND r.reviewer IS DISTINCT FROM staff.route(r.requester,r.kind,r.escalated,ops,sub);
 END IF;
 RETURN NEXT;
END $$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA staff FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff.eligible(uuid),staff.route(uuid,text,boolean,uuid,uuid),
 staff.recipient(uuid,text,boolean),staff.advance(uuid,bigint,text,text,text,text),staff.plan_routes(uuid,uuid,boolean) TO khp_api;

CREATE VIEW staff.inbox WITH (security_invoker=true) AS
 SELECT n.id,n.conversation_id,n.message_id,NULL::uuid AS case_id,n.created_at,n.read_at,m.author
 FROM chat.notifications n JOIN chat.messages m ON m.workspace_id=n.workspace_id AND m.id=n.message_id
 WHERE n.dismissed_at IS NULL AND m.retracted_at IS NULL
 UNION ALL
 SELECT a.id,NULL::uuid,NULL::uuid,a.case_id,a.created_at,a.read_at,a.author
 FROM staff.alerts a WHERE a.dismissed_at IS NULL;
GRANT SELECT ON staff.inbox TO khp_api;
