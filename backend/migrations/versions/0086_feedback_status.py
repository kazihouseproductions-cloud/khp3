"""Store review decisions separately from author-owned notes and delivery versions."""

from alembic import op

revision = "0086_feedback_status"
down_revision = "0085_feedback_media"


def upgrade() -> None:
    op.execute("ALTER TABLE studio.feedback ADD COLUMN removed_at timestamptz")
    op.execute("""CREATE POLICY removed ON studio.feedback AS RESTRICTIVE TO khp_api
        USING(removed_at IS NULL OR author=org.actor()) WITH CHECK(author=org.actor())""")
    op.execute("""CREATE TABLE studio.feedback_status(
        workspace_id uuid NOT NULL,feedback_id uuid NOT NULL,
        version bigint NOT NULL CHECK(version>1),note_version bigint NOT NULL CHECK(note_version>0),
        actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
        status text NOT NULL CHECK(status IN ('pending','done','approved','complete')),
        revert_count integer NOT NULL CHECK(revert_count>=0),
        PRIMARY KEY(workspace_id,feedback_id,version),
        FOREIGN KEY(workspace_id,feedback_id) REFERENCES studio.feedback,
        FOREIGN KEY(workspace_id,actor) REFERENCES org.memberships)""")
    op.execute("ALTER TABLE studio.feedback_status ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY reviewer ON studio.feedback_status TO khp_api
        USING(workspace_id=org.scope() AND EXISTS(
         SELECT FROM studio.feedback f WHERE f.id=feedback_id AND f.published_at IS NOT NULL AND f.removed_at IS NULL))
        WITH CHECK(workspace_id=org.scope() AND actor=org.actor() AND EXISTS(
         SELECT FROM studio.feedback f WHERE f.id=feedback_id AND f.published_at IS NOT NULL
           AND f.removed_at IS NULL AND f.version=note_version))""")
    op.execute("GRANT SELECT,INSERT ON studio.feedback_status TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
