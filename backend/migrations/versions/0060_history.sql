-- Historical evidence is operator-only. No grants to API, worker, collector or models.
CREATE TABLE attendance.history_snapshots(
 workspace_id uuid NOT NULL REFERENCES org.workspaces,id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source text NOT NULL CHECK(source='workspace'),exported_at timestamptz NOT NULL,
 digest bytea NOT NULL CHECK(octet_length(digest)=32),counts jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,source,digest),UNIQUE(workspace_id,id)
);
CREATE TABLE attendance.source_files(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES org.workspaces,
 dataset text NOT NULL CHECK(dataset IN ('accounts','workplaces','access','memberships','bindings','settings','punches','reviews','overrides')),
 digest bytea NOT NULL CHECK(octet_length(digest)=32),row_count int NOT NULL CHECK(row_count>=0),
 UNIQUE(workspace_id,dataset,digest), UNIQUE(workspace_id,id,dataset)
);
CREATE TABLE attendance.snapshot_files(
 workspace_id uuid NOT NULL,snapshot uuid NOT NULL,file_id uuid NOT NULL,dataset text NOT NULL,
 PRIMARY KEY(snapshot,dataset),FOREIGN KEY(workspace_id,snapshot) REFERENCES attendance.history_snapshots(workspace_id,id),
 FOREIGN KEY(workspace_id,file_id,dataset) REFERENCES attendance.source_files(workspace_id,id,dataset)
);
CREATE TABLE attendance.source_rows(
 file_id uuid NOT NULL REFERENCES attendance.source_files,workplace text NOT NULL,legacy_id text NOT NULL,
 ordinal int NOT NULL CHECK(ordinal>0),payload jsonb NOT NULL,
 PRIMARY KEY(file_id,workplace,legacy_id),UNIQUE(file_id,ordinal)
);
CREATE TABLE attendance.reconciliation(
 snapshot uuid NOT NULL REFERENCES attendance.history_snapshots, dataset text NOT NULL,
 workplace text NOT NULL,legacy_id text NOT NULL,account_key text,issues text[] NOT NULL,
 physical_office text,raw_local timestamp,instant timestamptz,canonical_source text,
 PRIMARY KEY(snapshot,dataset,workplace,legacy_id), FOREIGN KEY(snapshot,dataset) REFERENCES attendance.snapshot_files,
 CHECK(instant=raw_local AT TIME ZONE 'Asia/Dhaka')
);
CREATE INDEX suspect_times ON attendance.reconciliation(snapshot,physical_office,raw_local) WHERE dataset='punches';
CREATE TABLE attendance.source_people(
 workspace_id uuid NOT NULL,source_id text NOT NULL,person_id uuid NOT NULL,snapshot uuid NOT NULL,
 linked_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,source_id),UNIQUE(workspace_id,person_id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,snapshot) REFERENCES attendance.history_snapshots(workspace_id,id)
);
CREATE VIEW attendance.history_evidence WITH(security_invoker=true) AS
 SELECT f.workspace_id,f.snapshot,f.dataset,r.ordinal,r.legacy_id,r.workplace,r.payload,
 c.account_key,c.issues,c.physical_office,c.raw_local,c.instant,c.canonical_source
 FROM attendance.snapshot_files f JOIN attendance.source_rows r ON r.file_id=f.file_id
 LEFT JOIN attendance.reconciliation c ON c.snapshot=f.snapshot AND c.dataset=f.dataset
 AND c.workplace=r.workplace AND c.legacy_id=r.legacy_id;
CREATE VIEW attendance.live_candidates WITH(security_invoker=true) AS
 SELECT s.snapshot,s.workplace,s.legacy_id,p.reader_id,p.id event_id,
   CASE WHEN s.raw_local<>p.raw_local THEN 'shifted_time'
   WHEN (s.payload->>'code')::int<>p.raw_state THEN 'different_state'
   WHEN (s.payload->>'verification')::int<>p.verification THEN 'different_method'
   ELSE 'same_fields' END AS basis
 FROM attendance.history_evidence s JOIN attendance.readers r
 ON r.workspace_id=s.workspace_id AND r.office=s.physical_office
 JOIN attendance.punch_events p ON p.reader_id=r.id AND p.pin=btrim(s.payload->>'pin') AND
 p.raw_local IN(s.raw_local,s.raw_local-interval '6 hours',s.raw_local+interval '6 hours')
 WHERE s.dataset='punches';
