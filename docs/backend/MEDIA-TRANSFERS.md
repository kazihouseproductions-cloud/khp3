# Upload, publication and download protocol

[Media decisions](MEDIA.md) · [Playback and caching](MEDIA-PLAYBACK.md) · [File tables](DATABASE-STORAGE.md#file-storage) · [Permissions](PERMISSIONS.md#files-collaboration-and-ai)

## Transfer boundary

[Original downloads](../../backend/khp/files.py) close the opening transaction before sending bytes. They recheck session and access after 4 MiB or one second at the next 256 KiB block, whichever occurs first. A failed check interrupts the response. Already buffered bytes cannot be recalled. The local tests reduce the byte threshold for deterministic interruption. Site proxies and actual network paths still need qualification.

Use one same-origin transfer service across Portal, Cutroom, Canvas and SceneFlow. Send control messages and small progress events through the application. Send the bytes over HTTPS. A live editing socket never carries file bodies. Staff and financial evidence use the same transfer mechanics with their own stricter audience.

**Size policy.** For ordinary Portal files, resources, exports and masters, accept up to **2 GB per file**, interpreted as 2,000,000,000 bytes. Accept exactly that size and reject a larger upload before reserving space. A typical SceneFlow take of about 4 MB is a planning example. It does not impose a 4 MB rejection rule. Accept any file type for ordinary file exchange. A field with a specific function, such as a profile image or playable clip, still needs compatible content. Display the applicable limit before selection. Report decimal sizes to users. Use exact byte counts in the API and binary units for internal buffers.

### Upload states

```mermaid
flowchart LR
    R[Reserve space] --> U[Receiving]
    U --> H[Paused or interrupted]
    H --> U
    U --> V[Verifying]
    V --> Q[Held for review]
    V --> P[Publish file version]
    P --> A[Available]
    A --> D[Prepare previews]
    U --> X[Cancelled or expired]
    V --> X
```

Every transfer has an owner, purpose, exact destination, expected size, expected file head where applicable, immutable request identity and expiry. Persist both the committed offset and any durable publication result. A user can upload several files without creating one large archive. Return one result per item and keep successful files when another fails.

[Receipt staging](../../backend/khp/uploads.py) reuses the same tus and scanning path with an immutable receipt destination. The worker publishes into `finance.receipt_objects`. The private archive inventory includes these objects and their digests. [File delivery](../../backend/khp/files.py) checks current access at the initial range request and during long streams. The owner can reselect an unattached receipt after a failed claim.

## Resumable upload

Use a Portal creation and publication API around the [tus 1.0 resumable upload core](https://tus.io/protocols/resumable-upload). Support a single sequential byte stream per upload. Publish the implemented options accurately. No public tus service or separate storage provider is needed.

| Operation under `/api/v1` | Contract |
| --- | --- |
| `POST /uploads` | Authenticated Portal command with CSRF protection, request ID, purpose, destination, name, length, declared format and expected file/version. Authorize and reserve bytes once. Return the upload ID, same-origin transport URL, policy limits and expiry. |
| `OPTIONS /uploads/{id}/content` | Describe supported tus version and limits. Never expose a file, uploader or destination. |
| `HEAD /uploads/{id}/content` | Require the same authorized initiator. Return the exact durable `Upload-Offset`, `Upload-Length` and `Tus-Resumable` headers with caching disabled. |
| `PATCH /uploads/{id}/content` | Require CSRF, `Tus-Resumable: 1.0.0`, `application/offset+octet-stream` and the current offset. Stream a bounded part. Acknowledge with 204 and the new offset after durable acceptance. A conflicting offset returns 409 without writing. |
| `GET /uploads/{id}` | Return owner-only state, acknowledged bytes, verification outcome, expiry and an existing authorized result. This status endpoint recovers after reload or lost responses. |
| `POST /uploads/{id}/complete` | Idempotent publication command after all bytes arrive. Return a verifying status while inspection runs, then exactly one authorized immutable file version or actionable failure. |
| `DELETE /uploads/{id}` | Cancel uncommitted work and release the reservation once safe. Canceling after publish never deletes the saved version. |

**Part sizing.** Start at 1 MiB on unknown paths. Use 256 KiB–1 MiB after repeated interruptions and up to 4 MiB on stable paths. Use a single part for a small file when suitable. Adjust from confirmed delivery speed and errors. A slow path benefits from smaller retry costs. Excessively small parts multiply overseas round trips. At 200 ms round trip, 477 sequential 4 MiB requests for 2 GB add about 95 seconds of acknowledgement waits if each must wait a full round trip. Measure this overhead.

**Resuming.** The server offset is authoritative. If a response disappears, request the offset before retrying. If the file is still open, resume automatically after the connection recovers. After reload, reselect the local file where the browser needs it. Compare length and a cryptographically verified prefix against the accepted parts before resuming. A name or timestamp match alone cannot identify a file. On mismatch preserve the original upload and offer a separate transfer. Never splice two files together.

**Durability.** Claim one writer with an expiring fenced attempt for the current offset. Stream into a private attempt file and compute a part digest while receiving. Sync the verified part before the PostgreSQL transaction records its key, length, digest and new offset. A stale attempt cannot publish ahead of another writer. Store the accepted part list under `media.upload_parts`, unique by upload and start byte. Keep failed attempts separate. Reconcile abandoned parts on restart. Never hold a database connection or row lock while waiting for a remote body.

**Failure policy.** Begin with automatic retry after roughly 1, 2, 4, 8 and 16 seconds plus jitter for transient failures. Respect server retry instructions. Then show Resume. A deliberate pause stops auto-retry. On resume, verify the selected local bytes against the acknowledged part digests on the same account. On session expiry pause, reauthenticate, verify owner and resume from the confirmed offset. Stop on revoked access, a terminal verification failure, size violation or quota refusal. Use an inactivity timeout per part. A fixed deadline on the whole transfer would reject otherwise healthy slow uploads. Start with 24 hours of inactivity before expiring abandoned uploads and show the deadline. These are engineering defaults.

## Verify and publish once

1. Verify contiguous coverage from byte zero through the declared end. Assemble the parts in bounded reads on the same private volume. Compare each stored part digest, total length and SHA-256 for the assembled file against the client digest when supplied. A mismatch blocks publication. Never store assembled media in PostgreSQL or in a task payload.
2. Accept any extension and identify content independently. Use allowlists for preview, decoding and import operations only. Run bounded, sandboxed local scanning. Limit processing time, image pixels, tracks, expansion and memory in preview workers. Failed mandatory inspection leaves a restricted **Waiting for verification** state. Quarantine dangerous content. An unsupported preview format alone never prevents safe file storage. Treat an explicitly uninspectable format as an opaque attachment with a warning. A scanner outage or positive threat result is a different state. Follow [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
3. Publish a verified object with a generated storage key. Use the [durable publication sequence](DATABASE-STORAGE.md#publishing-bytes). Recheck live ownership, Upload, folder, tab, permissions and quotas under a short transaction. A name collision offers a same-format revision or a new name. Never silently replace another editor's newer version.
4. Persist the file version, receipt and derivative jobs once. If the reviewed command promises a combined send or submission, validate and commit its metadata in the same transaction. If uploaded independently, a later failed placement leaves the saved version available only in its original authorized destination. A file in a private staging area does not become a public project file on failure.
5. Remove temporary parts only after a durable result or eligible expiry. A process crash after the object move triggers reconciliation against the pending intent. Preserve an uncertain candidate for repair. Do not remove any object still referenced by live work, retained history, a backup or active preparation.

**Capacity.** Reserving space for the uploaded parts alone is insufficient. Up to two full source lengths may coexist during assembly. Ten concurrent 2 GB uploads could therefore require 40 GB before working copies, derivatives or backups. Reserve these costs as applicable. Keep a separate NAS safety floor for PostgreSQL, logs, recovery and other services. Check before admission and during assembly. If space runs low, stop optional preparation and new reservations first. Preserve the accepted offset, show a storage warning and allow safe recovery.

### Which permissions apply

| Destination | Conditions for publication |
| --- | --- |
| Project Files, Resources and Library | Current project and folder access plus Upload. Apply name, purpose and version rules. Restrict library access to allowed resources. |
| SceneFlow, Storyboard, Cutroom or Canvas | Require the destination upload right and the relevant editing rights for placement. Never let a stale upload change a deleted clip or select a new active take automatically. |
| Conversation, task or delivery | Verify access to both the destination file and the intended audience. Require a shared destination for DM or team files. Pin the exact version. Keep previous approvals tied to earlier versions. |
| General and private shares | Start owner-only. Check the actual publication destination and recipient. Do not put the object in a project directory just to generate a preview. |
| Staff cases, expenses and receipts | Inherit the exact case or financial policy, including current reviewer. Exclude from general media discovery, previews in shared collections and speculative loading. |
| Shared-drive files and generated assets | Reuse the same verification and version lifecycle. Follow [drive reconciliation](DATABASE-STORAGE.md#direct-shared-drive-changes) and recheck output authority and linked inputs before attachment. |

Accept arbitrary studio assets, including projects, archives, scripts, binaries and unfamiliar extensions. Treat them as opaque data. Never run an uploaded file, extract an archive automatically or use an extension as an executable instruction. Only approved safe representations may render inline. Serve arbitrary downloads as `application/octet-stream` with [attachment disposition](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Disposition), encoded display names, [nosniff](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Content-Type-Options) and a restrictive sandbox policy. Show an unverified-content warning when the scanner cannot inspect an encrypted or proprietary payload. Never accept browser-supplied filesystem paths, external URLs, user IDs or filenames as storage authority.

## Authenticated downloads and seeking

Use separate version-specific routes for playback representations, previews and explicit attachment downloads. Keep identifiers opaque. Resolve archived or recycled references, role, project, tool, folder, parent audience, file revision and representation inside FastAPI before any metadata or bytes. An original download refers to the exact selected revision, regardless of Auto quality. The URL carries no password, session ID or long-lived bearer grant.

**Delivery path.** Start with bounded asynchronous HTTPS streaming in FastAPI behind DSM. Use [Starlette request streams](https://starlette.dev/requests/) and [streaming responses](https://www.starlette.io/responses/#streamingresponse) with bounded file reads away from the event loop. Respect [transport flow control](https://uvicorn.dev/server-behavior/#flow-control). Use an initial read buffer of 256 KiB per active transfer. Avoid holding a database transaction or building a 2 GB Python object. Check actual DSM buffering in both directions, request limits, PATCH forwarding, range headers, timeouts and teardown on disconnect. If the proxy buffers an entire response, resolve that before launch.

**Range contract.** Follow [HTTP range semantics](https://www.rfc-editor.org/rfc/rfc9110.html#section-14) and [If-Range](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.5). Assign a strong opaque ETag per immutable representation, with a distinct tag for every changed byte sequence. Do not expose cross-project content hashes as validators. Do not recompress video, ZIP or ranged bytes in transit.

| Request | Expected response |
| --- | --- |
| Authorized GET | 200 with type, exact length, ETag, `Accept-Ranges: bytes`, private cache policy and appropriate inline or attachment disposition. |
| Authorized HEAD | Same full-representation metadata, no body. Ignore Range on HEAD. |
| Single satisfiable range | 206 with exact `Content-Range`, partial length and the same ETag. Support prefix, suffix and open-ended offsets. |
| Single unsatisfiable range | 416 with `Content-Range: bytes */N` for an authorized N-byte representation. |
| Unsupported unit or multi-range | Ignore the range and send the full representation under ordinary limits. Reject abusive or malformed inputs early. A resuming client must inspect the returned status. |
| Resume with a matching strong If-Range | Return only the requested range. A changed validator falls back to 200. Never append a full response to an old prefix. |
| Expired session, inaccessible version or unpublished bytes | Require authentication or return the safe unavailable response. No private size, filename, ETag, path, redirect to login HTML or candidate substitution. |

An authorized 4,000,000-byte file requested at `bytes=1000000-1999999` yields exactly 1,000,000 bytes. A seek changes the active range and cancels obsolete work. A different resolution or new take gets its own validator and decoder state.

### Download experience

* For small files, show same-origin byte progress in Portal, verify completion and offer the save action. Start with the existing 12 MiB in-memory ceiling. Account for concurrent requests. Never show **Saved to disk** based solely on receiving a browser Blob.
* For larger files, offer direct-to-disk streaming where the browser supports a [user-initiated file picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker) and [writable file handle](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable). Commit only a verified complete download. Within an open session keep the acknowledged local write position and use Range with If-Range on interruption. Never imply that an unclosed temporary stream survives a crash.
* Provide a normal browser download on all supported platforms. Show **Download started · See browser downloads** when the browser owns progress, destination and resume. Never manufacture a percentage or claim completion. After reload offer the same immutable revision again. Resume depends on browser support and a verifiable partial file. If that is unavailable, safely restart.
* A managed resume validates the original length, version, ETag, returned range start and final length. Check an authenticated expected digest when available using bounded incremental processing. A mismatched prefix, unexpected 200, 416 or changed representation triggers revalidation or a clean restart. Never mix original and preview bytes.
* Pause or cancel releases sockets and permits. A network failure keeps eligible work resumable. Explicit downloads that finish outside Portal are user-owned copies. Revoking access cannot recall them.

### Progress and retries

Use a single transfer tray across media entry points. Show the file, destination, confirmed bytes, total, progress, retry state, and Pause, Resume and Cancel where supported. Distinguish uploaded bytes from server-confirmed parts. Use [upload progress events](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/upload) for in-flight progress and avoid double counting a retried part. Show estimates only after a stable speed sample. Use an indeterminate state when totals are unknown.

| Stage | Example shown to the user |
| --- | --- |
| Sending | **Uploading · 64% · 1.28 of 2 GB** |
| Link interrupted | **Connection lost · 1.2 GB confirmed · Retrying in 4 seconds** |
| Body received | **Verifying file on NAS** |
| Saved but preview pending | **Saved · Preparing video preview** |
| Saved but placement changed | **File saved · Choose a new clip location** |
| Completed | **Saved to Project Files · Version 3** |

A media-dependent edit stays unsaved until the file is published and the attachment or placement commits. Independent playback buffering, prefetch and background transcoding never block Close. Follow the [editor close contract](COLLABORATION-PROTOCOL.md#saving-and-leaving). Ordinary uploads continue across internal navigation while the host page remains active. After the page closes, resume from the last confirmed part on return. Do not promise background transfer after browser termination.
