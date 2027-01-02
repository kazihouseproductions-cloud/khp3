-- Effective project visibility is set by the same policy service as tasks and files.
CREATE TABLE finance.project_ledgers(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 PRIMARY KEY(workspace_id,project_id),FOREIGN KEY(workspace_id,project_id) REFERENCES space.projects
);
INSERT INTO finance.project_ledgers(workspace_id,project_id) SELECT workspace_id,id FROM space.projects;
CREATE FUNCTION finance.create_ledger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO finance.project_ledgers(workspace_id,project_id) VALUES(NEW.workspace_id,NEW.id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.create_ledger() FROM PUBLIC;
CREATE TRIGGER ledger_created AFTER INSERT ON space.projects FOR EACH ROW EXECUTE FUNCTION finance.create_ledger();

CREATE TABLE finance.cost_grants(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,person_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 issuer uuid NOT NULL,access text NOT NULL CHECK(access IN ('summary','review')),valid daterange NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz,revoked_by uuid,
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,FOREIGN KEY(workspace_id,issuer) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,revoked_by) REFERENCES org.memberships,CHECK(issuer<>person_id AND NOT isempty(valid)),
 CHECK((revoked_by IS NULL)=(revoked_at IS NULL))
);
CREATE UNIQUE INDEX active_cost_grant ON finance.cost_grants(workspace_id,project_id,person_id) WHERE revoked_at IS NULL;
CREATE FUNCTION finance.cost_level(project uuid) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT CASE WHEN r.key IN ('admin','executive') THEN 3 WHEN g.access='review' THEN 2
   WHEN g.access='summary' THEN 1 ELSE 0 END
   FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
   JOIN auth.accounts a ON a.person_id=m.person_id
   LEFT JOIN finance.cost_grants g ON g.workspace_id=m.workspace_id AND g.person_id=m.person_id AND g.project_id=project
     AND g.revoked_at IS NULL AND g.valid @> (statement_timestamp() AT TIME ZONE 'Asia/Dhaka')::date
   WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND NOT a.suspended
     AND project=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])),-1)
