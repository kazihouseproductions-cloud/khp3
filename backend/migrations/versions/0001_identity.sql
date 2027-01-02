CREATE EXTENSION IF NOT EXISTS btree_gist;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA auth;
CREATE SCHEMA org;
CREATE SCHEMA ops;
GRANT USAGE ON SCHEMA auth, org, ops TO khp_api;
CREATE TABLE org.workspaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), singleton boolean UNIQUE NOT NULL DEFAULT true CHECK (singleton),
 label varchar(120) NOT NULL, policy bigint NOT NULL DEFAULT 1 CHECK(policy>0),
 roots bigint NOT NULL DEFAULT 1 CHECK(roots>0), event_no bigint NOT NULL DEFAULT 0
);
CREATE TABLE org.people (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), display_name varchar(120) NOT NULL,
 introduction varchar(3000) NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth.installation (
 workspace_id uuid PRIMARY KEY REFERENCES org.workspaces, first_person uuid NOT NULL REFERENCES org.people,
 initialized_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth.accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person_id uuid UNIQUE NOT NULL REFERENCES org.people,
 suspended boolean NOT NULL DEFAULT false, protected boolean NOT NULL DEFAULT false,
 generation bigint NOT NULL DEFAULT 1, credential_version bigint NOT NULL DEFAULT 1,
 version bigint NOT NULL DEFAULT 1 CHECK(version>0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth.usernames (
 name_key varchar(512) PRIMARY KEY, username varchar(120) NOT NULL,
 account_id uuid NOT NULL REFERENCES auth.accounts, retired_at timestamptz
);
CREATE UNIQUE INDEX one_current_name ON auth.usernames(account_id) WHERE retired_at IS NULL;
CREATE TABLE auth.contacts (
 person_id uuid PRIMARY KEY REFERENCES org.people, email varchar(254), verified boolean NOT NULL DEFAULT false
);
CREATE TABLE auth.credentials (
 account_id uuid PRIMARY KEY REFERENCES auth.accounts, verifier text NOT NULL,
 temporary boolean NOT NULL, issued_by uuid NOT NULL REFERENCES org.people,
 issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, exchanged_at timestamptz,
 CHECK(temporary = (expires_at IS NOT NULL)), CHECK(temporary OR exchanged_at IS NULL)
);
CREATE TABLE auth.sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_digest bytea NOT NULL UNIQUE CHECK(octet_length(token_digest)=32),
 account_id uuid NOT NULL REFERENCES auth.accounts, generation bigint NOT NULL, credential_version bigint NOT NULL,
 restricted boolean NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(),
 last_used_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, absolute_end timestamptz NOT NULL,
 revoked_at timestamptz, version bigint NOT NULL DEFAULT 1, CHECK(expires_at<=absolute_end)
);
CREATE INDEX active_sessions ON auth.sessions(account_id,expires_at) WHERE revoked_at IS NULL;
CREATE TABLE auth.throttles (
 bucket bytea PRIMARY KEY, failures int NOT NULL DEFAULT 0, started timestamptz NOT NULL DEFAULT now(),
 retry_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE org.roles (
 workspace_id uuid NOT NULL REFERENCES org.workspaces, id uuid DEFAULT gen_random_uuid(),
 key varchar(64) NOT NULL, label varchar(64) NOT NULL, all_projects boolean NOT NULL,
 manage boolean NOT NULL, share boolean NOT NULL, approve boolean NOT NULL, supervise boolean NOT NULL,
 attendance boolean NOT NULL, PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,key), CHECK(NOT approve OR manage)
);
CREATE TABLE org.teams (
 workspace_id uuid NOT NULL REFERENCES org.workspaces, id uuid DEFAULT gen_random_uuid(),
 name varchar(120) NOT NULL, kind text NOT NULL CHECK(kind IN ('department','group')),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,name)
);
CREATE TABLE org.memberships (
 workspace_id uuid NOT NULL REFERENCES org.workspaces, person_id uuid NOT NULL REFERENCES org.people,
 role_id uuid NOT NULL, active boolean NOT NULL DEFAULT true, title varchar(120) NOT NULL DEFAULT '',
 department_id uuid, PRIMARY KEY(workspace_id,person_id),
 FOREIGN KEY(workspace_id,department_id) REFERENCES org.teams, FOREIGN KEY(workspace_id,role_id) REFERENCES org.roles
);
CREATE TABLE org.team_members (
 workspace_id uuid NOT NULL, team_id uuid NOT NULL, person_id uuid NOT NULL, lead boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,team_id,person_id), FOREIGN KEY(workspace_id,team_id) REFERENCES org.teams,
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships
);
ALTER TABLE org.memberships ADD FOREIGN KEY(workspace_id,department_id,person_id)
 REFERENCES org.team_members DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX teams_by_person ON org.team_members(workspace_id,person_id);
