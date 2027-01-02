# KHP PORTAL · 4.2 pilot deployment and recovery

> **Historical Node service only.** The invitation flow, credentials, public setup, defaults, deployment commands and recovery procedures in this document describe 4.2. KHP3 follows the [security decisions](../backend/SECURITY.md), [frontend contract](../backend/API-FRONTEND.md) and [prelaunch checklist](../backend/PRELAUNCH.md). No NAS deployment is authorized by this guide.

**Intended address**  `https://portal.synology.me/`  
**Application path**  `/` · **Default view**  `/#/Projects` · **Business time zone**  `Asia/Dhaka`

The studio supplied this hostname for the new Portal. This document defines the target for the backend developer. Hostname control, DNS resolution, certificate issuance, NAS access and the public service still require provisioning and verification. The package makes no changes to those systems.

## Choose the runtime

| Command | Purpose |
| --- | --- |
| `node portal/preview.mjs` | Populated local demonstration on 127.0.0.1:4317. Keep demo passwords and records disposable. Never publish this listener. |
| `node portal/protected.mjs` | Authenticated service with an initialized absolute store. Refuses to start without an explicit mode. Serves the prebuilt client and editors, with no npm installation at runtime. |
| `node portal/server.mjs` | Source entry for developers. Defaults to local preview. Use the protected bundle for deployment. |

Use a single Node 24 writer, a private local NAS filesystem and regular verified backups. The protected bundle uses the built-in SQLite API. The tested Node 24.7 build labels that API experimental. This release stores project files as private revision objects under Portal management. Existing KHP, KHP2, shared folders and accounts remain separate. No import or automatic indexing runs at launch.

## Rehearse on a developer machine

From an untouched extraction, verify the manifest first. The following tests use only temporary local stores, fictional accounts and synthetic punches. Python 3.11+ needs the Asia/Dhaka time zone database. On Windows install the Python tzdata package if it is absent.

```sh
node scripts/verify-handoff.mjs
node scripts/portal-smoke.mjs --preview
node scripts/portal-service-smoke.mjs --worker
python -B deploy/collector/test_collector.py
python -B scripts/portal-runtime-check.py
```

For an interactive exercise choose a new empty absolute folder outside the repository. Make a private copy of [roster.example.json](../../deploy/roster.example.json) and replace the sample addresses with disposable test identities on the reserved example.test domain. Use two or three people in order. The first gets Admin and handles operations. The second is a supervisor and independent reviewer. An optional third person starts with Contributor access. Only one person can have `finance: true`. Remove this flag everywhere to leave the cashbook disabled.

```powershell
$env:PORTAL_MODE = "staging"
$env:PORTAL_PORT = "4328"
$env:PORTAL_STORE = Join-Path $HOME "Portal-QA-store"
node portal/provision.mjs init "$HOME/Portal-QA-roster.json" "$HOME/Portal-QA-private.json"
node portal/protected.mjs
```