$$;
REVOKE ALL ON FUNCTION finance.cost_level(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION finance.cost_level(uuid) TO khp_api;

CREATE TABLE finance.ledger_events(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,revision bigint NOT NULL CHECK(revision>1),actor uuid NOT NULL,
 request_id uuid NOT NULL,operation varchar(64) NOT NULL,subject uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,project_id,revision),UNIQUE(workspace_id,actor,request_id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE finance.budgets(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,revision bigint NOT NULL,id uuid DEFAULT gen_random_uuid(),
 actor uuid NOT NULL,reason varchar(500) NOT NULL,effective date NOT NULL,ceiling numeric(18,2) NOT NULL CHECK(ceiling>=0),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,project_id,revision),UNIQUE(workspace_id,id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE finance.budget_requests(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,requester uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 version bigint NOT NULL DEFAULT 1,amount numeric(18,2) NOT NULL CHECK(amount>0),starts date NOT NULL,ends date NOT NULL,
 purpose varchar(500) NOT NULL,state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','declined')),
 reviewer uuid,reason varchar(500),decided_at timestamptz,budget_revision bigint,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,
 FOREIGN KEY(workspace_id,requester) REFERENCES org.memberships,FOREIGN KEY(workspace_id,reviewer) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,project_id,budget_revision) REFERENCES finance.budgets,
 CHECK(starts<=ends AND requester<>reviewer),CHECK((state='accepted')=(budget_revision IS NOT NULL)),
 CHECK((state='pending' AND version=1 AND num_nonnulls(reviewer,reason,decided_at)=0)
    OR (state<>'pending' AND version=2 AND num_nonnulls(reviewer,reason,decided_at)=3))
);
CREATE INDEX pending_budget ON finance.budget_requests(workspace_id,project_id,state,requester);
CREATE TABLE finance.claims(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),claimant uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('item','service')),item varchar(120) NOT NULL,day date NOT NULL,
 quantity numeric(16,4) NOT NULL CHECK(quantity>0),unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),
 amount numeric(18,2) NOT NULL CHECK(amount=round(quantity*unit_price,2)),
 revision bigint NOT NULL,version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','declined')),reversed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,project_id,id),UNIQUE(workspace_id,id),UNIQUE(workspace_id,project_id,id,claimant),
 FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,FOREIGN KEY(workspace_id,claimant) REFERENCES org.memberships,
 CHECK(NOT reversed OR state='accepted'),CHECK((state='pending')=(version=1))
);
CREATE INDEX claim_review ON finance.claims(workspace_id,project_id,state,day);
CREATE INDEX claim_owner ON finance.claims(workspace_id,claimant,created_at DESC);
CREATE TABLE finance.claim_decisions(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,claim_id uuid NOT NULL,claimant uuid NOT NULL,reviewer uuid NOT NULL,
 decision text NOT NULL CHECK(decision IN ('accepted','declined')),reason varchar(500) NOT NULL,
 revision bigint NOT NULL,decided_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,claim_id),
 FOREIGN KEY(workspace_id,project_id,claim_id,claimant) REFERENCES finance.claims(workspace_id,project_id,id,claimant),
 FOREIGN KEY(workspace_id,reviewer) REFERENCES org.memberships,CHECK(claimant<>reviewer)
);
ALTER TABLE work.tasks ADD UNIQUE(workspace_id,project_id,id);
CREATE TABLE finance.estimates(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),task_id uuid NOT NULL,
 actor uuid NOT NULL,quantity numeric(16,4) NOT NULL CHECK(quantity>0),unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),
 unit text NOT NULL CHECK(unit IN ('hour','day','item','service')),amount numeric(18,2) NOT NULL CHECK(amount=round(quantity*unit_price,2)),
 reason varchar(500) NOT NULL,revision bigint NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,UNIQUE(workspace_id,project_id,revision)
);
CREATE INDEX forecast_by_task ON finance.estimates(workspace_id,project_id,task_id,revision DESC);
CREATE TABLE finance.labor_rates(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),person_id uuid NOT NULL,
 actor uuid NOT NULL,unit text NOT NULL CHECK(unit IN ('hour','day')),unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),
 valid daterange NOT NULL CHECK(NOT isempty(valid)),revision bigint NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,project_id,id),FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 EXCLUDE USING gist(workspace_id WITH =,project_id WITH =,person_id WITH =,unit WITH =,valid WITH &&)
);
CREATE TABLE finance.ledger_entries(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),actor uuid NOT NULL,revision bigint NOT NULL,
 kind text NOT NULL CHECK(kind IN ('claim','labor','reversal')),day date NOT NULL,request_id uuid NOT NULL,
 person_id uuid,claim_id uuid,task_id uuid,unit text CHECK(unit IN ('hour','day')),quantity numeric(16,4) CHECK(quantity>0),
 rate_id uuid,unit_price numeric(18,4) CHECK(unit_price>=0),amount numeric(18,2),original_id uuid,reason varchar(500),
 recorded_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,project_id,id),UNIQUE(workspace_id,project_id,revision),
 UNIQUE(workspace_id,actor,request_id),UNIQUE(workspace_id,claim_id),UNIQUE(workspace_id,original_id),
 FOREIGN KEY(workspace_id,project_id) REFERENCES finance.project_ledgers,FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,FOREIGN KEY(workspace_id,project_id,claim_id) REFERENCES finance.claims,
 FOREIGN KEY(workspace_id,project_id,task_id) REFERENCES work.tasks(workspace_id,project_id,id),
 FOREIGN KEY(workspace_id,project_id,rate_id) REFERENCES finance.labor_rates,
 FOREIGN KEY(workspace_id,project_id,original_id) REFERENCES finance.ledger_entries,
 CHECK((kind='claim')=(claim_id IS NOT NULL) AND (kind='labor')=(task_id IS NOT NULL) AND (kind='reversal')=(original_id IS NOT NULL)),
 CHECK((kind='reversal' AND reason IS NOT NULL AND (amount<=0 OR amount IS NULL)) OR
   (kind<>'reversal' AND person_id IS NOT NULL AND quantity IS NOT NULL AND
    ((amount IS NULL AND kind='labor' AND rate_id IS NULL AND unit_price IS NULL)
     OR (amount IS NOT NULL AND unit_price IS NOT NULL AND amount=round(quantity*unit_price,2)))))
);
CREATE INDEX ledger_day ON finance.ledger_entries(workspace_id,project_id,day,revision);

