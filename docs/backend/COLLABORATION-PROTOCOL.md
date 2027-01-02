# Live editing protocol, data safety and release checks

[Product behavior](DATABASE-LIVE.md) · [Editor contracts](COLLABORATION-EDITORS.md) · [Security](SECURITY.md) · [Storage and restore](DATABASE-STORAGE.md)

**Engineering design for the Synology.** One FastAPI process handles live sessions. PostgreSQL orders accepted edits. The worker handles durable side effects. Durations, sizes and latency targets below are starting values to measure. This specification defines behavior for future implementation.

## Connection and room boundaries

Use one same-origin [WebSocket](https://fastapi.tiangolo.com/advanced/websockets/) per top-level editor tab at `wss://portal.synology.me/api/v1/live`. A tab can subscribe to several permitted parts of its open file. A room is the set of authorized connections for one **workspace, space, document and generation**. Separate permission boundaries get separate documents. The parent group resolves child slots. A title, route string or user-selected project cannot determine the room by itself.

1. Require HTTPS, the exact allowed Origin, a full active session and a short-lived, single-use join proof minted by [createLiveTicket](API-ACCESS.md#startup-and-common-reads) with an authenticated, CSRF-protected same-origin request. Send the proof in the initial frame, bind it to that session and reject a replay. Close unverified connections promptly. Never place credentials in a URL.
2. Keep the socket in the authenticated host page. Bind each same-origin editor frame to its actual window, negotiated document and a fresh channel on navigation. Check [postMessage origin and source](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage) and validate the message shape. Close old ports on switching files. A frame never asserts actor, role or rights.
3. Resolve enabled tool, tab, group, folder, document and source permissions. A combined editor receives only permitted streams. Avoid sending a full document and hiding sections in the UI. If a legacy payload cannot be split safely, refuse that stream until converted. A View session can receive permitted content and share a selection. Comment and Upload require the existing independent permissions.
4. Register the connection to buffer changes before reading the head. Send a consistent checkpoint and later journal entries up to that head, then drain new buffered entries in sequence. On a gap, duplicate or old checkpoint resume from the last contiguous sequence. Do not expose editing until the base state is ready.
5. Derive names from the verified session. Publish only authorized presence and references. Never pass unfiltered awareness fields, access tokens, raw device identifiers, media, private draft text or unrelated object names through the room.

## Messages and transaction rules

| Direction | Message | Required meaning |
| --- | --- | --- |
| Client → server | `join`, `resume`, `leave` | Protocol version, document, known generation and contiguous sequence. A compatible text fragment can also supply a state vector. |
| Server → client | `ready`, `snapshot`, `catch_up` | Authorized room handle, generation, current head, capabilities and ordered missing changes or protected checkpoint reference. |
| Both | `selection`, `heartbeat` | Session-scoped user name and permitted selection IDs or range anchors. The server supplies identity. Coalesce updates and expire them. |
| Client → server | `reserve`, `renew`, `release` | Gesture ID, target IDs and property group. Server expands dependencies, checks authority and returns an expiring reservation handle privately. |
| Server → client | `reserved`, `released`, `busy` | Authorized object, property and display name only. A released gesture cannot be resumed with an old handle. |
| Client → server | `change` | Room handle, generation, unique change ID, base sequence, operation, typed targets, expected property versions, optional reservation and bounded payload. |
| Server → client | `accepted`, `applied` | Author receives a receipt with change ID, committed sequence and canonical result. Peers receive the same accepted operation in sequence. Apply a sender echo once. |
| Server → client | `conflict`, `resync`, `denied`, `revoked` | Safe reason, permitted current version and allowed recovery action. Do not send protected values on access failure. |

**Example change.** The client below is moving a panel while another person edits its caption. IDs are illustrative. The reservation came from this connection. The server resolves space, parent and actor independently.

```json
{
  "v": 1,
  "type": "change",
  "room": "story-room",
  "generation": 3,
  "changeId": "d69bd5b5-0ee6-40bf-98df-a6aa0fa5d153",
  "baseSequence": 40,
  "operation": "panel.move",
  "target": "panel-8",
  "expected": { "position": 7 },
  "after": "panel-4",
  "reservation": "this-gesture"
}
```

If sequence 41 changed only the caption, accept the move as 42 after checking its neighbors and position version. If position 7 was already superseded, do not move the panel. A change ID binds one actor, document, generation and payload. Replaying an accepted change after a lost acknowledgement returns its original result after authorization, even if its old reservation has expired. Reusing its ID with different content fails.

### Committing changes

* FastAPI validates a discriminated operation against typed bounds and supported format. Separate text updates from typed structural changes. Expose no generic JSON patch that can change arbitrary fields. Use the same policy, transaction and deduplication for keyboard shortcuts, drag, paste, script imports and any permitted HTTP retry.
* Keep an authoritative model per active room reconstructible from PostgreSQL. Keep a separate optimistic overlay in the browser. Prepare an isolated candidate against a known committed head. Serialize each room's accepted updates. Rebuild or retry validation if the head changes. Never mutate authoritative memory before commit.
* Within a short transaction lock policy and document state in consistent order, check the active session and grant again, then check the original receipt, generation, affected field revisions, referenced IDs, dependencies, and reservation. One change can have several checked parts. Commit all parts together or reject all. Multi-document publication locks the affected heads in stable order.
* Increment the document sequence once. Append the operation, update the affected property revisions and any required typed facts, consume a final reservation and write its deduplication result atomically. Store the latest changed sequence for each independently editable property or group in the checked document state and checkpoint. Reconstruct it from the journal on recovery. Avoid a database row per character or pointer position.
* Send a durable acknowledgement only after PostgreSQL commits. Broadcast the canonical result to current authorized peers. Merge received state into the committed base before reapplying unacknowledged local intents. A sequence gap suspends further dependent application until filled. Do not resend a received update as a new user edit.
* Publish, assign, schedule, submit, approve and share use [normal domain commands](DATABASE-STORAGE.md#commands-and-workers) against an exact saved revision. They recheck permissions, audience, identity and source state and write their own receipts and outbox. Acknowledging an edit never claims one of those actions succeeded.

### Collaborative text

Use the existing browser Yjs library and [pycrdt](https://y-crdt.github.io/pycrdt/) on Python for the compatible text portions. Give text fragments stable IDs. Confine binary updates to a single permitted text boundary. An editable text fragment cannot change block ownership, external media, chargeable work, task state or grants.

1. Bind each authenticated client to a fresh editing instance. Batch small local text changes for up to 40 ms. Save the original operation identity before sending. Sequence causally dependent updates from one instance. Use [Yjs update and state vector exchange](https://docs.yjs.dev/api/document-updates) for missing text. A vector is a sync aid. A committed sequence and receipt prove acceptance.
2. Apply candidate binary data to an isolated replica under CPU, memory and decoded-content limits. Validate roots, allowed types, length, formatting, references and effects before commit. Reject unsupported changes and unresolved dependencies. Request missing data or resync. Keep a rejected update out of the shared state. Rebuild dependent local edits from an accepted base, never force an entire offline document into the room.
3. Use [relative positions](https://docs.yjs.dev/api/relative-positions) for selected ranges and comment anchors. If their parent disappears, clear the selection and mark the comment anchor unavailable. Do not send an insertion caret or pointer trail. Use [local undo origins](https://docs.yjs.dev/api/undo-manager) so peer updates never enter the local undo stack.
4. Keep existing script IDs, formatting and block order during conversion. Extract private roots and file bytes before any shared update. Use typed operations for split, join and reorder. A transaction that retires a text anchor must compare its current content version. Preserve concurrent edits for review if the anchor becomes invalid.
5. Require browser → Python → second browser fixture tests for multiple languages, paste, formatting, undo, deleted ranges, reconnect and checkpoint restore. Compare stable content, IDs and future editability. A failed interoperability check blocks release of that adapter. A whole-document overwrite is unsafe as a fallback.

## Reservations for moves and trims

A reservation is a short claim to specific properties during a gesture. It does not lock the file. All participants can still select that item. Text editing never needs a move reservation.

| Step | Rule |
| --- | --- |
| Start | Request on actual movement past the drag threshold. Preview a pending move only locally. Resolve targets and affected properties on the server. Acquire all in stable ID order or none. |
| Held | Show the person's name and selected item with a moving, resizing or trimming indication. Peers cannot begin an incompatible gesture on that target. Keep properties such as caption, color or notes editable independently. |
| Renew | Start with an eight-second lifetime using database time. Renew every two seconds during an active gesture. Stop renewing on cancel, hidden or abandoned interactions. Presence traffic cannot extend a reservation. |
| Drop | Validate the holder, unique token, current generation, unexpired claim, field versions, membership and full resulting geometry or timing. Commit one final edit and release in the same transaction. |
| Cancel or leave | Release immediately on cancel, handled disconnect, session expiry, lost Edit, document change or tab close when detected. Silent network loss falls back to expiry. An expired claim can never override a new holder. |
| Conflict | Preserve the local proposed result. Show which permitted target is busy. A renewed attempt must obtain a fresh grant against current state. A late release cannot clear another person's newer claim. |

**Storage.** Keep current reservations in `studio.edit_leases`. Key by workspace, space, document, generation, object kind, object ID and property group. Record authenticated holder, server connection instance, gesture, private token digest, server epoch and expiry. Enforce one active holder per key. Index expiry and connection for cleanup. These rows are temporary. Invalidate old process epochs on restart and discard all claims on restore. Names and selections live only in memory.

Use one geometry group for move/resize/rotate of the same shape. Clip trim, slip, placement and interacting speed changes share a timing group. Reordering reserves the moved item's order. For ripple, linked footage and multi-select transforms, compute affected targets and verify all reservations together. If dependencies grow beyond the reserved set, stop and retry with the complete set. Validate actual layer occupancy and neighbors at commit. An apparently unrelated change can still make a drop invalid. Check overlapping reservations on non-drag writes too, including deletion and keyboard shortcuts. Do not hold a database transaction open during a gesture.

## Disconnections and local recovery

**Editors may continue working in the open file.** They must always know whether a change reached the NAS. Use a per-file counter of unacknowledged intents, including buffered text, an active drag, unfinished ink, a pending placement and upload work required by the file. A hidden editor inside a group still contributes to the parent Close guard.

### Saving and leaving

| Visible state | Required condition | User experience |
| --- | --- | --- |
| **Saved to NAS** | All local edits have successful server receipts, the contiguous head covers them and all required file attachments committed. | Show the last confirmed time. Clear the close warning. Background thumbnail generation can continue. |
| **Saving · 3 changes pending** | Local edits are in memory, in the browser journal or in flight. | Show the count immediately before batching. Wait for receipts on close. |
| **Offline · 3 changes on this device · Not saved to NAS** | A verified local journal commit exists for each pending change. | Keep open-file editing available. Show last sync time and automatic retry. An offline file with no pending changes says **Offline · Last synced …**. |
| **Unsaved · Only in this tab** | Local persistence is pending or unavailable and the server has not acknowledged the work. | Show a persistent warning. Retry. If storage fails while offline, stop accepting additional edits before recovery is at risk. Retain the current edit in memory. |
| **Reconnecting · 2 remaining** | Catch-up, verification or replay is under way. | Keep the warning visible until the queue drains. A successful socket handshake alone cannot mark the file saved. |
| **Needs attention** | A deleted target, invalid dependency, expired session, blocked file or rejected edit needs action. | Explain the cause and offer permitted retry, sign-in or saving to a separate copy. Never claim a rejected operation reached the shared file. |

Use visible text and an accessible status region beside the file title. Mirror the state in the top-level tab title and Studio shell. Use a persistent banner for offline or blocked saves. Never depend on color or a disappearing toast.

**Inside Portal.** Close, back, switch file or tool, navigation and any action that would unload the editor first request a flush from every affected frame. Stop the transition while pending. Offer **Stay and edit** or **Sync and close**. In the latter state show progress and allow canceling the close request. Finish only after the final receipt and a new clean-state check, including any edits made while waiting. While disconnected keep the file open and retry when reachable. There is no normal discard-and-close shortcut. Never extend an expired session or prevent a security logout to keep an editor open.

**At the browser boundary.** Register [beforeunload](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event) at the top level while dirty, request the browser's generic warning and detach when clean. Browsers decide whether to prompt, allow users to leave anyway and may skip the event on mobile. Use [visibility changes](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event) to flush pending local edits and release transient gestures. Write continuously during editing. Closing the browser, killing a process or losing power cannot guarantee an upload finishes. Do not depend on an unload request, a timer or the network to rescue the last edit.

### Local journal

**Current coverage.** [Task fields and plain new messages](../../portal/connected/device-drafts.jsx) and [creative changes](../../portal/connected/sheet-journal.mjs) have device storage. [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt) uses a nonextractable data key in memory. The browser confirms storage after the [IndexedDB commit](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event). Each instance writes its own entry and removes only the matching revision. Task and message drafts require manual submission. Offline editing in a previously open Sheet covers cell and heading replacements and row and column appends. Journal snapshots keep pending operations in order with their stable target and change IDs, base sequence and generation. An open tab reconnects automatically. Reopen a closed tab online and choose recovery for each sealed queue. Story fields, shot and panel changes, cut placement, visibility and take selection, board text and structured node edits use the same sealed queue. File bindings and drag reservations are online only. Independent board nodes and timeline clips can each queue an offline edit. Wait for confirmation before another change to the same node or clip. [Two-edit recovery checks](../../backend/tests/editor-recovery.e2e.mjs) interrupt the connection and reopen online. Automatic conflict summaries, recovery to a separate copy and testing on site devices remain open.

1. For each authenticated open file, prepare a recoverable journal identity bound to the account, workspace, document, generation and browser editing instance. Record the operation ID, ordered dependencies, last accepted sequence, target versions and minimum content needed to replay. Persist before sending where possible. Acknowledge device storage only after the [IndexedDB transaction completes](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event).
2. Store only encrypted pending work and opaque lookup metadata locally. Use an established [Web Crypto authenticated encryption method](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/encrypt). Keep the working key in the active tab. Store only a NAS-protected wrapped key with the journal. Reissue access only to the same authenticated user after checking the document again. Never persist passwords, raw session credentials or usable plaintext keys. Treat recovered data as untrusted per [OWASP browser storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html). The journal cannot protect an already compromised active browser.
3. Separate concurrent tabs with immutable change IDs. A recovered item retains its original ID. Remove only acknowledged entries. If the server committed before a crash, use its receipt to retire the entry on return. Keep a durable deduplication record through compaction. An older tab cannot remove a newer tab's pending edit.
4. Request [persistent storage](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist) where available and handle refusal, [quota errors and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Warn before capacity runs out. Do not persist whole projects, media libraries, hidden tabs' content or complete revision history for offline use.
5. A forced close permits recovery on the same browser profile when the local journal and authorization survive. Require online authentication before reopening a closed file. Clean up decrypted state, names, selections, previews, buffers and keys on sign-out. Keep sealed unsent entries inaccessible to the next account. On a confirmed revocation halt replay, remove application-held content and invalidate recovery access. A disconnected device cannot learn of a revocation instantly. Respect the local session deadline and recheck before showing or publishing anything on return.

### Reconciliation order

1. Reconnect with bounded backoff and jitter. Reauthenticate, resolve the same document and current permissions, then check the generation. A changed generation requires reloading a trusted checkpoint and validating pending edits separately.
2. Recover receipts first. Load missed accepted operations in sequence. Apply compatible text deltas and independent changes in causal order. For a replaceable value, the last **new** server commit wins, including an offline edit that arrives later. Record both values and highlight overwritten fields in the sync summary. Retries of an already accepted change never compete again.
3. Offline edits confer no reservation. Replay a queued move or trim only after reacquiring the necessary targets and checking their geometry, parentage and version. Wait on a busy object. Never silently move a deleted item or apply a trim to a different take. For irreconcilable work, present the affected change and offer a permitted separate recovery copy.
4. Keep unavailable material clearly marked. Uploading, publishing, restoring, changing permissions, AI generation and business decisions require a connection and a fresh check. Do not automatically replay an approval or publish a private draft. A restored connection is no substitute for approval.
5. Remove the unsaved indicator only once all required work is acknowledged. If a preserved change is saved to a separate copy, state its destination explicitly. Do not label it as applied to the original.

## History and Restore as copy

| Record | Required persistence |
| --- | --- |
| `studio.documents` | Current generation, committed sequence, checked checkpoint and optional source revision for a copy. Only an exceptional technical rebuild changes generation. |
| `studio.document_updates` | Ordered checked operation or text update, identity, base, author, server time and effect. Retain durable command receipts across compaction. |
| `studio.value_history` | Unique document/generation/sequence/target/property, actor, previous and accepted typed value or immutable version references, prior sequence and operation ID. Only permitted viewers may read it. |
| `studio.document_revisions` | Verified checkpoint, through-sequence, stable IDs, text state, media references and publication label. Retain published and referenced revisions. |
| `studio.edit_drafts` | Private synchronized drafts and explicitly recovered changes with owner and base. Device-only unsent edits remain clearly separate. |
| `studio.edit_leases` | Temporary gesture claims. No role, playback, presence or content authority. Never replay a consumed or expired grant. |

**Replacement history.** Order eligible replacements by committed document sequence. Record accepted prior and new values in the same transaction. Preserve this history through checkpoint compaction, with the same permission scope as the underlying field. Record visible history at meaningful boundaries such as a confirmed cell edit or active take change. Never use local timestamps, arrival order at another browser or a retry as the winner. A user can deliberately reapply an earlier field value as a new checked edit. Full-file restore is always separate.

**Checkpoints.** Start with a verified recovery checkpoint after 200 accepted changes or 60 seconds with changes, whichever occurs first. Pin an exact checkpoint for publish, export, review and dispatch. Reconstruct through a declared sequence on an isolated copy, verify the content, field revisions and media references, then publish its pointer without discarding newer entries. Compact temporary deltas only after preserving replay, deduplication, undo dependencies, value history and recoverable references. Keep the immutable version policies in the [storage design](DATABASE-STORAGE.md#retention-and-recovery).

**Restore as copy.** Show source revision, date, author, destination, audience, linked files and unavailable material. Require current access to every copied part, authorized copying and Create/Edit at the destination, plus applicable file permissions. Default to a private destination only if policy permits it. A denied copy must never become a route around project restrictions. Require an explicit choice to omit unavailable references, or block an incomplete copy.

Create a new document ID and independent history. A group copy creates a new group and new child IDs. Remap internal identities, record source provenance and pin only authorized file versions. Recheck every cross-document link. Do not clone memberships, grants, approvals, published messages, pending work, scheduled jobs, active presence or existing task ownership. A restore retry returns the same copy. The source file, history, active sessions, pending edits and generation remain unchanged. NAS disaster recovery is a separate operator procedure.

## Resource limits and failure behavior

* Start with one FastAPI process and one supervised worker. Never dedicate a PostgreSQL connection to an idle tab. Bound active document memory by measured working set. Evict idle room models after durable verification. Run expensive checkpoint reconstruction, media processing and local AI outside the socket event loop. Prioritize live edits over speculative preloads and background generation.
* Start with a 64 KiB socket message limit and a 1 MiB bounded outgoing backlog per connection. Bound decoded size separately. Transfer larger imports and checkpoints through authorized HTTPS staging with a checked digest and revision. No media in socket messages. Reassemble any staged operation before validation and commit it once. Keep one latest selection per participant, at most ten changes per second. Cap object lists and throttle bursts.
* [Browser WebSockets have no built-in backpressure](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket). Inspect pending bytes, coalesce or drop old presence first and use a resync when a client falls behind. Recover committed edits from the journal. Never discard an unacknowledged author edit to clear a queue.
* Start with a 15-second heartbeat and a 45-second presence timeout. Tune DSM proxy idle handling above the heartbeat interval. A heartbeat cannot refresh login or a reservation. Enforce [WebSocket security checks](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) on every command and before fan-out. Invalidate room access on policy or session changes and purge queued unauthorized output.
* After a process restart rebuild from checkpoints and the PostgreSQL journal. If PostgreSQL becomes unavailable, stop acknowledging edits, show pending state and reconcile after recovery. On a missed broadcast compare room heads periodically. A restart can lose selections, never an acknowledged change within the running database's durability guarantees.
* Add API processes only after measurement. Before scaling, coordinate reservation ownership and revocation across instances. Use [LISTEN](https://www.postgresql.org/docs/current/sql-listen.html) and [NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html) for nonsensitive wake-ups, with committed rows as recovery authority. Subscribe before reading current state. Provide cross-process presence routing or keep a room on one process. Never rely on a process-local participant list for distributed delivery.

## Release checks

Use every two-person example in the [editor matrix](COLLABORATION-EDITORS.md) plus the following tests. These are planned checks. No simultaneous editing or NAS performance has been verified by this document.

| ID | Exercise | Pass condition |
| --- | --- | --- |
| L01 | Two editors and a viewer in one document, another account in a different same-named group | Permitted names and selections appear only in their own rooms. No pointer, insertion caret, private draft or playback event is shared. Viewer edits fail. |
| L02 | Two computers type together, reorder, undo and reconnect | Compatible text and independent changes survive. All authorized replicas converge, including after reopening. |
| L03 | Two people start the same drag. Disconnect the holder and deliver a late drop | One reservation, no long transaction. A later holder is protected. Unrelated edits continue. |
| L04 | Change one cell or active take twice, lose the first response and replay it after the second | Last new commit wins. Both values and authors remain available after compaction. The replay adds nothing. |
| L05 | Turn off the network, edit, attempt Close, switch files and force browser termination | In-app navigation waits. Test a browser warning where supported. Recover journaled pending changes after same-account reauthentication. No false Saved state. |
| L06 | Block IndexedDB or exhaust quota during a disconnect | Warn explicitly when edits are only in memory. No silent loss or claim of device persistence. |
| L07 | Replay a trim against an altered clip, a removed take and a deleted parent | No unsafe edit or resurrection. An authorized recovery copy can retain compatible work. |
| L08 | Restore an older group twice during ongoing edits in the original | One independent copy, new child identities, no copied side effects, no change to active collaborators. |
| L09 | Lose a project, tab or account while connected and while offline. Reuse the same browser under another account | Close or downgrade streams. No unauthorized replay, key release, history, selection or attachment leak. |
| L10 | Two independent playback sessions, one remote user buffering, one collaborator changing the timeline | Both players retain local control. Feedback pins the viewed frame. No forced seeking, playback synchronization or automatic approval. |
| L11 | Restart between commit and acknowledgement, fail a checkpoint and reconnect after compaction | One durable effect per change ID. Recover a complete head. No stale lease grants. |
| L12 | Ten sessions plus 4 MB media transfers on LAN and a simulated long-distance link, then a real remote test | Record local feedback, end-to-end visibility, queue depth, CPU, memory, stalls and reconnection time. No lost acknowledged changes or cross-room delivery. |

**Performance targets to verify.** For small edits target local visual response within 50 ms at p95. Target remote visibility at p95 within half the sender's measured round trip plus half the recipient's round trip plus 200 ms on a stable connection. Measure from a completed action or typed input through display at the peer, including batching. Test realistic long-distance latency, packet loss and slow uplink separately. Report measured results alongside targets. Operational metrics exclude content, names, selection history, secrets and prompts.
