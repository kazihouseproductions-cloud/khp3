# Frontend architecture

## Runtime and source comparison

QBoard NAS uses an HTML shell, page variables, DOM event delegation, a shared workspace snapshot and revision, and separately compiled React editors. Its workspace client polls state and submits conditional whole-document saves. Source preferences use browser storage. Portal uses React 19, JSX, ESM, lucide-react and esbuild. It already contains a newer Studio Desk client under portal/studio/source. The React shell remains the navigation and access boundary. No second workspace shell or QBoard session was added.

## Component tree

```text
portal/index.html
  main.jsx → PortalEntry (account.jsx)
    ServiceSignIn or SignIn
    App → shared.jsx context
      aside → text-only home link, Workspace, ModuleNav, Studio, account links
      header, search, notifications and mobile navigation
      main → selected screen
        Directory / Project → ProjectPanels, SpacePage, ProjectPages
        Personal → MoreTaskActions, TaskList / TaskSheet, personal summary → MyPerformance / MyWeek
        Admin → Supervisor → Queues / Agenda / Delivery, or authorized organization pages
        ProjectLocation and OpenBoard → project overview and focused taskboard
        Boards / TaskPage → ProductionSummary, Delivery, Metadata, Activity, Comments
        Messages → Thread → MessageBody, MessageTools, Composer, CaptureMedia
        Calendar → useCalendarTools, schedule
        Modules → scopes, shortcuts, search, type filter, icon or list view
        Resources → resourceRows, LibraryView, tool shortcuts, PersonalBoards, CompareImages
        DivisionsPage, project and department directories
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
| #/Projects and #/Projects/{id} | main.jsx directory, favorites, recent items, project options, subprojects, linked panels and overview |
| #/Projects/{id}/{tab} | Files, Tasks, Thread, Modules, Directory, People and Production. Modules opens the project location. Production includes Progress, Breakdown, Shot list, Episodes, Org chart, Gallery, Player and Calendar |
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
| #/Modules and #/Modules/{location}/{type} | modules.jsx. General, p:{project} or d:{team}. An omitted type or Overview shows all. The module rail becomes a location selector on mobile |
| #/Module/{id} | module-store.jsx. Recheck the local file and account before mounting Studio. Closing returns to its location. A pasted URL does not grant access |
| #/Resources/{view} | resource-desk.jsx. All resources, Library, Modules, Personal boards and Compare. resource-rows.mjs merges projected files, links, notes and assets. LibraryView retains folder, type and destination filters. The project picker still supports inline linking |
| #/Library and #/Asset%20Browser | deskRedirect replaces legacy bookmarks with #/Resources/Library without creating another history entry |
| #/Moodboard, #/Cutroom, #/Storyboard, #/SceneFlow | Old indexes and #/Projects/{id}/Creative redirect to Modules. File links keep the project, record and selection. The compatibility entries in creative/redirect.js redirect /editor bookmarks to the same files. Invalid file IDs show an unavailable state. |
| #/Divisions/{id}/{tab} | spaces.jsx plus space-directory, space-people, space-production, space-office and space-shared. Includes Work calendar and Projects. Teams is a legacy alias |
| #/Reports/{id}, #/Attendance, #/Profile, #/Settings | Request detail, punch review, self-service profile, security and preferences |
| #/Admin, #/Accounts, #/Preview | Admin shows Users for administrators and Supervision for other eligible supervisors. Accounts requires finance. Preview is local only |

The shared project-navigation.jsx controls separate destinations. Selecting a task title opens its record. Selecting a project path segment opens that project’s Overview. Open board is the filled primary action on the project header and board list. The projectTrail helper follows accessible parent IDs and stops at a missing or repeated ID. Location links are siblings of record buttons and support keyboard activation and opening a new tab.

## Project options and access

The project list and overview use ProjectOptions in project-access.jsx. Its action list has a divider above and below. The primary access button opens a second native dialog. Existing Members shortcuts resolve to the same Edit access or View access dialog. The search field receives focus. The initial list separates effective grants, exceptions and pending removals. Typing or browsing opens the directory. All, Users and Teams retain staged changes. Enter adds a unique eligible match. Escape closes the directory before the dialog. A scrollable list leaves search and review actions visible.

project-access.mjs computes the same draft rules for this dialog and the full Admin editor. Administrators use useChanges and ConfirmAdmin. Back to editing restores the original query, type filter and draft. Other roles see only the projected directory. Subproject sharing uses the existing membership action.

## Module navigation and editors

ModuleNav, ModulePicker and the filter consume the same moduleKinds array. The ten tools in QBoard order are followed by Cutroom and SceneFlow. The page and dialog reuse the grid and icon component. **+ Add New** is a heading above the grid and has no click or keyboard action. A tile starts creation. A saved file opens the editor. Sidebar choices filter the location. Project options contain one Modules action. Project links and Storyboard actions remain available in file details.

module-model.mjs resolves scope, folder and project choices, maps names to editor modes and filters records. NewModule opens a tab during the click, closes it on failure and offers a direct link if creation succeeds with pop-ups blocked. Project files use boardRoute and the current Portal editors. Both types of Mood board open the Writer Freeform view. studio/mood-file.mjs maps existing project image versions, annotations and pins into the document in memory. The first real edit saves the writer data on the same board. General uses the local file store. A department uses an eligible project when available. Its local fallback is identified before creation.

useModuleCatalog opens IndexedDB through qboard-store.mjs. The catalog stores permissions and links separately from document revisions. A local editor loads a same-origin frame with localModule and communicates with ModuleStudio using MessageChannel. The parent checks the sending frame, origin and current file grant. A permission change remounts the editor or hides it. Regular project traffic keeps its existing fetch path. The preview simulates collaboration within one trusted browser profile.

### Project conversations in editors

The [v72 review](MODULE-CONNECTIONS.md) covers cross-editor behavior. StudioFrame verifies the sending frame and origin. Its project message includes visible project rows, a separate read-only list of available team posts and visible task summaries for live lists. Private conversation data stays in the Portal parent. The host verifies the sender and project. EditorMessages reuses the existing Messages component, with its own selection and list position. A missing or ambiguous private recipient fails before a composer opens.

`module-threads.mjs` matches Portal and Studio posts by ID, aligned history or a unique author, timestamp and text combination. It leaves ambiguous matches ungrouped. A selected thread label filters a project post. Team delivery is a separate explicit action for the author. Receiving team messages is a personal browser preference. Direct replies, read actions, attachments and reactions use the same controls in the editor inbox as in Messages.

The host queues explicit shares after the document flushes. `studio/delivery.mjs` supplies stable IDs for editor messages and feedback replies and keeps failed shares available for retry in the open tab. Project Mood board discussions default to Board only on open. Project Messages adds a board reference and a validated relative card link. `message-preview.mjs` hides that suffix. Project replies stay outside the saved document. The editor refreshes their display without adding them to undo history.

## State, clients and validation

- PortalEntry checks the session. shared.jsx exports the active user ID and live directory bindings. App installs each accepted projection and provides the snapshot, busy state, selected route, dialog, feedback and actions through context. The feed comes from updates.mjs and searchPortal indexes the current view.
- App polls every four seconds. Older revisions cannot replace a newer snapshot. send serializes foreground operations, carries a request key and uses the dialog revision for edits. Multi-write flows pass the returned content revision forward. Successful actions use the returned projection. There is no offline write queue.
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