-- Receipt uploads are not media.files and cannot be discovered or used as ordinary evidence.
ALTER TABLE media.upload_sessions ADD COLUMN purpose text NOT NULL DEFAULT 'file'
 CHECK(purpose IN ('file','receipt') AND (purpose='file' OR target_file IS NULL));
CREATE TABLE finance.receipt_objects(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,space_id uuid NOT NULL,owner_id uuid NOT NULL,upload_id uuid NOT NULL,
 version_id uuid NOT NULL DEFAULT gen_random_uuid(),name varchar(240) NOT NULL,claim_id uuid,storage_key uuid NOT NULL UNIQUE,
 sha256 bytea NOT NULL CHECK(octet_length(sha256)=32),byte_count bigint NOT NULL CHECK(byte_count BETWEEN 1 AND 2000000000),
 PRIMARY KEY(workspace_id,version_id),UNIQUE(workspace_id,upload_id),
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,space_id,upload_id) REFERENCES media.upload_sessions(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,project_id,claim_id,owner_id) REFERENCES finance.claims(workspace_id,project_id,id,claimant)
);
CREATE INDEX claim_evidence ON finance.receipt_objects(workspace_id,claim_id);
CREATE OR REPLACE FUNCTION media.release_candidate() RETURNS trigger LANGUAGE plpgsql
 SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
    IF OLD.fence IS NOT NULL AND NEW.fence IS NULL
        AND NOT EXISTS(SELECT FROM media.file_versions WHERE storage_key=OLD.fence)
        AND NOT EXISTS(SELECT FROM finance.receipt_objects WHERE storage_key=OLD.fence)
        AND NOT EXISTS(SELECT FROM media.upload_sessions WHERE workspace_id=NEW.workspace_id
            AND id=NEW.upload_id AND failure='quarantined') THEN
        INSERT INTO media.discards(area,key) VALUES ('objects',OLD.fence) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END $$;

DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['finance.project_ledgers','finance.ledger_events','finance.budget_requests','finance.claims',
   'finance.claim_decisions','finance.cost_grants','finance.receipt_objects','finance.ledger_entries','finance.budgets',
   'finance.estimates','finance.labor_rates']::regclass[] LOOP
   EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
   EXECUTE 'CREATE POLICY boundary ON '||rel||' AS RESTRICTIVE TO khp_api USING(workspace_id=org.scope() AND finance.cost_level(project_id)>=0)';
 END LOOP;
 FOREACH rel IN ARRAY ARRAY['finance.labor_rates','finance.budgets','finance.estimates']::regclass[] LOOP
   EXECUTE 'CREATE POLICY details ON '||rel||' FOR SELECT TO khp_api USING(finance.cost_level(project_id)>=2)';
   EXECUTE 'CREATE POLICY manager ON '||rel||' FOR INSERT TO khp_api WITH CHECK(finance.cost_level(project_id)=3 AND actor=org.actor())';
 END LOOP;
