#!/bin/sh
# PostgreSQL entrypoint, fresh cluster only. Keep the password files out of the build context.
set -eu
export MIGRATION_SECRET="$(cat /run/secrets/migration)"
export API_SECRET="$(cat /run/secrets/api)"
export WORKER_SECRET="$(cat /run/secrets/worker)"
psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname khp3 <<'SQL'
\getenv migration MIGRATION_SECRET
\getenv api API_SECRET
\getenv worker WORKER_SECRET
BEGIN;
REVOKE ALL ON DATABASE khp3 FROM PUBLIC;
CREATE ROLE khp_migration LOGIN PASSWORD :'migration';
CREATE ROLE khp_api LOGIN PASSWORD :'api';
CREATE ROLE khp_worker LOGIN PASSWORD :'worker';
CREATE ROLE khp_ingest NOLOGIN;
ALTER DATABASE khp3 OWNER TO khp_migration;
GRANT CONNECT ON DATABASE khp3 TO khp_api, khp_worker, khp_ingest;
ALTER ROLE khp_ingest SET search_path = pg_catalog;
ALTER ROLE khp_ingest SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE khp_api SET search_path = pg_catalog;
ALTER ROLE khp_worker SET search_path = pg_catalog;
ALTER ROLE khp_api SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE khp_worker SET idle_in_transaction_session_timeout = '30s';
COMMIT;
SQL
unset MIGRATION_SECRET API_SECRET WORKER_SECRET
