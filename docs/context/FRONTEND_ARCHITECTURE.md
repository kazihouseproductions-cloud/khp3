# Frontend architecture

## Current integration decision · FE-003

The owner selected [portal/main.jsx](../../portal/main.jsx) and the Windows preview as the visual and interaction reference. Preserve their layout, navigation, components, shortcuts and original creative tools. [The authenticated entry](../../portal/connected/entry.jsx) mounts that App with the real session gate and a route-specific adapter. Preview and authenticated assets use separate builds, with compile-time exclusion of legacy transports and sample identities. The other workspace in connected/main.jsx is a source of previously implemented capabilities only. The [screen tracker](../ORIGINAL-PORTAL-TRACKER.md) records evidence and remaining differences. No NAS release has been authorized.


## KHP3 entry and access forms

[PortalEntry in khp3.jsx](../../portal/khp3.jsx) mounts the connected workspace only after [the session gate](../../portal/session-ui.jsx) and a matching bootstrap. The backend chat supplies the client through the [screen integration contract](../backend/API-FRONTEND.md#khp3-screen-integration). The existing `main.jsx` mount and `account.jsx` keep their reference data behavior. No production adapter is selected from a query parameter.

* Profile → Security uses `AccountSecurity`. [Admin forms](../../portal/access-review.jsx) handle creation, one-use display, verified recovery and password-bound confirmation. Sensitive values stay inside the active form. A lost session exchange checks session state. A lost review confirmation checks its receipt.
* Both builds use [the same project form](../../portal/project-create-form.jsx), [field controls](../../portal/form-controls.jsx) and [searchable picker](../../portal/choice-picker.jsx). `TaskPicker` supplies avatars for task fields. The KHP3 `CreateProject` uses scoped options and one reviewed write. `GenerateSeries` is a separate control for an existing Series. [Readiness and verification](../qa/frontend-readiness.md).

> **30 December 2026** · See [QBoard frontend changes](QBOARD-PRD-PARITY.md) for the browser demo, the standard browser’s storage boundary and how the two editor views exchange tasks and messages.

> **31 December 2026** · [KHP Chatbot and Mood board image cards](#ai-frontend) are available in the standard local application. [Tools](#module-navigation-and-editors) groups Cutroom, SceneFlow and Canvas.

## Runtime and source comparison

QBoard NAS uses an HTML shell, page variables, DOM event delegation, a shared workspace snapshot and revision, and separately compiled React editors. Its workspace client polls state and submits conditional whole-document saves. Source preferences use browser storage. Portal uses React 19, JSX, ESM, lucide-react and esbuild. It already contains a newer Studio Desk client under portal/studio/source. The React shell remains the navigation and access boundary. No second workspace shell or QBoard session was added.

## Component tree

```text
portal/index.html
  main.jsx → PortalEntry (account.jsx)
    ServiceSignIn or SignIn
    App → shared.jsx context
      aside → text-only home link, Workspace, Tools (StudioNav), Studio, account links
      header, search, KHP Chatbot, notifications and mobile navigation
      Assistant → Conversation → SourceLink, TaskReview and memory controls
      main → selected screen
        Directory / Project → ProjectPanels, SpacePage, ProjectPages
        Personal → MoreTaskActions, TaskList / TaskSheet, personal summary → MyPerformance / MyWeek
        Admin → Supervisor → Queues / Agenda / Delivery, or authorized organization pages
        ProjectLocation and OpenBoard → project overview and focused taskboard
        Boards / TaskPage → ProductionSummary, Delivery, Metadata, Activity, Comments
        Messages → Thread → MessageBody, MessageTools, Composer, CaptureMedia
        Calendar → useCalendarTools, schedule
        Canvas → CanvasList, NewCanvas, CanvasFrame → original BoardWorkspace
        Cutroom, SceneFlow → StudioCollection → LocationRail, named groups, tools, individual files
        Cutroom, SceneFlow, Canvas → SharedWithMe → permitted projects and shared files
        Resources → resourceRows, LibraryView, tool shortcuts, PersonalBoards, CompareImages
        DivisionsPage, project and department directories
        Members → Directory or Profile → MemberContext, StaffMetrics, ProjectLocation
        Attendance, SyncPanel, Reports, Profile, Settings, Accounts
      Dialog → ProjectOptions → ProjectAccess → ConfirmAdmin for administrator rule changes
      Dialog → TaskForm → TaskPicker for project, assignee and supervisor
      Dialog → EditorMessages, NewModule, ModuleDetails, StandaloneActions, PlanTask, StageDecision, ReviewRequest and WorkspaceData
      ModuleStudio → same-origin Studio host → Writer or Flow editor
      PictureEditor or LinkedEditor → StudioFrame → Writer or Flow editor
```

## Route inventory

Hashes have a page, optional ID and tab, then optional subitem and anchor. Spaces are URL encoded. Navigation uses go, taskRoute, boardRoute, sourceRoute or storyPage. An empty path opens My tasks. A malformed path falls back to Projects. A restricted project or record returns an unavailable state. The service always checks the underlying request.

| Route | Owner and behavior |
| --- | --- |
| #/Projects and #/Projects/{id} | main.jsx directory, favorites, recent items, project options, [NewProject](../../portal/project-create.jsx), subprojects, linked panels and overview |
| #/Projects/{id}/{tab} | Files, Tasks, Thread, Cutroom, SceneFlow, Directory, People and Production. Cutroom and SceneFlow open the selected project in their own list. Production includes Progress, Breakdown, Shot list, Episodes, Org chart, Gallery, Player and Calendar |
| #/Projects/{id}/Task/{task}/{anchor} | tasks.jsx detail with optional comment, delivery or deadline focus |
| #/Projects/{id}/File/{file}/{version} and Discussion/{post} | RecordPage and version preview. Picture links can include a marked area |
| #/My%20tasks, /Review, /Complete and /Sheet | Active, Review, Complete and Sheet. Completed remains an alias. The configured finish phase wins. The personal Review tab shows submitted or approved work and review phases. Changes requested returns to Active. Only Active and Sheet display drafts |
| #/My%20tasks/Week and #/My%20tasks/Performance | My week and My performance share a lower panel scoped to the signed-in ID. Performance is the default. Non-Active views store the lower selection after the optional person segment, using Overview when no person is selected. The panel can switch without remounting the sheet. The weekly schedule includes handoffs, alerts, shifts and monthly output. The performance view includes personal delivery history, summary, date chart and workbook export |
| #/My%20tasks/Sheet/{person} | Task sheet with optional initial member filter. Capture, PlanTask, ChangeRequest and TaskImport open in dialogs |
| #/Admin/Supervisor and #/Admin/Supervisor/{view}/{person} | Admin → Supervision contains Review, Handoffs, Plan, Workload, Week and Performance. Team week and Performance require another visible summary. Supervisors without the admin projection see only Supervision. Other Admin routes still require the admin projection |
| #/Dashboard/{view}/{person} and #/Supervisor/{view}/{person} | deskRedirect replaces old hashes without adding a history entry. Personal Week and Delivery map to My week and My performance. Other people’s schedules and supervision queues map to Admin → Supervision. My tasks → Review stays personal |
| #/Taskboard/{project} | Board lanes, search, mine and phase actions |
| #/Messages/{channel}, #/Notifications | Project, team or direct conversation and inbox. conversation-list.mjs orders visible channels newest first unless the account chose Group by type. OpenBoard uses its icon-only form here. The same React Messages and Thread components render inside the editor inbox dialog. Team IDs use team:ID. A direct message uses dm:ID:ID in sorted order |
| #/Calendar/{YYYY-MM-DD} | Optional selected date. Day, Week, Month and Year views, project and team filters, shoots and local markers |
| #/Canvas, #/Canvas/General, #/Canvas/Shared, #/Canvas/p:{project}, #/Canvas/{project}/{board}/{card?} | General lists accessible canvases. Shared with me lists projects. A project filters the list and sets the creation destination. A board link can select a card. Old Moodboard routes resolve the saved document before choosing an editor. |
| #/Cutroom and #/SceneFlow | `StudioNav` groups Cutroom, SceneFlow and Canvas under Tools. `StudioCollection` in modules.jsx selects General, Shared, p:{project} or d:{team}. The location rail becomes a selector on mobile. Canvas falls back to General for departments. |
| #/Cutroom/{location}/Files and #/SceneFlow/{location}/Files | Individual files appear in a separate view. A file type can replace Files to filter the list. Standalone Storyboard and Edit belong to SceneFlow. A storyboard inside Cutroom belongs to that Cutroom. |
| #/Module/{id}/{optional view} | module-store.jsx. Each inner view uses the same parent ID. Recheck the local file and account before mounting Studio. Closing returns to its location. A pasted URL does not grant access |
| #/Resources/{view} | resource-desk.jsx. All resources, Library, Creative files, Personal boards and Compare. resource-rows.mjs merges projected files, links, notes and assets. LibraryView retains folder, type and destination filters. The project picker still supports inline linking |
| #/Library and #/Asset%20Browser | deskRedirect replaces legacy bookmarks with #/Resources/Library without creating another history entry |
| #/Modules, #/Projects/{id}/Creative and old tool indexes | `deskRedirect` replaces legacy list URLs. A known type selects its own page. An untyped mixed list defaults to Cutroom. Resources/Modules becomes Resources/Creative files. A saved editor link with project and board IDs keeps its original document, card or timestamp. |
| #/Divisions/{id}/{tab} | spaces.jsx plus space-directory, space-people, space-production, space-office and space-shared. Includes Work calendar and Projects. Teams is a legacy alias |
| #/Members | members.jsx directory with per-history-entry department and search filters |
| #/Members/{userId} | Full profile, ongoing work, direct message and project navigation. Optional final segment p:{projectId} or d:{divisionId} restores authorized context |
| #/Reports/{id}, #/Attendance, #/Profile, #/Settings | Request detail, punch review, self-service profile, security and preferences |
| #/Admin, #/Accounts, #/Preview | Admin shows Users for administrators and Supervision for other eligible supervisors. Accounts requires finance. Preview is local only |

The shared project-navigation.jsx controls separate destinations. Selecting a task title opens its record. Selecting a project path segment opens that project’s Overview. Open board is the filled primary action on the project header and board list. The projectTrail helper follows accessible parent IDs and stops at a missing or repeated ID. Location links are siblings of record buttons and support keyboard activation and opening a new tab.

## Members and navigation

- `shared.jsx` supplies MemberLink, MemberNames, linked Avatar and Faces variants. Use plain avatars inside an existing profile button or selection control. A conversation row has a separate message button beside the profile links. Inline links support keyboard navigation and modified clicks. The standard route handler closes a dialog before showing the new page.
- `member-directory.mjs` intersects the contact list and active person records. Global search uses the same IDs. Directory groups use position, then access role as a fallback. The profile reads the current projection on each render. It never caches a second member’s task list. Missing totals are labelled visible for other members on restricted views.
- `members.jsx` renders the full page. TaskSymbol uses the project finish phase. ProjectLocation supplies accessible breadcrumbs. MemberContext verifies project or division membership before showing team roles. Division management checks protect notes, changes and delivery history. StaffMetrics renders only an existing summary. The private account screen remains at #/Profile.
- `demo-members.mjs` computes direct reporting access from original grants before projecting workspace and Studio records. It removes the temporary rules before saving the synthetic state. The access editor previews the same grants. `project-access.mjs` can include an ordinary supervisor grant in an existing service administrator’s reviewed project action. The service remains authoritative.

## Project options and access

The project list and overview use ProjectOptions in project-access.jsx. Its action list has a divider above and below. The primary access button opens a second native dialog. Existing Members shortcuts resolve to the same Edit access or View access dialog. The search field receives focus. The initial list separates effective grants, exceptions and pending removals. Typing or browsing opens the directory. All, Users and Teams retain staged changes. Enter adds a unique eligible match. Escape closes the directory before the dialog. A scrollable list leaves search and review actions visible.

project-access.mjs computes the same draft rules for this dialog and the full Admin editor. Administrators use useChanges and ConfirmAdmin. Back to editing restores the original query, type filter and draft. Other roles see only the projected directory. Subproject sharing uses the existing membership action.

`ProjectCreateForm` separates Name, Inside, Description and authorized assignment choices from `ProjectSetup` in `space-shared.jsx`, which edits settings. The creation picker shares `ChoicePicker` with `TaskPicker` and keeps distinct person and department IDs. Recompute child defaults from the selected parent. The reference wrapper hands the saved revision to access review. [KHP3 creates both in one transaction](../backend/API-ACCESS.md#initial-project-access).

## Canvas

`canvas-pages.jsx` shares LocationRail with the two studio lists. `useCanvasCatalog` resolves the existing storage format of saved project boards. It keeps only the editor choice in React state and limits concurrent reads to three. A failed lookup offers Retry. `CanvasFrame` opens the original editor in a same-origin iframe. `creative/mood.jsx` mounts BoardWorkspace and batches local edits before saving a revision. Project navigation and sharing flush outstanding edits. `studio/mood-file.mjs` continues to handle Writer project files independently.

Only messages from the expected window and origin are accepted. Canvas receives current task pins, counts, rights and authorized card replies. The parent rechecks board and project before showing task details. Linked project posts stay outside undo and document history. Existing Portal project links, editor inbox, task forms and message delivery handle the shared work.

## Module navigation and editors

The **Tools** sidebar group, project tabs and project menus open the same collections. `LocationRail` puts **General** and **Shared with me** before projects and departments on desktop and mobile. The `Shared` route is a view. Opening a listed project switches to its normal `p:` location. Editor links keep the project ID and board ID.

`sharedProjects` in `module-groups.mjs` checks active spaces, participation and tool access. Portal exposes membership but has no project owner field. Members with workspace-wide access see direct memberships and projects with visible work owned by others in that tool. Other users see the projects they participate in. Cutroom and SceneFlow also list accessible local files shared by another owner. The view grants no additional access.

An empty, editable, unfiltered collection shows a single keyboard-accessible **Start a new Cutroom** or **Start a new SceneFlow** button. Muted module previews behind the centered label are decorative. The entire button opens the same creation dialog as **Add new**. Saved groups keep separate links for each permitted tool. Individual files have their own list and file picker.

`module-groups.mjs` maps tools by parent type and tab rights. Cutroom’s Storyboard and Mood board open separate canvases inside one Writer document. Word, Sheets and Slides have separate starting references in that same document. Script, Studio inventory, Picture breakdown and Organizer use its shared production data. SceneFlow’s Storyboard opens the shot editor. Edit, Feedback and View select modes on one timeline. The Studio switcher flushes outstanding edits before selecting another tool in the same group. A group’s identity comes from its file or board ID, even when names match.

Local links use `#/Module/{fileId}/{view}`. A project link uses the existing Studio route and the exact board ID. `studio/pages.jsx` and `module-store.jsx` pass the group type to the host. The host skips implicit partner lookups for new project groups. The project API has a single storyboard slot, so `studio/group-story.mjs` keeps additional panels in IndexedDB. See [storage limits](BACKEND_ARCHITECTURE.md#module-storage-boundary). Legacy linked boards retain their original project binding. A Cutroom Mood board is part of its Writer document.

module-model.mjs resolves scope, folder and project choices, maps names to editor modes and filters records. For Create & open, NewModule opens a tab during the click, closes it on failure and offers a direct link if creation succeeds with pop-ups blocked. Project files use boardRoute and the current Portal editors. Both types of Mood board open the Writer Freeform view. studio/mood-file.mjs maps existing project image versions, annotations and pins into the document in memory. The first real edit saves the writer data on the same board. General uses the local file store. A department uses an eligible project when available. Its local fallback is identified before creation.

useModuleCatalog opens IndexedDB through qboard-store.mjs. The catalog stores permissions and links separately from document revisions. A local editor loads a same-origin frame with localModule and communicates with ModuleStudio using MessageChannel. The parent checks the sending frame, origin and current file grant. A permission change remounts the editor or hides it. Regular project traffic keeps its existing fetch path. The preview simulates collaboration within one trusted browser profile.

### Project conversations in editors

The [v72 review](MODULE-CONNECTIONS.md) covers cross-editor behavior. StudioFrame verifies the sending frame and origin. Its project message includes visible project rows, a separate read-only list of available team posts and visible task summaries for live lists. Private conversation data stays in the Portal parent. The host verifies the sender and project. EditorMessages reuses the existing Messages component, with its own selection and list position. A missing or ambiguous private recipient fails before a composer opens.

`module-threads.mjs` matches Portal and Studio posts by ID, aligned history or a unique author, timestamp and text combination. It leaves ambiguous matches ungrouped. A selected thread label filters a project post. Team delivery is a separate explicit action for the author. Receiving team messages is a personal browser preference. Direct replies, read actions, attachments and reactions use the same controls in the editor inbox as in Messages.

The host queues explicit shares after the document flushes. `studio/delivery.mjs` supplies stable IDs. `studio/browser-retry.mjs` remembers the earliest reply baseline, pinned recipients and outstanding shares for a profile and document. On reopen, the editor reads the saved source again. It can retry task or calendar updates without resaving the document. Explicit failed shares require Retry sharing. Project Mood board discussions default to Board only on open. Project Messages adds a board reference and a validated relative card link. `message-preview.mjs` hides that suffix. Project replies stay outside the saved document. The editor refreshes their display without adding them to undo history.

## State, clients and validation

- PortalEntry checks the session. shared.jsx exports the active user ID and live directory bindings. App installs each accepted projection and provides the snapshot, busy state, selected route, dialog, feedback and actions through context. The feed comes from updates.mjs and searchPortal indexes the current view.
- App polls every four seconds. Older revisions cannot replace a newer snapshot. send serializes foreground operations, carries a request key and uses the dialog revision for edits. Multi-write flows pass the returned content revision forward. Successful actions use the returned projection. Recovery applies to saved editor handoffs. Other operations still need connectivity. `feedback-release.mjs` rechecks the current author, board, source and grouping before a one-hour delivery. `demo-client.mjs` commits a revision change even when a workspace read triggered it. `frontend-projection.mjs` supplements the standard editor’s single-owner response and keeps channel-free item records local. `frontend-rules.mjs` handles review guards, access, leaf percentages and delivered footage.
- useViewSetting stores filters, tab selection and other navigation state on a history entry. Task and editor navigation preserves the return path and scroll position. Chat list position and search are independent of the open thread. Existing text drafts use local storage. Unsent media stays in memory.
- desk-local.jsx connects to qboard-store.mjs. IndexedDB keeps a production workspace for this origin. The preview shares project records between sample accounts. Protected accounts have separate local namespaces. qboard-model.mjs selects visible records from the active Portal projection. Browser storage is suitable for trusted previews only. Use sample personnel and pay data.
- desk-data.mjs contains pure timing, tree, filtering, score, spreadsheet and payload helpers. cutroom-file.mjs uses the existing Yjs dependency to edit a user-selected copy. desk-types.d.ts documents those projections. No schema package is required.
- Creative links and production selectors are in creative-links.mjs and production.mjs. StudioFrame and studio/host.js validate message origin and window identity. studio/routes.mjs translates shared selections. The host flushes editor writes before navigation. Cutroom, Mood board, Storyboard and SceneFlow all use Studio.

## QBoard state and interaction

- `useDesk` waits for the initial read, computes a scoped view, and serializes optimistic changes. A write compares each affected row with its expected version inside one IndexedDB transaction. Different records merge. A conflict triggers a reread and a warning. A write in progress sets a busy state and warns on navigation away from the page. If storage cannot open, the app warns that changes last only until reload.
- `qboard-store.mjs` signals other tabs through BroadcastChannel after commit. It sends a refresh hint. Each reader fetches the committed document and reapplies the active projection. Window focus also refreshes the data. Portal polling supplies the clock tick for in-app alerts.
- `qboard-model.mjs` filters projects, personal content and restricted totals, aggregates member responses and checks updates. `qboard-flow.jsx` renders handoffs, requests, stage credit, task relationships and alerts. `project-pages.jsx` lists local alerts separately from Portal notifications. Dismiss is local. Mark read uses the existing Portal IDs. The bell combines unread Portal updates and pending local alerts. The Messages count follows unread posts addressed to this account across the visible conversations. Opening a list does not mark it read.
- `qboard-workspace.jsx` and `qboard-exchange.mjs` handle user-selected JSON. The dialog shows additions and skipped rows and checks the current view again on confirmation. The earlier tab store can supply a personal or project export for explicit review while that session still exists. Import never posts a task. Assigning a draft is a separate action.
- `calendar-tools.jsx` and `tasks.jsx` coordinate extension and follow-up scheduling. `dashboard.jsx` reads dated stage credits and adjustment history. `space-office.jsx` combines the existing ledger with local rates and computes summary-only budget views.
- The production plan, My week, Admin → Supervision and notification list share the same review records. Display edits, watches, summary grants and QBoard approvals do not confer Portal capabilities. A local decision never submits a Portal delivery.

## Interaction and visual conventions

The UI review used [Unslop by Damir Sokolovsky](https://github.com/heydamir/unslop) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The audit found competing project indicators, repeated task panels, an alpha tag in the navigation, uppercase tracked group labels, hover lift and inconsistent spacing. The direction was a calm, precise studio production desk with readable task rows, a weekly strip and actual artwork or timed output as the focal point.

- theme.css defines shared type and color tokens. style.css and workspace.css provide the layout. appearance.css adjusts the shell, tables, tabs, controls, lists, boards and dialogs. modules.css owns the responsive location rail, tool picker and file layouts. Use a cool neutral canvas, white navigation and work surfaces, indigo for primary actions and selection, fine borders and the existing task symbols. Page titles scale from 24 to 32 px with smaller section headings and tabular figures.
- Body copy and controls use [DM Sans](https://fontsource.org/fonts/dm-sans). Page and section titles use [Plus Jakarta Sans](https://fontsource.org/fonts/plus-jakarta-sans). portal/type contains the Latin variable weights and SIL Open Font Licenses from Fontsource 6.0.1. faces.js bundles the bytes, and install.js registers the fonts in the shell and same-origin editor frames. Inter is the local fallback. No external font request is required. studio/host.css and studio/theme.css style editor controls without rewriting document type or canvas content.
- Use native buttons, labels, inputs, tables and dialogs. Selected buttons expose pressed state. Active navigation exposes the current page. The mobile menu wraps Tab, dialogs restore focus and a route change focuses the main region as the view mounts. Preserve focus already inside the new view. Keep focus visible and respect reduced motion.
- In the sheet, column headers sort, Columns toggles or moves fields and can save an explicit default filter and sort. Reset clears the current filters. Drag a scheduled task to a date or focus it and press R. Use arrow keys on a personal card grip. Control or Command plus Z invokes one available workspace undo outside text fields, dialogs and editors.
- An undo is deliberately bounded. Workspace data lists the current actor’s reversible changes within the last 80 retained edits. Undo checks the affected rows again. Shift plus Control or Command plus Z redoes a local edit. Confirmed decisions, consumed drafts and posted tasks stay outside this history. Supported phase or date reversals send a revision-checked action. Completing a task or reversing a deadline reduction can require another workflow. The ledger uses a separate token and revision.
- **Send feedback** opens `Feedback` in `main.jsx`. Choose a project, team or person to load the existing `Composer` in `conversation.jsx`. Sending opens that conversation in Messages. Opening the dialog alone captures and submits nothing. This is an internal message shortcut with no automatic support recipient.
- Browser capture needs user permission. Crop controls require whole pixel bounds. Undo restores the previous image after a stroke, crop or clear. Drafts can be closed before upload. A direct or team thread must choose a project shared by all participants for media. The project membership determines who can access stored bytes.

- My tasks keeps New task beside the three-dot menu. MoreTaskActions restores focus after Escape or dialog closure. The mobile bar starts with My tasks, Projects, Taskboard and Messages. More exposes Calendar and the remaining destinations.
- TaskPicker uses a labeled combobox and listbox. Filter visible choices by words in the label or role. Use arrow keys and Enter to select. Escape restores the previous value. Project changes reset linked files, references, group, phase, assignee and supervisor. Task-bound references keep their fixed project.
- Red counts identify unread messages and notifications. The bell exposes the pending total to assistive technology. The task list and personal summary use separate tab groups. Task actions and role filters stay available at narrow widths.

## Task status and workspace sections

`task-status.mjs` computes a display state from the current task, project finish phase and Dhaka date. `task-symbol.jsx` draws the SVG in large or compact form. This follows QBoard 70.1’s `src/supervision.js` and `src/app.js` and uses the source paths and the palette from `src/task35.css`. The Portal phase and review fields remain unchanged. The designated finish phase wins. Explicit In progress and planning phases take precedence over retained dates and review metadata. Other production phases use the review decision, phase name and schedule in that order. A move can keep the previous start date. The symbol reflects the lifecycle, so different production phases can share the active-work circle.

| State | Display |
| --- | --- |
| To plan | Gray outline diamond for work missing an owner or deadline |
| Assigned | Gold diamond with a center dot for a scheduled assignment in To do, Backlog or Assigned, or a custom phase with a future start |
| In progress | Orange circle for In progress, even with a future start, and other active work |
| Needs revision | Red return arrow for returned work or requested changes |
| In review | Blue check for review or submission |
| Approved | Green thumbs-up for approved work awaiting completion |
| Complete | Dark green star for the project’s configured finish phase |

QBoard uses the same diamond shape for planning and assignment, and a circle for both active and returned work. Portal adds a center dot and uses QBoard’s return arrow so those states also differ by shape. The existing completion and reopen button keeps its original permission rules. Its accessible description gives the current status. Calendar shoots retain their clapperboard.

The My week, My performance and Admin → Supervision views use one-pixel section borders, white backgrounds and dividers for related groups. On narrow screens the task row puts phase and date in one right-aligned column to preserve space for the title and project.

## AI frontend

For the connected build, [assistant.jsx](../../portal/connected/assistant.jsx) uses the [generated API client](../backend/API-FRONTEND.md). Keep the model form separate from project facts. Model changes clear the prompt and reply. The browser sends no provider credentials. The following legacy frontend inventory describes the other implementation.

The [AI plan](QBOARD-AI-PLAN.md#what-you-can-try-today) tracks the standard app and remaining service work. When `deployed === false`, `browserDemo` is off and `d.ai` is absent, `capabilities(d).local` enables workspace lookup, reviewed task changes, temporary memory and image prompt preparation. This path uses the signed-in Portal view and makes no AI requests. An explicit capability envelope or protected deployment requires service grants. The separate static test adapter uses synthetic data and bundled images.

The assistant is a modal side panel on desktop and a full-screen dialog on mobile. Changing accounts or permissions resets its state. Changing project starts a new conversation and isolates outstanding requests. Citations use existing navigation helpers or the file dialog. Returning to the same scope restores the in-memory conversation, draft and scroll position. Chat and memory add no hash routes.

`ai-client.mjs` sends same-origin requests and keeps its progress independent of workspace writes. Only the static build injects the synthetic adapter through `demo-client.mjs`. The adapter reads a fresh authorized projection, allows specific actions and passes confirmed work through the existing task or file operations. The project and its source must still be visible at confirmation. The browser cannot authorize a protected write. See [service requirements](BACKEND_ARCHITECTURE.md#assistant-service-proposals) and [browser data](SCHEMA.md#assistant-and-image-data).

### What users see

| Location | Standard local app | Existing behavior to preserve |
| --- | --- | --- |
| Workspace header | The robot icon and **KHP Chatbot** beside search open a private panel. On phones use **More**. | Typing in search still returns ordinary results. Keep the five mobile navigation entries, notifications and unread counts unchanged. |
| Project, Taskboard and task detail | Show the project path and selected task above the chat. Offer **Ask about this task** on task detail. | Keep the current board filters, scroll position and unsaved form data when the panel closes. |
| Linked creative editors | **KHP Chatbot** opens from the Studio toolbar with the selected board, shot or card when supported. | Keep the editor mounted. Private chat stays separate from the editor inbox, card discussions and project Messages. |
| Settings → Preferences | **AI memory** opens personal preferences. Project memory is under the chatbot options for a specific project. | Local entries are private to this page. Existing profile, supervision and project access settings retain their meaning. |
| Cutroom → project → Mood board → Freeform | Use **Generate image** beside **Image** in a Cutroom or individual project Mood board. Connect notes and prepare the prompt. **Generate** stays disabled until processing is available. | Keep manual uploads, board sharing and the separate Canvas editor. Each Writer document owns its notes and result links. |

### KHP Chatbot

- **Resolve context from the question.** Start with the open project or search the accessible workspace immediately. `promptProjects` matches whole project names and full paths within the permitted set. A unique match overrides the open project. When several match, ask which one the user meant. The project and selection can be cleared. Changing project discards late replies. A task change needs one identified project before review.
- **Explain coverage.** The standard build searches tasks and project briefs locally and labels the limits of this search. The service path discloses external processing. Exclude local drafts, direct messages, personnel and finance records. A missing local assignment must never appear as a verified vacancy.
- **Answer with sources.** Show progress, the answer, a **Checked at** time for live facts and a **Sources** list. Each source shows its type, project and title, plus file version or shot time when relevant. Use Portal's verified destinations to open the exact record. Preview a message citation without sending a read receipt. Keep **Open conversation** separate. Returning from a citation restores the question and position if access still permits it.
- **Handle uncertainty.** Show a choice of matching tasks or people when a name is ambiguous. Distinguish **No supporting source found**, **Search is catching up** and **Assistant unavailable**. Offer ordinary search or the task form when applicable. Show partial coverage on restricted totals. Remove affected answers, sources, proposals and memory when the account changes or access is withdrawn.

### Task creation and assignment

In standard Portal, `ai-workspace.mjs` validates the proposed change against the current projection. Confirmation uses the existing Portal task operation with a revision and request key. Only an accepted write displays success. Cancel leaves the task unchanged. The service proposal and receipt flow below applies to the synthetic adapter and future backend.

Show one editable review card before any change. For creation, show the project, title, owner, phase, priority, dates and any linked source. For reassignment, show the exact task and only the changes and their consequences. Use the eligible assignee picker, show full project paths and display dates in the Portal calendar convention.

```text
Review assignment
Project     Brass lamp / Shot 020
Task        Remove the reflection
Owner       Lee → Mina
Deadline    Unchanged
Effect      The pending deadline extension will close.

[Edit]    [Cancel]    [Confirm assignment]
```

**Edit** requests a new preview. **Cancel** dismisses it without saving. **Confirm assignment** or **Create task** submits the reviewed proposal once. Disable repeat submission while pending. If the task changed, show the latest values and require a fresh review. After a lost response, show **Checking result** and resolve the original request before allowing another submission.

Only a Portal receipt can produce **Task created** or **Assignment updated** with an **Open task** link. Refresh My tasks, the project board and task detail from the accepted Portal view. Preserve existing checklists, references and pinned file versions. Keep deadline extensions, approvals and finalization in their existing workflows.

### Memory controls

Standard Portal holds personal preferences and project-specific notes in memory for the current user until reload or an access change. Even project notes stay private. Sharing decisions with a project requires a service that enforces audience and access.

Offer **Save** and **Dismiss** when the user asks the assistant to remember something. Show the wording and audience before saving. Default to **Only me**. For a project decision, require an authorized lead, name the project and show its source. A correction shows the old and proposed values side by side, stacked on narrow screens.

List accessible entries with their scope, source, last change and expiry when present. Provide **Edit**, **Forget** and a personal memory switch. Explain that **Delete chat** removes conversation history and **Forget** removes a saved preference. A normal conversation does not automatically create shared memory. Current Portal task details take precedence over saved text.

### Generate an image on a Moodboard

The standard local app uses `imagePolicy(...).draftOnly` for an editable project Cutroom or individual Mood board with Writer Mood board access. The editor allows notes, ordering and prompt settings. The button and Studio bridge block job submission. General, Canvas and read-only boards cannot create these cards.

With generation enabled, the Studio host matches the grant to the project and board ID. A project Cutroom stores Freeform cards in its selected script. An individual Mood board uses its own board document. The browser demo reads the saved revision. Both paths flush pending edits and validate the saved inputs again before generation. The host never falls back to a different script. The following workflow describes the enabled adapter.

1. **Connect notes.** On a saved project board, add a **Generate image** card. Drag from one or more notes using **Connection nodes**, or use **Choose notes** for keyboard and touch access. Accept only incoming note links on that board. Let users reorder or remove inputs without moving the source cards.
2. **Review the prompt.** Display the combined text in order, optional style instructions, aspect ratio, quality, estimated cost and who can open the resulting file. Exclude nearby cards, discussions and assistant memory. Require an explicit text selection for imported notes that contain merged comments. Disable Generate for missing or invalid inputs and explain how to fix them.
3. **Generate on click.** Save outstanding board edits and check the preview against the saved notes. If they changed, show the revised text for review. A single **Generate** click authorizes one paid job for the reviewed inputs. Show **Queued**, **Generating**, **Ready** or **Failed** inside the card. Resume the same job after reload. Show **Checking result** when the outcome is unknown.
4. **Keep the result.** Show the image inline with **Open**, **Versions** and **Regenerate**. Editing a note shows **Inputs changed** and preserves the previous image. Regeneration requires another click. If attachment fails after generation, offer **Attach saved image** once the board is current. Never charge again just to attach a file.
5. **Respect access.** Only allow generation when Portal confirms the active module, board editing, file creation, external processing, budget and permitted file audience. A viewer may open an authorized existing image. Hide creation tools on local General and personal boards. A removed node or revoked permission stops attachment. Generation never creates a task or posts to Messages.

### Frontend implementation map

Paths are relative to `portal/`. All entries below describe frontend code. The API paths are proposals for the protected application.

| Files | Responsibility |
| --- | --- |
| `main.jsx`, `assistant.jsx`, `assistant.css`, `account.jsx`, `tasks.jsx` | One assistant under the shared Portal context. The header, More, task detail and Preferences call it without unmounting the current screen. Review forms reuse TaskPicker, Portal date formatting and task symbols. |
| `ai-model.mjs`, `ai-workspace.mjs`, `ai-client.mjs`, `ai-demo.mjs`, `demo-client.mjs` | Gate each feature and resolve permitted project names and source IDs. `ai-workspace.mjs` contains local record matching, task review and memory helpers. The protected service client and synthetic adapter stay separate. |
| `task-work.mjs`, `creative-links.mjs`, `space-directory.jsx` | Existing taskRoute, sourceRoute and boardRoute build destinations from authorized records. File versions open through File details. Message citations preview existing project text in the panel. Only Open conversation navigates to Messages. |
| `studio/pages.jsx`, `studio/host.js`, `studio/ai-image.mjs`, `studio/mood-file.mjs` | Validate sender, origin, project and board. Pass only selected identifiers to KHP Chatbot. Flush the selected Cutroom script or individual Mood board, compare saved inputs and keep stable version links. Mark imported notes with merged discussions for text selection. |
| `studio/source/modules/writer/main.tsx` and `app/{BoardCreator,ProjectMoodBoard,BoardLinks,ImageGenerator}.tsx`, `app/projectBoard.ts`, `app/imageGenerator.css` | Freeform creation, incoming connections, explicit order and excerpts, review, polling and file attachment. The generator is hidden on local boards. Existing results remain available through authorized file access. |

Use a same-origin Portal client for `POST /ai/turns`, `POST /ai/proposals/{id}/decision`, `GET /ai/memories`, `POST /ai/image-jobs` and `GET /ai/image-jobs/{id}`. Keep provider keys, vector queries and tool execution on the server. Before enabling the controls, agree on how Portal reports capabilities, retrieves receipts after a timeout, restores chat history and handles deletion. Align server Moodboard permissions with the Writer editor before enabling paid generation.

Keep assistant progress independent of Portal's workspace saving indicator. Announce status changes to screen readers, label controls, support keyboard navigation and return focus to the opener on close. Use the existing mobile dialog conventions. Keep private content out of URLs, shared browser storage and workspace exports.

### Frontend acceptance checks

- In the standard local app, ask from My tasks before opening any project. Name a project in a follow-up, then clear it. Check that a task write requires confirmation and that the image card accepts notes but cannot submit jobs. No `/ai/` requests should leave this client.
- For the enabled adapter, check the following behavior against a test fixture before connecting a protected service.
- On desktop and phone, open a task question, follow its source and return. Verify filters, focus, draft text and unread counts. Repeat with two projects that share a shot number and revoke access during a request.
- Create and reassign a task. Exercise cancellation, ambiguous names, a stale preview, a dropped reply and double-clicking. Check one saved change per confirmation and no changes after cancellation.
- Switch accounts and projects after saving a preference. Verify that personal memory stays private, project decisions respect source access and forgetting survives reload.
- Connect two notes, reverse their prompt order, generate once and reload. Edit a note during generation, retry a failed attachment and test a viewer, a disabled module and an exhausted budget.
- Use synthetic fixtures for the browser demo. Repeat access, persistence and duplicate prevention checks against the protected service before release.