CREATE TABLE org.reporting_lines (
 workspace_id uuid NOT NULL, person_id uuid NOT NULL, supervisor_id uuid NOT NULL, effective daterange NOT NULL,
 CHECK(person_id<>supervisor_id AND NOT isempty(effective)),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships, FOREIGN KEY(workspace_id,supervisor_id) REFERENCES org.memberships,
 EXCLUDE USING gist(workspace_id WITH =, person_id WITH =, effective WITH &&)
);
CREATE INDEX reports_by_supervisor ON org.reporting_lines(workspace_id,supervisor_id);
CREATE TABLE org.work_modes (
 workspace_id uuid NOT NULL, person_id uuid NOT NULL, mode text NOT NULL CHECK(mode IN ('Studio','WFH','Remote')),
 effective daterange NOT NULL CHECK(NOT isempty(effective)), FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 EXCLUDE USING gist(workspace_id WITH =,person_id WITH =,effective WITH &&)
);
CREATE TABLE ops.command_reviews (
 workspace_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(), actor uuid NOT NULL,
 session_id uuid NOT NULL REFERENCES auth.sessions, kind varchar(64) NOT NULL,
 proposal jsonb NOT NULL, impact jsonb NOT NULL, policy bigint NOT NULL, consumed_at timestamptz,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 PRIMARY KEY(workspace_id,id), FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE ops.command_receipts (
 workspace_id uuid NOT NULL, actor uuid NOT NULL, request_id uuid NOT NULL,
 operation varchar(64) NOT NULL, fingerprint bytea NOT NULL, result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,actor,request_id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE ops.outbox (
 workspace_id uuid NOT NULL REFERENCES org.workspaces, sequence bigint NOT NULL, id uuid UNIQUE DEFAULT gen_random_uuid(),
 kind varchar(64) NOT NULL, actor uuid NOT NULL, subject uuid, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,sequence), FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE ops.audit_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid REFERENCES org.workspaces, actor uuid REFERENCES org.people,
 action varchar(80) NOT NULL, outcome varchar(64) NOT NULL, target uuid, request_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), reason varchar(500)
);
CREATE INDEX audit_time ON ops.audit_log(workspace_id,created_at,id);
CREATE FUNCTION org.scope() RETURNS uuid LANGUAGE sql STABLE AS
 $$SELECT nullif(current_setting('khp.workspace',true),'')::uuid$$;
CREATE FUNCTION org.actor() RETURNS uuid LANGUAGE sql STABLE AS
 $$SELECT nullif(current_setting('khp.actor',true),'')::uuid$$;
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['org.roles','org.teams','org.team_members','org.memberships','org.work_modes',
 'org.reporting_lines','ops.outbox','ops.command_reviews','ops.command_receipts']::regclass[]
 LOOP
   EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
   EXECUTE 'CREATE POLICY scope ON '||rel||' USING (workspace_id=org.scope()) WITH CHECK (workspace_id=org.scope())';
 END LOOP;
END $$;
CREATE POLICY own ON ops.command_reviews AS RESTRICTIVE USING(actor=org.actor()) WITH CHECK(actor=org.actor());
CREATE POLICY own ON ops.command_receipts AS RESTRICTIVE USING(actor=org.actor()) WITH CHECK(actor=org.actor());
GRANT SELECT ON auth.installation,org.roles TO khp_api;
GRANT SELECT, UPDATE ON org.workspaces TO khp_api;
GRANT SELECT,INSERT,UPDATE ON auth.sessions,auth.credentials,auth.usernames,auth.accounts,auth.throttles,
 org.memberships,org.team_members,org.teams,org.people,org.reporting_lines,org.work_modes,ops.command_reviews TO khp_api;
GRANT INSERT ON auth.contacts TO khp_api;
GRANT SELECT,INSERT ON ops.audit_log,ops.outbox,ops.command_receipts TO khp_api;
