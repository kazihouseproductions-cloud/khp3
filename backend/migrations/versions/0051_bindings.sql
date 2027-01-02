CREATE TABLE studio.media_bindings(
 workspace_id uuid NOT NULL,space_id uuid NOT NULL,document_id uuid NOT NULL,revision_id uuid NOT NULL,
 source_id uuid NOT NULL,slot text NOT NULL CHECK(slot='panel_image'),id uuid NOT NULL DEFAULT gen_random_uuid(),
 file_id uuid NOT NULL,version_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,document_id,revision_id,source_id,slot),UNIQUE(workspace_id,id),
 FOREIGN KEY(workspace_id,space_id,document_id) REFERENCES studio.documents(workspace_id,space_id,id),
 FOREIGN KEY(workspace_id,document_id,revision_id,source_id) REFERENCES studio.source_versions,
 FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions
);
ALTER TABLE studio.media_bindings ENABLE ROW LEVEL SECURITY;
CREATE POLICY permitted ON studio.media_bindings TO khp_api USING(workspace_id=org.scope()
 AND EXISTS(SELECT FROM studio.documents d WHERE d.id=document_id)
 AND EXISTS(SELECT FROM media.file_versions v WHERE v.file_id=media_bindings.file_id AND v.id=version_id AND v.still IS NOT NULL));
GRANT SELECT,INSERT ON studio.media_bindings TO khp_api;
