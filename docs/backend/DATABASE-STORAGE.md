# Files, shared drives, AI and operations

[Gallery storage](../../backend/migrations/versions/0030_production.sql) binds the project and space to the same published version. A partial unique index limits each project to one cover. Metadata remains subject to file visibility. Download checks are independent. Derived posters and playback remain open.

[Database map and notation](DATABASE.md) · [Architecture on Synology](ARCHITECTURE.md) · [Co-editing](DATABASE-LIVE.md) · [Security](SECURITY.md)

## File storage

[0059_generation](../../backend/migrations/versions/0059_generation.sql) protects ai.image_jobs and media.board_images by board access. Leases, actor, board generation, ordered input versions, prior result, profile, fingerprint, policy generation and seed control publication. The worker re-resolves the source graph and verifies output bytes before attachment. Cold recovery includes published objects, invalidates pending generations and queues failed candidates for removal. Images have no ordinary project file listing or library link.

[0057_working](../../backend/migrations/versions/0057_working.sql) introduces enabled working_folders for project spaces, drive_changes and private drive_parts. Reservations cover pending snapshots. A decision links staging to a single reviewed upload or queues discarded parts for reclamation. The logical backup includes pending review parts. Quarantine disables roots, cancels restored verification jobs for these changes and discards unfinished scans. [Read-only observation](../../backend/khp/observe.py) currently handles direct children and never treats missing files as deletions. Rename evidence, bindings, reconciliation of deletes and conditional write-back remain open.

[0056_exports](../../backend/migrations/versions/0056_exports.sql) binds document_exports to the exact saved revision, owner, session, policy, expiry and format. Recheck the source digest and lease before publishing. Derived files use the discard queue. Recovery invalidates these jobs. [Task field undo](../../backend/khp/undo.py) reuses command receipts, task history and expiring reviews without deleting a row.

[0052_movies](../../backend/migrations/versions/0052_movies.sql) stores optional movie metadata on immutable media.file_versions alongside the mutually exclusive still inspection. No original tags, file paths or timing guesses are exposed.

[0054_previews](../../backend/migrations/versions/0054_previews.sql) stores actor and policy scoped playback_plans, immutable plan_windows, deduplicated preview_sections and individual preparations. File versions, active trims, offsets, alpha interpretation and geometry are in the recipe. Store a new object per attempt, publish only under its lease and schedule superseded candidates for cleanup. A policy change or expiry discards demand. Quarantine removes derived state before a restore reopens. Preview objects are disposable and excluded from the recovery inventory.

See [media decisions](MEDIA.md), [transfers](MEDIA-TRANSFERS.md), [combined playback and caching](MEDIA-PLAYBACK.md) and [Moho compatibility](MEDIA-MOHO.md) for the detailed behavior.

**One logical file can have many saved versions.** The project name and working path may change. Every published version has an immutable ID, exact bytes and checksum. An approved delivery, gallery image, sketch, voice message, timeline take, PDF page, receipt or profile image resolves its pinned version through the appropriate access check.

