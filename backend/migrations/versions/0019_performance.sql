-- Performance and 30-day shift summaries share an audience, never source evidence.
CREATE TABLE staff.rating_events(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,version bigint NOT NULL CHECK(version>1),
 score smallint NOT NULL CHECK(score BETWEEN 0 AND 100),effective date NOT NULL,reason varchar(500) NOT NULL,
 actor uuid NOT NULL CHECK(actor<>person_id),created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,person_id,version),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE TABLE staff.score_adjustments(
 workspace_id uuid NOT NULL,person_id uuid NOT NULL,task_id uuid NOT NULL,round_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>1),kind text NOT NULL CHECK(kind IN ('exclude','forgive','override','reverse')),
 previous smallint CHECK(previous BETWEEN 0 AND 110),result smallint CHECK(result BETWEEN 0 AND 110),
 actor uuid NOT NULL CHECK(actor<>person_id),reason varchar(500) NOT NULL,policy bigint NOT NULL,
 equation int NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,round_id,version),
 FOREIGN KEY(workspace_id,task_id,round_id) REFERENCES work.delivery_rounds(workspace_id,task_id,id),
 FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships
);
CREATE INDEX adjustments_by_person ON staff.score_adjustments(workspace_id,person_id,task_id);
ALTER TABLE staff.rating_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.score_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped ON staff.rating_events USING(workspace_id=org.scope()
 AND person_id IN (SELECT s.person_id FROM attendance.summary_scope s))
 WITH CHECK(workspace_id=org.scope() AND actor=org.actor()
 AND person_id IN (SELECT s.person_id FROM attendance.summary_scope s));
CREATE POLICY scoped ON staff.score_adjustments USING(workspace_id=org.scope()
 AND person_id IN (SELECT s.person_id FROM attendance.summary_scope s)
 AND EXISTS(SELECT FROM work.delivery_rounds d WHERE d.id=round_id AND d.owner_id=person_id AND d.workspace_id=org.scope()))
 WITH CHECK(workspace_id=org.scope() AND actor=org.actor()
 AND person_id IN (SELECT s.person_id FROM attendance.summary_scope s)
 AND EXISTS(SELECT FROM work.delivery_rounds d WHERE d.id=round_id AND d.owner_id=person_id AND d.workspace_id=org.scope()));
GRANT SELECT,INSERT ON staff.rating_events,staff.score_adjustments TO khp_api;
