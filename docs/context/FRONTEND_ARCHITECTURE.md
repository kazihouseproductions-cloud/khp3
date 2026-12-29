# Frontend architecture

## Runtime and source comparison

QBoard NAS uses an HTML shell, page variables, DOM event delegation, a shared workspace snapshot and revision, and separately compiled React editors. Its workspace client polls state and submits conditional whole-document saves. Source preferences use browser storage. Portal uses React 19, JSX, ESM, lucide-react and esbuild. It already contains a newer Studio Desk client under portal/studio/source. The React shell remains the navigation and access boundary. No second workspace shell or QBoard session was added.

## Component tree

```text
portal/index.html
  main.jsx → PortalEntry (account.jsx)
    ServiceSignIn or SignIn
    App → shared.jsx context
      aside, header, search, notifications and mobile navigation
      main → selected screen
        Directory / Project → ProjectPanels, SpacePage, ProjectPages
        Dashboard → Agenda / Delivery / Supervisor → ReviewQueue
        Personal → TaskList / TaskSheet
        Boards / TaskPage → ProductionSummary, Delivery, Metadata, Activity, Comments
        Messages → Thread → MessageBody, MessageTools, Composer, CaptureMedia
        Calendar → useCalendarTools, schedule
        Resources → files, links, tool shortcuts, PersonalBoards, CompareImages
        LibraryView, Creative, StoryIndex, DivisionsPage
        Attendance, SyncPanel, Reports, Profile, Settings, Admin, Accounts
      Dialog → PlanTask, StageDecision, ReviewRequest, WorkspaceData and other forms
      PictureEditor or LinkedEditor → same-origin isolated editor frame
```

## Route inventory

Hashes have a page, optional ID and tab, then optional subitem and anchor. Spaces are URL encoded. Navigation uses go, taskRoute, boardRoute, sourceRoute or storyPage. A malformed path falls back to Projects. A restricted project or record returns an unavailable state. The service always checks the underlying request.

| Route | Owner and behavior |
| --- | --- |
| #/Projects and #/Projects/{id} | main.jsx directory, favorites, recent items, project options, subprojects, linked panels and overview |
| #/Projects/{id}/{tab} | Files, Tasks, Thread, Creative, Directory, People and Production. Production includes Progress, Breakdown, Shot list, Episodes, Org chart, Gallery, Player and Calendar |
| #/Projects/{id}/Task/{task}/{anchor} | tasks.jsx detail with optional comment, delivery or deadline focus |
| #/Projects/{id}/File/{file}/{version} and Discussion/{post} | RecordPage and version preview. Picture links can include a marked area |
| #/Dashboard/{view}/{person} | dashboard.jsx. Week, Delivery or Supervisor. Person choices come from visible summaries. Unsupported supervisory routes fall back to Week |
| #/My%20tasks, #/My%20tasks/Review and #/My%20tasks/Sheet/{person} | Personal list, manager review queue and task-sheet.jsx. UnassignedDrafts lists personal and project drafts. Capture, PlanTask, ChangeRequest and TaskImport open in dialogs |
| #/Taskboard/{project} | Board lanes, search, mine and phase actions |
| #/Messages/{channel}, #/Notifications | Project, team or direct conversation and inbox. Team IDs use team:ID. A direct message uses dm:ID:ID in sorted order |
| #/Calendar/{YYYY-MM-DD} | Optional selected date. Day, Week, Month and Year views, project and team filters, shoots and local markers |
| #/Resources/{view} | resource-desk.jsx. Files and links, Modules, Personal boards and Compare. Reuses EntryForm, project uploads, ProjectDiscussion and existing editor routes |
| #/Library, #/Moodboard, #/Cutroom, #/Storyboard, #/SceneFlow | Tool indexes. Tool/project/board routes with optional selection enter an editor. Asset Browser redirects to Library |
| #/Divisions/{id}/{tab} | spaces.jsx plus space-directory, space-people, space-production, space-office and space-shared. Includes Work calendar and Projects. Teams is a legacy alias |
| #/Reports/{id}, #/Attendance, #/Profile, #/Settings | Request detail, punch review, self-service profile, security and preferences |
| #/Admin, #/Accounts, #/Preview | Requires the admin projection, finance projection or local preview mode respectively |

## State, clients and validation

- PortalEntry checks the session. shared.jsx exports the active user ID and live directory bindings. App installs each accepted projection and provides the snapshot, busy state, selected route, dialog, feedback and actions through context. The feed comes from updates.mjs and searchPortal indexes the current view.
- App polls every four seconds. Older revisions cannot replace a newer snapshot. send serializes foreground operations, carries a request key and uses the dialog revision for edits. Multi-write flows pass the returned content revision forward. Successful actions use the returned projection. There is no offline write queue.
- useViewSetting stores filters, tab selection and other navigation state on a history entry. Task and editor navigation preserves the return path and scroll position. Chat list position and search are independent of the open thread. Existing text drafts use local storage. Unsent media stays in memory.
- desk-local.jsx connects to qboard-store.mjs. IndexedDB keeps a production workspace for this origin. The preview shares project records between sample accounts. Protected accounts have separate local namespaces. qboard-model.mjs selects visible records from the active Portal projection. Browser storage is suitable for trusted previews only. Use sample personnel and pay data.
- desk-data.mjs contains pure timing, tree, filtering, score, spreadsheet and payload helpers. cutroom-file.mjs uses the existing Yjs dependency to edit a user-selected copy. desk-types.d.ts documents those projections. No schema package is required.
- Creative links and production selectors are in creative-links.mjs and production.mjs. StudioFrame and studio/host.js validate message origin and window identity. studio/routes.mjs translates shared selections. The host flushes editor writes before navigation. Cutroom, Storyboard and SceneFlow use Studio. Portal Moodboard retains the separate creative editor.

