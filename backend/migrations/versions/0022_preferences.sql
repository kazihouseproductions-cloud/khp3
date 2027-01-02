-- Formatting only. Panels, questions, answers and proposals are never durable.
CREATE SCHEMA ai;
GRANT USAGE ON SCHEMA ai TO khp_api;
CREATE TABLE ai.response_preferences (
  workspace_id uuid NOT NULL,person_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
  purpose text NOT NULL DEFAULT 'tasks' CHECK(purpose='tasks'),
  setting text NOT NULL CHECK(setting IN ('first','length')),
  value text,enabled boolean NOT NULL DEFAULT true,version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
  updated_at timestamptz NOT NULL DEFAULT now(),forgotten_at timestamptz,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,person_id) REFERENCES org.memberships,
  CHECK ((forgotten_at IS NULL)=(value IS NOT NULL)),
  CHECK (forgotten_at IS NULL OR NOT enabled),
  CHECK (CASE setting WHEN 'first' THEN value IN ('owner','deadline','status')
       WHEN 'length' THEN value IN ('concise','detailed') ELSE false END)
);
CREATE UNIQUE INDEX one_current_preference ON ai.response_preferences(workspace_id,person_id,purpose,setting)
 WHERE forgotten_at IS NULL;
ALTER TABLE ai.response_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal ON ai.response_preferences TO khp_api
 USING(workspace_id=org.scope() AND person_id=org.actor());
CREATE POLICY active ON ai.response_preferences AS RESTRICTIVE FOR UPDATE TO khp_api
 USING(forgotten_at IS NULL) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE(value,enabled,version,forgotten_at,updated_at) ON ai.response_preferences TO khp_api;
