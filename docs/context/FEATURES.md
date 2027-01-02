# Frontend feature inventory

> **30 December 2026** · See [QBoard 70.1 frontend coverage](QBOARD-PRD-PARITY.md) for the current behavior of project feedback, messages, access and metrics. Earlier inventory counts describe feature availability.

The comparison uses QBoard NAS 70.1 and KHP Portal handoff 4.2. Each row counts a user workflow or a related family of operations once. The initial audit found 35 present, 18 partial, 5 missing and 3 backend-only groups out of 61. Present means a user could already complete the core flow in Portal. Partial means some operations or entry points differed. Missing means no comparable Portal flow was available. The audit distinguishes reachable tools from dormant editor host code.

QBoard names refer to src/*.js unless a NAS, editor or shared module is named. Portal components are under portal/. The Studio integration uses a newer v72 client. Of 656 reference files under modules, 503 had a matching path and 479 matched byte for byte. The remainder includes upstream tests, unused components, host adapters and editor changes. The comparison uses runtime entry points and suite.test.mjs scenarios, not file counts as a measure of behavior.

## KHP Chatbot and Mood boards

The [connected FastAPI preview](../backend/AI.md) has a separate implementation. My tasks → Project assistant supports exact project facts, optional local title suggestions, response preferences and one-prompt drafting. The PC preview and [active NAS evaluation](../../deploy/khp3/NAS-STAGE.md) allow administrator-only external drafts with explicit submission. The offline staging kit contains local models only. Mood Board image models still require qualification.

See the [KHP AI plan](QBOARD-AI-PLAN.md) and [frontend implementation](FRONTEND_ARCHITECTURE.md#ai-frontend). These additions are separate from the QBoard 70.1 parity counts.

| Workflow | Standard local app | Protected release dependency |
| --- | --- | --- |
| KHP Chatbot | Open the robot button in the header, More or a linked Studio editor. Task detail has **Ask about this task**. Search accessible tasks and briefs immediately. Naming a project or its path changes context. Ambiguous names prompt for clarification. | Authorized retrieval, generated answers, private chat history and deletion. |
| Task changes | In a project context, review and edit a new task or a reassignment. Confirm saves the change through Portal. Cancel discards it. | Server authorization for AI proposals, durable reviews and receipts. |
| AI memory | Manage preferences from Settings → Preferences or the chatbot options. Personal and project-specific entries stay private and clear on reload. | Persistent private storage, shared decisions, audience enforcement and revocation. |
| Mood board | In a project Cutroom or individual project Mood board, open Freeform → Generate image. Connect notes, review their order and prepare the prompt. Generate is disabled. | Permission and cost checks, durable jobs, external processing and version attachment. |

Try “Show active tasks in Head” from My tasks or “Who owns this task?” from task detail. “Remember that I prefer overdue work first” opens a review. Local matching supports a limited set of questions. It sends no prompts to an AI provider.

## Active QBoard v72 comparison

The [module connection review](MODULE-CONNECTIONS.md) compares the active Studio Desk website with this frontend at the level of individual actions. It supplements the original NAS 70.1 inventory below. “Present” in the original count means the workflow is reachable. It does not establish the same audience, reply behavior or delivery rules.

| Inventory rows | What to check in v72 |
| --- | --- |
| 19, 33, 42–45 | Separate project documents from browser files. Distinguish Cutroom file import, screenplay annotations, item discussions and project Messages. |
| 34–37, 51 | Check the message, return link, reply root and actual audience. Editor labels filter one project post. Authors can explicitly copy a post to eligible team channels. All conversations opens the Portal inbox inside the editor, including private threads. |
| 46–50 | Follow shared frames and ranges, publish a schedule, and distinguish feedback dispatch from posting a message. |
| 51–53 | Use the Cutroom Mood board for both General and project files. Check board-only comments, explicit project sharing, linked images, live task lists and exact file versions. |

## Result

| Status | Baseline | First port | Current frontend |
| --- | ---: | ---: | ---: |
| Present | 35 | 42 | 58 |
| Partial | 18 | 16 | 0 |
| Missing | 5 | 0 | 0 |
| Out of scope (backend-only) | 3 | 3 | 3 |

The current frontend column counts a workflow when it can be performed in the preview, including through the browser data layer. The 16 rows marked Partial in the first port now have a browser implementation. The original 42 shared workflows use existing contracts. The 16 follow-up groups still have dependencies or limits described in [Backend architecture](BACKEND_ARCHITECTURE.md). The additional General file option in row 19 also stays in browser storage. The three service-only groups were excluded throughout. See [Testing](TESTING.md) for the checks actually run.

## Workspace navigation

The text-only KHP Portal heading opens My tasks. The sidebar and mobile bar start with My tasks, Projects, Taskboard and Messages. More opens the remaining destinations on mobile. Admin contains Supervision for accounts that can review work. Reports remains separate.

My tasks has Active, Review, Complete and Sheet tabs. My performance and My week share the panel below the task list. New task stays visible. The three-dot menu contains Import or export, Quick capture and Workspace data. Display settings and available undo actions remain next to the tabs.

My tasks → ⋯ → Workspace data provides personal backup and restore, reviewed project plan transfer, task list import and undo history. Downloads use `portal-personal.json` and `portal-plans-{project}.json`. Existing file formats and browser storage keys stay compatible with older data. The preview shares project records between eligible sample accounts in the same origin and browser profile. Protected mode isolates accounts. Clearing site data removes local edits.

Additional Portal features include WFH check-in and check-out, attendance reader exceptions and PIN assignment, private leave and equipment requests, a restricted accounts journal, a full notifications inbox, preview personas and administration with an impact review. Portal's own permission model applies even where the reference exposes a shared workspace.

### Members and profiles

Open **Studio → Members** from the sidebar, or **More → Members** on a phone. All departments lists active people by job title. A department tab narrows the same list. Search matches the name, department and position. Select a name or photo to open a full page. The global search result opens the same profile. Message opens the direct conversation. My account opens personal preferences and account controls.

Each profile shows ongoing assignments. In the browser demo everyone can see the total, including tasks on inaccessible projects. Only visible tasks have rows, dates, status symbols or project links. The task title opens the record. The project path opens Overview and the folder icon opens Directory.

An active direct supervisor joins a report’s projects automatically in the demo. Project access shows the reason. This access ends when the last qualifying direct report leaves the project or changes supervisor. Independent grants remain. In service mode the UI can add a supervisor during administrator review of a project grant. See [the access boundary](BACKEND_ARCHITECTURE.md#members-and-reporting-lines) for service limits.

## Session and access

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Profile sign-in, password rotation and logout | Present | Present | Present | nas/ui/account | account.jsx for reference, khp3.jsx and session-ui.jsx for KHP3 | Username sign-in, first-use replacement, session expiry, device list, username and password change. [Integration pending](../qa/frontend-readiness.md#acc-01-session-and-recovery). |
| 2 | Account creation, recovery, suspension and staff administration | Present | Present | Present | nas/ui/account | admin.jsx and access-review.jsx | Invitations are historical. KHP3 shows the temporary credential once after a reviewed decision. Verify ordinary users independently. Operator-only recovery for protected identities. |
| 3 | Company roster, departments, roles, reporting and project membership | Present | Present | Present | company, organization | admin.jsx, space-people.jsx | Projects → ⋯ → Edit access shows current access first. Search for a person or team, add recipients and adjust access for a project or branch. Direct rules, inheritance and exceptions remain distinct. Admins review rules and possible task handoffs. Other accounts see only permitted membership actions or View access. |
| 4 | Company label and department identity | Partial | Partial | Present | company, revision | Admin and division settings, no company preferences | Display settings saves a studio label, team colors and workspace visibility across preview accounts. Members keep their own display preferences. |
| 5 | Team positions, combined tool rights, division visibility | Present | Present | Present | positions62, organization | space-people.jsx, spaces.jsx | Retained |
| 6 | Profiles, assignment notices, attendance and shift history | Present | Present | Present | directory, dash35, artwork | members.jsx, staff.jsx, space-office.jsx, Attendance | Full-page profiles with filtered work, project and message links |
| 7 | Revision polling, conflicts, reconnect and session expiry | Present | Present | Present | app, suite | App, PortalEntry, studio/host.js | Retained |
| 8 | Undo for edits and recent planning changes | Partial | Partial | Present | office, studio | Some editor history, no workspace undo | Workspace data lists reversible QBoard edits. Undo or redo a whole edit without overwriting another person’s changes. Phase, schedule and ledger actions use their own Portal checks. |

## Workspace and planning

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 9 | Project tree, project creation, season and episode navigation, archive and restore | Present | Present | Present | connected, projects35 | NewProject, ProjectSetup, Directory, RestoreProject | Create one project with [four controls](../qa/frontend-readiness.md#space-01-project-creation). The KHP3 Episodes screen reviews [series generation separately](../backend/API-ACCESS.md#initial-project-access). Open board is the primary project action. |
| 10 | Linked and personal panels, visibility, resize, reorder, fold and reset | Present | Present | Present | panels, projects35 | project-panels.jsx | Retained |
| 11 | Folders, files, shortcuts, drag, move, breadcrumbs and permissions | Present | Present | Present | projects35, files | DirectoryPane and Files | Retained |
| 12 | Department and project teams, org chart cards, connections, zoom and fit | Present | Present | Present | projects35, organization | ChartPane, TeamForm | Retained |
| 13 | Cross-project search, deep links and recent items | Present | Present | Present | projects35, connected | usePortalSearch, Directory | Retained |
| 14 | Progress by division, team, member, leaf task and episode | Present | Present | Present | panels, projects35 | ProgressPane and EpisodePane | Retained |
| 15 | Production breakdown, column preferences, bulk planning and shot list | Present | Present | Present | projects35, connected | SheetPane, Planner | Retained |
| 16 | Gallery, behind-the-scenes uploads, covers and project player | Present | Present | Present | connected, studio36 | GalleryPane, Player, ProjectSetup | Retained |
| 17 | Personal dashboard, week drill-down, shifts and monthly output | Missing | Partial | Present | dash35, app | Separate calendar and profile | My tasks → lower panel → My week shows shifts, owner and contributor assignments, handoffs and reviews. Borders separate the schedule, personal summary and output. Monthly output groups credited footage and hours by stage or level. |
| 18 | Supervisor desk, team workload and cross-project queues | Partial | Present | Present | supervision, studioTools | My tasks review, Profile, Reports | Admin → Supervision replaces the separate Supervisor link. It groups review, handoffs, tasks to plan, workload, team schedules and performance for eligible accounts. Reports and tasks open in their native routes. |
| 19 | Module browser and direct tool launch | Partial | Present | Present | app, artwork, projects35, suite | Separate creative indexes | The sidebar, project options and project tabs open Cutroom or SceneFlow. Each page lists only its own groups. Individual files opens a separate view. Browse General, projects and departments, create, search, filter, switch lists and icons, share, link and open the selected editor. General uses this browser. |
| 20 | Resource library, linked documents, URLs and PDF reading | Partial | Present | Present | resources, reader, revision | Library and Files | Resources → All resources searches visible project files, links, notes and Library assets. The Library tab keeps source previews, folder filters and project linking. PDF reading uses browser support. |
| 21 | Personal boards with folders, connected task cards, notes and dates | Missing | Partial | Present | mood, artwork | Project Moodboard only | Resources → Personal boards retains folders, links, edges, positions, notes and dates after reload. Download a personal backup to move it to another browser. |

## Tasks and scheduling

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 22 | My tasks, priority, task detail, board lanes and project filters | Present | Present | Present | app, workspace, studio | Personal, Boards, TaskPage | New task searches visible project paths, eligible assignees and supervisors. The supervisor preference stays in the local production plan. Task lists, boards, the sheet, linked work, details, calendar and weekly views share QBoard symbols. In progress displays a circle even for a future start. The configured finish phase displays a star. |
| 23 | Task sheet with search, scope, sorting, columns and inline edits | Partial | Present | Present | studio, revision | TaskList and production sheet | My tasks → Sheet filters by scope, owner, phase and project. Save filters and sort order, reorder columns and export visible fields. Edit phase, owner or dates. |
| 24 | Quick capture, dictation, unplanned work, people and dates | Partial | Partial | Present | planning, conversation | TaskForm, To plan | My tasks → ⋯ → Quick capture supports dictation, dates and batches. Authors and project leads can triage project drafts. Assignment consumes the draft after confirmation. |
| 25 | Nested assignments, multi-person routing, manual and calculated progress | Partial | Partial | Present | app, artwork, planning | Checklist, primary owner and picture assignments | Add nested tasks, contributors and a stage owner. Task details and the sheet show manual or rolled-up progress and totals. Contributor filters extend to calendars and workload. |
| 26 | Types, stages, custom colors, levels, time, cost, footage and handoffs | Partial | Partial | Present | production, artwork | Phases and production sheet | Production plan records types, custom stages and colors, level, time, cost and footage. Accept or decline handoffs. Stage history preserves the contributors and credits at the time of work. |
| 27 | Request changes, delegate review and finalization | Partial | Partial | Present | company, supervision | Reports, delivery and extension requests | Request a revised brief, teammate, stage, other change, review or final approval. Structured approvals update the QBoard plan. A nominated reviewer can approve or return it with a reason. Project leads can delegate the QBoard decision. Portal delivery remains separate. |
| 28 | Submit, revise, return, approve, history, attached versions and feedback | Present | Present | Present | supervision, workflow | TaskPage, DeliveryForm | Retained |
| 29 | Extension request, decision and history | Present | Present | Present | workflow, views | ExtensionForm and Activity | Retained |
| 30 | Day, week, month and year navigation, ranges and shooting calendar | Present | Present | Present | month, views, studio36 | Calendar and schedule | Retained |
| 31 | Calendar scopes, color modes, personal calendars, markers and reminders | Partial | Partial | Present | views, studioTools, dash35 | Project and mine filters | Calendar filters include stage color, contributor and department. Personal calendars and timed Dhaka reminders persist. Check the agenda or dismiss an alert from the bell. |
| 32 | Drag reschedule, date nudges and undo | Partial | Partial | Present | month, workflow, production | Task form and deadline workflow | Drag or press R to move a range. Show both dates and require a reason for extensions. Apply the proposed start after a matching approval if the original start still matches. Each Portal write is separate. |
| 33 | Import and update a Cutroom conversation task file | Missing | Partial | Present | app, bridge-entry | Editor document import only | Review Cutroom rows, import or update linked tasks and download a revised copy. New links use stable project, document and conversation task IDs across renamed copies. Without a document ID the source task ID must be unique within the project. |

## Communication and review

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 34 | Direct, project and division conversations, replies, mentions and drafts | Present | Present | Present | chat, conversation, studioFeed | Messages, Thread, Composer | Newer messages is the default across project, team and direct conversations. Replies count for recency. Group by type keeps Starred first. Both retain search, icons and unread counts. Project threads show an Open board icon beside the other conversation tools. |
| 35 | Read markers, notifications, task activity and linked references | Present | Present | Present | desk, chat35, studioFeed | project-pages.jsx, TaskPage | Red counts on Messages, channels and the notification bell persist across navigation and reload. Conversation and notification read actions use the existing IDs. Local reminders remain until dismissed or resolved. |
| 36 | Favorite channels, alerts, matching rules and thread subscriptions | Partial | Partial | Present | organization, revision, chat35 | Preferences and project notices | Star a conversation, watch a thread or match text. My week and the notification list surface unread matches. Project routes show original posts to members of both projects. |
| 37 | Conversation assets, bookmarks, search and reactions | Partial | Partial | Present | directory, interactions, conversation | Links and files | Search and filter by assets, content or saved posts. Bookmarks remain personal. Participants see reaction totals, with one current choice per account. |
| 38 | Voice, sketch, photo and video messages | Partial | Present | Present | interactions, chat35, workflow | Composer uploads | Use Add recording or sketch, paste or upload. Files post to an eligible shared project through Composer. |
| 39 | Image comparison, votes and comments | Partial | Partial | Present | studio, artwork | Shot comparison and file discussions | Resources → Compare shows version images, vote totals and shared comments. A member can withdraw a vote. Votes are scoped to a file version. |
| 40 | Screen region feedback and destination selection | Missing | Present | Present | panels | No capture tool | **Send feedback** opens the Messages composer for a project, team or person. Optionally record voice, sketch or capture and crop a screenshot. Attachments use a shared project. Send posts to that conversation and opens it in Messages. |
| 41 | Project picture areas, grouping, task links and estimates | Present | Present | Present | connected, writer/Picture59 | picture.jsx, Studio | Retained |

## Tools and shared projects

**Tools** groups Cutroom, SceneFlow and Canvas. Each location list starts with **General**, then **Shared with me**. The shared view opens projects in the current tool. Portal uses project membership and accessible work owned by others because the workspace has no project owner field. Workspace-wide access alone does not count as a share. Cutroom and SceneFlow also list directly shared local files. See [visibility rules](FRONTEND_ARCHITECTURE.md#module-navigation-and-editors).

## Canvas

Open Canvas from Tools or a project. **General** lists accessible canvases. Choosing a project filters this list and sets the creation destination. **Start a new canvas** creates a blank project file. Canvas supports sticky notes, text, images, links, to-do lists, calendars, tables, collections, connectors, layers, undo and comments. Cutroom keeps its own Mood board and Writer document. Older project Mood boards retain their Writer links and generation tools.

Tasks shows linked work. Make a task, link an existing one, or place a project task as a card that opens the source task. From project also places versioned images, scenes and shots. A canvas to-do list stays local to its board until someone creates or links a Portal task. Messages opens the Portal inbox for the project. Comment cards default to Board only. Sharing to Project Messages creates a linked thread. Replies appear on the original card.

## Cutroom and SceneFlow

Open Cutroom or SceneFlow under Tools. Choose General, Shared with me, a project or a department. Switching between tools keeps the selected location and shows that type alone. Each Add new action creates another independent group. The group header exposes details, sharing and available links. Search matches names and contained tools.

| Group | Tools sharing the group |
| --- | --- |
| Cutroom | Script, Storyboard, Mood board, Sheets, Word, Slides, Studio inventory, Picture breakdown and Organizer |
| SceneFlow | Storyboard, Edit, Feedback and View |

In an empty editable location, click anywhere on **Start a new Cutroom** or **Start a new SceneFlow**. Muted icons preview the modules included in the new group. The centered label and background form one keyboard-accessible button. After creation, each module opens its own view of the saved group. Groups start blank and use a single directory entry. Existing individual documents, project Mood boards, project links and Resources remain available.

For an individual file, choose Individual files and then New file, select a tool and set the name and destination. The editor opens in a new tab. A blocked pop-up exposes an explicit Open link. Search matches names, the layout choice persists and Open directory keeps the selected project or department. The options button and right-click both expose details. General files support local comments, preview access roles and linking to a project or department. Project files use existing Portal boards and sharing. The General catalog and editor files are separate from Workspace data backups. Linking does not copy their contents to a shared service.

Rows 42–53 cover actions available in the Studio editors and Portal project tools. Older editor bookmarks open the matching module. Project files keep their IDs and access rules. See [Module connections](MODULE-CONNECTIONS.md) for discussion behavior and storage limits.

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 42 | Project script creation, import, export, backups and switching | Present | Present | Present | suite, writer | Cutroom and studio/host.js | Retained |
| 43 | Script editing, cards, breakdown, cast, tags and inventory | Present | Present | Present | writer, connected | Studio writer | Retained |
| 44 | Sheets and formulas, documents, slides, organizer and internal boards | Present | Present | Present | projects35, writer, sheet40 | Studio writer modes | Retained |
| 45 | Scene maps, zones, shared angles, labels, photo and asset links | Present | Present | Present | Map46, Angle42, Labels46 | Studio shared modules | Retained |
| 46 | Storyboard, shot codes, panel drawing, retime and page export | Present | Present | Present | flow/Story, flow/StoryCanvas | Storyboard | Retained |
| 47 | Animatic playback, exact ranges, loop and sharing | Present | Present | Present | studio36, flow | Storyboard and studio/routes.mjs | Retained |
| 48 | Scene scheduling, panel calls, independent shooting order and sync | Present | Present | Present | schedule41, writer, flow | Studio schedule and Calendar | Retained |
| 49 | Timeline editing, layers, audio, blanks, trims, takes and comparison | Present | Present | Present | flow, play35 | SceneFlow | Retained |
| 50 | Feedback drawing, markers, filtering, navigation and task dispatch | Present | Present | Present | flow, suite, connected | SceneFlow and editor dock | Retained |
| 51 | Creative task linking, grouped inspector actions, discussions and sharing | Present | Present | Present | connected, suite | Studio docks and ProjectLinks | Project links are available from module details and the editor. Board task lists use work visible to the current account. A failed discussion share can be retried while the tab stays open. |
| 52 | Mood board, media, annotations and linked project work | Present | Present | Present | mood, writer | Separate canvas and Cutroom at baseline | The Writer Freeform editor opens existing and new boards. Older notes and lists appear as text, with original fields retained. Image versions, task pins and card links use existing IDs. |
| 53 | Project media upload, cross-tool selection and versioned retrieval | Present | Present | Present | files, suite, connected | From project, Project Files | Retained |

## Office and performance

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 54 | Shift planning, absences, lead comments and grouped work week | Present | Present | Present | artwork, office | WorkWeek, MemberInfo | Retained |
| 55 | Expenses, receipts, budget requests and manager review | Present | Present | Present | office, studio | Expenses and Studio | Retained |
| 56 | Labor, pay rates, budget access and ledger undo | Partial | Partial | Present | office | Restricted Accounts and project costs | Project expenses handles labor and ledger undo. Managers save rates, inspect priced and unpriced labor, set limits and grant or revoke read access to totals without exposing rates or receipts. |
| 57 | Delivery scores, comparisons, history and equation export | Partial | Present | Present | studioTools, dash35 | Profile averages and delivery history | My tasks → My performance shows the signed-in user’s delivery score, completed and dated tasks, on-time submissions, trends and workbook export. Admin → Supervision → Performance provides comparisons. |
| 58 | Performance ratings, score overrides, forgiveness and visibility | Missing | Partial | Present | studioTools | Automatic results only | Review delivery attempts, exclude an attempt, override a score or record a rating with a reason. Adjustments retain history. Team comparisons and member selection respect workspace visibility settings. |

## Operations

| # | QBoard workflow | Before | First port | Current frontend | QBoard source | Portal at audit | Delivered surface or boundary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 59 | NAS installation, reverse proxy, provisioning and recovery | Out of scope (backend-only) | Out of scope (backend-only) | Out of scope (backend-only) | ops, nas/owner, compose | Deployment infrastructure | Service unchanged |
| 60 | Session issuance, credential storage, security and enforcement | Out of scope (backend-only) | Out of scope (backend-only) | Out of scope (backend-only) | nas/auth, nas/server | Service implementation | Service unchanged |
| 61 | PostgreSQL persistence, revision UUIDs, media streams and compression | Out of scope (backend-only) | Out of scope (backend-only) | Out of scope (backend-only) | nas/storage, src/server | Storage implementation | Service unchanged |

## Reading the source

- QBoard starts with the NAS account page and a single workspace document. The page state switches among My tasks, My Dashboard, Calendar, Projects, Team feed, module indexes, resource, budget, people and supervisor views. The host injects feature modules into app.js. Input, task and message controls open modal or dock views. Query parameters select project, module, scene, panel, range or task.
- The source inventory includes app, desk, workspace, planning, views, month, company, supervision, production, artwork, studio, studioTools, studioFeed, studio36, dash35, panels, revision, connected, directory, organization, projects35, positions62, files, mood, resources, reader, interactions, conversation, chat, chat35, workflow, play35, suite, office and bridge-entry. Shared editor modules include flow, writer, Board37, Bible39, Angle42, Map46, Labels46, Motion62, anchor39, schedule41, mapLinks51 and sheet40.
- The target keeps its own hash router and scoped records. See [Frontend architecture](FRONTEND_ARCHITECTURE.md) for entry points and [Backend architecture](BACKEND_ARCHITECTURE.md) for outstanding contracts.
