# Connecting the existing frontend to FastAPI

## Original task editor · FE-006

[TaskForm](../../portal/main.jsx) keeps the existing item ID when a checkbox changes. [saveTask](../../portal/connected/commands.mjs) compares the form with the loaded record. Creation preserves initial checked positions. A standalone assignment, reference change, move or reschedule keeps its existing operation. Checklist and compound submissions use [editTask](API-WORK.md#fe-006--editing-an-original-task) with one request ID and one expected task version. Existing delivery, completion, extension and reopening commands retain their prerequisites. Reopen a conflicting task before retrying. The connected adapter and the Windows Preview use the same dialog.


## Current creative editor integration · FE-005

Use [the existing Studio contract](API-STUDIO.md#original-studio-follow-up--fe-005) for permissions, request fields and errors. All writes originate in the original components mounted by portal/main.jsx.

- [Cutroom](../../portal/connected/native/cutroom.ts) serializes block text and [typed auxiliary records](../../portal/connected/native/materials.ts) in the same authorized room. Import uses createDocument. Duplicate uses copyDocument against a saved checkpoint. The embedded original editor reconstructs arrays inside its iframe for Yjs.
- [Board tools](../../portal/connected/native/board.ts) keep repeatable list identities separate from journal UUIDs. [The board plan](../../portal/connected/native/mood-plan.mjs) treats ordinary connectors and ordered AI inputs separately. [The session](../../portal/connected/sheet-session.mjs) applies layout receipts and Sheet column display order. [Recovery](../../portal/connected/sheet-journal.mjs) verifies editor fields before retry.
- [SceneFlow reviews](../../portal/connected/native/frame-feedback.mjs) use listFeedback, createFeedback, editFeedback, publishFeedback and replyFeedback. Review text and replies stay outside the cut checkpoint. A note must match the visible active take. Upload and comment access are independent. [Selected feedback](../../portal/connected/native/workspace.jsx) opens the existing source-work review, with the note as the proposed title. Audio, drawing, deletion, status, recipient changes and scheduled delivery need separate acceptance. Do not infer those workflows from the text-note test.
- See the [screen comparison](../qa/ORIGINAL-PORTAL-SCREENS.md) and [tracker](../ORIGINAL-PORTAL-TRACKER.md) for actual tests and gaps.

## Creative editor integration · FE-004

SceneFlow reads getValueHistory (GET /documents/{document}/history) on the active cut, 100 entries per page. It maps accepted clip operations to the original Activity controls. Link creation uses getSource, listSourceWork, previewSourceWork and commitSourceWork. Mode switches retain the source document within the accessible group or project. A clip.move can atomically send the start, track and selected take trim. See [Studio contracts](API-STUDIO.md) and the [original browser scenario](../../backend/tests/original.e2e.mjs).

The signed-in entry mounts [the original App](../../portal/main.jsx). [StudioBar](../../portal/connected/entry.jsx) and [NativeWorkspace](../../portal/connected/native/workspace.jsx) supply the Portal controls and the protected, same-origin Studio frames. The build bundles original Studio, Story, StoryCanvas, Workspace and ProjectMoodBoard sources, CSS and typefaces. Native editor code receives the authorized file and operations for its open session. The preview service, sample identities and alternate workspace entry remain excluded. Run the authenticated build with --check-inputs after changing shared components or the container allowlist.

A file view reads getDocument, getCheckpoint and live changes. Use the file's generation, the acknowledged sequence and one change ID per operation. Flush local editor transactions and confirm each change before making an immutable revision. Read-only or invalidated access must stop new writes. Index pictures by verified file version. Changing a current file must never change artwork in a previous revision.

The [Studio contract](API-STUDIO.md) and [tracker](../ORIGINAL-PORTAL-TRACKER.md) distinguish tested paths and pending work. The original controls are usable for seven editor modes. Advanced workflows remain open.

## Earlier build and evidence · FE-003

The authenticated entry is [connected/entry.jsx](../../portal/connected/entry.jsx), which mounts the same [App](../../portal/main.jsx) as Preview Windows. Sign-in without a deep link opens Projects. [Scoped screen reads](../../portal/connected/views.mjs), [commands](../../portal/connected/commands.mjs), [personal work](../../portal/connected/personal.mjs) and [reviewed changes](../../portal/connected/organization.mjs) use the generated client. No protected request uses the preview service. [Access](API-ACCESS.md) describes the directory, rules and preferences. [Work](API-WORK.md) describes atomic task creation.

For current results consult the [original screen tracker](../ORIGINAL-PORTAL-TRACKER.md) and [Chrome regression](../../backend/tests/original.e2e.mjs). The earlier connected implementation described below is historical capability evidence. Its top-level shell and stylesheet are excluded from the authenticated build. The production site is unchanged.

### Original controls checked in local Chrome

- Messages uses conversation timestamps to load the same first thread selected by the original list. The Members shortcut resolves or creates a direct conversation on first send. Replies use an authorized parent and name mentions resolve against the current audience. The receiver's mobile reply and the sender's desktop inbox were checked against the thread and mention IDs.
- Resources reads authorized files across General and visible projects. Compare binds a displayed image number to its immutable revision ID for [setFileVote](API-FILES.md). The synthetic browser fixture verifies image decoding and both vote states across reload.
- Attendance loads [monitorAttendance and getReaderHealth](API-OFFICE.md) when authorized staff open the corresponding tabs. Opening Sync status never queues a device read. An effective contract and the current server action govern personal check-in. Unassigned staff have no enabled check-in. A closed shift is removed on the next staff read.
- The [visual checklist](../qa/ORIGINAL-PORTAL-SCREENS.md) records measured changes and open workflows. Protected editors retain prior synchronization and revision support. Original Studio layout, content models, navigation and editing controls still need further integration.

### Earlier client reference

**Connected subset.** [Entry](../../portal/connected/main.jsx) mounts the existing session gate and creation UI. [Transport](../../portal/connected/client.mjs) supplies in-memory CSRF, request IDs, pagination and live invalidation. [Tasks](../../portal/connected/tasks.jsx) and [task detail](../../portal/connected/task-detail.jsx) consume task history, checklists, extension and delivery commands. [Files](../../portal/connected/files.jsx) handles General and project uploads and original downloads. The [HTTPS browser test](../../backend/tests/connected.e2e.mjs) uses the protected bundle alone. See [the handoffs](IMPLEMENTATION-STATUS.md#backend-handoffs) for acceptance evidence and unconnected surfaces.

[API index and contracts](API.md) · [Current frontend routes](../context/FRONTEND_ARCHITECTURE.md#route-inventory) · [Existing HTTP reference](../context/BACKEND_ARCHITECTURE.md#observed-portal-routes) · [Target system](SYSTEM-PLAN.md)

## Cutover decision

[Mood Board](../../portal/connected/mood.jsx) opens through project Creative files or a Cutroom group. Join the document journal, show pinned files in temporary object URLs and send generateImage only for an explicit click after synchronization. Rejoin active jobs through getDocument and getGeneration. Preserve the previous picture while inputs change. [Contract](API-STUDIO.md) · [local profile boundaries](AI-RUNTIME.md).

[Admin service status](../../portal/connected/working.jsx) accepts a working folder ID from a private mapping. Explicitly call getWorkingChanges to check snapshots. Verify source and audience, then use resolveWorkingChange and follow the submitted job under project transfers. [Review fields](API-FILES.md#resumable-transfers).

[Task history](../../portal/connected/tasks.jsx) offers previewUndo and confirmUndo only on a reported undo_request_id. [Revision export](../../portal/connected/revision-export.jsx) on Sheets, storyboards and cuts opens previewExport, displays the scope and password requirement, then calls createExport and getExport. Reuse the protected download path. See [review contracts](API-FILES.md#reviewed-batches-and-exports).

[Attendance changes](../../portal/connected/attendance-review.jsx) call `previewAttendanceChange` and `confirmAttendanceChange` through the shared password and receipt UI. Convert inclusive assignment dates to an exclusive end. The reader panel opens evidence and decisions only for Admin. Staff monitoring supports separately approved corrections for authorized operators. See [reader administration](API-OFFICE.md#attendance-and-reader-administration).

[Week and supervision](../../portal/connected/desks.jsx) opens `getMyDesk` on My tasks and `getSupervision` from Admin or a production manager's My tasks. Only Admin can open account controls. Follow reviews, plans and members to their own authorized screens. [Desk contract](API-WORK.md#plans-dashboards-and-production).

[Personal boards](../../portal/connected/boards.jsx) under General Files use `listBoards`, `createBoard`, `getBoard` and `editBoard`. The list and canvas read the same graph. Personal backups recheck the board before downloading JSON. Current source pickers include General files and Sheets. [Personal scope](API-WORK.md#calendar-and-personal-boards).

[Calendar](../../portal/connected/calendar.jsx) opens `listSpaces`, `listCalendars` and `getCalendar` with the existing [civil dates and weekly bars](../../portal/calendar.mjs). Use `createCalendar`, `editCalendar`, `createMarker`, `editMarker`, `removeMarker` and `setReminderState` on their own sources. Task continuations open the source task. Published shifts link to the planning schedule. [Contract](API-WORK.md#calendar-and-personal-boards).

[Library and collections](../../portal/connected/library.jsx) opens from Files, using `listLibrary`, `createLibraryItem`, `editLibraryItem` and `linkResource`. Use `listCollections`, `createCollection` and `updateCollection` for ordered sets. Version history loads `listFileVersions` and calls `setFileVote` per revision. Closed panels and receipt uploads do not fetch Library records. See [resource checks](API-FILES.md#file-versions-resources-and-library).

[Admin service status](../../portal/connected/status.jsx) requests `listFailedJobs` only when the operator opens verification issues. The reasoned `retryJob` request uses a separate redacted job identifier and version. The individual uploader continues using `getJob`. [Operations contract](API-FILES.md#operations-and-health).

[Original task discussion](../../portal/tasks.jsx) loads authorized `getDiscussion` pages from task detail. Use `startDiscussion` or `addComment` for text and eligible links on the task. Compare `discussion_revision` to detect replies independent of the task version. Use `resolveComment` to change the state. Review just the selected text, audience and pinned version before `publishComment`. Follow the saved message back to the same project task. See [discussion rules](API-WORK.md#messages-comments-and-notifications).

[Watches and alerts](../../portal/connected/watches.jsx) opens within Messages. Load `getSubscriptions`, use `saveSubscription` or `removeSubscription` for a personal rule, and use `saveAlertSettings` for the selected conversation. Receive from links open the original thread. See [personal watches](API-WORK.md#messages-comments-and-notifications).

[Message tools](../../portal/connected/message-tools.jsx) uses `reactToMessage`, `convertMessage`, `getSavedItems`, `setSavedItem` and `listConversationFiles`. Messages can include a mention, task and saved file revision from a project shared by the whole conversation. Display the storage audience before sending. A source link opens at `listMessages?around` with an option to return to current messages. Text drafts do not retain attachment selections. [Contract and checks](API-WORK.md#messages-comments-and-notifications).

[Progress, gallery and credits](../../portal/connected/production.jsx) uses `getProduction`, `getGallery`, `addGalleryItem`, `editGalleryItem`, `listCredits` and `saveCredits`. Present the reviewed order, file version and any displaced cover. Each gallery download uses a pinned URL that rechecks access. See [production operations](API-WORK.md#plans-dashboards-and-production).

[Project plans](../../portal/connected/plans.jsx) uses `listPlans`, `createPlan`, `getPlan`, `editPlan`, `reviewPlan`, `decideReview` and `publishPlan`. Unsaved fields block routing or publishing. Link only a current task in this space. Show the revised task count and new assignments before confirmation. See the [plan contract](API-WORK.md#plans-dashboards-and-production).

[Stage and reviews](../../portal/connected/task-reviews.jsx) uses project participants, `getTaskOptions`, the extended `getReviewQueue` and all seven [handoff and delegation operations](API-WORK.md#reviews-and-production-handoffs). The review queue and recipient notification open the current task. Confirm delegation scope and dates before password entry. Project artists keep their stage responsibility separate from primary assignment.

[Divisions and Project people](../../portal/connected/locations.jsx) use `listSpaces`, `getSpace`, `getDivision` and `orderPeople`. Follow existing channel links into Messages. Administration and listing use the same `previewAccess` and `confirmAccess` controls as the other [access changes](API-ACCESS.md#projects-and-spaces).

[Directory](../../portal/connected/entries.jsx) opens on General, projects and division workspaces. Both icon and list modes use listEntries, createEntry, editEntry and moveEntries. The editor's recycle bin uses listRecycled, recycleItem and restoreItem. Links to tasks, General sheets and file content reopen the source. [SPACE-03 checks](../../backend/tests/test_entries.py).

[Overview panels and Planning chart](../../portal/connected/space-views.jsx) use getLayout and saveLayout for the active audience. Hydrate referenced views separately with viewer access. Recheck the space roster for getOrgChart and saveOrgChart. Changes are explicit and independent of staff routing.

[Project lifecycle](../../portal/connected/branches.jsx) uses previewProject and confirmProject for archive, unarchive, recycle, move and restore. Projects → Archived projects calls listProjects with scope=archived. Admin → Project Trash on the project list calls listRecycledProjects. Check the receipt before resubmitting a lost confirmation.

[Creative tool access](../../portal/connected/tool-access.jsx) displays getTools for the viewer or the selected participant. Managers review switches, exact tab grants, presets and retirement via previewAccess and confirmAccess. Refresh rights on confirmation and policy changes. See [tool checks](../../backend/tests/test_tool_access.py).

[Creative files](../../portal/connected/groups.jsx) uses listGroups and listDocuments in a project. createGroup may initialize Sheets. getGroup and editGroup use the group ID. Project and personal Sheets open the same connected editor. Recheck getTools, document and checkpoint authority on reopen. See [group checks](../../backend/tests/test_groups.py).

[Project Sheet releases](../../portal/connected/publication.jsx) display the audience from getDocument and require a synced checkpoint to publishRevision. View published revision resolves the pin through getRevision. withdrawPublication takes a reason and the published revision. Reopen to refresh a changed audience or release.

[Story editor](../../portal/connected/stories.jsx) mounts the existing Board37 shot conventions, camera buttons and timecode in the connected project. It uses the live journal, saveRevision, listSources and getSource. Display frames are one-based and inclusive. createSelection translates them into server frames. Open the selection by ID with getSelection to see the original and latest saved positions. No external delivery or implicit sharing. [Story tests](../../backend/tests/test_story.py).

[Shooting calls](../../portal/connected/shoots.jsx) list calls in shooting order and open the selected shot or panel in the saved storyboard. Managers use saveShootCall twice for review and confirmation. Cancel with cancelShootCall. Calendar details link back to that story. Derived events cannot use editMarker. [Checks](../../backend/tests/test_shoots.py).

[Project references](../../portal/connected/connections.jsx) filter listConnections at either end of a source and use createConnection, editConnection and removeConnection. Open a pinned source via getSource, a version via its authorized content route or a current task by ID. Adding a reference never starts synchronization. [Tests](../../backend/tests/test_connections.py).

[Image sequences](../../portal/connected/image-sequences.jsx) use the authorized listResources file heads for review. Sort numeric suffixes and show each missing number before createImageSequence. A correction supplies previous. Refresh the sequence catalog by kind image_sequence. [Checks](../../backend/tests/test_image_sequences.py).

[Source work](../../portal/connected/source-work.jsx) displays listSourceWork in the story panel and uses previewSourceWork and commitSourceWork. Show the affected audience and protected task fields for review. Explicitly separate synchronized and related tasks. Manager unassignment, self assignment, current editable tasks and unlink are supported. [Checks](../../backend/tests/test_source_work.py).

[Panel placement](../../portal/connected/panel-image.jsx) offers verified project stills from listResources when getDocument returns can_bind. Submit bindMedia with the acknowledged sequence, wait for the ordered panel.image change and save a revision to pin. listBindings supplies the saved name and version. Open the exact checked original on demand and release object URLs on close or replacement.

[Cut editor](../../portal/connected/cuts.jsx) uses getDocument, getCheckpoint, listResources, createTake, ordered clip and take changes and saveRevision. The operator specifies alpha interpretation for transparent input and explicitly selects the active take. The default project view shows standalone and grouped cuts under current tab grants.

[Saved cut playback](../../portal/connected/preview.jsx) calls createPlaybackPlan and getPlaybackManifest. Native same-origin media requests use authorized getPlaybackSection and headPlaybackSection. Draw the combined frame on a canvas and release the active and up to two upcoming section decoders at teardown. Report local buffer time independently of prepareSequence, getPreparation and cancelPreparation. For an eligible prepared sequence, use a bounded tab copy and recheck headPlaybackSection before reuse. Display NAS progress, retained frames and contiguous buffer duration independently. Seek pins the same saved revision. A hidden page clears the picture and stops playback.

[Frame feedback](../../portal/connected/feedback.jsx) freezes a displayed frame, chooses a whole sequence or active take and submits createFeedback. listFeedback, editFeedback and replyFeedback target the pinned revision. Review people and intent before publishFeedback. setDispatchPolicy controls future publications. getDispatch, dispatchFeedback and cancelDispatch show author-only status, timing and authorized links. Timed delivery runs without a browser.

[Work calendar](../../portal/connected/planning.jsx) opens for a current lead in Divisions. `listPlannedShifts` loads a week, `saveShiftPlan` stores a reviewed draft or publishes it, and `listStaffNotes` and `addStaffNote` use the selected member and division. Profile → My planned shifts requests published intervals only.

[Project expenses](../../portal/connected/expenses.jsx) opens the same project UUID from the project and its permitted division listings. Requests, claims, selected attachments and reviewed decisions use the [finance catalog](API-OFFICE.md#project-finance). Only authorized clients request details. Admin changes cost access through the normal review form. Rates, task and saved picture area estimates and labor use the current ledger revision. No accounting data enters editor or task payloads.

[Project assistant](../../portal/connected/assistant.jsx) opens from My tasks and project task detail. Version 1 of `getAiCapabilities` enables live lookup for permitted projects. `askAssistant` handles explicit questions, choice of a cited task, closing and cancellation. A scope change, navigation, hiding the page or closing the panel clears the bounded in-memory turns. `getAiPreferences`, `previewAiAction` and `confirmAiAction` manage only explicit response settings. See [assistant contract](API-STUDIO.md#chatbot-and-mood-board). With optional title search, treat `kind=sources` as suggestions. Like a clarification, a selection sends the cited task ID and version back for a fresh fact check. On a 410, discard the expired panel. See [retrieval tests](../../backend/tests/test_semantic.py).

Use `chat_models` to render the separate one-shot form. `askGeneralChat` sends the selected provider, typed prompt, panel ID and consent flag. Default to local Qwen. Clear content when changing provider. Label the external submit button “Send to OpenAI” and display the cost and privacy notice first. No automatic retries, model fallback or merging with task history. Render as plain text, clear on closure and discard late results. See the [drafting contract](API-STUDIO.md#chatbot-and-mood-board).

[Saved task drafts](../../portal/connected/drafts.jsx) uses `getTaskOptions`, `listDrafts`, `createDraft`, `editDraft`, `shareDraft`, `discardDraft` and `consumeDraft` in My tasks and the project sheet. Review the recipients before sharing or publishing. The [message composer](../../portal/connected/messages.jsx) lists only the active conversation's private drafts, restores the checked reply target and uses `sendMessage` for explicit publication. See [draft contracts](API-WORK.md). See the device draft limits below.

[Task relationships](../../portal/connected/relationships.jsx) reads same-space tasks on expansion. It sends the reviewed task versions with `setTaskLinks` and `reopenTask`. `setTaskReferences` adds or removes immutable file links independently of submitting a delivery. The task sheet disables these changes while ordinary edits remain unsaved.

[Members and Profile → My team](../../portal/connected/people.jsx) open `getMember` and `getMemberWork` separately from `getPerformance`. Authorized users can compare eligible colleagues, add a manual rating or record a reasoned attempt change. Member task links open the normal authorized task route. The directory aggregate remains independent of these filters. The comparison accepts Dhaka date filters, shows counts and opens a password-confirmed workbook review. [Admin](../../portal/connected/main.jsx) offers account.edit in Employment and reporting. [Reports](../../portal/connected/reports.jsx) can include selected evidence uploads and only the current case audience can download attached versions.

[Reports](../../portal/connected/reports.jsx) lists the four queues, previews the private recipient and exposes the case actions returned by the server. When the reviewer asks for details, the requester can choose additional verified evidence with an answer. Send the current case version and selected evidence_versions through replyToCase. Re-read getCase to show all associated versions. See the [office browser check](../../backend/tests/office.e2e.mjs). Admin → Report routing uses `getOrganization`, `previewAccess` and `confirmAccess`. Notifications link to the private report and reload it under current permissions. See [REP-01 and REP-02](../product-requirements/KHP-PORTAL-PRD.md#7-shifts-and-private-requests).

[Accounts](../../portal/connected/cashbook.jsx) is mounted only when bootstrap offers the private destination. It uses `getCashbook`, `postCashEntry`, `voidCashEntry`, `exportCashbook` and `getExport`. A void preserves the original entry and removes it from the displayed totals. Check export status to get a short-lived, session-bound download. See [API11](#acceptance-checks).

[Attendance](../../portal/connected/attendance.jsx) uses `getMyAttendance` and `recordWfh`. The API supplies the eligible action, identity and Dhaka day. `viewer.attendance` enables `monitorAttendance`. Members only shows `getAttendanceSummary` when the directory returns `can_view_attendance`. A missing device connection stays visible separately from history. The [reader section](../../portal/connected/readers.jsx) loads `getReaderHealth` on demand for monitors. Admin can issue `queueReaderSync`, check the receipt, open `listReaderRuns` or search `searchReaderEvidence` by date, PIN text and status. The browser never contacts the collector. Unverified events create no shifts. See [API11 test](../../backend/tests/connected.e2e.mjs) and [office contract](API-OFFICE.md#attendance-and-reader-administration). The protected result identifies automatic confirmations separately from manual decisions. The self-service clock shows an aggregate data delay warning. Staff monitors can choose the check-in office.

Pending connected document edits delay in-app navigation and refresh until the server acknowledges the edits or the user cancels the navigation. Logout and session invalidation still take priority. See the [pending edit test](../../backend/tests/sheet-session.test.mjs). A tab crash can lose edits before IndexedDB commits. With device recovery enabled, reopen the same document online, verify access and choose recovery. Reconnect within the open tab retries after server catch-up.

[Service status and verification](../../portal/connected/status.jsx) use `getServiceStatus` for the Admin summary and `getJob` for the current user's queued transfer. Refresh either view explicitly. No worker payload is sent to the browser. Show profile configuration separately from the last memory estimate and slot state. A worker can be reachable while a reservation awaits a safe release. No user, job identity or model input accompanies this status. Display the last logical snapshot and the latest WAL archive time separately. Show a warning when a current logical archive or successful WAL report is missing. Full recovery requires independent verification.

[Home](../../portal/connected/home.jsx) connects personal settings, search, recent links, profile text and the Admin access log. [Sheets](../../portal/connected/sheets.jsx) uses the existing StructuredDocument grid, formula evaluator and a [stable ID adapter](../../portal/connected/sheet-session.mjs) with an optional sealed device journal. Sorting, column visibility and display order are local. Saved revisions reopen with authorized journal catch-up. Full offline editing and all-editor cutover remain open.

The file adapter requests authorized versions. Long responses recheck the original session and file access. A truncated transfer needs a new authorized request.

[Admin → Roles and Project access](../../portal/connected/roles.jsx) display effective rights and use reviewed commands with the policy version from the screen. [Project brief and Taskboard](../../portal/connected/workflow.jsx) use published revisions, ordered board phases, reviewed destinations and task moves. The [inbox](../../portal/connected/messages.jsx) connects direct and project text channels and recipient notifications.

My tasks and project tasks expose **Add several tasks**. The connected capture form uses the five batch operations and resolves uncertain saves through `getReceipt` and `getBatch`. The task sheet chooses an existing file followed by a saved version. A pending delivery shows its exact original download and passes that version to the decision command.

Keep the existing screens, keyboard navigation, hash routes, editor payloads, visual design and return destinations. Connect them directly to the same-origin FastAPI service. The production build and API move together. Do not stand up old API handlers, proxy a request to Node, dual-write or keep a runtime choice between a demonstration adapter and protected data.

```mermaid
flowchart LR
    R[Portal screens and routes] --> V[Page queries and view models]
    S[Studio host and embedded editors] --> V
    V --> C[Typed HTTP client]
    V --> W[Tab live connection]
    V --> T[Transfer client]
    C --> F[FastAPI]
    W --> F
    T --> F
    F --> P[(PostgreSQL)]
    F --> M[(Protected media)]
    P --> J[Private worker]
```

**Opening a bookmark.** A link such as `#/Projects/{project}/File/{file}/{number}` stays a browser route. The server receives the shell request without the hash. Preserve the intended destination through sign-in and mandatory password replacement. Resolve legacy aliases locally. Ask `resolveLink` for ambiguous board types, old IDs and numbered versions. Open the checked record or a neutral unavailable page. A new studio with empty projects has no automatic counterpart for sample or unrelated KHP2 records. Never guess from a name or reinterpret an old account selector.

Keep navigational GET aliases for `/open-studio`, `/editor`, `/studio`, `/writer` and `/flow` only where needed to open the current shell or same-origin frame. Validate a small allowlist of navigation fields, strip old actor parameters and never redirect to arbitrary destinations. Known hash aliases for Dashboard, Supervisor, Library, old tool lists, Teams and Completed continue through [workspace navigation](../../portal/workspace-navigation.mjs). Bookmark compatibility does not require serving old data routes.

## Client modules

These are responsibilities within the retained frontend. The names describe the proposed organization for implementation.

| Client responsibility | Current integration point | Change |
| --- | --- | --- |
| Session and transport | [KHP3 gate](../../portal/session-ui.jsx), [reference account](../../portal/account.jsx), [shared endpoint](../../portal/shared.jsx#L25) | Replace account-specific URLs with a session bootstrap, memory-only CSRF header, request IDs, response handling, cancellation and expiry in one shared client. |
| Page queries and mutations | [Polling](../../portal/main.jsx#L365), [App.send](../../portal/main.jsx#L539), [view projection](../../portal/frontend-projection.mjs#L44) | Replace global polling and whole-state responses with typed reads and specific commands. Build page-sized view models for existing components. No generic action endpoint. |
| Personal workspace and cross-device data | [Desk state](../../portal/desk-local.jsx#L25), [workspace database](../../portal/qboard-store.mjs#L3), [local planning rules](../../portal/qboard-model.mjs) | Move published and deliberately saved work to the owning API. Keep device options and sealed unsent work local. QBoard is a historical frontend reference, with no separate service. |
| Modules and Studio | [Local module catalog](../../portal/module-store.jsx#L14), [host transport](../../portal/studio/host.js#L246), [Studio commands](../../portal/studio/commands.mjs#L12) | Resolve actual group, document, type and authorized tabs first. Bind HTTP and live adapters before editing. Keep current decoders and editor formats. |
| Canvas | [Board discovery](../../portal/canvas-pages.jsx#L45), [Canvas client](../../portal/creative/local.js#L34) | Use the typed document catalog, create initialized content atomically, then join a board-specific room. No discovery by opening every file. |
| Transfers | [Existing transport](../../portal/transfers.mjs#L50), [message attachments](../../portal/message-tools.jsx), Studio and Canvas file clients | Use a shared resumable offset client, protected range reads and version references. Preserve progress through navigation. |
| Alerts and background work | [Signal views](../../portal/updates.mjs), [browser dispatch](../../portal/frontend-projection.mjs#L192), [reader panel](../../portal/reader-panel.jsx#L52) | Live messages and alerts use durable cursors. Server jobs own timed corrections, processing and reader sync. Remove browser-triggered dispatch on refresh. |
| Chatbot and images | [AI transport](../../portal/ai-client.mjs#L2), [assistant](../../portal/assistant.jsx#L303), [generator bridge](../../portal/studio/host.js#L746) | Use typed AI capabilities and current-panel requests. Discard conversations on close. Generate from the saved node graph. |

Generate a typed client from the public OpenAPI contract. JavaScript and JSX may consume it through small typed wrappers and checked JSDoc without a blanket rewrite. Use one domain client per catalog and handwritten transport adapters only where the protocol requires them, such as WebSockets, byte ranges and resumable uploads. No component should assemble authorization headers, invent its own retry policy or infer grants from what happens to be cached.

## KHP3 screen integration

[FE-001 and FE-002](../COORDINATION.md#frontend-handoffs) · [Screen checklist](../qa/frontend-readiness.md) · [Session states](API-ACCESS.md#sign-in-and-sessions) · [Project creation](API-ACCESS.md#initial-project-access)

Use [khp3.jsx](../../portal/khp3.jsx) as the React composition point. The build emits `khp3.js` (ES module, React external) and `khp3.css`. Import the source or bundle it with the same React runtime and the connected shell. The reference `main.jsx` still exercises existing screens and the historical account client. It is unsafe to mount that data client after a real login.

* Provide `PortalEntry` with a stable `client` and the connected `workspace` component. Call `getSession` first. The gate mounts `workspace` with a checked `bootstrap` prop only for a full matching identity. Default to My tasks, preserve an authorized deep link through replacement and discard actor selectors. Destroy private views on logout, invalidation or identity change.
* The backend chat supplies the generated client and wrappers. The [fixture](../../portal/frontend-tests/access-fixture.jsx) demonstrates the component interface only. Wrappers unwrap `data`, map errors to safe status and code, handle server-clock offsets, keep CSRF private, apply request IDs, cancel obsolete requests and reject stale responses. Read calls accept a signal. List wrappers for create choices return `{rows, next_cursor}`. Session lists supply the complete bounded set of redacted rows. Never feed a truncated first page to a full-list control.
* `subscribeSession(listener)` returns an unsubscribe function. Notify on invalidation or cross-tab rotation so the gate clears and checks again. An authorized activity update may supply `kind: "activity"`, `person_id` and adjusted `expires_at` without remounting. Polls cannot renew a session. A rejected or lost credential exchange must never trigger a background password retry.
* Place `AccountSecurity` under Profile → Security. Use `NewAccount` for Admin → Users → Add user with eligible ID and label pairs from `getOrganization` and `listRoles`, work modes, business date and policy version. `AccountRecovery` uses the current `getAccount` projection. Show operator guidance for protected identities. `ConfirmChange` takes the reviewed title and permitted effects, expiry, password requirement and reviewed version. Present the full authorized impact. Confirm against the exact review and password. The wrapper maps `requestId` to `X-Request-ID`. `getReceipt` supplies a sanitized outcome and authorized target IDs only.
* Use `CreateProject` for root and child actions. Supply the initial parent ID and an `onCreated` callback opening the authorized result. Use `GenerateSeries` only for an eligible configured series under Production → Episodes. Bind both to `previewProject` and `confirmProject`. The reference two-step access save is specific to the preview.

## Loading screens and saving work

1. **Enter.** Fetch `getSession` with same-origin credentials. If anonymous, render username and password. If restricted, permit only password replacement, session status and sign-out. Fetch `bootstrap` after a full session. Clear all previously mounted users' cache and cancel their requests before applying a new identity.
2. **Open.** Resolve the current hash and choose the route's data needs. Fetch independent reads together. Use paged lists, skeletons and explicit empty or unavailable states. Abort obsolete requests on navigation. Ignore late responses from an old account, permission revision, record version or route instance.
3. **Adapt.** Key the in-memory data store by account, workspace, scope, resource ID, version and filter. Assemble only the visible component's inputs. Distinguish absent, loading, forbidden, empty and partially loaded. Never use a partial page to compute complete workload, budgets, approval eligibility, participant choices or total unread counts.
4. **Save.** A form keeps its initial values, dirty fields, expected versions and one logical request ID. Apply returned authoritative fields, merge by ID and deduplicate server echoes. Refetch the affected open projection on a successful local mutation when the result is only a reference. Never replace a global application object. Keep other open forms intact.
5. **Refresh.** Re-entering a page, choosing Refresh or changing a filter starts a scoped fetch. Show when a view was loaded. Do not pull unrelated ordinary changes in the background. A policy invalidation always takes priority. Clear affected data before re-authorizing it.
6. **Exit.** On logout, account switch or expiry, drop private queries, object URLs, chat, playback memory, listeners, actor-bound drafts in memory and pending preview handles. Follow the [sealed recovery rules](COLLABORATION-PROTOCOL.md#local-journal) for unsent work on that device. Never carry a hidden result or a still-resolving request into another session.

### Routes and initial queries

| Existing navigation | First authorized reads | Additional behavior |
| --- | --- | --- |
| Home, Projects, project path, Divisions or Teams | `getHome`, `listProjects`, `getProject`, `getDivision`, `getSpace` | Then request layout, entries, people or production for the selected tab only. |
| [New project / New subproject](../../portal/project-create.jsx) | `listProjects` with creation purpose. Load `listMembers` and `listDivisions` on demand for the selected location only if permitted. | Map Name, Inside, Description and assignment IDs to the [create variant](API-ACCESS.md#initial-project-access). Add the selected location version. Confirm the exact preview with `confirmProject`, resolve lost acknowledgements with `getReceipt` and open the returned project ID. No second grant request. |
| Members and member profiles | `listMembers`, `getMember`, `getMemberWork` | A direct-message action resolves the pair through `getOrCreateDirect`. No synthetic channel grants. |
| My tasks, Sheet, Taskboard, detail and Review | `listTasks`, `getTask`, `getReviewQueue`, `listDrafts` | Personal active, review and complete are separate server filters. Only Active and Sheet include drafts. A form also requests eligible options. |
| Personal Week and Performance, Admin → Supervision | `getMyDesk`, `getPerformance`, `getSupervision` | Team views check scope independently. They never need the Admin roster. |
| Messages, editor inbox and Notifications | `listConversations`, `getConversation`, `listMessages`, `listNotifications` | Share one store per tab. Preserve reply or quoted message anchor. |
| Calendar, task ranges and shoots | `getCalendar`, `listCalendars`, `listShootCalls` | Use the displayed source's command. A proposed task deadline never creates a duplicate calendar marker. |
| Resources, Library, Compare, General, personal boards | `listResources`, `listLibrary`, `listCollections`, `listBoards` | Resolve readable versions separately. PDF, comparison and media bytes use the same delivery client. |
| Cutroom, SceneFlow, Module, Canvas and old Moodboard links | `listDocuments`, `getGroup`, `getDocument`, `getCheckpoint` | Open only the permitted tab, then resume the document room. Preserve validated card, message, scene, shot, frame, loop or take focus. |
| Profile, Settings, Security and Admin | `getProfile`, `getPreferences`, `listSessions`, `getOrganization`, `listAccounts` | Request administrative data only on eligible Admin pages. No production Preview user picker. |
| Attendance, Reports, office calendar | `getMyAttendance`, `getReaderHealth`, `listCases`, `getCase`, `listPlannedShifts` | Separate monitor summaries, private reports and Admin evidence. |
| Studio cost tab, project ledger, Accounts | `listOwnClaims`, `getCostSummary`, `getProjectLedger` or `getCashbook` | Choose the authorized projection. Never load the full ledger to render totals. |
| Chatbot, Ask about task, Mood Board generator | `getAiCapabilities`, `getAiPreferences`, `getGeneration` | No transcript fetch or automatic generation on mount. |

## Live events and refresh

The [connected inbox](../../portal/connected/messages.jsx) uses the existing cookie and the single-use WebSocket handshake. The server checks the current session, policy and channel access before sending a change notice. Message text and alert contents arrive only through authenticated reads. A foreground visibility observer batches individual message IDs. Manual Mark all uses the last observed boundary. The [browser checks](../../backend/tests/connected.e2e.mjs) cover connected sessions separately from the reference preview.

Use one same-origin connection per top-level Portal tab when live surfaces are available. The parent multiplexes messages, alerts, control events, selected job status and authorized editor rooms. Keep the existing [editor handshake and frame rules](COLLABORATION-PROTOCOL.md). A direct standalone editor owns its own top-level connection. Require an authenticated session and [validated WebSocket Origin](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) before subscribing. Call `createLiveTicket` with CSRF protection and send the single-use proof in the first frame. Obtain a fresh proof after each disconnect. No session tokens in connection URLs.

| Stream | Events and behavior |
| --- | --- |
| Control | `session.closed`, `policy.changed`, `access.revoked` and `resync`. Immediately stop denied subscriptions and clear affected screens, files, citations and queued unauthorized work. Revalidate on reconnect before resuming. |
| Messages | `message.created`, `message.changed`, `message.retracted`, `conversation.read`. Fetch a missing permitted item or page, deduplicate by ID and update unread counts across open views. |
| Alerts | `notification.created`, `notification.changed`. Update the badge and list immediately. Receiving an alert about a task never rewrites an open task form. |
| Own operations | `job.progress`, `job.finished`, `job.failed`. Subscribe only while displaying the relevant transfer, preparation, generation or operation. Re-read job status after a gap. Progress can be coalesced. |
| Creative rooms | Join, resume, change, reserve, presence and acknowledgement frames use document generation and contiguous sequence. The ordinary event cursor cannot acknowledge an editor change. |
| Ordinary screens | No live subscriptions to whole projects, dashboards, tasks, calendars, staff or ledgers. Use page open, manual refresh and the current person's own mutation responses. |

**Reconnect.** Start a live subscription with the opaque cursor from bootstrap. The server orders a consistent catch-up and buffers concurrent events. Advance only through a completely applied authorized page. Replay is at least once. Deduplicate by stable event ID and aggregate revision. A filtered workspace sequence may skip hidden events and must remain opaque. The server can advance an empty page without revealing those events. With a temporary socket failure, retry with bounded backoff and use `getChanges` only for the live streams. An expired cursor resets affected lists, badge counts and permissions. Rejoin documents independently. If authorization cannot be established, conceal protected views until verified.

[Connected replay](../../portal/connected/replay.mjs) uses the socket for hints. Opening the socket or receiving a message or alert triggers an ordered `getChanges` read. During interruption only these streams use the fallback timer. [Open inbox views](../../portal/connected/messages.jsx) and the badge replace their snapshots before advancing. A scoped reset checks bootstrap identity and policy first. An unverifiable connection hides the workspace. See [client checks](../../backend/tests/replay.test.mjs) and [server checks](../../backend/tests/test_replay.py).

**Embedded editors.** Extend the [same-origin host bridge](../../portal/studio/host.js#L179) with a version, exact child window, bounded schema, document generation, channel and correlation ID. Check literal origin and window source in both directions. Validate each typed operation again in FastAPI. Do not relay arbitrary fetch requests, credentials or entire Portal projections. Unsubscribe and discard pending frame replies when changing tools.

**Connection lost during an ordinary edit.** Display “Saved on this device · not submitted”. Keep unsent task and message fields isolated to this account and device. After a successful reconnect restore only with the same user and current rights. Show changed context, recipient list and attachment status before asking the user to submit. Check `getReceipt` for uncertain previous submissions. A confirmed receipt clears that draft. An intentional saved draft uses the NAS draft API. Never persist passwords, private chat turns or raw tokens in the recovery store. Accepted media transfers and creative synchronization follow their own existing resume rules.

[Device drafts](../../portal/connected/device-drafts.jsx) call openDeviceJournal on opening a writable task or conversation. Only dirty title, brief and priority or a plain new message and its audience are eligible. The status distinguishes a completed local save from memory-only work. Review checks edit rights, getReceipt and task version or audience. Only a deliberate second click calls editTask or sendMessage with the recovered ID. If the current membership or policy no longer permits recovery, keep the entry sealed and offer explicit discard. Devices do not synchronize pending data. See [API07 browser scenario](../../backend/tests/drafts.e2e.mjs).

[Sheet recovery](../../portal/connected/sheets.jsx) calls openDeviceJournal with kind sheet, target_id, instance_id and generation. A returned envelope can be used only in that context. Queue at most 128 pending edits. Catch up before retrying on the authenticated WebSocket. Resend with the same changeId and baseSequence. A successful prior change returns its original sequence. [API09 Chrome test](../../backend/tests/sheet-recovery.e2e.mjs).

The same [transport](../../portal/connected/sheet-session.mjs) accepts story, cut and mood for their corresponding document kind. Pending operations are reconstructed from a fixed set of fields. Use a live connection for image, take and file bindings, generation, revision saves and gesture proofs. The [participants view](../../portal/connected/participants.jsx) shows names, selected targets and authorized move status. Dragging a Mood Board node, storyboard shot or panel, panel duration or clip start requests a short reservation after four pixels. Drag horizontally for order and timing. Existing buttons and numeric fields remain available. After a refused drop, review the proposed value and the current item before starting a fresh reservation. A stale order needs a new gesture. Closing or losing the room clears this local proposal. Playback volume, position and private review controls stay on this device.

## Old-to-new request map

Use this as a source migration checklist. The left column identifies existing call sites, never a second API to deploy. Replace the call in the browser. Reject unexpected old data routes, including on POST. Do not return the HTML shell for an API error.

| Existing HTTP path or mechanism | Target operations |
| --- | --- |
| `/account` status, login, password, logout, others | `getSession`, `signIn`, `replaceInitialPassword`, `changePassword`, `signOut`, `closeOtherSessions`. Use usernames. Remove the sample chooser and email login assumptions. |
| `/account` invite or activate, `/setup`, `/setup.js` | Private bootstrap, reviewed account creation and `issueTemporaryPassword`. Retire invitation and browser setup flows. |
| `GET /api?as=…&rev=…` and polling on editor close | `bootstrap` and the active page queries. Resolve identity via cookie. Use separate page, policy, event, document, file and task revisions. |
| `POST /api`, `X-Portal-Action`, request and global content revision | Replace [the action switch](../../portal/model.mjs#L376) with the typed commands below. Keep the logical request ID. Read the affected result or receipt. |
| `/media?as=…&id=…&v=…` and `/media/{uuid}` | Resolve the permitted immutable version in document or project context, then use `readFileContent` or `headFileContent`. No path from an editor can select arbitrary disk bytes. |
| `GET /canvas` | `getDocument`, `getCheckpoint` and `connectLive`. Obtain editor kind from the list result or checked link. |
| `/studio-api/module` and `/studio-api/state` reads and writes | `getGroup`, `getDocument`, `getCheckpoint`, typed page reads and authorized room changes. Store no opaque global Studio desk state. |
| `/studio-api/ensure` and `/studio-api/copy` | `createGroup`, `createDocument`, `copyDocument`. Never create on an ordinary read. |
| `/studio-api/message` and `/studio-api/media` | `sendMessage`, `publishComment`, `startUpload`, `appendUpload`, `completeUpload`, then `bindMedia` or `createTake`. |
| `/studio-api/ledger` read, receipt, submit, approve, decline, labor, remove and undo | `getProjectLedger`, `getClaim` and authorized receipt bytes, `submitClaim`, `decideClaim`, `postLabor`, `reverseLedgerEntry`. Reject unsupported destructive removal. |
| `POST /reader-review` | `searchReaderEvidence` on Admin's protected paged screen. Keep private `/jobs` and `/sync` on the collector listener only. |
| Proposed or demo `/ai/turns`, memory, proposal decisions, receipts and image-jobs | `askAssistant`, `getAiPreferences`, `previewAiAction`, `confirmAiAction`, `getReceipt`, `generateImage`, `getGeneration`. Discard unconfirmed previews. No production demo provider. |
| `/health`, preview data and demo accounts | Private service checks and redacted Admin health. No public setup or test-account API. |

### Portal command crosswalk

| Existing operation | New typed operations or behavior |
| --- | --- |
| `profile`, `prefs`, `layout` | `editProfile`, `savePreferences`, `recordRecent`, `saveLayout` |
| `organization`, `members`, browser-only `moduleSwitch` | `previewAccess` then `confirmAccess` with the matching account, access, team, role, routing, membership or tool variant. No local tool flag can override the server. |
| `project`, `recycle`, `phases` | Use [one project review](API-ACCESS.md#initial-project-access) for creation. `previewProject` and `confirmProject` also handle later tree changes. Use `saveWorkflow` separately. Separate folder items use `recycleItem` or `restoreItem`. |
| `space` settings, archive, group, removeGroup, order, chart | Reviewed space and position changes, reviewed project archive, `orderPeople` and `saveOrgChart`. A chart edge is never a reporting-line grant. |
| `space` entry, share, comment, remove, shift, staffNote | `createEntry`, `editEntry`, `moveEntries`, reviewed entry rights, `commentOnEntry`, `recycleItem`, `saveShiftPlan`, `addStaffNote` |
| `task`, `planWork`, `linkTask` | `createTask`, `editTask`, `setAssignment`, `setTaskLinks`, `setTaskReferences`, `publishPlan` and reviewed batches. Replace sequential [capture](../../portal/task-sheet.jsx#L204) with all-or-nothing confirmation. |
| `move`, `check` | `moveTask`, `completeTask`, `reopenTask`, `addChecklistItem` or `editChecklistItem`. Resolve checklist index to immutable item ID. |
| `extension`, `review` | `requestExtension`, `withdrawExtension`, `decideExtension`, `rescheduleTask`, `submitDelivery`, `decideDelivery`. Review tickets are separate. |
| `post`, `read` | `sendMessage`, `readMessages` or `markNotifications`. Use `startDiscussion` and `addComment` for item-local comments. Only explicit `publishComment` creates a linked message. |
| `ref`, `useAsset`, `upload`, `pin` | `linkResource`, checked version reuse, resumable upload and `bindMedia`. A reuse that creates a file must authorize file creation. |
| `connectWork`, `disconnectWork`, `captionPanel`, `movePanel` | `createConnection`, `removeConnection`, `editConnection` for cross-record edges. An actual panel edit goes over the document stream. |
| `board`, `creative`, `picture`, `scriptScene` | `createGroup` or `createDocument`, then typed live actions, pinned media and `saveRevision`. Never replace a whole open document from stale state. |
| `report`, `decision` | `previewCase`, `submitCase`, `replyToCase`, `transitionCase` |
| `journal` | `getCashbook`, `postCashEntry`, `voidCashEntry`, `exportCashbook` for the verified owner only. |
| `reader`, `wfh` | `queueReaderSync`, `previewAttendanceChange`, `confirmAttendanceChange`, `recordWfh` |
| `delay`, `device` | Demo simulation removed. No client may invent a physical event or reader outage. |

**Browser-only records.** Replace local plan patches, drafts, review tickets, delegation, rates, prices, budget limits, manual credit rows, ratings, saved filters, personal boards, markers, alert rules, reactions, votes and watches with the owning catalog calls. Do not upload an entire existing IndexedDB database on first sign-in. Launch uses the agreed empty project and creative workspace. Keep device settings local. Existing local sample data has no authority on the NAS.

## Acceptance checks

These are planned checks for the implementation, separate from Markdown validation. Use synthetic data for fixtures. Compare the public OpenAPI method, path, operation ID and returned types against the catalog. Test the protected frontend without a reachable legacy service.

| ID | Scenario | Pass condition |
| --- | --- | --- |
| API01 | Open a protected saved link, log in with a temporary password, use a second tab and rotate | Only replacement and logout before rotation. One consumption. Correct destination afterwards. No user selector. |
| API02 | Exercise every retained navigation family and inspect production network calls | No old HTTP data endpoint, demonstration fallback, entire workspace fetch or writable browser shadow database. Check paginated empty, loading, denied and error states. |
| API03 | Two people edit different fields and then the same field. Lose one response and retry. | Either order preserves disjoint fields. Latest committed title wins once with history. A stale retry cannot overwrite a later edit. |
| API04 | Change an owner, role, permission or submitted version between preview and confirmation | No unauthorized decision or second effect. Require renewed review. Discard revoked data and stop stale downloads and live subscriptions. |
| API05 | Import a mix of valid and invalid tasks, fix rows, change a dependency and retry | No live task before complete validation. One successful atomic result and stable mapping after fresh confirmation. |
| API06 | Receive messages in a background tab, scroll across gaps, mark all while another reply arrives | Only visible foreground messages auto-read. Later messages stay unread. Alerts do not decide work. |
| API07 | Disconnect mid-edit, mid-message and after the server committed. Reconnect to a different account. | No automatic submit or cross-account draft leak. Resolve ambiguous receipts. Restore permitted drafts only to the original user. |
| API08 | Change a colleague's task during an open dashboard. Drop a socket, replay duplicate events and expire a cursor. | Ordinary screen stays until open or Refresh. Own saves appear immediately. Live streams catch up without duplicates or global polling. |
| API09 | Open two same-named boards, send a stale frame message and exercise all creative tools | Correct parent and document, ignored stale frame, continuous editing, independent playback and successful [live checks](COLLABORATION-PROTOCOL.md#release-checks). |
| API10 | Interrupt a 2 GB upload and play stacked transparent clips over a slow path | [Media checks](MEDIA.md) pass with authorized range handling, retries and honest progress. |
| API11 | Probe office boundaries with a contributor, reviewer, Admin, owner and suspended account | No unauthorized evidence, cost, PIN, case, cashbook or Admin access. Collector unreachable from the public origin. |
| API12 | Close all tabs during a scheduled correction, an AI render and an ordinary chatbot answer | Accepted durable work reconciles once. Ephemeral chat disappears. Run [AI acceptance checks](AI.md#release-checks). |
| API13 | [Create a root and a child with initial grants](../qa/frontend-readiness.md#space-01-project-creation) | One reviewed node, scoped grants and default workflow. No partial creation on conflict, denied grant, stale review or retry. |
| API14 | [Account setup, recovery and security](../qa/frontend-readiness.md#acc-01-session-and-recovery) | Generic login failure, one-use display, safe lost acknowledgements, device isolation, protected recovery denial and immediate invalidation. |
