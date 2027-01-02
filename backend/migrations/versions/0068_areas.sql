-- A private estimate pins its source. Coordinates are ten-thousandths of image dimensions.
CREATE TABLE finance.picture_areas(
 workspace_id uuid NOT NULL,project_id uuid NOT NULL,space_id uuid NOT NULL,file_id uuid NOT NULL,version_id uuid NOT NULL,
 id uuid NOT NULL,label varchar(120) NOT NULL CHECK(btrim(label)<>''),actor uuid NOT NULL,
 x integer NOT NULL,y integer NOT NULL,width integer NOT NULL,height integer NOT NULL,
 CHECK(x>=0 AND y>=0 AND width>0 AND height>0 AND x+width<=10000 AND y+height<=10000),
 PRIMARY KEY(workspace_id,project_id,id),
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 FOREIGN KEY(workspace_id,space_id,project_id) REFERENCES space.spaces(workspace_id,id,project_id),
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions
);
ALTER TABLE finance.picture_areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY view_area ON finance.picture_areas FOR SELECT TO khp_api
 USING(workspace_id=org.scope() AND finance.cost_level(project_id)>=2
 AND EXISTS(SELECT FROM media.file_versions v WHERE v.id=version_id AND v.file_id=picture_areas.file_id AND v.still IS NOT NULL));
CREATE POLICY add_area ON finance.picture_areas FOR INSERT TO khp_api
 WITH CHECK(workspace_id=org.scope() AND actor=org.actor() AND finance.cost_level(project_id)=3
 AND EXISTS(SELECT FROM media.file_versions v WHERE v.id=version_id AND v.file_id=picture_areas.file_id AND v.still IS NOT NULL));
GRANT SELECT,INSERT ON finance.picture_areas TO khp_api;
ALTER TABLE finance.estimates ALTER COLUMN task_id DROP NOT NULL,ADD COLUMN area_id uuid,
 ADD FOREIGN KEY(workspace_id,project_id,area_id) REFERENCES finance.picture_areas,
 ADD CHECK(num_nonnulls(task_id,area_id)=1);
CREATE INDEX forecast_by_area ON finance.estimates(workspace_id,project_id,area_id,revision DESC) WHERE area_id IS NOT NULL;
CREATE OR REPLACE FUNCTION finance.totals(p uuid,a date,b date,as_of date)
 RETURNS TABLE(ceiling text,forecast text,pending text,posted text,unpriced bigint)
 LANGUAGE sql SECURITY DEFINER STABLE SET search_path=pg_catalog AS $$
 SELECT
  (SELECT ceiling::text FROM finance.budgets WHERE workspace_id=org.scope() AND project_id=p AND effective<=as_of
   ORDER BY effective DESC,revision DESC LIMIT 1),
  (SELECT coalesce(sum(last_price.amount),0.00)::text FROM
    (SELECT DISTINCT ON (task_id,area_id) task_id,amount FROM finance.estimates
     WHERE workspace_id=org.scope() AND project_id=p AND (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN a AND b
     ORDER BY task_id,area_id,revision DESC) last_price),
  (SELECT coalesce(sum(amount),0.00)::text FROM finance.claims WHERE workspace_id=org.scope()
   AND project_id=p AND state='pending' AND day BETWEEN a AND b),
  (SELECT coalesce(sum(amount),0.00)::text FROM finance.ledger_entries WHERE workspace_id=org.scope()
   AND project_id=p AND day BETWEEN a AND b),
  (SELECT count(*) FROM finance.ledger_entries e WHERE workspace_id=org.scope() AND project_id=p AND day BETWEEN a AND b
    AND kind='labor' AND amount IS NULL AND NOT EXISTS(SELECT FROM finance.ledger_entries r
      WHERE r.workspace_id=e.workspace_id AND r.original_id=e.id))
 WHERE finance.cost_level(p)>=1 AND a<=b
$$;