Visit [the local staging service](http://127.0.0.1:4328/). Use an invitation code with its matching sign-in email to choose a private password of 15–200 characters. Codes expire after 24 hours. No mail is sent. Keep each user's code separate. The staging session cookie is for HTTP loopback only. Stop the service with Ctrl+C and close that shell to avoid carrying those environment variables into a preview.

## Deploy a controlled studio pilot

1. Use Docker Compose v2 on the NAS. Place the application tree in a private release folder. Keep data, credentials, provisioning files, backups and collector queue outside this folder. Prepare a dedicated unprivileged NAS identity. Give it access only to the appropriate local data and private provisioning directories. Use its numeric UID and GID in the [environment example](../../deploy/portal.env.example). The service needs writable local storage with reliable SQLite locking. Keep data off SMB and NFS mounts. Do not expose the release folder through a static server.
2. Choose site-specific paths. The shell examples assume the settings file, initial roster and invitation output are in `/volume1/private/portal-setup` and the current directory is the extracted KHP-PORTAL root. Replace these paths as needed. Save the settings as `portal.env` with an absolute PORTAL_DATA_DIR. Create this directory with the correct owner. Use a fresh roster file named `roster.json`. Verify Towsif’s identity and email before setting the single finance flag. Keep that grant disabled if the identity is uncertain.
3. If source changed, run `npm run setup`, `npm run build:preview` and `npm run check` before building the image. Use the following Bash commands. The first initialization is a one-time operation. Existing stores are protected against reinitialization.

```bash
private=/volume1/private/portal-setup
base=(docker compose --env-file "$private/portal.env" -f deploy/compose.yaml)
"${base[@]}" config --quiet
"${base[@]}" build portal
"${base[@]}" run --rm --no-deps -v "$private:/setup" portal node portal/provision.mjs init /setup/roster.json /setup/invitations.json
"${base[@]}" up -d portal
"${base[@]}" ps
curl --fail -H 'Host: portal.synology.me' http://127.0.0.1:4318/health
```

4. Expect `ready`. Confirm the runtime account can read the configured files and write the data directory. The container runs with read-only application files and publishes only 127.0.0.1:4318. The production origin is fixed to `https://portal.synology.me`. Use a private gateway or approved VPN for the pilot. Point the HTTPS reverse proxy at the loopback listener. Preserve Host exactly, cookies, Origin, Range and X-Portal-* headers. Enforce HTTPS, disable shared caching and allow at least 100 MiB upload bodies plus overhead. Keep DSM administration and the reader interface inaccessible from the public origin. Enable access throttling and avoid logging request bodies or private codes.
5. Activate each initial account separately. Verify invitations through private channels and remove temporary code files from circulation. **Admin → Users → Add user** creates later people. Save a contact email, review the access changes, confirm and choose **Issue invitation**. Later edits to the contact email retain the original sign-in address. Issuing a new code replaces a pending invitation. An activated account can change its password from Profile. For recovery, verify the person's identity, stop the service, run the offline command below with their UUID from the Admin user URL, then start the single service. A server restart ends current sessions.

```bash
"${base[@]}" stop portal
"${base[@]}" run --rm --no-deps -v "$private:/setup" portal node portal/provision.mjs reset PERSON_UUID /setup/recovery-new.json
"${base[@]}" up -d portal
```

6. Create one pilot project, set its workflow, invite a contributor and restricted freelancer, then test revocation on both documents and attachments. Complete the [PRD release checks](KHP-PORTAL-PRD.md#9-release-acceptance-and-decisions) before general release. Monitor response latency, memory, free space, backup age and both reader timestamps. Decide quota, retention and recovery objectives with the studio.

## Optional attendance service

**The base Compose file starts no reader. Get explicit approval before connecting to either live device.** The network worker can operate with all user computers switched off. Schedule changes never create punches. An app check-in is always WFH. Studio punches require an effective assignment plus a confirmed direction.

- Verify the physical labels with the approved PIN sheet. The existing sources used crossed office keys. This build uses physical IDs `ogopogo` for the F22/ID and `mayapur` for the F18. Never import a legacy key on its own. Avoid copying staff data into a developer ZIP.
- In **Attendance → Sync status**, assign PINs with inclusive Dhaka start and end dates. Preserve leading zeros. Put disputed assignments on hold. End an old assignment before reusing its PIN. Unassigned and conflicting events wait for review.
- Set PORTAL_QUEUE_DIR to a dedicated durable local directory and PORTAL_SECRET_DIR to a private directory. In these examples PORTAL_SECRET_DIR equals the setup directory. Mount the secret files read-only and verify the configured UID can read them. Fill a private copy of [readers.example.json](../../deploy/readers.example.json) named readers.json. Each station requires an approved address, port and first import date YYYY-MM-DD. Supply a numeric `comm_key` field only if the reader requires one. Restrict network access to those two readers and the internal service.
- Leave PORTAL_VERIFIED_READERS empty on first connection. Confirm a witnessed arrival and departure at each office and compare timestamps, names, PINs and the device direction field. The worker reads `punch`, separate from the verification method. A previous Mayapur sample had only code 0. Keep it in manual review until direction is dependable. Set only individually verified physical IDs in the comma-separated list. Code 0 means IN and 1 means OUT only after validation. Existing ambiguous punches remain for review.
- The worker uses [pyzk](https://pypi.org/project/pyzk/) for read-only attendance retrieval and disconnects after each read. It has no clear, clock-setting, user modification or device-disable operation. Rows sent to Portal contain PIN, time and punch code. The collector does not save fingerprint templates. The private API uses port 4319 on the dedicated Compose network. Never proxy or publish it.

After approval, generate a unique credential once and start both services with the overlay. Keep using both files when updating an enabled installation.

```bash
"${base[@]}" run --rm --no-deps -v "$private:/setup" portal node portal/provision.mjs new-token /setup/collector.key
live=("${base[@]}" -f deploy/with-readers.yaml)
"${live[@]}" config --quiet
"${live[@]}" up -d --build
"${live[@]}" ps
```

Each office has a five-minute schedule, a separate persistent queue and an independent worker. The admin's Sync now button queues a read. The worker checks for requests about every 15 seconds. A failed read preserves the previous success and a 15-minute gap shows a delay. A good receipt must cover every row before the worker marks the batch delivered. A partial read, invalid record or reader clock error requires investigation. Do not clear the device log. Check the reason and employee before applying a correction. PIN, direction and reversal decisions record the operator and time. The Reports decision is separate from applying that change. To disable the connection, stop and remove only the reader container, preserve its mounted queue and recreate Portal with the base file.

## Backup and rollback

Use a fresh directory for each backup and retain immutable copies away from the NAS. Ensure the unprivileged service UID can write the destination. Treat snapshots as confidential. The following example uses a pre-created private backup parent.

```bash
"${base[@]}" run --rm --no-deps -v /volume1/private/portal-backups:/backup portal node portal/provision.mjs backup /backup/NEW_SNAPSHOT_NAME
```

The command takes a SQLite snapshot and copies every referenced file version. Length, SHA-256 and database integrity must pass. A nonzero exit means the backup is incomplete. Save the deployment configuration and a coordinated collector queue snapshot separately. Pause the collector for a consistent cutover. If restoring an older Portal snapshot, replay newer punches from the preserved spool by resetting its delivery markers on an offline **copy** of the queue, or re-read approved reader history with a fresh queue. Verify deduplication before accepting new activity. Never discard unsent records.

For rollback, stop writes and the collector, preserve the failed store and bind the prior image to a clean directory containing a verified metadata and media pair. Rehearse recovery on an isolated host first. Verify a sample file revision, project grant, pending decision, attendance timestamp and private cashbook access. Invalidate any outstanding recovery codes that could have reappeared in an older snapshot. Confirm the recovery point with operations before reopening access.

## Routing contract for the production service

| Surface | Expected behavior at the public origin |
| --- | --- |
| `/` and `/#/Projects` | Serve the Portal shell. Restore an authorized deep link after sign-in. A normal visit opens Projects. Hash fragments are client routes. Do not use the older `/khp` prefix. |
| `/account` and `/api` | Derive identity from the authenticated session. Reject a mismatched `as` selector. Never accept the selector as proof of identity. |
| `/editor`, `/canvas`, `/studio`, `/writer`, `/flow`, `/studio-api/*` | Keep same-origin frames, project context, editor rights and revision checks. Maintain the separate script, storyboard, timeline and Moodboard formats. Restrict embedded content to the Portal origin. |
| `/open-studio` | Carry the allowed project and selection into the hash route. Recheck the recipient's permissions before serving the target. |
| `/media` and `/media/{id}` | Authorize each file and revision, including seeks. Preserve range requests, content type, length, disposition and partial response headers. Resolve the media ID from stored relationships and session access. Use the authenticated session for viewer identity. Embedded media also expects a same-origin referring project. |
| Fonts, design files, PDF workers and bundles | Serve only the intended compiled assets and runtime dependencies. Keep source files, data stores, uploads, configuration, backups and directory listings private. |

## Checks at the intended address

- Verify name resolution and the certificate from the studio and a remote network. Open `https://portal.synology.me/` in a clean browser. Expect sign-in and then Projects. A visitor without access must receive no project data.
- Compare an administrator, an artist and a restricted freelancer. Open a saved artwork link, revoke access and retry both the document and byte-range requests. Confirm the former viewer loses access to the underlying material.
- Create and reopen a task comment, delivery revision, Moodboard item, screenplay, storyboard panel and timed SceneFlow link. Confirm cross-user notifications and a single calendar entry for each call.
- Test a provider outage, an interrupted upload and restoration in isolation. If access or data integrity fails, stop writes, preserve the audit trail, roll back the service and restore a consistent metadata and media pair. Reconcile writes before reopening.

The [architecture context](KHP-PORTAL-Architecture-Context.md) details the reference data model, proposed APIs and migration order.