END $$;
CREATE POLICY visible ON finance.project_ledgers TO khp_api USING(true);
CREATE POLICY cost_admin ON finance.cost_grants TO khp_api USING(EXISTS(
 SELECT FROM org.memberships m JOIN org.roles r ON r.workspace_id=m.workspace_id AND r.id=m.role_id
 WHERE m.workspace_id=org.scope() AND m.person_id=org.actor() AND m.active AND r.key='admin'));
CREATE POLICY events ON finance.ledger_events FOR INSERT TO khp_api WITH CHECK(actor=org.actor());
CREATE POLICY claimant ON finance.claims FOR SELECT TO khp_api USING(claimant=org.actor() OR finance.cost_level(project_id)>=2);
CREATE POLICY submit ON finance.claims FOR INSERT TO khp_api WITH CHECK(claimant=org.actor() AND state='pending');
CREATE POLICY decide ON finance.claims FOR UPDATE TO khp_api USING(finance.cost_level(project_id)>=2 AND claimant<>org.actor());
CREATE POLICY claimant ON finance.claim_decisions FOR SELECT TO khp_api USING(claimant=org.actor() OR finance.cost_level(project_id)>=2);
CREATE POLICY decide ON finance.claim_decisions FOR INSERT TO khp_api WITH CHECK(finance.cost_level(project_id)>=2 AND reviewer=org.actor());
CREATE POLICY applicant ON finance.budget_requests FOR SELECT TO khp_api USING(requester=org.actor() OR finance.cost_level(project_id)=3);
CREATE POLICY submit ON finance.budget_requests FOR INSERT TO khp_api WITH CHECK(requester=org.actor() AND state='pending');
CREATE POLICY decide ON finance.budget_requests FOR UPDATE TO khp_api USING(finance.cost_level(project_id)=3 AND requester<>org.actor())
 WITH CHECK(finance.cost_level(project_id)=3 AND reviewer=org.actor());
CREATE POLICY details ON finance.ledger_entries FOR SELECT TO khp_api USING(finance.cost_level(project_id)>=2);
CREATE POLICY post ON finance.ledger_entries FOR INSERT TO khp_api WITH CHECK(actor=org.actor() AND finance.cost_level(project_id)>=2
   AND (kind<>'labor' OR finance.cost_level(project_id)=3));
CREATE POLICY evidence ON finance.receipt_objects FOR SELECT TO khp_api
 USING(owner_id=org.actor() OR (claim_id IS NOT NULL AND finance.cost_level(project_id)>=2));
CREATE POLICY bind ON finance.receipt_objects FOR UPDATE TO khp_api
 USING(owner_id=org.actor() AND claim_id IS NULL) WITH CHECK(owner_id=org.actor() AND claim_id IS NOT NULL);
CREATE POLICY scanned ON finance.receipt_objects FOR INSERT TO khp_worker WITH CHECK(workspace_id=org.scope()
 AND owner_id=org.actor() AND claim_id IS NULL AND EXISTS(SELECT FROM media.upload_sessions u
  WHERE u.workspace_id=org.scope() AND u.id=upload_id AND u.purpose='receipt' AND u.state='verifying'));
GRANT INSERT ON finance.receipt_objects TO khp_worker;
GRANT SELECT,UPDATE(version) ON finance.project_ledgers TO khp_api;
GRANT SELECT,INSERT,UPDATE(revoked_at,revoked_by) ON finance.cost_grants TO khp_api;
GRANT SELECT,INSERT,UPDATE(state,version,reversed) ON finance.claims TO khp_api;
GRANT SELECT,INSERT,UPDATE(state,version,reviewer,decided_at,reason,budget_revision) ON finance.budget_requests TO khp_api;
GRANT INSERT ON finance.ledger_events TO khp_api;
GRANT SELECT,UPDATE(claim_id) ON finance.receipt_objects TO khp_api;
GRANT SELECT,INSERT ON finance.budgets,finance.estimates,finance.claim_decisions,finance.labor_rates,finance.ledger_entries TO khp_api;

