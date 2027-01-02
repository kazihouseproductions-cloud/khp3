# KHP3 connected Portal

**Current Portal entry.** From the repository root run `node scripts/portal-connected.mjs --check-inputs`. The authenticated application uses [the original App](../portal/main.jsx) inside the session gate. `KHP_PORTAL_OUT` selects an isolated build directory. Without it, the build writes to backend/static. With Chrome, Playwright, OpenSSL and local PostgreSQL test binaries available, run `KHP_ORIGINAL_TEST=1 python -m pytest -q tests/test_browser.py::test_original_portal` from backend using that same output path. On Windows set the environment variable in PowerShell first. These checks create disposable data. See [the implementation tracker](../docs/ORIGINAL-PORTAL-TRACKER.md) for limitations and review status.


The FastAPI application serves a separate protected React build and the routes implemented in [khp](khp). The historical preview remains independent. See [implementation status](../docs/backend/IMPLEMENTATION-STATUS.md) for the tested subset and the [deployment rehearsal](../deploy/khp3/README.md) for operational boundaries. Keep this build isolated from production.

## Local verification

Use Python 3.12, Node.js 24 and PostgreSQL 18 client **and server** binaries. Run as a non-root user. Put `initdb`, `pg_ctl`, `pg_dump` and `pg_restore` on PATH. Use a clean shell with no service credentials. From the repository root in PowerShell run the following.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements-dev.txt
npm ci
node scripts/portal-connected.mjs --check-inputs
node --test backend/tests/sheet-session.test.mjs backend/tests/replay.test.mjs
Set-Location backend
python -m khp.generate --check
python -m mypy khp catalog.py
python -m ruff check .
python -m ruff format --check .
python -m pytest -q
```

On Linux activate the venv with `source .venv/bin/activate` and change directories with `cd`. The tests create a new loopback-only PostgreSQL cluster, disposable databases and synthetic users. The HTTP and worker tests use separate roles. The restore test uses the disposable cluster owner. The suite never needs a roster, scanner signatures, production keys or private reader access.

For real browser coverage, install Chrome, OpenSSL and the Node `playwright` package. Set NODE_PATH if Playwright is installed outside the repository. For the original Portal run the following after building from the repository root. Use a fresh synthetic fixture and an isolated output path if other tests are active.

```powershell
node scripts/portal-connected.mjs --check-inputs
Set-Location backend
$env:KHP_ORIGINAL_TEST = '1'
python -m pytest -q tests/test_browser.py::test_original_portal
```

The previous seven opt-in scenarios below expect the historical UI. To run those checks set `KHP_LEGACY_TEST_OUT` to an isolated, previously retained directory containing its index.html and assets. Keep that directory outside the served application. From `backend` run the historical checks separately.

```powershell
$env:KHP_BROWSER_TEST = '1'
python -m pytest -q tests/test_browser.py
```

The tests bind a random loopback port, generate a temporary self-signed certificate, launch headless Chrome and exercise the actual API. Only the test browser accepts this certificate. They cover [panel duration and ordering](tests/panel.e2e.mjs), [board contention and recovery](tests/mood.e2e.mjs) with a synthetic renderer, and [office workflows](tests/office.e2e.mjs) including private evidence and workbook delivery. For the separate video test, build the Linux worker, enable `KHP_PLAYBACK_TEST=1` and run `python -m pytest -q tests/test_browser.py::test_cut`. The container uses synthetic MOV and MP4 media. Enable both environment variables to run all seven together. From this directory, run `python tests/container_probe.py` to check video frames, stereo mixing, trim, delay and synthetic click timing across section boundaries in the isolated worker. Real Moho sample qualification remains deferred. The [offline task and message scenario](tests/drafts.e2e.mjs) uses a temporary wrapping key. Deployed device recovery requires a separate [journal secret](../deploy/khp3/README.md#local-device-recovery). The [Sheet recovery test](tests/sheet-recovery.e2e.mjs) uses Playwright WebSocket routing to interrupt a real connection and withhold a server acknowledgment.

The [cut scenario](tests/cut.e2e.mjs) holds the response for the last section, checks the last fully displayed picture, then resumes. The browser also checks the network methods on a seek with a prepared tab copy and again after clearing it. The [client tests](tests/sheet-session.test.mjs) cover stale validators, permission failures and a late download after cancellation.

To test a 2,000,000,000-byte transfer and ten concurrent synthetic users, set `KHP_CAPACITY_TEST=1` and run `python -m pytest -q tests/test_capacity.py` with at least 10 GB of free temporary disk. The test injects a mid-part disconnect, checks the offset, then reassembles and verifies the range download by digest. It uses an in-process ASGI transport and a scan stub. The default suite skips these two checks and the seven Chrome tests. The Docker Desktop rehearsal is separate.

Run `python -m pytest -q tests/test_compute.py tests/test_semantic.py tests/test_mood.py tests/test_playback.py` to exercise reservations, revocation and low-memory behavior with injected measurements and synthetic model responses. The [local CPU graph](tests/embedding_check.py) uses the Dockerfile target embedding_test with no network or real model. See [reserve checks](../deploy/khp3/README.md#validate-the-worker-reserve) before enabling any inference profile. Run [the combined rehearsal](../deploy/khp3/README.md#integrated-search-and-key-recovery) to test credential isolation, mounted keys and actual service communication together.

For database recovery, run `python backend/tests/recovery_check.py` from the repository root with the PostgreSQL 18 Docker image available. This isolated Linux test exercises a verified physical base, WAL archiving, a named recovery target and corruption detection. The separate `tests/test_restore.py` covers application recovery from a logical archive. See the [recovery runbook](../deploy/khp3/README.md#physical-database-recovery) for the boundaries of each check.

## Contract and code

Run `python catalog.py` to refresh the [browser registration report](../docs/backend/API-COVERAGE.md). Re-run the contract test after regenerating both the client and the report.

- [app.py](khp/app.py) mounts the API at `/api/v1` and the protected build at `/`. [serve.py](khp/serve.py) starts the API and private health server. There is no public schema or setup route.
- [core.py](khp/core.py), [security.py](khp/security.py) and [policy.py](khp/policy.py) handle transactions, session checks, hashing, command records and access. Reviewed commands bind the proposal, actor, session, expiry, policy revision and impact at confirmation. Reads and writes share a workspace lock order. Benchmark contention before production.
- [Migrations](migrations/versions) pair a forward-only Alembic revision with PostgreSQL DDL. A rollback uses a verified backup in isolation. Runtime roles must never own tables or bypass RLS.
- [Uploads](khp/uploads.py) and [worker](khp/worker.py) use private storage. Only the worker can publish object versions. Tests inject deterministic scan outcomes. A successful test scan is no assurance of production file safety.
- The [collector](khp/collector.py) talks only to the isolated [private listener](khp/ingest.py). [Device and queue tests](tests/test_collector.py) use simulated replies. [Listener tests](tests/test_readers.py) use a separate database role. The [Compose exercise](../deploy/khp3/README.md#optional-private-readers) adds private TLS and restart checks. Never use actual devices for the development suite.
- [WebSocket control](khp/live.py) accepts a bound ticket in the first message. It handles session and policy invalidation, scoped notices for the [text inbox](khp/chat.py) and [recipient alerts](khp/alerts.py) and the [shared edit journal](khp/sheet_live.py) for supported Sheets, storyboards, cuts and Mood Boards. See [remaining editor work](../docs/backend/IMPLEMENTATION-STATUS.md).
- [Participant tests](tests/test_participants.py) check expiring single-object reservations, busy targets, replay and disconnect. [Device tests](tests/test_device_journal.py) verify account, document and policy scope. Keep one API process for the in-memory participant list. PostgreSQL holds the claims.
- Run `python -m khp.generate` from this directory after a public schema edit. Use `python -m khp.generate --check --openapi <output-file>` to compare and export the schema without connecting to a database. [The contract test](tests/test_contract.py) checks registered HTTP methods, paths and operation IDs against the catalogs. It fails when an operation is missing. A registered handler may cover only part of the agreed workflow. Stream headers and cancellation live in the [connected adapter](../portal/connected/client.mjs). Run the root build again after changing the client.

## Configuration

Use one credential source per process. The service names API, WORKER, INGEST and MIGRATION correspond to the four database roles. For example, `KHP_API_DATABASE_URL_FILE` points to a restricted file containing a PostgreSQL URL with an explicit database. The equivalent direct `KHP_API_DATABASE_URL` is intended for disposable tests. In Compose, `KHP_API_PASSWORD_FILE` takes precedence and uses the private database service. Apply the same naming rule to WORKER, INGEST and MIGRATION.

The deployed origin is fixed. Tests supply a loopback origin programmatically. `KHP_STORAGE` contains separate `parts` and `objects` directories. The private password exclusion list is read from `KHP_PASSWORD_BLOCKLIST`. Only set `KHP_TRUSTED_PROXY` after validating the immediate proxy peer and forwarded headers. The Docker image uses the connected React assets with no Node process at runtime.

## Historical rehearsal

Run `python -m pytest -q tests/test_history.py` with synthetic data in isolation. For a separate test projection, follow [the typed JSON schema](khp/history_source.py) and [fixture](tests/test_history.py). Use `python -m khp.history check ABSOLUTE_PROJECTION_PATH SHA256` with the independently recorded digest. It reads a single file of at most 64 MiB and reports control counts. The command expects an already verified, mapped projection, without authentication secrets, photos or reader connection details. It never executes or opens ZIP contents.

Use the separate migration connection to the isolated test database and change check to stage to preserve the snapshot. Check history_evidence and live_candidates only as the restricted operator. Rerunning an identical snapshot must report zero added rows. The separate [provision function](khp/history.py) requires an explicitly selected source ID. The synthetic test verifies a single first Admin link and a new Contributor with one expiring secret. The CLI never provisions users or prints passwords. Production mapping, handover of changed accounts, credential delivery and acceptance against real source files require separate authorization.
