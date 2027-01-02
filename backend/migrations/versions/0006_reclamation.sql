-- Only committed transitions enqueue a deletion. Never infer ownership from a directory scan.
CREATE TABLE media.discards (
    area text NOT NULL CHECK(area IN ('parts','objects')),
    key uuid NOT NULL,
    due timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(area,key)
);
CREATE INDEX due_discards ON media.discards(due);
GRANT SELECT, DELETE, UPDATE(due) ON media.discards TO khp_worker;

CREATE FUNCTION media.release_parts() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
    IF OLD.attempt IS NOT NULL AND OLD.attempt IS DISTINCT FROM NEW.attempt
        AND NOT EXISTS (SELECT FROM media.upload_parts WHERE key=OLD.attempt) THEN
        INSERT INTO media.discards(area,key) VALUES ('parts',OLD.attempt) ON CONFLICT DO NOTHING;
    END IF;
    IF NEW.state IN ('failed','canceled','published') AND OLD.state<>NEW.state THEN
        INSERT INTO media.discards(area,key)
            SELECT 'parts',key FROM media.upload_parts
            WHERE workspace_id=NEW.workspace_id AND upload_id=NEW.id ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION media.release_parts() FROM PUBLIC;
CREATE TRIGGER release_parts AFTER UPDATE OF attempt,state ON media.upload_sessions
FOR EACH ROW EXECUTE FUNCTION media.release_parts();

-- A job ID becomes an object key only on publication. Leave stale or ambiguous
-- crash candidates alone for recovery. Quarantine is retained outside HTTP access.
CREATE FUNCTION media.release_candidate() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
    IF OLD.fence IS NOT NULL AND NEW.fence IS NULL
        AND NOT EXISTS(SELECT FROM media.file_versions WHERE storage_key=OLD.fence)
        AND NOT EXISTS(SELECT FROM media.upload_sessions WHERE workspace_id=NEW.workspace_id
            AND id=NEW.upload_id AND failure='quarantined') THEN
        INSERT INTO media.discards(area,key) VALUES ('objects',OLD.fence) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION media.release_candidate() FROM PUBLIC;
CREATE TRIGGER release_candidate AFTER UPDATE OF fence ON media.verifications
FOR EACH ROW EXECUTE FUNCTION media.release_candidate();

CREATE INDEX stale_uploads ON media.upload_sessions(expires_at) WHERE state='receiving';
CREATE INDEX stale_attempts ON media.upload_sessions(attempt_end) WHERE attempt IS NOT NULL;
CREATE FUNCTION media.expire_attempts() RETURNS void LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
    PERFORM 1 FROM org.workspaces w WHERE EXISTS (
        SELECT FROM media.upload_sessions u WHERE u.workspace_id=w.id
        AND (u.attempt_end<=now() OR (u.state='receiving' AND u.expires_at<=now()))
    ) FOR UPDATE;
    UPDATE media.upload_sessions SET attempt=NULL,attempt_end=NULL
    WHERE attempt_end<=now() AND attempt IS NOT NULL;
    WITH expired AS (
        UPDATE media.upload_sessions SET state='failed',failure='expired',version=version+1
        WHERE state='receiving' AND expires_at<=now() AND attempt IS NULL
        RETURNING workspace_id,owner_id,id
    )
    INSERT INTO ops.audit_log(workspace_id,actor,action,outcome,target)
        SELECT workspace_id,owner_id,'expireUpload','expired',id FROM expired;
END $$;
REVOKE EXECUTE ON FUNCTION media.expire_attempts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media.expire_attempts() TO khp_worker;

INSERT INTO media.discards(area,key)
    SELECT 'parts',p.key FROM media.upload_parts p JOIN media.upload_sessions u
        ON (p.workspace_id,p.upload_id)=(u.workspace_id,u.id)
    WHERE u.state IN ('failed','canceled','published');
