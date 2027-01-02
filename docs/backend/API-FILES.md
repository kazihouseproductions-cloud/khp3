# Files, playback, imports and background work

Long original downloads recheck the original session and version grant after 4 MiB or one second at the next send boundary. Revocation aborts the stream. A new request is checked independently. See [the active stream tests](../../backend/tests/test_stream.py).

**Connected subset.** [Upload commands and tus](../../backend/khp/uploads.py) accept `purpose=file` in private General and permitted project spaces. [Verification](../../backend/khp/worker.py) checks part integrity, assembles, scans and checks current grants and the expected head before publication. [Original file versions](../../backend/khp/files.py) support authenticated GET and HEAD with single byte ranges. [SceneFlow preview](../../backend/khp/playback.py) includes authorized silent section reuse and playback for the supported Cut profile. Full cache and format coverage remain open. See [transfer evidence](IMPLEMENTATION-STATUS.md#be-003--authorized-resumable-transfers).

The [local worker](../../backend/khp/probe.py) can return optional movie information on listResources, getFile, listFileVersions and getFileVersion. It covers one 24 fps MOV or MP4 video track up to 1,440 frames and 1920×1080, selected 8-bit codecs, even dimensions and square pixels. Check metadata and every decoded frame. Alpha denotes a channel requiring preservation. A null field means the file is ineligible for a movie take. Preserve the original independently of codec support. One optional aligned mono or stereo stream may use AAC-LC, PCM S16LE or PCM S24LE at 44.1 or 48 kHz. Require zero-based continuous sample timing and matching video duration. Movie.audio reports whether it is present. Incomplete, ambiguous or unsupported audio disqualifies the movie.

[Verified stills](../../backend/khp/stills.py) on new file versions are optional. listResources, getFile and version reads expose still with format, width, height, alpha channel and profile class only after a successful decode. The worker checks ordinary 8-bit PNG RGB/RGBA or JPEG RGB, up to 32 MiB, 8192 per side and 16,777,216 pixels. Unknown or unsupported data remains download-only. Scanning and image qualification are separate. No backfill yet.

[Numbered groups](../../backend/khp/image_sequences.py) require Upload in General or project scope. Supply label, fps_n, fps_d, color_policy srgb (untagged treated as sRGB), gap_policy reject, hold or blank, optional previous sequence ID, and frames with frame, file_id and version_id. Confirm between two and 2,000 numbered originals within 2,000 timeline frames. Require a matching name stem, dimensions, format, alpha and profile. Reject malformed or mixed groups with 422. Rejected gaps include missing_frames. A superseded previous revision returns 409. A hidden version returns 404. The createImageSequence event and receipt pin the immutable result. listResources accepts kind image_sequence for scoped summaries.

Use `purpose=receipt` and the project space ID for [claim evidence](API-OFFICE.md#project-finance). The owner must remain a project participant. No shared Upload grant is needed for this private destination. Transfers include `purpose` and `attached`. A verified version is private until submission, can only be bound once and never appears in ordinary file history. The standard protected content URL rechecks access between chunks.

Use `purpose=evidence` in the requester's own General space for a private staff request. These uploads have no ordinary file head, existing target or project audience. Choose unattached verified versions from listTransfers and send evidence_versions in previewCase. getCase returns the download references. Read exact file and version IDs through readFileContent.

[API conventions](API.md) · [Frontend connection](API-FRONTEND.md) · [Transfers](MEDIA-TRANSFERS.md) · [Playback](MEDIA-PLAYBACK.md) · [Job storage](DATABASE-STORAGE.md#commands-and-workers)

All browser paths follow `/api/v1`. Media bytes use the existing secure session and an opaque, same-origin URL. Authorize the exact version, parent and operation on every request. A file in a message, private report, claim or editor retains its own protection.

## Resumable transfers

For a mapped project, [working folder review](../../backend/khp/working.py) accepts getWorkingChanges with status review, kept or submitted. The caller must be an Admin with separate current project Upload access. A scan has no inferred author. Submit resolveWorkingChange with base_version, sha256, current_head (nullable), reason and decision keep, publish or separate. Only separate includes new_name. An altered observation or changed head returns 409. The receipt and event use resolveWorkingChange. A submitted upload_id identifies the ordinary verification job. A submitted decision alone does not publish bytes. The first pass has no write-back, automatic rename or recycle. See [tests](../../backend/tests/test_working.py).

Use one transfer client for project uploads, General, Studio, Library resources, drafts, receipts, evidence, generated exports and message attachments. Follow [the offset protocol](MEDIA-TRANSFERS.md#resumable-upload) including headers and interruption behavior.

| Operation ID | Method and path | Request or selection | Result and enforcement |
| --- | --- | --- | --- |
| `startUpload` | `POST /uploads` | Purpose, destination, name, byte length, declared media type, optional target file and expected head | Check rights, size and reserve capacity. Return upload ID, same-origin content URL, offset, limits and expiry. |
| `getUploadOptions` | `OPTIONS /uploads/{id}/content` | Protocol discovery | Advertise supported tus version and limits only. No object discovery. |
| `headUpload` | `HEAD /uploads/{id}/content` | Authenticated initiator, tus version | Return durable offset, length and protocol version without caching. |
| `appendUpload` | `PATCH /uploads/{id}/content` | CSRF, tus 1.0.0 headers, exact offset and bounded offset stream | 204 and new durable offset. Return 409 on mismatch. Never advance from browser progress alone. |
| `getUpload` | `GET /uploads/{id}` | Initiator | Durable bytes, verification, failure code, expiry and existing publication result. |
| `completeUpload` | `POST /uploads/{id}/complete` | All bytes accepted, expected destination version and request ID | Verify safely. Return pending status or one immutable authorized version. Recheck all rights at publication. |
| `cancelUpload` | `DELETE /uploads/{id}` | Initiator | Cancel uncommitted data only. A published version survives a late cancellation. |
| `listTransfers` | `GET /me/transfers` | Active or recent, cursor | Own upload and export jobs, permitted resumptions and current results across pages. No false claim to control a browser's native download. |

**Flow.** Select up to 2,000,000,000 bytes per file. Resume at the NAS offset and compare the accepted prefix after reselection. Stream raw parts. Never send binary in an action header, JSON or the WebSocket. Verify content before making a version available. Show transfer, verification and publication separately. An attachment upload does not submit the enclosing message, case, expense or delivery. Restrict unpublished attachments to the owner and intended purpose. Reuse the version on a safe retry.

## File versions, resources and Library

[Library](../../backend/khp/library.py) uses a required `space_id`, optional `collection_id` and search. General is private. Freelancers can see resources in authorized projects only. Creation requires Upload in a project. Send `kind` (note, url or file), `label`, `detail` and optional cover. Files and covers take an exact same-space `file_id` and `version_id`. URLs are HTTP(S) without credentials, with no server fetch. A writable author or production manager can replace label, detail and cover with `base_version`. A link checks `item_id`, `item_version` and `usage` (use or reference). It records the selected metadata version, displays the current label and discloses changes. Both ends must remain readable.

Collections take `kind` (folder, comparison or pictures), `title`, `caption` and up to 200 ordered local references by item ID or pinned file. Updating requires the current version and an exact `removed` list. An unsupported reference returns 422, a hidden location 404, a denied write 403 and changed version, duplicate link or changed removals 409. A vote takes `choice` of vote or null. Version reads include `votes` and `voted`. Commands record their operation ID as the event and issue a receipt. No NAS index, picture validation or live comparison rendering yet.

| Operation ID | Method and path | Request or selection | Result and enforcement |
| --- | --- | --- | --- |
| `getFile` | `GET /files/{file}` | File ID | Permitted metadata, head version, preview state and capabilities. |
| `listFileVersions` | `GET /files/{file}/versions` | Cursor | Authorized historical labels, immutable version IDs and creator metadata. |
| `listFilePlacements` | `GET /files/{file}/versions/{version}/placements` | Exact version and cursor | Readable current saved storyboard panels and active Edit takes for that exact file revision. Multiple artwork passes on the same panel appear once. |
| `getFileVersion` | `GET /files/{file}/versions/{version}` | Exact immutable version | Inspection state, safe format, duration, dimensions, timebase, alpha, derivatives and allowed actions. |
| `headFileContent` | `HEAD /files/{file}/versions/{version}/content` | Representation and permitted disposition | Headers only. Verify access even when a cached validator is supplied. |
| `readFileContent` | `GET /files/{file}/versions/{version}/content` | Original or permitted derivative, inline or attachment, optional Range and If-Range | Protected original download, poster, thumbnail, audio, PDF, waveform or playback proxy. Return 200, 206 or 416 according to range rules. |
| `createImageSequence` | `POST /spaces/{space}/image-sequences` | Ordered numbered still versions, frame rate, gap and color policy | Check the sequence and each permitted image. Return immutable sequence revision or exact missing frame errors. |
| `listResources` | `GET /resources` | Space, type, Library, creative, personal or compare filter and cursor | Visible typed rows from entries, documents, file versions, personal boards and Library. Check links individually. |
| `listLibrary` | `GET /library` | Location, collection, search, cursor | Permitted library items. Restrict freelancer scope. |
| `createLibraryItem` | `POST /spaces/{space}/library-items` | Permitted URL, file version, note or asset and optional cover | Create a checked resource. Never fetch an arbitrary submitted URL on the NAS. |
| `editLibraryItem` | `PATCH /library-items/{item}` | Label, cover or permitted metadata and version | Authorized editor. No implicit permission changes. |
| `linkResource` | `POST /spaces/{space}/resource-links` | Item, target, use or reference, checked versions | Reuse or link once, validating source and destination. No grant through a shortcut. |
| `listCollections` | `GET /spaces/{space}/collections` | Kind, cursor | Visible folders, resource comparisons or picture collections. |
| `createCollection` | `POST /spaces/{space}/collections` | Kind, title and authorized initial items | New collection with ordered version references. |
| `updateCollection` | `PUT /collections/{collection}` | Version, caption, ordered typed items, approved removals | Validate membership, references and access. Removing an item leaves the underlying file intact. |
| `setFileVote` | `PUT /files/{file}/versions/{version}/vote` | Choice or null | One vote per actor and exact version. Return permitted aggregate. |
| `getWorkingChanges` | `GET /admin/working-folders/{folder}/changes` | Status and cursor | Authorized sync operator sees permitted discrepancies, safe display names and reasons. No mount paths. |
| `resolveWorkingChange` | `POST /admin/working-changes/{change}/resolution` | Reviewed keep, relink, separate copy or recycle, version and evidence | Authorized operator with destination rights. No arbitrary filesystem operation or bulk deletion. |

File names, moves, recycling and folder sharing use [space commands](API-ACCESS.md#projects-and-spaces). Use [discussions](API-WORK.md#messages-comments-and-notifications) for annotations and conversations. Direct shared-drive saves use the [private reconciliation policy](DATABASE-STORAGE.md#direct-shared-drive-changes). The HTTP interface never grants access to arbitrary NAS paths.

Follow [authenticated range semantics](MEDIA-TRANSFERS.md#authenticated-downloads-and-seeking). Return exact length, a representation-specific ETag, Accept-Ranges and correct Content-Range. An unknown format remains a protected download. Inline only verified safe formats. Never substitute a proxy for a requested original. Progress uses bytes read and known length when Portal controls the stream. Use the browser's download UI for native saves. Do not accumulate a 2 GB Blob in memory.

## Playback and Prepare ahead

The first [playback implementation](../../backend/khp/playback.py) requires the saved cut revision_id, sequence_id, 24 fps playhead and h264 support. Auto and preview return a private one-day plan for combined-720-v1, capped at 1280×720 without upscaling. Require flow/edit visibility plus flow/view throughout. The first three sections from the requested playhead receive priority. Use first and exclusive end with the paginated manifest. Each result contains the ordered exact source frame mapping and state. A pending section returns 503 with retry guidance. An unsupported Original request returns 422. Losing permission, a policy change or expiry hides the plan. Only combined pictures with matched source sizes, 4 tracks and up to 12 inputs per interval are supported. The preview uses black behind the final stack. Effects, local Original, adaptive tiers and full cache policy remain open.

The [renderer](../../backend/khp/render.py) selects combined-720-aac-v1 for a section with audio. Hidden clips contribute neither picture nor sound. Resample to stereo at 48 kHz, take 2,000 samples per 24 fps frame, pad the active interval, mix, limit peaks and encode AAC. Silent sections keep the existing renderer ID. Validate the finished container, decoded frames and audio before serving. The authorized browser session starts muted.

prepareSequence takes revision_id, sequence_id and profile. Its private durable job reports exact ready frames, missing interval starts and failed IDs. Cancel with DELETE and a request ID. Other subscriptions and active playhead windows remain independent. Reuse requires an identical renderer, timeline interval, mapping and ordered pins within the same document. No reuse through a file name.

| Operation ID | Method and path | Request or selection | Result and enforcement |
| --- | --- | --- | --- |
| `createPlaybackPlan` | `POST /documents/{document}/playback-plans` | Pinned revision or acknowledged head, sequence, playhead frame, requested quality and decoder capabilities | Resolve layers, timebase, total interval, first window, missing work and authorized representations. Reuse only validated scoped sections. |
| `getPlaybackManifest` | `GET /playback-plans/{plan}/manifest` | Frame window, allowed profile and cursor | Current status, ordered initialization and section IDs, timings, source mappings, ready intervals and fallback choices. |
| `getPlaybackSection` | `GET /playback-plans/{plan}/sections/{section}/content` | Profile and optional range | Return available authorized bytes. Verify the entire dependency set and plan membership. A missing section has a retryable status, never a blank success. |
| `headPlaybackSection` | `HEAD /playback-plans/{plan}/sections/{section}/content` | Same authorization and profile | Representation-specific headers without a body. |
| `prepareSequence` | `POST /playback-plans/{plan}/preparations` | Pinned sequence revision, chosen profile, command ID | Request coverage of the entire sequence. Return preparation job and ready duration. Survives tab closure. |
| `getPreparation` | `GET /preparations/{preparation}` | Subscribed preparation | Ready and total frames, coverage gaps, failed sections, safe reason and retry status. |
| `cancelPreparation` | `DELETE /preparations/{preparation}` | Own request | Release that demand only. Do not cancel another viewer's valid request. |

Use [combined playback](MEDIA-PLAYBACK.md) on every path. Auto can choose verified lighter renditions. Original uses actual sources at intended quality. Neither may omit layers. The five-second lower clip remains visible after a four-second upper clip ends. Keep Moho transparency through composition. Start with a short playable window, hold the last complete frame on a stall and resume automatically. Show loading, actual quality, NAS preparation and local buffer separately. Keep decoded previews in bounded tab memory. Seek by cancelling obsolete byte requests and fetching the new window. A changed timeline requires a fresh plan for the new revision.

## Reviewed batches and exports

[getExport](../../backend/khp/exports.py) now covers [private journal CSV](API-OFFICE.md#private-accounts-cashbook) and document jobs. For previewExport supply document_id, revision_id, base_version of the document and format csv or json. Require General ownership or project Export. Confirm with base_version, plus current_password for full JSON including internal IDs and alternate takes. createExport returns 202. Check queued, ready, failed or expired status. Download via the returned file and version IDs for one hour with the original session and unchanged policy. CSV supplies literal formula-safe cells, panel timing or selected takes. Both formats exclude media bytes, live edits and feedback. See [tests](../../backend/tests/test_exports.py).

A performance comparison uses the same review, confirmation, status and download operations. Supply format xlsx, the current policy as base_version, 2–20 distinct person_ids and optional start and end dates. Confirm with the current password. Recheck the authorized comparison before queuing its immutable summary. The resulting workbook contains literal labels and numeric values, with no user formulas, task titles, account IDs or private adjustment reasons.

[Task history](../../backend/khp/undo.py) can supply undo_request_id for the actor's current field edit. previewUndo takes kind task_fields, task_id, original_request_id and base_version. Use confirmUndo with the same version. Recheck authority, current values, actor and accepted version before writing a compensating change. A superseded edit returns 409. Confirmation produces new history, an event and receipt. [Undo tests](../../backend/tests/test_undo.py).

The [implemented capture variant](../../backend/khp/batches.py) accepts `kind=task_capture`, `space_id` and up to 100 draft rows with stable `row_id` values. A parent can be an existing task with a version or another row in this proposal. Review returns row errors, expiry, a revision and a digest. Correcting the rows changes the revision. Confirmation rechecks the current policy, project, parents and all rows, then records one command receipt containing `batch_id`. Conflicts return 409 and expiry returns 410. [API05 coverage](../../backend/tests/test_batch.py) includes duplicate confirmations. Additional import, undo and export variants remain planned.

| Operation ID | Method and path | Request or selection | Result and enforcement |
| --- | --- | --- | --- |
| `previewBatch` | `POST /batches` | Kind, destination, source file version or stable draft rows, mapping options and expected versions | Stage a private preview. Validate all rows, duplicate source identities, parents, recipients, dates, cycles, permissions and conflicts. No live task writes. |
| `getBatch` | `GET /batches/{batch}` | Page of reviewed rows and errors | Owner sees counts, row IDs, proposed effects, conflict locations, preview revision, expiry and receipt if committed. |
| `correctBatch` | `PATCH /batches/{batch}` | Base preview revision, corrected rows or remapping | Revalidate the complete set. Issue a new review revision and invalidate the old one. |
| `commitBatch` | `POST /batches/{batch}/confirm` | Exact reviewed revision, digest, versions and request ID | Recheck all rows and commit the whole batch once or none. Return row-to-result map or page link. |
| `discardBatch` | `DELETE /batches/{batch}` | Uncommitted preview | Abandon staged intent. Never delete committed work or existing uploads. |
| `previewUndo` | `POST /undo-reviews` | Original command or batch receipt, target versions | Original actor only. Compute eligible compensating changes and reject intervening conflicts. |
| `confirmUndo` | `POST /undo-reviews/{review}/confirm` | Reviewed effects and expected current versions | Apply eligible compensation once with new history. Cannot bypass approvals, cashbook void rules, ledger reversals or restore-as-copy. |
| `previewExport` | `POST /export-reviews` | Typed workbook, equation, report, document, media, image or exchange format, scope and pinned revisions | Check Export, show exactly what is included, sensitivity and destination. No private cashbook through this endpoint. |
| `createExport` | `POST /export-reviews/{review}/confirm` | Export review, current versions and password for sensitive exports | Queue an immutable export job. Recheck permissions before producing and serving the result. |
| `getExport` | `GET /exports/{export}` | Own authorized job | State, progress, expiration and restricted file version on success. Download through the file service. |

For quick capture, task-sheet imports, Cutroom conversation task exchange, planned rows and bulk schedule edits, present **all** row errors first. Requiring a correction means no silent omission of invalid rows. A smaller selection is a new batch to review. Carry stable source identities through [import links](DATABASE-STORAGE.md#commands-and-workers). Exact retries cannot create duplicate tasks. Use one transaction for the reviewed mutations, their receipts and outbox rows. If too large, reject before committing and ask for explicitly separate batches. Do not secretly split a confirmed set.

For creative document imports use the same preview with type, version and asset references. Parse staged content outside the final transaction. Create a checked new document or copy. A browser import never replaces a live collaborative head. The atomic task policy does not turn unrelated file transfers into one transaction. A failed attachment or invalid batch leaves existing authorized uploads intact.

## Operations and health

[Verification job status](../../backend/khp/jobs.py) uses the upload UUID as the job ID once queued. The owner must retain current upload authority. A job read includes state, attempts, next attempt and a safe failure code. Service status returns only aggregate verification and cleanup counts, worker contact and a reserve warning to Admin. The worker records contact every 15 seconds. After 45 seconds without contact it is marked stale. [0034_job_review](../../backend/migrations/versions/0034_job_review.sql) adds a separate Admin list of waiting and failed inspections, filterable by state, kind and inclusive business dates. Opaque operator IDs cannot be used as upload IDs. A retry takes the exact attempt number as `base_version` and a `reason`. A pending scan with an unavailable scanner is eligible only during backoff, before a worker acquires a lease. Check complete staged ranges, the original owner, current grant and file head before making the same job due. Reject a stale or permanent failure with 409. No replay of quarantined or already published work. The worker checks access again before scanning and publication. A successful operator command emits `job.queued`. Other job families and live job subscriptions remain open.

`getServiceStatus` is Admin-only. The aggregate `compute` state is idle, reserved or unconfirmed when a heartbeat is missing during a live reservation. `ai` reports API profile configuration only. `inference_capacity` reports the largest model class for which the worker last observed enough memory, one of embedding, text_image or reference_image. Low memory yields low. Missing, stale or invalid measurements yield unmeasured. No model quality, availability or response-time guarantee. See [worker checks](../../backend/tests/test_compute.py).

[0063_backups](../../backend/migrations/versions/0063_backups.sql) adds nullable last_snapshot and last_wal timestamps. The backup field describes completed logical archives only. Recent means a snapshot within 15 minutes. Older snapshots are stale. Missing or future evidence is unknown. The separate wal state is disabled, pending, archived or failed according to the latest PostgreSQL archiver report. There is no credential, path or manifest in the response. A normal refresh creates no command or event. See [restore checks](../../backend/tests/test_restore.py).

| Operation ID | Method and path | Request or selection | Result and enforcement |
| --- | --- | --- | --- |
| `getJob` | `GET /jobs/{job}` | Scoped owner or participant | Minimal permitted kind, status, progress units, result link or safe failure reason. No access to a worker payload. |
| `getServiceStatus` | `GET /admin/status` | Admin | Redacted component availability, queue counts, backup age, storage warnings and qualified AI modes. |
| `listFailedJobs` | `GET /admin/jobs` | Kind, state, interval and cursor | Operator-authorized diagnostics only. Redact private subject data. |
| `retryJob` | `POST /admin/jobs/{job}/retry` | Eligible failed operation, version and reason | Revalidate original actor, policy, source and idempotency before retry. Never replay credentials, AI chat, approvals or obsolete work. |

Use private infrastructure probes `GET /health/live` for process liveness and `GET /health/ready` for core service readiness outside the public router. Limit to the NAS supervisor. Return minimal 200 or 503 with no stack trace. An unavailable optional model degrades its own capability. Backups, restore, initial account provisioning, model installation and import of attendance archives remain restricted NAS procedures.
