# KHP3 application modules and build order

[Agreed decisions](README.md) · [Database map](DATABASE.md) · [System architecture](ARCHITECTURE.md) · [Authentication](SECURITY.md) · [Role matrix](PERMISSIONS.md) · [Prelaunch](PRELAUNCH.md) · [Attendance sync](ATTENDANCE.md) · [Readiness inventory](READINESS.md)

## 1. Product boundaries

The sole public origin is `https://portal.synology.me`. Build a fresh FastAPI backend with PostgreSQL for transactional data, Qdrant for vector search and local NAS storage for files. Preserve the existing frontend, routes, editor data and familiar workflows. Use the original implementation only to identify compatibility requirements. Do not deploy or proxy to the Node backend. No separate pilot period is planned. Release checks still have to establish that private records stay private and that data survives failure.

### Names used in the application

| Name | Meaning in KHP3 | Where its data belongs |
| --- | --- | --- |
| **KHP Portal** | The whole product and its shared workspace. Includes home, projects, divisions, tasks, calendars, conversations, files, administration and staff tools. | One identity, policy and shared data model across the application. |
| **QBoard** | The reference application whose behavior informed the design. The repository still uses names like `qboard-flow` and `qboard-workspace` for features brought into Portal. | No separate KHP3 module, login, database, sync or service. Assign its planning, reporting, task and discussion behaviors to the corresponding Portal modules below. Keep the existing standalone QBoard installation untouched. |
| **Cutroom** | The group of script, storyboard, Mood board, Sheets, Word, Slides, inventory, picture breakdown and Organizer tools. | Independently versioned documents scoped by group and parent. Message and task links resolve to the shared Portal records. |
| **Writer / writer** | Existing internal editor and permission identifier serving Cutroom and several board features. A job title of writer does not grant editor access. | Retain `writer`, `/writer` and existing payload names at the frontend boundary. Label the product area Cutroom in the design. |
| **SceneFlow / flow** | Storyboard, Edit, Feedback and View. Standalone storyboards open here. A storyboard belonging to a Cutroom stays with that group. | Own timelines, takes and time-based notes. Keep a stable link back to the project, source document and file version. |
| **Canvas and Mood board** | Canvas is a standalone tool. Mood boards can be individual files or belong to Cutroom. Both can reuse the same editor. | Preserve separate board IDs and parent relations. Reusing an editor never merges their contents or audiences. |

