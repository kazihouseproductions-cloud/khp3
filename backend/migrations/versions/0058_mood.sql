ALTER TABLE studio.documents DROP CONSTRAINT editor_kind, DROP CONSTRAINT editor_slot,
 ADD CONSTRAINT editor_kind CHECK(kind='sheet' OR (project_id IS NOT NULL AND
 ((kind='story' AND tab='flow/story') OR (kind='cut' AND tab='flow/edit') OR (kind='mood' AND tab='writer/mood')))),
 ADD CONSTRAINT editor_slot CHECK(slot IS NULL OR slot=CASE kind WHEN 'sheet' THEN 'sheets'
 WHEN 'story' THEN 'story' WHEN 'cut' THEN 'edit' WHEN 'mood' THEN 'mood' END);
