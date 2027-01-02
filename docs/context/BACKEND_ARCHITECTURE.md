# Service boundaries observed by the frontend

[KHP3](../backend/API-FRONTEND.md#khp3-screen-integration) uses the username and session state machine, server-owned reviews and [one reviewed project creation](../backend/API-ACCESS.md#initial-project-access). The new frontend entry accepts the backend-owned client. The following Node service observations cover the historical reference app only.

## Identity and visibility

PortalEntry in portal/account.jsx reads the active account. In protected mode the host supplies a portal-user meta tag and derives the user from the session. An empty tag opens service sign-in. The as parameter must agree with the session. In preview mode the selected sample user can come from the URL, last account or default persona. Never use the preview identity as proof of access in a deployed environment.

The service returns a view of records for the active user. shared.jsx installs people, me and the manage capability from that view. The frontend derives choices from visible projects, participants, boards and files. Admin and finance screens use separate projections. On session expiry the app returns to the account flow. The signed-in view remains the authority for every read and write, including when a link was saved in this tab.

My week and My performance use the current account. Admin → Supervision checks the manage capability, reviewer flag or a visible summary for another person. A member filter can only select an ID present in the current summaries and people list. A supervision-only account cannot mount the organization editor or acquire an admin projection. Old Supervisor and Dashboard links reuse the same checks. Opening a project location uses the existing Projects route. The task symbol is derived locally after the existing move operation. These views need no additional endpoints.

## Members and reporting lines

**Browser demo.** The static build has the entire synthetic workspace in one browser. It projects active profiles and ongoing assignment counts separately from project data. A pair of active people without an existing shared channel can exchange text and replies. Attachments and project references require a shared folder. No account switch or second request supplies hidden records.

Before projecting projects, the demo checks each active person’s ordinary project access, including direct grants, teams, roles and inherited rules. If their direct supervisor is active and eligible, the supervisor receives project membership where it is missing. The access appears under participants and applies to project tasks, Overview, Directory and Studio. It does not change the supervisor’s role. An exception to a supervisor exclusion applies only where the report has access. Other excluded descendants stay private. Recompute from the original rules after changes to reporting lines, team membership or access. A derived grant cannot create another grant farther up the reporting line.

**Existing service.** The frontend uses the current account’s GET /api projection. The service can restrict both contacts and tasks. A historical author name alone does not make a searchable profile. Without an aggregate, the UI shows a visible count for coworkers on restricted views. The client never fetches another account’s view. Opening a profile sends no message.

When an administrator adds a person or team through the project access editor, the client checks the proposed rules against the visible organization. For a newly admitted report, it includes a missing supervisor as an ordinary direct allow in the same projectAccess preview and confirmation. The review lists affected people before anything is saved. It respects existing exclusions and the administrator’s explicit draft choices. This grant persists until removed. A non-admin roster change, user- or team-wide rule edit, inherited child grant or later reporting-line change cannot be reconciled across all projects by this client.

**Deferred service work.** Provide a directory of active public identities, an authorized direct-message capability and per-person ongoing task totals without hidden task IDs. Apply reporting access on the service for all grant paths, existing projects and subsequent changes. Track the grant source, preserve independent access, include changes in review and audit, and check access on every task, file, project and editor request. These are requirements for a future service change. No endpoint, database field or session policy changed here.

## Observed Portal routes

| Client request | Purpose and response |
| --- | --- |
| GET /account?as=USER | Account or session status for the sign-in gate |
| POST /account?as=USER | JSON with X-KHP-Account set to 1. Operations include login, activate, password, logout and others for other sessions |
| GET /api?as=USER&rev=N | Returns the scoped state or 204 when the revision matches. A refresh can omit rev |
| POST /api?as=USER | X-Portal-Action holds URL-encoded JSON metadata. Send the action as JSON, or send file bytes with upload fields in the header. Returns an updated projection on success |
| GET /media?as=USER&id=FILE&v=VERSION | Read an authorized file version. File version numbers start at one. Range reads support media playback |
| GET /media/{uuid} | Native canvas media lookup within the authenticated editor project |
| GET /editor and /canvas with board and account context | Compatibility HTML redirects old bookmarks to the Portal module. The canvas read supplies the visible board and saved document. |
| GET /studio, /writer and /flow | Studio host and embedded creative editors. The host verifies the module and project scope |
| GET or write /studio-api/module and /studio-api/state | Module document or scoped editor state. Studio writes send X-Portal-Studio set to 1 |
| POST /studio-api/message, /studio-api/media, /studio-api/ensure and /studio-api/copy | Editor communication, file bytes, opening a project module and copying a document |
| POST /studio-api/ledger?as=USER&project=PROJECT | Project costs and receipts. The scope is p/PROJECT. Operations include read, receipt, submit, approve, decline, labor, remove and undo |
| POST /reader-review?as=USER | Existing admin-only reader query with X-Portal-Review set to 1 |
| GET /health | Protected service readiness, independent of the shell |

Primary references are portal/server.mjs, accounts.mjs, model.mjs, task-work.mjs, reader-panel.jsx, studio/http.mjs, studio/costs.mjs and studio/host.js. The comparison source uses its own NAS account and workspace revision model. Portal does not open a second network session to QBoard.

## Writes, retries and failure handling

- App.send in main.jsx takes the action, optional message and blob, request identifier, rejection callback and optional revision. JSON commands use a header containing rev and request. An upload adds the operation and file metadata there. The service limits ordinary bodies to 4 MiB and uploads to 100 MiB. Individual editors can enforce smaller limits.
- rev on the polled view is the synchronization cursor. The rev sent in a write header is the contentRev of the relevant edit. The service recognizes repeated user and request pairs. A stale content edit normally returns 409. Lighter operations such as read, prefs and post have separate concurrency rules.
- A write returns the scoped view. An organization preview returns impact, revision and reviewed instead. The existing review step must run again when the impact changes.
- Quick capture and file import submit tasks in order, carrying forward each returned contentRev. A failed row stops the sequence. Completed actions remain saved. Check the latest state before repeating an uncertain write. Retrying an entire batch with fresh identifiers can create duplicates.
- A move uses the existing move action. A later deadline goes through extension. A QBoard request stays in IndexedDB. Posting to the task discussion is a separate action. Portal delivery and authorization remain independent. Ledger undo uses the last token, project and ledger revision. Undoing personal state never removes an already created Portal task.
- A conversation read sends the existing read action with message IDs in that conversation. A notification read targets the relevant update IDs. The alert dialog can mark all visible Portal updates read. Local QBoard alerts follow their own dismissal or resolution rules. Navigation and sorting never send read receipts.
- A 401 expires a protected session. A validation or access error is shown to the user. A failed poll retains the last view and offers retry. There is no background replay of edits.
- Attachments go through project file storage before a message references them. A direct conversation restricts the message audience. The file itself follows project permissions. A posted upload can survive a later message failure.

## Browser adapter

The frontend reads the signed-in projection and filters the local workspace on every update. In preview, multiple sample users can read eligible project records on the same origin in one browser profile. A protected account has its own local database. IndexedDB, browser tabs and backup files provide no server authorization, cross-device delivery, scheduled jobs or tamper-proof audit. Use synthetic data for preview collaboration.

Only supported Portal operations go over the network. Grouped capture, promotion of a draft and Cutroom import use the existing task action. Project relationships, additional contributors, the optional task supervisor and typed approvals never enter its payload. A task created from a draft uses its draft ID as the request key. An imported Cutroom row uses a deterministic key for creation and fresh keys for later edits. A successful service response is applied before attaching local metadata. A browser storage failure after a successful write cannot roll back that task. Check for the existing task before retrying.

The task form searches visible project paths and the existing directory. Assignees respect role, division and project team restrictions. Supervisor choices include the designated project supervisor, managers and approvers among current participants, excluding the assignee. A successful task write can then store the selection in IndexedDB and suggest that recipient for a QBoard review. The request type still limits eligible reviewers. Selecting a supervisor leaves the project default, approval delegation and service permissions unchanged.

**Deferred contract.** Shared task supervision would need a server-owned optional supervisor ID on task reads and writes, project eligibility checks, a policy for reassignment and revocation, and explicit notification rules. No new field is sent by this client.

Moving a range past its old deadline uses the extension operation first. A changed start requires a second task edit with the returned content revision. For a requested extension the local proposal carries the request ID and original start. The follow-up runs only in a workspace with that proposal, when approval matches it. A conflict or missing proposal can leave the new deadline with the old start. Verify both dates. There is no distributed transaction.

## Resources and project access

Resources combines the signed-in projection of files, space entries and available Library items. The view uses existing media URLs and the useAsset action. A project filter includes only applicable references. The protected service still has no NAS index. No separate asset listing endpoint was added.

Project options uses the same access rules as Admin. An administrator previews an organization action of kind projectAccess, reviews affected accounts and task handoffs, then confirms against the reviewed revision. A non-admin with share can update direct membership of a visible subproject through members. Admin-managed and inherited grants are locked there. Team membership and department visibility alone do not confer project access. The server remains authoritative. The dialog stages individual or team changes. Removing a direct rule recalculates underlying access. Excluding a member can override team access. A team grant applies to the team as a unit.

Reference project creation saves one node before submitting initial access via existing controls. If the review is cancelled, the project exists with its previous access. Retry assignment on that project. [KHP3 creation](../backend/API-ACCESS.md#initial-project-access) instead validates and commits the node, defaults and initial access together.

## Canvas integration

Canvas reuses the existing project board type `Moodboard`. The frontend sends the existing board action with the project directory destination, then a creative action that initializes the returned board at expected revision zero. These are separate writes. The setup form retains a created board ID and checks the saved document before retrying initialization. The service does not expose an editor discriminator in the list response. The frontend reads the authorized document via `/canvas` to distinguish Canvas from Writer. A future list projection of the editor kind would avoid those reads.

The native editor uses `/editor`, `/canvas`, `/media` and the ordinary Portal actions for project files, references, task linking, posts and replies. Edit access follows the project Writer permission and the mood tab when limited. The UI rechecks access before writes. This is a client restriction. Server enforcement of those narrower roles is outside this frontend change. No new backend, database or API schema is required.

## Module storage boundary

Cutroom and SceneFlow filter the existing authorized catalog in the frontend. Both project lists use the same Portal snapshot. For a project or an eligible department, the picker sends the existing board action with the selected space, parent and tool. The returned board opens through the Portal editor URL. Project files use the existing directory permissions, membership and Studio APIs. Copy link omits the preview identity. A URL is not a grant.

A connected group creates one parent through that same action. Its inner tools use the saved board ID. The project service has a single storyboard binding per project and can select a default partner document. For explicit new groups, `studio/group-story.mjs` uses a revisioned IndexedDB record for each board’s panels. The host reads the current Portal projection to check membership, board visibility and story access. Existing bound storyboards keep the service path. The main script or timeline still uses its existing storage.

**Pending service support.** These extra panels are local to the browser profile and isolated by account in protected sessions. They are absent on another device and can be lost if site data is cleared. For synchronized panels the service would need a storyboard keyed by project and parent board, an explicit paired document ID if any, an empty first read, server-side authorization and revision checks on every write. This is a proposed contract only.

The project Mood board reuses the existing canvas read and creative action. The frontend checks the file, project and Writer role, then sends the expected board revision. The existing endpoint stores the document and validates its revision. The frontend role check does not add enforcement to the service. No new column or operation is required to read the editor data. See [Schema](SCHEMA.md) for its internal representation.

The editor opens the existing Portal conversation controls for private and team messages. It never copies private inbox history into the project document. Team copies use a separate, explicit post per eligible channel and a stable request ID. They can succeed independently. The studio message path receives stable IDs for feedback replies and item discussions. Retry sharing reuses the original IDs in the open tab. Saving a document and posting a comment remain separate operations. Durable offline queues, delivery with the browser closed, synchronized cross-device preferences and unified read receipts require service support.

General files and the department fallback use local IndexedDB and the existing Studio UI. The local frame exchanges state, module revisions, messages, copies and media with its parent in the same origin. It does not submit standalone documents to the project APIs. The parent checks the current role before each request. Preview grants work between sample accounts in the same browser profile. Protected sessions isolate accounts. Linking a file changes its directory listing only. It does not upload it, change project membership or confer project permissions.

A future standalone service would need durable document IDs, ownership, scoped listing, a project or department link, revision checks, role grants, comments, media storage, export and revocation. None of those new operations is registered on the server. The local records are outside project backups and the Workspace data export. Clearing site data removes them.

## Assistant service proposals

The [KHP AI plan](QBOARD-AI-PLAN.md#architecture-and-ownership) describes proposed services. The standard local app runs KHP Chatbot against the current Portal projection when no AI envelope is present. It resolves a project name or path in the prompt, uses the open context when available and otherwise searches permitted projects. Chat has no required project picker. Treat each inferred ID or workspace scope as untrusted input at the service boundary.

The local frontend uses existing Portal writes only after explicit task review and confirmation. Its memory is private and temporary. Project Mood board cards accept prompt drafts with job submission disabled. Protected generation requires authorization for the selected document, saved revision, inputs, file permissions and cost.

The following routes describe the frontend adapter only. No route has been added to Portal services. Only the static demo intercepts these calls in `demo-client.mjs`. Its synthetic identity header is confined to the demo. A future service must derive the actor from the authenticated session and recheck access at retrieval, review, confirmation, job creation and attachment. The protected UI remains disabled without an explicit capability envelope.

| Same-origin request | Expected frontend behavior |
| --- | --- |
| `POST /ai/turns` | Supply a scoped question or a typed request for review. Return plain text with authorized references, explicit uncertainty, disambiguation choices or an expiring proposal. No shared write occurs here. |
| `POST /ai/proposals/{id}/decision` | Confirm or cancel the exact actor-bound preview. Revalidate scope, eligibility, source and revision in one transaction. Stale reviews return 409. An accepted write returns its original receipt on replay. |
| `GET /ai/receipts/{requestId}` | Recover a lost reply for the same actor and proposal. Until the outcome is known the UI offers Check result. A task success message needs a matching receipt. |
| `GET /ai/memories` | Return the actor’s entries and enablement. The optional project ID requests only decisions visible through current source access. Updates, forgetting and the switch use the proposal path. |
| `POST /ai/conversations/{id}/delete` | Remove conversation history separately from saved preferences. The demo discards the in-memory conversation. A durable private history and resume contract still needs agreement. |
| `POST /ai/image-jobs` and `GET /ai/image-jobs/{id}` | Use the request ID to resume one authorized job. Verify the saved Writer revision, node, exact ordered excerpts, settings, file audience and approved price. Return phase and a versioned file reference. Attachment retries must reuse that result. |

Provider credentials, retrieval indexes, tool execution, authorization, receipt retention and billing belong in the service. No protected pilot should be enabled until the session and history lifecycle, CSRF controls, stale writes, duplicate prevention and Writer file permissions are verified there. A demo job immediately reserves one synthetic version and simulates progress. It performs no external generation. The browser’s change indicator is for review only and cannot substitute for checking the exact saved input on the service.

## Deferred shared contracts

The following names describe proposed data, with no implemented endpoint or hidden network fallback. Before a shared implementation, define the write permission, server validation, scope, actor, revision, conflict response and audit trail for each record. Discard inaccessible references on every read. Add a migration policy for local drafts only with user consent.

| Matrix rows | Current frontend behavior | Proposed server record or operation |
| --- | --- | --- |
| 4 | Studio name, department colors and workspace visibility across preview accounts | Organization settings with validated department IDs and visibility policy |
| 8, 32 | Optimistic browser history, selective undo and redo, supported phase and date actions, one ledger reversal and conditional start after extension | Reversible operation receipts with actor, revision and previous values. An atomic range edit with deadline review |
| 17, 25, 26 | Real primary assignment plus project plans, subtasks, contributors, stage credits and handoffs | Project plan, parent and cycle validation, stage and credit events, roster history and responsibility transfer |
| 21, 31 | Personal boards, calendars, reminders, dismissals and a downloadable personal file | Per-account documents, validated references, scheduling with time zone and delivery receipts |
| 24 | Local project inbox for authors and leads followed by normal task creation | Unassigned queue with triage access and atomic conversion to an assignment |
| 27 | Review tickets, plan changes and delegated QBoard decisions in the browser | Request scope, change patch, previous version, authorized reviewer or delegate, revocation and decision history |
| 33 | Existing request keys and browser mappings connect conversation tasks to Portal tasks. The user downloads a revised copy | Project-level document and task ID mapping with import revision, conflict resolution and explicit unlink |
| 36, 37, 39 | Local watches, read-through routes, private saves and aggregated reactions and votes. Version comments use Portal | Personal subscriptions and bookmarks, route audience checks on both ends and unique actor responses per target |
| 56 | Manager ledger reads, labor booking and undo use Portal. Browser prices, limits and grants provide totals to selected preview members | Effective-dated labor rates, restricted audit history and grants for a redacted summary |
| 58 | Local score adjustment history, forgiven attempts, ratings and display policy | Validated task, attempt, score and reason, reviewer permissions, visible subject scope and immutable audit |

See [Schema](SCHEMA.md) for the actual client types and [Features](FEATURES.md) for the status of each workflow.
