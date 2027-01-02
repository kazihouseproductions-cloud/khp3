CREATE TABLE work.personal_boards(
 workspace_id uuid NOT NULL,owner_id uuid NOT NULL,id uuid DEFAULT gen_random_uuid(),
 title varchar(120) NOT NULL,folder varchar(120) NOT NULL,version bigint NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,owner_id,id),FOREIGN KEY(workspace_id,owner_id) REFERENCES org.memberships
);
CREATE TABLE work.cards(
 workspace_id uuid NOT NULL,owner_id uuid NOT NULL,board_id uuid NOT NULL,id uuid NOT NULL,
 parent_id uuid,title varchar(1000) NOT NULL,day date,kind text NOT NULL,source_id uuid,
 x int NOT NULL CHECK(x BETWEEN 0 AND 1000),y int NOT NULL CHECK(y BETWEEN 0 AND 1800),
 PRIMARY KEY(workspace_id,owner_id,board_id,id),
 FOREIGN KEY(workspace_id,owner_id,board_id) REFERENCES work.personal_boards,
 FOREIGN KEY(workspace_id,owner_id,board_id,parent_id) REFERENCES work.cards,
 CHECK(parent_id<>id),CHECK(kind IN ('note','date','folder','task','project','person','division','artwork','module')),
 CHECK((source_id IS NULL)=(kind IN ('note','date','folder'))),CHECK(kind<>'date' OR day IS NOT NULL),
 CHECK(source_id IS NOT NULL OR length(trim(title))>0)
);
CREATE TABLE work.card_edges(
 workspace_id uuid NOT NULL,owner_id uuid NOT NULL,board_id uuid NOT NULL,a uuid NOT NULL,b uuid NOT NULL,
 PRIMARY KEY(workspace_id,owner_id,board_id,a,b),CHECK(a<b),
 FOREIGN KEY(workspace_id,owner_id,board_id,a) REFERENCES work.cards ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,owner_id,board_id,b) REFERENCES work.cards ON DELETE CASCADE
);
CREATE TABLE work.board_changes(
 workspace_id uuid NOT NULL,owner_id uuid NOT NULL,board_id uuid NOT NULL,version bigint NOT NULL,
 request_id uuid NOT NULL,changed_at timestamptz NOT NULL DEFAULT now(),changes jsonb NOT NULL,
 PRIMARY KEY(workspace_id,owner_id,board_id,version),FOREIGN KEY(workspace_id,owner_id,board_id) REFERENCES work.personal_boards
);
DO $$
DECLARE rel regclass;
BEGIN
 FOREACH rel IN ARRAY ARRAY['work.personal_boards','work.cards','work.card_edges','work.board_changes']::regclass[] LOOP
    EXECUTE 'ALTER TABLE '||rel||' ENABLE ROW LEVEL SECURITY';
    EXECUTE 'CREATE POLICY private ON '||rel||' TO khp_api USING(workspace_id=org.scope() AND owner_id=org.actor())';
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE(title,folder,version) ON work.personal_boards TO khp_api;
GRANT SELECT,INSERT,DELETE,UPDATE(parent_id,title,day,source_id,x,y) ON work.cards TO khp_api;
GRANT SELECT,INSERT,DELETE ON work.card_edges TO khp_api;
GRANT INSERT ON work.board_changes TO khp_api;
