# Live collaboration in KHP3

**Current local subset.** [0064_leases](../../backend/migrations/versions/0064_leases.sql) records one expiring claim per connection and one holder for a given document generation, object and property. The API locks the document for the transaction, validates target and policy, and consumes the proof digest in the same transaction as a matching change. A previously committed change keeps its original receipt. An API restart invalidates claims from the prior process. Restore removes all claims. [Awareness](../../backend/khp/participants.py) lives in a single API process, with 15-second client heartbeats and expiry after 45 seconds without a client frame. A document, policy or generation change separates the rooms. Deployment still requires one API process. Multi-process coordination and reservations spanning multiple affected objects remain open.

[Backend decisions](README.md) · [Every creative tool](COLLABORATION-EDITORS.md) · [Protocol, recovery and release checks](COLLABORATION-PROTOCOL.md) · [Document model](DATABASE-STUDIO.md) · [Permissions](PERMISSIONS.md#creative-tools)

**31 December 2026 · Finalized product behavior and architecture for planning.** Multiple authorized people can work on the same creative file at once. A change appears locally immediately and reaches the other participants as soon as the server accepts it. Everyone keeps their own screen and playback. This is a design for the existing frontend and the new NAS backend. Implementation has not started.

## What people will experience

| Decision | Behavior |
| --- | --- |
| Names and selections only | Show people currently in this file and label their selected objects or highlighted text. No live pointer, typing caret, Follow control or automatic navigation. |
| Independent work | Two people can change different properties of the same object simultaneously. One can move a panel while another edits its caption. |
| Same move or trim | Briefly reserve only the affected move, resize or trim. Show who holds it. Release on drop, cancel or disconnect, with a timeout for silent network loss. |
| Shared text | Merge simultaneous changes to the same paragraph. Preserve both people's edits. |
| Same replaceable value | The last change successfully committed to the NAS wins. Keep the previous value and author in history. This includes spreadsheet cells and active takes. |
| Private playback | Each person controls playback, seeking, zoom, comparison and looping independently, including in SceneFlow View and Animatic. |
| Offline work | Continue editing the open file. Clearly label unsaved work, save recoverable pending edits locally and reconcile on reconnect. |
| Closing the editor | Keep Portal's Close, Back and Switch file actions waiting until all pending changes sync. Warn on browser close while dirty. Browser and operating system controls can override that warning. |
| Version recovery | **Restore as copy** always creates a new file. The original and everyone working in it remain untouched. |

### A shared editing session

An artist selects panel 8. The other editor sees the artist's name on that panel. While the artist moves it, the editor can type the caption, draw on another panel or change the same panel's label. A second attempt to drag panel 8 shows who is moving it. At drop, everyone sees the accepted position. Nobody's viewport or playback changes.

If the connection drops, the artist can keep working in the open document. Their edits remain marked **Not saved to NAS**. After reconnect, Portal merges compatible changes and identifies anything that could not safely attach to the current document. Two replacements of the same allowed value settle by server commit order. A delayed offline replacement can therefore become the newest value. Its predecessor remains in history.

## Architecture

```mermaid
flowchart TD
    A[Editor A with local pending work] <-->|Authorized changes| F[FastAPI live service on Synology]
    B[Editor B with local pending work] <-->|Authorized changes| F
    V[Viewer with limited tabs] <-->|Permitted updates and selection| F
    F <-->|Presence only| R[In-memory participants and selections]
    F <-->|Commit and replay| P[(PostgreSQL)]
    F -->|Checked business commands| C[Portal task, review and file services]
    C --> P
    P --> J[Worker for jobs and checkpoints]
    J --> M[Private NAS media]
    A <-->|HTTPS| H[Authorized media delivery]
    B <-->|HTTPS| H
    H <-->|Private files| M
```

Both live and ordinary HTTP traffic pass through DSM at `portal.synology.me`. File requests go through the authorized delivery service. A browser never connects to a private storage mount or database. No external collaboration provider, Node server or additional hosted database is required.

| Component | Responsibility |
| --- | --- |
| Existing editors | Apply immediate local feedback, identify the user's intent, display permitted peer changes and track unsaved work. |
| FastAPI WebSocket service | Authenticate each connection, check tab and document rights, receive small changes, order accepted edits, notify permitted peers and handle reconnect. |
| Browser Yjs and Python pycrdt | Merge compatible rich-text edits. Validate interoperability before enabling the editor. |
| PostgreSQL | Store ordered changes, accepted value history, current reservations, retry receipts and immutable revisions. |
| NAS media and worker | Store verified media and produce renditions, projections and durable workflow effects outside the editing path. |

**Scope.** The same behavior applies to a shared General file, a division document or a project file. Private General files stay owner-only until shared. The host subscribes only to permitted document parts. Two identically named boards in different groups remain independent. Enabling collaboration never upgrades View to Edit or supplies Upload, Comment, Share, Create or approval rights.

## What merges

| Edit | Rule | Example |
| --- | --- | --- |
| Collaborative text | Merge using Yjs within the authorized text fragment. | Concurrent dialogue or caption edits. |
| Independent fields | Apply changes by stable object and property ID. | A card moves while its color changes. |
| Independent objects | Add each by unique ID. Preserve references through reorder. | Two strokes or new slides added at once. |
| Replaceable field | Latest accepted value wins with retained history. An old expected version records a competing edit, without rejecting an otherwise valid replacement. | Both people choose a different active take. |
| Move or trim | Require a brief reservation and valid dependencies. Recheck on drop. | Clip trim, panel reorder, shape resize. |
| Structural change | Validate all affected items together. Refuse an invalid result and preserve recoverable intent. | Split, ripple, multi-item paste, deletion, or move under a removed parent. |
| Business decision | Use the originating module's versioned command and permissions. | Share a note, approve a delivery, publish a call or charge a cost. |

Limit latest-value behavior to approved replaceable fields. A new value must still be authorized, legal and applicable to an existing target. A version chosen for playback must belong to that clip. No overwrite of a deleted object, expired reservation, submitted approval, grant, posted transaction or immutable file version. Never resolve a race by replacing the whole document.

**Undo and redo.** Undo applies to the current editor's own action. Group a drag into one change and a typing burst into a local undo unit. Preserve compatible later contributions by others. If another editor has since replaced the same value, show history and offer a deliberate new edit instead of silently undoing their work. Redo rechecks current state. Undo never executes a business reversal or a full-file restore.

See the [tool-by-tool examples](COLLABORATION-EDITORS.md) covering Cutroom, Script, Word, Sheets, Slides, inventory, Organizer, breakdown, maps, Canvas, Mood boards, Storyboard, Animatic and every SceneFlow mode.

## Durable and temporary state

* Each accepted edit advances the document's sequence once. Give every client change a stable ID so network retries cannot apply it twice. Confirm **Saved to NAS** only after the corresponding database commits are acknowledged and no required upload or attachment remains pending.
* Keep full revisions for publication, distribution and recovery. A checkpoint plus the accepted edits after it reconstructs live content. Preserve the earlier accepted values of replaceable fields even when compacting temporary updates.
* Keep participant names, selections and busy indications transient. Show a selection only when its target is visible to that recipient. Remove it on deselection, loss of access or departure. A second tab cannot release the first tab's gesture.
* Store media as immutable file versions and transfer it separately. External binary edits create new versions. The live service cannot merge the contents of two video files.
* Restore from version history into a separate document with its own identity, audience and history. Validate the destination and linked media again. Never reissue tasks, messages, approvals or scheduled work on restore.

## Transport, recovery and safety

```mermaid
sequenceDiagram
    participant A as Artist
    participant F as FastAPI
    participant P as PostgreSQL
    participant B as Editor
    A->>F: Reserve panel position
    F->>P: Check access and acquire short claim
    F-->>B: Show artist name on selected panel
    B->>F: Edit caption
    F->>P: Commit caption at sequence 41
    F-->>B: Acknowledge 41
    F-->>A: Apply caption 41
    A->>F: Drop panel
    F->>P: Commit position at 42 and release
    F-->>A: Acknowledge 42
    F-->>B: Apply position 42
```

**Connection failure.** Protect unsent edits in a per-user device journal. An offline indicator distinguishes confirmed device storage from memory-only work. On reconnect, check permissions and past receipts before loading missed changes and resubmitting permitted work. Never interpret a new socket as proof of a successful save. [Saving and leaving](COLLABORATION-PROTOCOL.md#saving-and-leaving) defines the exact states and browser limitation.

**Technical assumptions to measure.** Begin with one FastAPI process and one worker on the shared 8 GB NAS. Use eight-second gesture reservations renewed during use. Start recovery checkpoints at 200 changes or 60 seconds of editing. Prioritize interactive traffic over background work. Test ten simultaneous sessions with remote streaming before claiming acceptable latency.

**Release boundary.** Preserve the existing frontend and adapt how each creative editor saves and receives changes. Keep whole-file exports, disable stale whole-file writes and run [the release checks](COLLABORATION-PROTOCOL.md#release-checks) alongside [P01–P20](PERMISSIONS.md#acceptance-checks) and [T01–T10](../qa/module-integration-spec.md#target-release-gates). No code, migrations, collaboration server or NAS configuration are included in this planning review.