```mermaid
erDiagram
    SPACES ||--o{ FILES : owns
    FILES ||--o{ FILE_VERSIONS : versions
    OBJECTS ||--o{ FILE_VERSIONS : stores
    FILE_VERSIONS ||--o{ DERIVATIVES : generates
    OBJECTS ||--o{ DERIVATIVES : stores
    UPLOAD_SESSIONS o|--o| FILE_VERSIONS : publishes
    UPLOAD_SESSIONS ||--o{ UPLOAD_PARTS : accepts
    FILE_VERSIONS ||--o{ MEDIA_STREAMS : describes
    PLAYBACK_PLANS ||--o{ PLAN_SECTIONS : orders
    PREVIEW_SECTIONS ||--o{ PLAN_SECTIONS : supplies
    PREVIEW_SECTIONS ||--|{ SECTION_INPUTS : requires
    FILE_VERSIONS ||--o{ SECTION_INPUTS : contributes
    WORKING_FOLDERS ||--o{ WORKING_FILES : watches
    FILES ||--o| WORKING_FILES : maps
    WORKING_FOLDERS ||--o{ DRIVE_CHANGES : observes
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `media.files` | Space, stable file ID, creator, purpose, optional directory entry, current version, lifecycle | Entry holds the display name for listed files. Current version belongs to this file. Restricted evidence has a mandatory parent policy and stays out of the ordinary catalog. |
| `media.file_versions` | File, revision number, verified object, author, origin, original filename, optional superseded version, publication time | Unique file/number and publication intent. Immutable. Pin by ID even when the user later selects a different current version. |
| `media.objects` | Workspace, opaque storage key, SHA-256, byte count, detected type, verification state, optional dimensions, duration and timebase | Unique storage key. Positive bounded size. Hash verifies content. Never expose a global hash lookup or infer rights from identical bytes. |
| `media.upload_sessions` | Initiator, exact destination and purpose, expected head, key, expected bytes, confirmed offset, checksum, state, expiry, reserved bytes, result ID | One result per upload. Lock offsets on resumable writes. Reject overlapping or mismatched parts. Index actor/status and expiry. |
| `media.upload_parts` | Upload, start byte, length, private part key, digest and accepted time | Unique upload/start. Positive length, no overlapping accepted ranges. Contiguous coverage determines the durable resume offset. |
| `media.media_streams` | File version, stream index, codec, timebase, rate, geometry, channels, alpha evidence, color data and probe version | Unique version/index. Preserve timing, rotation and alpha metadata. Unknown is distinct from opaque. |
| `media.image_sequences`, `media.sequence_frames` | Sequence revision, frame rate, color policy and authorized member file versions by frame number | Unique sequence revision/frame number. Preserve immutable frames and explicit gap decisions. Use an exact sequence revision for playback. |
| [0050_stills](../../backend/migrations/versions/0050_stills.sql) | Optional inspected still information on immutable versions. A sequence revision has at most one successor. Same-space file and version keys on every original or held frame | Blank intervals have no file. A held frame repeats the exact previous version. Old revisions and names are retained. |
| `media.playback_plans` | Document, revision, timeline sequence, profile, renderer version, full interval, preparation state | Unique plan per exact revision/sequence/profile/renderer. Join authorized requests through the same durable job. Never use it as a per-viewer playhead. |
| `media.preview_sections`, `media.plan_sections` | Scope, sequence, dependency digest, profile, renderer, frame interval, object, validation and readiness. Plan, ordinal, section | Unique render key including interval and scope. Unique plan/ordinal. Reuse an identical verified section across revisions only if dependencies match. Enforce complete ordered coverage before reporting ready. |
| `media.section_inputs` | Section, source occurrence, exact file version or still sequence revision, layer order, role and frame mapping | Typed references within the checked scope. Preserve every contributing video, still and audio dependency. Reauthorize all sources on serve and invalidation. Index by version and section. |
| `media.derivatives` | File version, profile, tool version, state, object, failure code | Unique input/profile/tool version. Poster, thumbnail, waveform, proxy and preview inherit the original's restrictions. Replace only by new derivation. |
| `media.library_items`, `media.resource_links`, `media.collections`, `media.collection_items` | Space, resource kind, URL or file version, optional cover. Collection, versioned item, display order and usage | Typed resources for Library, PDF reader, gallery, behind-the-scenes, covers and player. A link does not copy rights. Restrict freelancers to resources linked within their permitted projects. |
| `media.gallery_items` | Project, file version, category, caption, order, selected cover and visibility | Keep gallery and behind-the-scenes media pinned to authorized versions. A project cover must fit its audience. |
| `media.working_folders`, `media.working_files` | Project folder entry, approved private mount reference, sync state and last complete scan. File ID, validated relative key, last fingerprint and base version | Unique path per root and one working binding per file. No host paths in clients. Keep only explicitly configured working folders in scope. |
| `media.drive_changes` | Root, operation ID, prior and observed identity, path keys, hash, base version, evidence, outcome and receipt | Unique observed change per root and operation. Separate create, replace, rename, move, delete, conflict and unavailable. Never infer an actor from the file's display name. |

### Publishing bytes

1. Authorize the person, space, target, purpose and quota before accepting bytes. Reserve space for concurrent uploads. Stage under a generated key on the same private volume. Accept any file type for ordinary exchange. Reject unsafe paths, links outside the root and oversized payloads. Use verified formats to decide which operations and inline previews are safe. Apply [OWASP file handling guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) and local scanning or isolated inspection. No external scan service.
2. Verify length, checksum and media metadata. Record a durable pending intent and publish the verified object under a new opaque key without overwriting prior bytes. Verify durable placement before marking available. Keep the object invisible until the database commit.
3. In a short transaction lock the destination and intent, recheck access, expected version, quota and target, then create the file version, move its head, record the receipt and queue derivatives. Return the original result to an authorized retry. A changed head produces a conflict with the candidate preserved for review.
4. After a crash reconcile pending intents against verified objects. Quarantine unreferenced bytes. Mark a missing referenced object unavailable with a repair alert. Never silently substitute the latest take. Expire abandoned transfer staging separately from published data. Keep durable transfer progress independent of final publication.

Grant each process only the needed mounts. Operational folders below describe **proposed logical areas** on this NAS. No existing share is scanned, moved or imported for launch.

| Area | Contents and permitted use |
| --- | --- |
| Database and archive | Private PostgreSQL data, WAL and separate backup area. No shared-drive or web access. |
| Objects and derivatives | Immutable file bytes, protected originals, previews and transcodes. Restricted worker write paths and authorized internal reads only. |
| Incoming and quarantine | Unpublished bytes, blocked artifacts, conflicts, temporary exports and expiring reservations. No public route. |
| Working folders | Direct editing of designated project file copies. Keep the rest of the NAS outside Portal synchronization. |
| Collector and model data | Separate private reader queue, local model weights and [Qdrant on local block storage](https://qdrant.tech/documentation/installation/). No shared-drive mount for database files. |
| Recovery | Protected backup generations, integrity manifests, recovery configuration and independently protected secrets. No application write access to sealed generations. |

### Direct shared-drive changes

Direct edits are allowed for ordinary files in designated project working folders. Existing unrelated NAS contents are outside this plan. A working copy and its last published version must remain separate. Collaborative Portal documents use the [live editing protocol](DATABASE-LIVE.md). Editing a binary video in an external application creates another file version. Portal cannot merge two binary video saves.

| Observed event | Portal outcome |
| --- | --- |
| New file or completed external save | Wait for a stable readable snapshot. Recheck identity, size and change markers before and after copying. Verify bytes and use the normal upload publication path. Never stream an in-progress working file. |
| Confirmed rename within scope | Preserve the file ID, versions and references. Update entry and working path atomically. Check for name collisions. A matching size or hash alone cannot prove a rename. |
| Confirmed deletion | Automatically recycle the entry and its working binding. Keep pinned bytes, decisions and original parent for restoration. Hide normal links under the recycle policy. No permanent removal. |
| Root inaccessible, partial scan, ambiguous move or temporary editor swap file | Mark sync delayed. Reconcile after a healthy full scan with independent evidence or explicit operator resolution. Never interpret missing connectivity as mass deletion. |
| Both sides changed since the same base | Preserve the incoming candidate and current head. Ask an eligible editor to choose or keep both. Never overwrite a divergent working file. |
| Portal upload, rename or recycle | Queue a conditional working-copy update against the last known fingerprint. Suppress the resulting echo using the operation and resulting fingerprint. If a safe conditional change cannot be established, leave a conflict. |

A scoped reconciler combines change observations with periodic full comparisons. Use stable identity or paired evidence for renames and corroborate deletions after a healthy rescan. Review cross-project moves, changed audiences, unknown authors, incomplete evidence and unusual bulk changes. Keep temporary and private areas outside monitored roots.

**Access boundary.** NAS share rights govern direct access to working copies. Portal revocation alone cannot retract drive access. Limit each mapped folder to equivalent or narrower NAS rights. Check named writer attribution and current upload or move rights where possible. If identity or authority is uncertain, hold the proposed change for a named authorized reviewer. Service observations are recorded as such. Never impersonate a user. No Portal password creates a NAS login. Keep staff evidence, financial files, private General work and archived versions out of shared working folders.

### Remote playback and capacity

Authorize each file version and every input to a prepared section. Serve bounded, authenticated ranges through FastAPI. Keep previews only in tab memory on devices. Original uploads and final exports are separate from disposable combined renders. Use the [entire-sequence preparation and cache rules](MEDIA-PLAYBACK.md#prepare-ahead-covers-the-entire-sequence).

Show actual bytes, verification state, preparation progress and playable seconds. Require the full layered composition and audio before advancing. Offer Auto with an explicit quality label and Original. Use [measured demand and scenarios](MEDIA.md#bandwidth-and-concurrency) to prioritize playback.

At 4 decimal MB each, 1,000 saved versions consume about 4 GB for originals. At 100 new versions each day, a year adds roughly 146 GB before backups, derived files, working copies and other media. These are illustrations. Measure actual growth and report separately on published originals, recycle, snapshots, working copies, staging, derived media, database, WAL, model storage and backups. Reserve free space for database writes and recovery first. Cap concurrent staging reservations, throttle optional derivatives and stop new large uploads before disk exhaustion. Never evict approved work to regain space.

## Assistant and search

[0070_chat_slot](../../backend/migrations/versions/0070_chat_slot.py) extends the allowed reservation kinds on ops.compute_slot. The worker acquires the existing exclusive slot for local chat and keeps the lease on uncertain termination until its deadline. No prompt, response, provider secret or new grant enters PostgreSQL. The optional PC cloud relay has no database connection.

[0022_preferences](../../backend/migrations/versions/0022_preferences.sql) implements two typed task formatting preferences with owner-only row policies, unique active settings, version checks and irreversible value removal. The command receipt, audit and outbox exclude questions, answers, drafts and formatting values. Only a confirmed setting has durable content. To avoid reviving later deletions, the current restore quarantine clears all restored preference values until an independent revocation ledger can distinguish them. Proposal handles and panels live in bounded API memory and expire independently of further requests. The relations below describe the larger target.

[0061_search](../../backend/migrations/versions/0061_search.sql) adds `ai.task_points` for pending, active or excluded task versions. Store workspace, generation, project, task and revision only, alongside the index state. Only the worker reads the restricted title projection. The API sees active points with a matching visible source, then rechecks source access on every reply. Quarantine drops all point references. Rebuild from reauthorized sources against an empty private collection before enabling retrieval. No question text, answer or question vector belongs in the database.

[AI decisions](AI.md) · [Eligible sources and preferences](AI-CHAT.md) · [Image publication](AI-IMAGES.md#jobs-and-live-replacement) · [Operations](AI-RUNTIME.md)

**Do not persist conversations.** Keep the question, temporary evidence, citations, draft answers and unconfirmed proposals in volatile memory only while the chat is open. No transcript, thread, saved turn, conversation embedding, project memory or prompt in job payloads, receipts or backups. Keep only explicitly saved response preferences, committed business effects and the independent Mood Board job records. Ordinary project conversations remain in their own [messaging domain](DATABASE-WORK.md#messages-discussions-and-alerts).

```mermaid
erDiagram
    MEMBERSHIPS ||--o{ RESPONSE_PREFERENCES : owns
    MODELS ||--o{ INDEX_GENERATIONS : defines
    INDEX_GENERATIONS ||--o{ CHUNKS : contains
    INDEX_SOURCES ||--o{ CHUNKS : produces
    RESPONSE_PREFERENCES o|--o| INDEX_SOURCES : supplies
    MEMBERSHIPS ||--o{ IMAGE_JOBS : requests
    PLACEMENTS ||--o{ IMAGE_JOBS : generates
    MODELS ||--o{ IMAGE_JOBS : renders
    IMAGE_JOBS ||--|{ IMAGE_INPUTS : pins
    FILE_VERSIONS o|--o{ IMAGE_INPUTS : guides
    IMAGE_JOBS o|--o| FILE_VERSIONS : publishes
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `ai.settings`, `ai.models` | Workspace capabilities, source policy, limits. Immutable model profile, component and runtime digests, tokenizer, normalization, dimensions, graph, measured peak and qualification state | All fully signed-in active members are eligible in their scope. Deny unknown profiles, disabled modes and external services. Keep model binaries on the NAS. |
| `ai.response_preferences` | Workspace, owner, presentation key, purpose, approved value, revision, enabled state, removal marker | Unique active key per owner and purpose. Owner-only row policies. Forget removes usable content and schedules vector deletion. Keep a minimal revocation record across restores. |
| `ai.index_generations` | Environment, collection purpose, physical generation, model profile, dimension, active pointer, outbox position, status | Separate project sources from personal preferences. One active profile per environment and purpose. Rebuild on model or extraction changes. |
| `ai.index_sources` | Typed source with actual scoped parent FK, current eligible revision, audience scope, owner for preferences, withdrawal marker and event sequence | One row per source identity. Enforce exactly one supported parent type. A preference requires an owner and no project. A project record requires its exact project and space. |
| `ai.chunks` | Source, source revision, generation, ordinal, opaque point ID, locator, digest, indexing state | Unique source/revision/generation/ordinal and unique point ID within a generation. Activate a full set together. No duplicated raw text in Qdrant. |
| `ai.image_jobs` | Actor, board, document generation, generator placement, request and worker job IDs, input fingerprint, expected prior output, model profile, seed, state, usage, optional unique result version | One active job per generator and one result per successful job. Store only the pinned sources needed to reproduce the instruction. The graph stays on the board. |
| `ai.image_inputs` | Job, ordered input, saved connector and source placement, exact revision or selected range, optional image file version, digest | Require at least one text input at acceptance and at most one image. Same board and scope for each edge. Validate before execution and before changing the shared result. |

**Source integrity.** Use typed parent keys to the approved brief, task, checklist item, project message, creative publication, file or private preference. Check both project and object scope. Index by generation and state, by source and revision, by owner and purpose, and by board, node and active status. A vector hit confers no right. Check current PostgreSQL access, publication and revision before reading text, returning or reopening evidence, showing a preference or serving an image.

**Durability.** Use the ordinary command receipt for a confirmed action and the domain's own audit trail. Keep only opaque short-lived scheduling metadata for chat. Index changes and independent image jobs use the durable worker. For a saved board, pin exact input data via document sequence and retained source versions. A private preference removal or project withdrawal invalidates results immediately, even while Qdrant is offline.

**Search fallback.** Ordinary Portal search uses permitted relational queries including exact, prefix and bounded full-text matches. Filter before pagination and ranking. Private self-service search stays in the owning domain. Never copy casework, DMs, staff records, attendance, secrets or financial records into an AI index or prompt. Return authorized facts and links when inference is unavailable.

## Commands and workers

[0062_compute](../../backend/migrations/versions/0062_compute.sql) adds a single `ops.compute_slot` row. Reserve it in the same short transaction as the preview, inspection or image claim, or just before encoding. A failed reservation rolls back the attempt. Success increments an epoch. Validate that epoch, the heartbeat and the deadline before accepting a model result or publishing media. An expired heartbeat stops publication. Keep the slot unavailable until confirmed release or the hard deadline. A previous holder cannot release a newer reservation. Restore quarantine advances the epoch and clears the measurement. The API exposes aggregate status to Admin only.

[0063_backups](../../backend/migrations/versions/0063_backups.sql) records the operator's successful logical archive snapshot time, schema revision and manifest digest in ops.backup_runs after synchronizing its inventory. Only the snapshot time is readable by the API under Admin policy. Ignore historical runs after quarantine. A database timestamp alone cannot verify present availability or retention of the files. Report [PostgreSQL archiver statistics](https://www.postgresql.org/docs/18/monitoring-stats.html#MONITORING-PG-STAT-ARCHIVER-VIEW) separately. Completion of the last attempt does not prove the entire archive is continuous.

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `ops.command_receipts` | Unique workspace/principal/request ID, operation, safe input fingerprint, outcome, result IDs, committed version | Authenticate first. Reject key reuse with changed non-secret inputs. Check current access before returning a result. Never capture a password, one-time secret or digest of a password-bearing payload. |
| `ops.workspace_cursors`, `ops.outbox` | Unique workspace counter. Unique event ID and workspace/sequence, aggregate version, event kind, minimal typed references, origin, committed time | Allocate ordered business changes under the counter lock in the same transaction. Use one envelope for a multi-row command. Live editor changes have their own document sequence. |
| `ops.jobs`, `ops.consumer_inbox` | Job kind, unique cause/action key, due, priority, lease, attempts, last error code. Unique consumer/event ID | Lease due rows, validate again before effect and deduplicate application. One scheduler for each kind. Dedicated Studio dispatch state owns its own due time. |
| `ops.audit_log` | Human or service actor, action, restricted target reference, time, outcome, trace, redacted reason | Append-only to runtime roles. Separate denied attempts survive rollback. No content, PINs, private paths, rates or tokens in operational logs. |
| `ops.batches`, `ops.batch_items` | Owner, import/export/bulk/undo, workspace and destination, manifest digest, expected versions, reviewed changes, execution receipt | Stage and validate each typed row. Correct invalid rows, issue a new preview and recheck the complete set at commit. [Task batches](API-FILES.md#reviewed-batches-and-exports) succeed or fail together. Bound private exports by audience, owner and expiry. Undo via authorized compensating commands on unchanged rows. |
| `ops.command_reviews` | Typed domain, actor, session, proposed action, target versions, policy, audience, expiry and consumed receipt | Scoped short-lived review metadata where a domain has no review table. Keep sensitive fields in their owning domain. Exclude passwords, chat inputs and unconfirmed AI proposals. |
| `ops.import_links` | Source system, project, file or document identity, entity type, external key, typed destination FK | Preserve external identity across retries. Identical source names or IDs in different documents remain independent. Link only unambiguous mappings. |
| `ops.backup_runs`, `ops.deletion_records` | Recovery point, schema version, manifest reference, verification and restore results. Minimal retired identifiers and reason | Keep independently protected recovery manifests and later revocations/deletions available during restore. Never back up secrets in ordinary reports. |

**Consistency.** Verify the actor and input, check for a previous receipt, lock the affected rows, re-evaluate policy and expected versions, apply changes, then write audit, receipt and events together. Conflicting concurrent claims retry by key. Consumers can receive an event twice. Enforce a unique business result or consumer/event pair in the same transaction as its effect. Advance filtered client cursors through hidden events without disclosing contents. Reset a cursor older than retained events with a fresh authorized snapshot.

0023_replay stores per-session positions and policy versions in `ops.live_cursors`. A random ID references a bookmark, kept for up to one hour and bounded to the most recent 256 per person during normal use. Scope is the combined message and alert stream. Use a new snapshot for missing history or a gap above 4,096 events. [Quarantine](../../backend/khp/restore.py) deletes restored bookmarks.

**Workers.** Index pending jobs by priority/due time/ID and leases by expiry. Use [row locking with SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE) only to claim queue work. Commit the lease before processing media or calling a local model. Check the lease token, actor, scope, version and existing result again before commit. Recover abandoned leases, apply bounded backoff and provide a restricted failure list for intentional replay. Keep high-priority alerts, attendance acknowledgements and live work responsive. Use one capped heavy job initially.

## Retention and recovery

[0034_job_review](../../backend/migrations/versions/0034_job_review.sql) adds an operator UUID per verification. The scoped diagnostic projection contains no source path, name, person, object key or upload ID. A locked retry updates only the due time of an eligible pending verification. Existing fence, staged range and reclamation rules apply.

[0035_library](../../backend/migrations/versions/0035_library.sql) binds each file and cover to a same-space revision. The resource shortcut requires a current source row as well as a readable destination. Collection membership is unique by reference and ordered by position. Actor, request, action and changes are in an insert-only history. See [library checks](../../backend/tests/test_library.py).

| Class | Policy |
| --- | --- |
| Published work, approved and older versions, messages, posted finance and attendance evidence | Keep history. Ordinary removal hides or recycles data and preserves references. Require a separate storage and privacy review before permanent removal. Do not infer a 30- or 90-day purge. |
| Drafts, preferences, personal boards and General | Sync privately. Only unsent work, device-specific settings and bounded temporary caches stay on the device. Clear account-specific cached data and keys on sign-out. Keep [sealed unsent work](COLLABORATION-PROTOCOL.md#local-journal) isolated until an authorized recovery. |
| Secrets, temporary transfers, previews, expired exports and derived indexes | Enforce credential expiry and explicit forget requests. Remove temporary data when no active session or intent needs it. Rebuild derived data from permitted sources. |
| Backups and legal or operational holds | Retain enough immutable objects for every retained recovery point. Store a protected purge and revocation record across restores. Set backup rotation, space limits and minimum recoverable window before launch. |

**File history.** [Restore as copy](COLLABORATION-PROTOCOL.md#history-and-restore-as-copy) creates a new document and leaves the source untouched. Retain previous accepted creative field values through journal compaction. The following operational procedure applies to recovery of the service after a fault.

**Engineering targets for review.** Aim to lose at most 15 minutes of acknowledged changes and restore service within four hours after a recoverable logical fault. Measure both against the combined database, immutable object archive, working bindings, configuration and collector queue. These targets remain unverified. Losing the entire NAS can also destroy all on-NAS backups.

1. Start with a scheduled physical base backup and continuous [PostgreSQL WAL archiving](https://www.postgresql.org/docs/current/continuous-archiving.html) to separately protected storage. Configure timely archiving for quiet periods. Back up configuration, permission mappings and collector queues consistently. Do not copy a running database directory as an ordinary share.
2. Copy verified immutable bytes incrementally. Record a recoverable database position with a consistent manifest of required keys, hashes and schema version. Only declare a point good once all required WAL, objects, editor checkpoints and later changes through that point are verified. Alert when the last **complete** point exceeds the target. Keep pending drive changes for independent comparison.
3. Restore into isolation with users, synchronization, readers and workers paused. Replay through a complete point. Check constraints, row counts, sampled content hashes, all pinned references, editor replay and outstanding intents. Reconcile later grants, password resets, forgotten data, revocations and pending work before reopening. Invalidate sessions, confirmations and temporary access. Require fresh credentials wherever state is uncertain.
4. Compare live working files to the restored baseline without automatic overwrites or mass recycling. Reconcile unsent reader batches idempotently. Rebuild Qdrant and derivatives. Exercise one protected login, denied read, approved file, timeline, closed-tab job and historical shift. Record measured recovery time and loss. Rehearse before relying on release backups.

**Local recovery evidence.** The [opt-in overlay and runbook](../../deploy/khp3/README.md#physical-database-recovery) provide WAL archiving and a physical backup command. The [isolated PostgreSQL test](../../backend/tests/recovery_check.py) recovered a verified base through a named restore point, excluded a later change and rejected a corrupt copy. Archive retries must be byte-identical. The independent [logical test](../../backend/tests/test_restore.py) covers the application files and reader queue. Site encryption, schedules, off-device retention, complete point monitoring, synchronized evidence and elapsed recovery targets remain unverified.