## QBoard state and interaction

- `useDesk` waits for the initial read, computes a scoped view, and serializes optimistic changes. A write compares each affected row with its expected version inside one IndexedDB transaction. Different records merge. A conflict triggers a reread and a warning. A write in progress sets a busy state and warns on navigation away from the page. If storage cannot open, the app warns that changes last only until reload.
- `qboard-store.mjs` signals other tabs through BroadcastChannel after commit. It sends a refresh hint. Each reader fetches the committed document and reapplies the active projection. Window focus also refreshes the data. Portal polling supplies the clock tick for in-app alerts.
- `qboard-model.mjs` filters projects, personal content and restricted totals, aggregates member responses and checks updates. `qboard-flow.jsx` renders handoffs, requests, stage credit, task relationships and alerts. `project-pages.jsx` lists local alerts separately from Portal notifications. Dismiss is local. Mark read uses the existing Portal IDs.
- `qboard-workspace.jsx` and `qboard-exchange.mjs` handle user-selected JSON. The dialog shows additions and skipped rows and checks the current view again on confirmation. The earlier tab store can supply a personal or project export for explicit review while that session still exists. Import never posts a task. Assigning a draft is a separate action.
- `calendar-tools.jsx` and `tasks.jsx` coordinate extension and follow-up scheduling. `dashboard.jsx` reads dated stage credits and adjustment history. `space-office.jsx` combines the existing ledger with local rates and computes summary-only budget views.
- The production plan, dashboard and notification list share the same review records. Display edits, watches, summary grants and QBoard approvals do not confer Portal capabilities. A local decision never submits a Portal delivery.

## Interaction and visual conventions

The UI review used [Unslop by Damir Sokolovsky](https://github.com/heydamir/unslop) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The audit found competing project indicators, repeated task panels, an alpha tag in the navigation, uppercase tracked group labels, hover lift and inconsistent spacing. The direction was a calm, precise studio production desk with readable task rows, a weekly strip and actual artwork or timed output as the focal point.

- workspace.css loads after the Portal styles. Retain Inter and the existing muted accent. Use an 8 px rhythm, aligned 16 px navigation icons, sentence case, tabular figures, compact controls and restrained separators.
- Use native buttons, labels, inputs, tables and dialogs. Selected buttons expose pressed state. Active navigation exposes the current page. The mobile menu wraps Tab, dialogs restore focus and a route change focuses the main region. Keep focus visible and respect reduced motion.
- In the sheet, column headers sort, Columns toggles or moves fields and can save an explicit default filter and sort. Reset clears the current filters. Drag a scheduled task to a date or focus it and press R. Use arrow keys on a personal card grip. Control or Command plus Z invokes one available workspace undo outside text fields, dialogs and editors.
- An undo is deliberately bounded. Workspace data lists the current actor’s reversible changes within the last 80 retained edits. Undo checks the affected rows again. Shift plus Control or Command plus Z redoes a local edit. Confirmed decisions, consumed drafts and posted tasks stay outside this history. Supported phase or date reversals send a revision-checked action. Completing a task or reversing a deadline reduction can require another workflow. The ledger uses a separate token and revision.
- Browser capture needs user permission. Crop controls require whole pixel bounds. Undo restores the previous image after a stroke, crop or clear. Drafts can be closed before upload. A direct or team thread must choose a project shared by all participants for media. The project membership determines who can access stored bytes.

- Keep supporting controls in the task dialog, collapsible sections and Workspace data. Use compact list rows and a single stage accent. Timed reminders appear in the bell without interrupting the current editor. Mobile views keep the workspace icon and accessible label.

## Task status and dashboard sections

`task-status.mjs` computes a display state from the current task, project finish phase and Dhaka date. `task-symbol.jsx` draws the SVG in large or compact form. This follows QBoard 70.1’s `src/supervision.js` and `src/app.js` and uses the source paths and the palette from `src/task35.css`. The Portal phase and review fields remain unchanged. The project’s designated finish phase wins, followed by the review decision, phase and schedule. The symbol reflects the lifecycle, so different production phases can share the active-work circle.

| State | Display |
| --- | --- |
| To plan | Gray outline diamond for work missing an owner or deadline |
| Assigned | Gold diamond with a center dot for a future start, To do, Backlog or Assigned |
| In progress | Orange circle for active work |
| Needs revision | Red return arrow for returned work or requested changes |
| In review | Blue check for review or submission |
| Approved | Green thumbs-up for approved work awaiting completion |
| Complete | Dark green star for the project’s configured finish phase |

QBoard uses the same diamond shape for planning and assignment, and a circle for both active and returned work. Portal adds a center dot and uses QBoard’s return arrow so those states also differ by shape. The existing completion and reopen button keeps its original permission rules. Its accessible description gives the current status. Calendar shoots retain their clapperboard.

The Week, Delivery and Supervisor views use one-pixel section borders, white backgrounds and dividers for related groups. On narrow screens the task row puts phase and date in one right-aligned column to preserve space for the title and project.