CREATE VIEW finance.journal WITH (security_invoker=true) AS
 SELECT c.workspace_id,c.project_id,coalesce(e.id,c.id) id,coalesce(d.revision,c.revision) revision,
    'claim'::text kind,CASE WHEN c.reversed THEN 'reversed' ELSE c.state END state,c.day,
    coalesce(d.reviewer,c.claimant) actor,coalesce(d.decided_at,c.created_at) recorded_at,
    c.item::text label,c.claimant person_id,NULL::uuid task_id,NULL::uuid original_id,NULL::uuid rate_id,c.kind unit,
    c.quantity,c.unit_price,c.amount,c.id claim_id,e.request_id
 FROM finance.claims c LEFT JOIN finance.claim_decisions d ON d.workspace_id=c.workspace_id AND d.claim_id=c.id
 LEFT JOIN finance.ledger_entries e ON e.workspace_id=c.workspace_id AND e.claim_id=c.id
 WHERE finance.cost_level(c.project_id)>=2
 UNION ALL
 SELECT e.workspace_id,e.project_id,e.id,e.revision,e.kind,
   CASE WHEN r.id IS NULL THEN 'posted' ELSE 'reversed' END,e.day,e.actor,e.recorded_at,
   coalesce(e.reason,'Labor'),e.person_id,e.task_id,e.original_id,e.rate_id,e.unit,e.quantity,e.unit_price,e.amount,NULL,e.request_id
 FROM finance.ledger_entries e LEFT JOIN finance.ledger_entries r ON r.workspace_id=e.workspace_id AND r.original_id=e.id
 WHERE e.kind IN ('labor','reversal')
 UNION ALL
 SELECT workspace_id,project_id,id,revision,'budget','posted',effective,actor,created_at,reason,NULL,NULL,NULL,NULL,NULL,NULL,NULL,ceiling,NULL,NULL
 FROM finance.budgets
 UNION ALL
 SELECT workspace_id,project_id,id,revision,'estimate','posted',(created_at AT TIME ZONE 'Asia/Dhaka')::date,
    actor,created_at,reason,NULL,task_id,NULL,NULL,unit,quantity,unit_price,amount,NULL,NULL
 FROM finance.estimates;
GRANT SELECT ON finance.journal TO khp_api;

CREATE FUNCTION finance.totals(p uuid,a date,b date,as_of date)
 RETURNS TABLE(ceiling text,forecast text,pending text,posted text,unpriced bigint)
 LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT
  (SELECT ceiling::text FROM finance.budgets WHERE workspace_id=org.scope() AND project_id=p AND effective<=as_of
   ORDER BY effective DESC,revision DESC LIMIT 1),
  (SELECT coalesce(sum(last_price.amount),0.00)::text FROM
    (SELECT DISTINCT ON (task_id) task_id,amount FROM finance.estimates
     WHERE workspace_id=org.scope() AND project_id=p AND (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN a AND b
     ORDER BY task_id,revision DESC) last_price),
  (SELECT coalesce(sum(amount),0.00)::text FROM finance.claims WHERE workspace_id=org.scope()
   AND project_id=p AND state='pending' AND day BETWEEN a AND b),
  (SELECT coalesce(sum(amount),0.00)::text FROM finance.ledger_entries WHERE workspace_id=org.scope()
   AND project_id=p AND day BETWEEN a AND b),
  (SELECT count(*) FROM finance.ledger_entries e WHERE workspace_id=org.scope() AND project_id=p AND day BETWEEN a AND b
    AND kind='labor' AND amount IS NULL AND NOT EXISTS(SELECT FROM finance.ledger_entries r
      WHERE r.workspace_id=e.workspace_id AND r.original_id=e.id))
 WHERE finance.cost_level(p)>=1 AND a<=b
$$;
REVOKE ALL ON FUNCTION finance.totals(uuid,date,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION finance.totals(uuid,date,date,date) TO khp_api;
