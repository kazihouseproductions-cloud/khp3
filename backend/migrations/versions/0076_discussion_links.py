"""Retain discussion references independently of an optional channel publication."""

from alembic import op

revision = "0076_discussion_links"
down_revision = "0075_review_supervisor"


def upgrade() -> None:
    # A reference-only post is valid. Ordinary whitespace-only posts still fail.
    for relation in ("messages", "comments"):
        op.execute(f"""ALTER TABLE chat.{relation}
            ADD COLUMN link_count smallint NOT NULL DEFAULT 0 CHECK(link_count BETWEEN 0 AND 50),
            DROP CONSTRAINT {relation}_body_check,
            ADD CHECK(length(trim(body))>0 OR link_count>0)""")
    op.execute("""CREATE TABLE chat.comment_media(
        workspace_id uuid NOT NULL,comment_id uuid NOT NULL,space_id uuid NOT NULL,
        file_id uuid NOT NULL,version_id uuid NOT NULL,
        PRIMARY KEY(workspace_id,comment_id,file_id,version_id),
        FOREIGN KEY(workspace_id,comment_id) REFERENCES chat.comments,
        FOREIGN KEY(workspace_id,space_id,file_id,version_id) REFERENCES media.file_versions)""")
    op.execute("""CREATE TABLE chat.comment_tasks(
        workspace_id uuid NOT NULL,comment_id uuid NOT NULL,task_id uuid NOT NULL,
        PRIMARY KEY(workspace_id,comment_id,task_id),
        FOREIGN KEY(workspace_id,comment_id) REFERENCES chat.comments,
        FOREIGN KEY(workspace_id,task_id) REFERENCES work.tasks)""")
    for kind in ("message", "comment"):
        op.execute(f"""CREATE TABLE chat.{kind}_documents(
            workspace_id uuid NOT NULL,{kind}_id uuid NOT NULL,document_id uuid NOT NULL,
            PRIMARY KEY(workspace_id,{kind}_id,document_id),
            FOREIGN KEY(workspace_id,{kind}_id) REFERENCES chat.{kind}s,
            FOREIGN KEY(workspace_id,document_id) REFERENCES studio.documents)""")
    for table, parent, check_target in (
        (
            "comment_media",
            "comment",
            "EXISTS(SELECT FROM media.file_versions v WHERE v.workspace_id=org.scope() AND v.id=version_id)",
        ),
        (
            "comment_tasks",
            "comment",
            "EXISTS(SELECT FROM work.tasks t WHERE t.workspace_id=org.scope() AND t.id=task_id AND t.recycled_at IS NULL)",
        ),
        (
            "comment_documents",
            "comment",
            "EXISTS(SELECT FROM studio.documents d WHERE d.workspace_id=org.scope() AND d.id=document_id)",
        ),
        (
            "message_documents",
            "message",
            "EXISTS(SELECT FROM studio.documents d WHERE d.workspace_id=org.scope() AND d.id=document_id)",
        ),
    ):
        op.execute(f"ALTER TABLE chat.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"""CREATE POLICY readable ON chat.{table} FOR SELECT TO khp_api
            USING(workspace_id=org.scope() AND {check_target} AND EXISTS(SELECT FROM chat.{parent}s p
            WHERE p.workspace_id=org.scope() AND p.id={parent}_id))""")
        op.execute(f"""CREATE POLICY attach ON chat.{table} FOR INSERT TO khp_api
            WITH CHECK(workspace_id=org.scope() AND {check_target} AND EXISTS(SELECT FROM chat.{parent}s p
            WHERE p.workspace_id=org.scope() AND p.id={parent}_id AND p.author=org.actor()))""")
        op.execute(f"GRANT SELECT,INSERT ON chat.{table} TO khp_api")


def downgrade() -> None:
    raise RuntimeError("Forward-only migration. Restore a verified snapshot into isolation.")
