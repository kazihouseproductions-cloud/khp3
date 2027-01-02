CREATE SCHEMA finance;
GRANT USAGE ON SCHEMA finance TO khp_api,khp_worker;

CREATE TABLE finance.cashbooks(
 workspace_id uuid PRIMARY KEY REFERENCES org.workspaces,account_id uuid NOT NULL UNIQUE REFERENCES auth.accounts,
 version bigint NOT NULL DEFAULT 1 CHECK(version>0),last_number bigint NOT NULL DEFAULT 0 CHECK(last_number>=0),
 bound_at timestamptz NOT NULL DEFAULT now(),UNIQUE(workspace_id,account_id)
);
CREATE TABLE finance.cash_entries(
 workspace_id uuid NOT NULL REFERENCES finance.cashbooks,id uuid NOT NULL DEFAULT gen_random_uuid(),
 number bigint NOT NULL CHECK(number>0),revision bigint NOT NULL,entry_date date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('Income','Expense')),category varchar(52) NOT NULL,note varchar(160) NOT NULL,
 amount numeric(18,2) NOT NULL CHECK(amount>0 AND amount<=10000000000),
 created_at timestamptz NOT NULL DEFAULT now(), actor uuid NOT NULL,
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,number),UNIQUE(workspace_id,revision),
 CHECK(entry_date <= (created_at AT TIME ZONE 'Asia/Dhaka')::date),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE INDEX cash_dates ON finance.cash_entries(workspace_id,entry_date DESC,number DESC);
CREATE TABLE finance.cash_voids(
 workspace_id uuid NOT NULL,entry_id uuid NOT NULL,actor uuid NOT NULL,
 reason varchar(160) NOT NULL CHECK(length(trim(reason))>0),revision bigint NOT NULL,
 voided_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,entry_id),UNIQUE(workspace_id,revision),
 FOREIGN KEY(workspace_id,entry_id) REFERENCES finance.cash_entries,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE finance.cash_exports(
 workspace_id uuid NOT NULL,account_id uuid NOT NULL,session_id uuid NOT NULL REFERENCES auth.sessions,
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 storage_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),revision bigint NOT NULL,
 date_from date,date_to date,category varchar(52),kind text CHECK(kind IN ('Income','Expense')),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','ready','failed','expired')),
 byte_count bigint CHECK(byte_count>0), CHECK(state<>'ready' OR byte_count IS NOT NULL),
 FOREIGN KEY(workspace_id,account_id) REFERENCES finance.cashbooks(workspace_id,account_id)
);
CREATE INDEX cash_queue ON finance.cash_exports(state,created_at);
ALTER TABLE finance.cashbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.cash_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.cash_voids ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.cash_exports ENABLE ROW LEVEL SECURITY;

CREATE POLICY owner_only ON finance.cashbooks TO khp_api USING(
 workspace_id=org.scope() AND EXISTS(SELECT 1 FROM auth.accounts a
 WHERE a.id=account_id AND a.person_id=org.actor() AND a.protected AND NOT a.suspended));
CREATE POLICY owner_only ON finance.cash_entries TO khp_api USING(
 workspace_id=org.scope() AND actor=org.actor() AND EXISTS(SELECT 1 FROM finance.cashbooks));
CREATE POLICY owner_only ON finance.cash_voids TO khp_api USING(
 workspace_id=org.scope() AND actor=org.actor() AND EXISTS(SELECT 1 FROM finance.cashbooks));
CREATE POLICY owner_only ON finance.cash_exports TO khp_api USING(
 workspace_id=org.scope() AND EXISTS(SELECT 1 FROM finance.cashbooks));
CREATE POLICY worker ON finance.cash_exports TO khp_worker USING(true);
GRANT SELECT,UPDATE(version,last_number) ON finance.cashbooks TO khp_api;
GRANT SELECT,INSERT ON finance.cash_entries,finance.cash_voids TO khp_api;
GRANT SELECT,INSERT(workspace_id,account_id,session_id,revision,date_from,date_to,category,kind)
 ON finance.cash_exports TO khp_api;
GRANT SELECT,UPDATE(state,byte_count) ON finance.cash_exports TO khp_worker;

-- Only release a pinned job while the verified owner's requesting session is active.
CREATE FUNCTION finance.live_export(job uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM finance.cash_exports x
  JOIN auth.accounts a ON a.id=x.account_id
  JOIN auth.sessions s ON s.id=x.session_id AND s.account_id=a.id
  JOIN org.memberships m ON m.workspace_id=x.workspace_id AND m.person_id=a.person_id
  WHERE x.id=job AND x.expires_at>statement_timestamp() AND a.protected AND NOT a.suspended AND m.active
   AND s.revoked_at IS NULL AND NOT s.restricted AND s.expires_at>statement_timestamp()
   AND s.generation=a.generation AND s.credential_version=a.credential_version)
$$;
CREATE FUNCTION finance.export_rows(job uuid)
RETURNS TABLE(number bigint,entry_date date,kind text,category text,note text,amount text,reason text)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT e.number,e.entry_date,e.kind,e.category::text,e.note::text,e.amount::text,v.reason::text
 FROM finance.cash_exports x JOIN finance.cash_entries e ON e.workspace_id=x.workspace_id AND e.revision<=x.revision
 LEFT JOIN finance.cash_voids v ON v.workspace_id=e.workspace_id AND v.entry_id=e.id AND v.revision<=x.revision
 WHERE x.id=job AND x.state='queued' AND finance.live_export(job)
  AND (x.date_from IS NULL OR e.entry_date>=x.date_from) AND (x.date_to IS NULL OR e.entry_date<=x.date_to)
  AND (x.category IS NULL OR x.category=e.category) AND (x.kind IS NULL OR x.kind=e.kind)
 ORDER BY e.entry_date DESC,e.number DESC LIMIT 10001
$$;
CREATE FUNCTION finance.discard_export() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.state IN ('expired','failed') AND NEW.state<>OLD.state THEN
   INSERT INTO media.discards(area,key) VALUES ('objects',OLD.storage_key) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER expire_cash AFTER UPDATE OF state ON finance.cash_exports
 FOR EACH ROW EXECUTE FUNCTION finance.discard_export();
REVOKE EXECUTE ON FUNCTION finance.live_export(uuid),finance.export_rows(uuid),finance.discard_export() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION finance.live_export(uuid),finance.export_rows(uuid) TO khp_worker;
