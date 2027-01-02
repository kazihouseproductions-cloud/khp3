-- Inspection is optional. Unrecognized objects retain their original download semantics.
ALTER TABLE media.file_versions ADD COLUMN still jsonb CHECK(still IS NULL OR jsonb_typeof(still)='object');
CREATE TABLE media.image_sequences(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),previous uuid,
 label varchar(120) NOT NULL,first_frame int NOT NULL,last_frame int NOT NULL,
 fps_n int NOT NULL CHECK(fps_n>0),fps_d int NOT NULL CHECK(fps_d>0),
 gap_policy text NOT NULL CHECK(gap_policy IN ('reject','hold','blank')),
 color_policy text NOT NULL CHECK(color_policy='srgb'),still jsonb NOT NULL,
 actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,space_id,id),UNIQUE(workspace_id,id),UNIQUE(workspace_id,space_id,previous),
 FOREIGN KEY(workspace_id,space_id) REFERENCES space.spaces,
 FOREIGN KEY(workspace_id,space_id,previous) REFERENCES media.image_sequences,
 FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships,
 CHECK(first_frame>=0 AND last_frame>=first_frame AND last_frame-first_frame<2000)
);
CREATE TABLE media.sequence_frames(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,sequence_id uuid NOT NULL,frame int NOT NULL,
 file_id uuid,version_id uuid,decision text NOT NULL CHECK(decision IN ('original','hold','blank')),
 PRIMARY KEY(workspace_id,space_id,sequence_id,frame),
 FOREIGN KEY(workspace_id,space_id,sequence_id) REFERENCES media.image_sequences,
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions,
 CHECK((decision='blank')=(file_id IS NULL)),CHECK((file_id IS NULL)=(version_id IS NULL))
);
ALTER TABLE media.image_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.sequence_frames ENABLE ROW LEVEL SECURITY;
CREATE POLICY eligible ON media.image_sequences TO khp_api USING(workspace_id=org.scope() AND space_id IN
   (SELECT id FROM space.spaces WHERE person_id=org.actor() OR project_id=ANY(string_to_array(current_setting('khp.projects',true),',')::uuid[])));
CREATE POLICY actor ON media.image_sequences AS RESTRICTIVE FOR INSERT TO khp_api WITH CHECK(actor=org.actor());
CREATE POLICY eligible ON media.sequence_frames TO khp_api USING(workspace_id=org.scope() AND
   EXISTS(SELECT 1 FROM media.image_sequences i WHERE i.id=sequence_id)
   AND (file_id IS NULL OR EXISTS(SELECT 1 FROM media.files f WHERE f.id=file_id)));
GRANT SELECT,INSERT ON media.image_sequences,media.sequence_frames TO khp_api;
