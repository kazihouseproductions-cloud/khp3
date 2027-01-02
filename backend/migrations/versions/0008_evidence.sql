ALTER TABLE work.delivery_rounds
    DROP CONSTRAINT delivery_rounds_note_check,
    ADD COLUMN space_id uuid,
    ADD COLUMN file_id uuid,
    ADD COLUMN version_id uuid,
    ADD CONSTRAINT complete_evidence CHECK(num_nonnulls(space_id,file_id,version_id) IN (0,3)),
    ADD CONSTRAINT evidence_required CHECK(length(trim(note))>0 OR version_id IS NOT NULL),
    ADD FOREIGN KEY(workspace_id,space_id,task_id) REFERENCES work.tasks(workspace_id,space_id,id),
    ADD FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions;
CREATE INDEX evidence_refs ON work.delivery_rounds(workspace_id,space_id,file_id,version_id) WHERE version_id IS NOT NULL;