Sources include the [Portal goal](../context/PRD.md#goal), [frontend tool inventory](../context/FEATURES.md#cutroom-and-sceneflow), [frontend navigation](../context/FRONTEND_ARCHITECTURE.md), [Portal route mapping](../../portal/main.jsx#L1609) and [storyboard routing](../../portal/workspace-navigation.mjs).

## 2. Data ownership and rules

The [database design](DATABASE.md) assigns each change to one module. A module owns its writes. Other modules use its commands or read a permission-filtered view. Browser storage can keep unsent drafts and display preferences. It must never silently become the only copy of work that other people expect to see.

| Module | Canonical records and behavior | Decision or release check |
| --- | --- | --- |
| Sign-in and people | People, unique usernames, one-use temporary passwords, sessions, reporting lines, teams, role and project grants, audit. Derive the actor from the session. Invalidate suspended sessions. | Match the first Admin and provision every other real ZKTimer account as Contributor before launch. Admin can change roles and create later accounts in Admin → Users. Everyone must replace their temporary password before workspace access. |
| Access and directory | Evaluate each project and item, including inherited rights and temporary supervisor access. Treat search results, counts, thumbnails and model excerpts as reads. | Everyone can discover and message active colleagues and see aggregate workload. Show only permitted task details. Direct supervisors inherit project access unless personally excluded. Remove access when the last supporting report and independent grant disappear. |
| Projects, spaces and personal work | Projects, divisions, memberships, layouts, linked panels, recycle state and personal boards. Resolve links against current source access. | Launch one studio with empty production projects. Sync private General files, boards, drafts and settings across devices. |
| Tasks, planning and delivery | One stable task ID, source link, draft plan, assignments, dependencies, checklist, stages, decision rounds and deadline history. Publish a draft in one transaction. | Admin, Executive and Supervisor may approve current deliveries in scope, including their own submissions. Retain explicit human changes when sources resynchronize. |
| Calendar and production | Derive dates from task and schedule records. Key each published call by source ID. Move or retract the same event when a call changes. | Use Asia/Dhaka business dates and display local time for overseas staff. A reviewed multi-task date change succeeds or fails together. |
| Conversations and alerts | Channels, members, posts, replies, versioned attachments, mentions, item-only notes, per-user cursors, reactions, bookmarks and alert preferences. | Keep published versions and messages. Recycle deletions pending storage review. Changing the audience on retry must require a new review. Marking an alert read does not decide the underlying request. |
| Cutroom, Mood board, Canvas and storyboard | Documents by project, module, parent and immutable board ID. Store versions, collaborative updates, pins, references and panel order separately. | Enforce Off, View and Edit on the server. Default project members to View. Grant editing and uploading separately. Preserve existing documents when disabled. |
| SceneFlow | Layers, clips, takes, timelines, source frames and feedback. Bind a note to a take and source time. Dispatch immediate, manual and scheduled work once per source revision. | Preserve recut references, show a missing take honestly, keep a shared frame separate from an assignment and deliver due notes even with every tab closed. |
| Media, library and general files | Store file metadata, checksum, immutable versions and derivative status in the database. Keep file bytes in a private NAS volume. Track staged uploads separately. | Publish verified shared-drive saves to immutable storage. Mirror confirmed renames and automatically recycle confirmed deletes. Check folder rights, capacity and restore time. |
| Attendance, WFH and private requests | KHP3 polls both physical readers directly from the NAS. Separate scheduled shifts, actual punches, approved corrections and case decisions. Isolate ingestion and require unique source event IDs. | Physical reader identity, direction and staff mapping need site confirmation. Restrict access to private case content to the requester and current authorized reviewers. |
| Accounts, budgets and performance | Use BDT only. Separate cashbook access from project costs. Version rates, snapshot accepted costs, track receipts, credit and adjustment reasons. | Project cost details require Admin, Executive or an explicit project cost-review grant. The private cashbook is restricted to a single verified owner. |
| [Assistant, search and images](AI.md) | English project answers with sources, explicitly saved personal response preferences, reviewed workflow commands and Mood Board generation. | Discard chat on close. Keep project sources and private preferences separate in Qdrant. Check all grants and versions before an answer, command or image publication. |
| Operations | Durable jobs, retry receipts, audit, health, backups and restore. Protect the existing KHP2 and QBoard projects. | Agree on available disk, backup schedule, public HTTPS versus private remote access and a named operator for incident recovery. |

## 3. Set a shared contract

1. Adapt the [existing Portal and Studio clients](API-FRONTEND.md) to the [new typed API](API.md). Keep UI deep links, screens and editor formats. Retire the former HTTP endpoints without a compatibility service. Use the versioned namespace `/api/v1` for browser data and separate private listeners for operational traffic. Each handler validates one typed request, calls a domain operation and returns only authorized fields.
2. Derive the actor from the session. Bind a command request ID to its non-secret inputs. Reauthorize before returning a previous receipt. Use [the API concurrency rules](API.md#review-retry-and-failure). Preserve every overwritten ordinary task field in history. Reviewed decisions, transitions and dependencies require exact versions. Reject changed payloads under an existing request ID.
3. In PostgreSQL, save the business change, audit entry, receipt and pending event in one transaction. A worker claims due events, rechecks the actor, audience and source revision, and retires obsolete jobs. Back off on transient failures. Give the operator a failed-job list. A crash after commit cannot lose the scheduled event.
4. Use scoped page reads and [the shared live connection](API-FRONTEND.md#live-events-and-refresh). Deliver messages, notifications, access invalidations, subscribed job events and collaborative edits live. Ordinary screens load on open or manual refresh and show the person's own accepted changes. Keep unsent ordinary drafts on the device for deliberate resubmission. [Creative files](DATABASE-LIVE.md) retain offline reconciliation. Never pool private caches.
5. A file upload progresses through receiving, verifying and available, or failed. Stage bytes on the same volume under an opaque identifier, limit per-user and total in-flight bytes, verify access again, then publish the completed version. Clean up abandoned staging files and reconcile orphaned bytes after crashes. A database transaction cannot roll back a filesystem move.
6. Use PostgreSQL transactions from day one. Start with one application instance. A single NAS with multiple app instances remains vulnerable to NAS failure. Add an API replica only after sessions, authorization state, concurrency control and jobs work across instances and measurements show an API bottleneck. Keep media transfers and model jobs from exhausting memory or starving interactive work.

## 4. Design for the overseas editor

* Use the [media plan](MEDIA.md). Prioritize complete layered playback and [transparent Moho animation](MEDIA-MOHO.md). Account for hundreds of clips, overlapping video, effects, transitions, audio and end frames.
* Start after a short buffer. Show why playback is waiting, hold the last complete authorized frame and resume automatically. Auto can adapt quality. Offer Original. [Prepare ahead](MEDIA-PLAYBACK.md) always covers the full sequence, with separate indicators for NAS preparation and tab memory.
* Use [resumable uploads and versioned downloads](MEDIA-TRANSFERS.md) for any file type up to 2 GB. Show real progress, retries and publication status. Keep previews in memory only on devices.
* Measure sustained upstream speed and test ten mixed transfers over a distant connection. Keep all rendering and reusable caches on the NAS.

## 5. Local AI and permissions

Follow the [NAS-only AI design](AI.md). Every active, fully authenticated account can ask in English about permitted project work. Use PostgreSQL facts and separate Qdrant collections for authorized project sources and explicitly saved personal preferences. [Chat](AI-CHAT.md) lasts only while open. Confirm each workflow proposal through its normal business command. Keep personnel, attendance, private conversations, finance and credentials outside AI.

On a [Mood Board](AI-IMAGES.md), an eligible editor connects text and optionally one image reference. Generate places the picture in the same shared rectangle. Regenerate preserves earlier versions. The [local runtime](AI-RUNTIME.md) shares a single heavy processing slot with media and gives playback priority. Degrade to authorized factual lookup if a model is unavailable. No external inference.

## 6. Proposed build order after plan review

| Order | Deliverable | Proof before relying on it |
| --- | --- | --- |
| 0 | Inventory frontend requests, scoped response examples, editor formats and local-only features | Compatibility fixtures for allowed, denied, stale and retried requests. No production dependency on the old API. |
| 1 | Fresh PostgreSQL schema, first admin, [temporary-password and device screens](API-FRONTEND.md#khp3-screen-integration), roles, policies, project visibility and backup format | Two independent accounts, suspended user, revoked project, denied saved URL, restored snapshot |
| 2 | [Single-project creation and initial grants](API-ACCESS.md#initial-project-access), shared tasks, approvals, files and media | Atomic creation and permission drift, concurrent edits, stale review, interrupted upload, checksum, range seek, ten simultaneous transfers and a remote playback measurement |
| 3 | Live creative documents, project plans, messages and worker | Reopen from another device, concurrent editing and reconnect in every tool, one task per source, no private text in public feeds, one timed delivery after restart |
| 4 | Staff workflows, personal work, reports, finance and costs | Private reviewer change, synthetic reader replay, effective rates and ledger isolation |
| 5 | Local models, Qdrant, English chatbot, confirmed workflow proposals and one-click Mood Board generation | Run [AI01–AI12](AI.md#release-checks) including discarded conversations, private preferences, revoked sources, simultaneous editors, offline inference and shared NAS capacity. |
| 6 | Private prelaunch provisioning and attendance reconciliation | Verify real usernames, role assignments, one-use handoff, historical counts, exceptions and the two reader feeds against the [launch checklist](PRELAUNCH.md). |
| 7 | Production cutover and recovery | Verify control of `portal.synology.me`, TLS certificate, blocked private ports, anonymous denial, resource limits and recovery from the release backup. |

Run the [live collaboration checks L01–L12](COLLABORATION-PROTOCOL.md#release-checks). Use the [Portal gates A–K](../product-requirements/KHP-PORTAL-PRD.md#9-release-acceptance-and-decisions) and [creative integration checks T01–T10](../qa/module-integration-spec.md#target-release-gates). Keep launch checks separate from a pilot period.

## 7. Reference implementation status

The FastAPI backend is [under implementation](IMPLEMENTATION-STATUS.md). The earlier Node changes are outside the target architecture and must not be deployed. At planning time local edits covered hostname configuration, a setup flow, byte ranges, request reuse, progress and SceneFlow preloading. The local prebuild and 281 Node tests passed. A separate source-service check exercised setup, sign-in, ranges, retries and restore. Those checks do not verify the connected build, NAS performance, remote connectivity or AI. The previously created empty `/volume1/docker/khp3` folder remains the last documented NAS setup step. No KHP3 service, account, DNS or proxy change was deployed.
