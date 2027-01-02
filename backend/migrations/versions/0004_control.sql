CREATE TABLE auth.live_tickets (
 token_digest bytea PRIMARY KEY CHECK(octet_length(token_digest)=32),
 session_id uuid NOT NULL REFERENCES auth.sessions, connection_id uuid NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 seconds', UNIQUE(session_id,connection_id)
);
CREATE INDEX expired_tickets ON auth.live_tickets(expires_at);
GRANT INSERT,SELECT,DELETE ON auth.live_tickets TO khp_api;
