# Studio Desk integration audit and implementation contract

**30 December 2026 · Reference v72.0 · KHP Portal 4.2 at `868c0f0` · Frontend QA**

**Baseline finding at `868c0f0` — partial parity.** Treat a work assignment, a conversation and an editor annotation as separate records. A normal SceneFlow feedback submission can produce a QBoard task without a chat post. A routed Moodboard comment can produce one post in two views without a task. An inline Writer reply can remain in the document even when its parent was shared. Those three differences affect what people see and who may see it.

[Evidence](#evidence-and-scope) · [Checklist](#feature-checklist) · [Matrix](#integration-matrix) · [Findings](#findings-and-reproduction) · [Reference contracts](#reference-client-contracts) · [Portal comparison](#portal-comparison) · [Local specification](#frontend-contract-for-implementation) · [Backend handoff](#backend-handoff) · [Acceptance](#acceptance-and-replay)

> **Implementation update** · See [KHP Portal frontend changes and verification](portal-frontend-integrations.md) for the fixes in the working tree. The measurements and line numbers below describe the original reference and the pre-change Portal. The backend handoff remains a proposal.

## Evidence and scope

| Mark | What was checked | What the result establishes |
|---|---|---|
| **L** | [Hosted Studio Desk](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/), desktop, default Admin profile, separate browser context | Existing records, controls, display and navigation. No test posts, assignments, approvals or uploads were submitted there. Viewing can advance local read markers or trigger normal app synchronization. |
| **B** | Same published JS in a temporary loopback page with synthetic project data, browser-memory replacements for state, module and message requests | UI and client behavior with successful fake writes. Each page starts fresh. No live service or database participated. |
| **R01–R22** | [Offline replay](replay-reference.mjs) of selected, byte-checked host functions, fixed time, stubbed persistence and permissions | All 22 cases matched v72 behavior, including known failures. This exercises the handlers, not the full UI, transport, actual delivery or access enforcement. |
| **C** | Published client code and call sites, including some role-dependent and conditional actions | Implementation exists at the stated entry point. Reachability, data acceptance and final delivery are unverified unless also marked L, B or R. |
| **P** | Local KHP Portal checkout, source, 31 passing targeted tests and separate in-memory probes | Portal behavior only. No inference about a deployed Portal build. |
| **Target** | Recommended behavior for this project | Proposed contract. Differences from v72 are intentional where following it could lose work, leak drafts or change review authority. |

**Persistence boundary.** The reference client requests state and module revisions and posts messages over HTTP. Calling it entirely in-memory would be inaccurate. No server implementation, storage engine, closed-tab worker, multi-device guarantee or durable delivery was verified. The target defined below runs without any backend. There is no implied reload guarantee.

### What the browser showed

- **L1 — Task → SceneFlow.** My tasks showed a drawing-feedback child under shot `2_1`. Its source header read `0:47.37`, its descriptive caption `0:33.70`. Open source carried the feedback ID. The editor selected shot 2-1 at `00:47:09` (minutes, seconds, frames). The SceneFlow Tasks dock showed the same parent and child.
- **L2 — Chat → SceneFlow.** An existing range link named shot `1_3 F` with `at=from=5.291666666666667` and `to=8.5` opened View on that footage at `00:05:07`. Those seven frames agree with 24 fps. Loop termination and frame accuracy on other material were not measured.
- **L3 — One project, three views.** Matched the same three existing post bodies in QBoard Chat, Cutroom Messages and SceneFlow Messages for the ID-qualified project channel. The project label also appeared without the qualifier. Matching text and ordering establish UI correspondence. Stable identity comes from the client model, not a visual comparison.
- **L4 — Reply.** The same first project post opened Thread → Add a reply in Chat. Cutroom Messages → Reply left the general composer in place and logged an exception. No message was sent.
- **B1 — Feedback projection.** Supplied two eligible notes older than an hour, one new note and one draft for `01_010` in the module summary. Tasks showed one group and two unplanned children. Project Messages was empty. The media timeline was intentionally empty. This tests opening the summary, not drawing or uploading a clip.
- **B2 — Card sharing.** Created a freeform note, posted a local root, selected Project and Animation, and posted a second root. Only the second appeared in each feed. An inline Writer reply displayed under the card but generated no reply in either feed. The message chip preview offered Open Cutroom with `source=boardCard%2F…`.
- **B3 — Creating work.** Inspector → Make task → two lines → Group under scene, with Unassigned selected. Both appeared in the inspector and under one parent in Studio → All tasks, outside Mine. The project feed still contained only the B2 share.

### Build identifiers

Host line references in this document refer to [app.js v72.0](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/app.js?v=72.0). Editor bundles are minified. Search for the indicated property names. Hashes are SHA-256 over the original response bodies.

| Client | Digest |
|---|---|
| Host | `47f6626051bc4225cacde3126d0e3250d30501a88cec342d06f49692d12285cc` |
| [SceneFlow](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/flow.js?v=45b8e5f67c039f7e) | `dde4ffc31650217e3569b4f5aa8916d1e450b81832c008c50445f4c2ef1bd4ab` |
| [Writer / Cutroom](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/writer.js?v=151ac84129553802) | `02199b972745ad086e004a8ee50a862eee824eabfb8549d4bd309f60ebfbd4b4` |

## Feature checklist

Each row inventories a user workflow. Evidence applies to the listed surface, with individual outcomes recorded in L1–B3 or the matrix. C-only operations still need interactive sign-off. The inventory covers the reference, including its auxiliary tools. Portal-only HR, attendance and other extensions are outside this comparison.

| Area | Major actions and coverage | Evidence |
|---|---|---|
| SceneFlow · Feedback | Step by frame or note, draw, annotate by text, tags, images or voice, assign, filter, reply, select a range of notes, review or reopen, send selected, finish a session, link existing work | L1, B1, C |
| SceneFlow · View | Play, seek, speed, overlay, full screen, make link, attach shot, open Tasks, Calendar, Messages and notifications | L1–L3, C |
| SceneFlow · Edit and Upload | Create, duplicate and switch sequences, import or match shots, add takes and stages, compare versions, trim, slip, change speed, layer, lift, insert gaps, titles or audio, undo, export, save a copy | L modes, C actions |
| SceneFlow · Storyboard and animatic | Import script or shots, plan panels, draw, layer, add camera/timing, reorder, preview loops, share shot/panel, export, synchronize with edit, view shooting information | C, R20–21 |
| Moodboard · Writer | Scenes, Departments, Step board, Freeform, Planning, Storyboard. Create/manage boards, arrange images, notes, lists, folders, frames, links and production items, pan, zoom, snap, undo, search, discuss and share | L, B2, C |
| Moodboard · live work | Add My tasks, Studio or department lists, filter, inspect jobs, open a task, drag a person onto an eligible task | L list picker, C |
| Moodboard · other entries | Profile → Mood board lists project and standalone boards. Saved personal boards supports folders, aliases, artwork, people and task cards, edges and exports. Embedded board panels also appear in project navigation | L entry, C |
| Cutroom · Script | Open/create screenplay, write, navigate scenes, switch split panels, scene cards, comments, replies, resolve/reopen, compare screenplay, translate, review, reports, coverage, export | L, C |
| Cutroom · Production | Catalog cast, props, locations and breakdown tags, inspect scenes, plan sheets, set shoot order and panel calls, attach art, connect work, set dates/stages, batch tasks, preview storyboard, footage and team information | L, B3, C |
| Cutroom · discussions | Item and page conversations, attachments, project references, message assignment, Post to, Receive from, project dock, mentions, direct picker, task chat | L3–4, B2, C |
| QBoard · My tasks | Mine/Studio, Immediate/Sent/Completed/All tasks, Project/Department, List/Cards/Sheet, sort and display, capture, dictate, bulk plan, nest, assign, estimate, dates, stage, review, schedule and performance panels | L, C |
| QBoard · task details | Overview, Gallery or Artwork, Resources, Chat, parent trail, child tasks, stage steps, source preview, version/gallery comparison, high-res/project files, sketches, deadlines, submission and return | L1, C |
| Chat → Messages | Channels, project and division posts, recent tasks, direct pairs, Activity with threads/mentions/DMs/alerts, replies, reactions, task picker, create from text, pin, search, media, sketch, photo/document and voice, read state, membership and routing | L2–4, B2, C |
| Modules | General, project, department, type/search and list controls, create, open, rename or associate, share/access, duplicate where offered, folders and directories | L, C |
| Projects and Divisions | Create/manage projects, hierarchy and episodes, folders, project members/teams and positions, permission tabs, archive/delete, board, sheet, task, gallery, channel, document and module panels | L, C |
| Calendar | Month/week, Mine/Studio/board scope, department and calendar filters, custom calendars, task/milestone/holiday, drag dates, resize, request changes, undo, shooting markers | L, C, R21 |
| My Dashboard and scores | Monthly delivery, footage by stage/level, calendar, shifts and absences, drill into open/delivered work, score history, compare, rate and export where permitted | L, C |
| Supervisor desk | Workload, ready-for-review queue, stage decisions, deadlines and date/change requests, approve, return, finalize, team delivery and settings | L, C |
| Resources | Search and filter by project/task, pin a message, add links, documents and media, view PDFs, photos and thread assets, open linked work | L, C |
| Expense and budgets | Add expense with receipt, request budget, view budgets, grants, labor, rates and restricted ledger controls. No accounting transaction tested | L menu, C |
| Company & teams | People, divisions, roles, leads, subteams, rosters, project positions, shifts and visibility controls | L, C |
| Import tasks | Import conversation tasks from a `.cutroom` file, update a copy and download. Independent from open-document sync | L entry, C |
| Global and profile | Switch studio profile, personal settings, notifications, search, navigation, Improve feedback, undo and device-specific display settings | L, C |

### Module launcher coverage

The ten quick-create tiles and two full editor choices map to two hosts. A standalone file is represented by a root entry in `db.tasks`, with `parent:''`, `standalone`, `tool42`, `moduleParent`, `dir42` and `inboxFor`. It is excluded from ordinary child-task counts. General in v72 is a workspace entry, unlike Portal's device-local General documents. See host 4585–4658 and Writer `starter42`.

| Launcher | Engine and entry behavior | Expected connection |
|---|---|---|
| SceneFlow, Storyboard, Edit | `flow`, full editor or selected mode | Shot/feedback, link and shooting actions in the matrix |
| Cutroom, Script | `writer`, full editor or screenplay | Items, scenes and document discussion |
| Mood board | `writer` with `board=main` | Freeform placement, item or image discussion and live work |
| Sheets | Writer Documents, structured rows, cells, formulas, wrapping and sort | Document edits alone create no work. Production sheets have separate task controls |
| Word | Writer Documents, select or create starter document and edit text | Document save only unless an explicit action is used |
| Slides | Writer Documents, edit numbered slide titles and text | Same document boundary |
| Studio inventory | Production/Props, catalog items and artwork | Item task, link and discussion actions |
| Picture breakdown | Identify items in a picture, choose items only, tasks only, item tasks or grouped tasks | Explicit choice determines which records are created |
| Organizer | Production/Props, organize captured material and camera-oriented entry | Reuses production item actions. Physical camera untested |

## Integration matrix

The result column describes the reference. The last column defines what an implementation should preserve or correct. “No post” means no new human conversation entry. Activity notices, document comments and task records are counted separately.

### SceneFlow

| ID | Source action | QBoard or Messages result in v72 | Expected state and edge cases |
|---|---|---|---|
| S01 | Save new unlinked clip draft or another author's new clip feedback | No automatic task or post for that note (R01) | Exclude drafts across all entry points. An authorized lead may manually dispatch published work |
| S02 | Publish own clip feedback with default delivery | Wait until age ≥ 3,600,000 ms. At eligibility make a child under a shot group, without chat (B1, R01) | Recheck on save, open and timer. Two notes on one clip give one group and two children. A wait record is not an assignment |
| S03 | Choose Immediately or Manually | Immediate issues on the next eligible sync. Manual suppresses new automatic clip tasks (R02) | A missing creation timestamp blocks both automatic modes. Mode changes must recalculate pending work |
| S04 | Finish session or Send selected | Checklist with per-note owner/team, bulk overrides, supervisor, dates and optional group lead. Group by Shot, Scene or Individual (C, R03) | Finish uses own unsent notes since session start. Selected permits author or lead. Skip already linked items, reject inverted dates and empty selection |
| S05 | Feedback lacks a clip ID | Direct task under project or fallback list even in manual mode. Missing-clip draft bypass reproduced (R04) | Check publication and authority first. Preserve valid project-wide notes and separate them from broken clip links |
| S06 | Edit issued feedback | First matched task updates automatically even when delivery is manual. No second task or message (R05–07) | Preserve renamed task title. Refresh timing, version, difficulty and source snapshot. Removing a source does not silently delete work |
| S07 | Make shot task, link existing task or add a relation | Create from a saved item or bind an editable task. Additional relations do not count as primary assignment (C, R16) | Keep source, project and role. Flush first. Related-only must be visibly different from synchronized |
| S08 | Change linked shot, version or duration | Linked task can follow owner, status, name, scene, shot and seconds. No automatic work for an unrelated clip (C, R11) | Preserve duration overrides and completed durations. Update timing across recuts. Stage changes in the origin alone do not prove stage parity |
| S09 | Reply on feedback | New actor reply goes to feedback task, then clip/group task, otherwise eligible lead-to-owner DM. Other cases can fall through to a department or Studio (R08–10) | Independent of task delay. Require an authorized destination. Keep drafts and ambiguous recipients local. Deduplicate by reply identity |
| S10 | Attach shot, clear, copy or send a moment | Attach stages a reference. Clear drops it. In Make link, plain text copies with the URL. A recognized #thread sends a referenced post (L3, C, R18) | No clip → no attachment. Unknown hashtag → error. Prefer longest recognized thread. Preserve zero and source time |
| S11 | Share frame, range, storyboard or animatic | Chat has a source link or preview. Shared production link carries shot, panel, mode and optional range (L2, R19–20) | Copy with comment makes no post. Require destination to send. Keep range separate from playhead and revalidate against duration |
| S12 | Save story, connect script or publish shooting calls | Story and script views can refresh. Scheduled shots and panel calls create calendar milestones only (C, R21) | Shooting order is independent of editorial order. Reschedule by ID. Clearing destination removes only this scope's markers |
| S13 | Open a feedback task or adjust review in QBoard | Open source selects editor context. Editor load reads back status and owner (L1, C, R05–06) | Handle unavailable item, inactive module, wrong sequence, missing version and revoked rights. A review decision needs user authority |

### Moodboard and Cutroom

| ID | Source action | QBoard or Messages result in v72 | Expected state and edge cases |
|---|---|---|---|
| M01 | Create or move a free card, folder, image or note | Board state and preview only (B2, C) | Do not create project work for layout or an image alone. A linked production item may have its own sync |
| M02 | Post a new free card or image comment with empty Post to | Writer stores local discussion. No QBoard post (B2, R12) | Preserve earlier roots locally. Clearing routes stops later sharing. Check destinations before any attachment upload |
| M03 | Choose Project and Animation and post | One root can appear in both thread views, with item key and source discussion ID (B2, R12) | Do not copy prior comments or duplicate this post per route. Require a precise board/card or image link |
| M04 | Reply inline, or receive a QBoard reply | Writer inline reply remained in Writer. An incoming QBoard reply can be displayed by the item log (B2, R12, R15) | Show whether a reply will be shared. Link shared replies to one root. Resolve out-of-order arrival without replaying the original |
| M05 | Share board, folder, card or picture explicitly | Copy creates a link. Send to an existing thread creates a referenced post (C) | Include board mode, folder and exact card or item/image. Preserve original file revision |
| M06 | Add a live task list or open a job | Reads actual QBoard tasks and progress. My tasks uses scoped work, Studio uses parented tasks and department uses scoped matching teams (L, C) | Visibility filter first. No new work on list creation. Recompute on reassignment, completion and access changes |
| M07 | Drop a linked member onto a task card | Adds a unique assignee, preserves first owner, clears prior team assignment fields, emits Planning and applicable assignment notices (C) | Require editable task and known member. Duplicate drop has no effect. On a legacy personal board, confirm through the planner form |
| M08 | Open a saved personal board or add a module shortcut | Personal card references can follow title, artwork and progress or retain an alias (C) | Navigation and pinning alone create no project message. Personal board identity is separate from shared Writer boards |
| C01 | Add a page annotation, reply, resolve or reopen it | Document thread only (L controls, C) | Do not finalize a task, publish a root or close another item's thread |
| C02 | Assign a message in Writer | Document conversation task and completion map, exported as a Notes item when titled (C) | No automatic QBoard work. Explicit task creation or separate file import is required |
| C03 | Inspector → Make task, one task per line | Optional group plus children, including unassigned work, with item origins (B3, R17) | Check Studio as well as Mine. Multiple jobs can share a source. Select one primary for field sync |
| C04 | Production sheet or picture breakdown → create | Separate or grouped jobs with division/team, dates, owner, cost or hours. Tasks only omits origin. Items only creates no task (C) | Validate saved items and project. If item creation succeeds but task creation fails, retry only missing work |
| C05 | Inspector Connect vs dock Connect existing task | Inspector adds a relation. Dock can establish origin if neither side is already bound, else adds a relation (C, R16) | Do not replace an existing primary. Linking alone does not imply future feedback dispatch is suppressed |
| C06 | Edit an asset's plan, description or art | First primary may update. Eligible initial media can set the task picture. Later additions generate a Concept art Progress post (R16, C) | Planner only. Preserve edited titles. Validate media and deduplicate URL/version. A removed image does not erase history |
| C07 | Discuss a linked asset | Item override, category default or team fallback plus extra destinations. Task ID included if primary exists (C, R13) | Unrouted asset can still create an Item only message in v72. Keep item-only content out of all wider projections |
| C08 | Configure Receive from, or select another outgoing thread | Receive displays matching incoming messages. Changing Post to changes future routes (C, R12, R22) | A subscription cannot authorize or republish content. Do not echo an existing shared root back into the document |
| C09 | Browse scene appearances, linked boards, inherited assets or a Bible | Source, scene and linked shot views use current scope and peer snapshots (C) | Explicit scene mapping takes precedence over ordinal fallback. Renumbering or inherited assets can invalidate a name-based match |
| C10 | Add behind-the-scenes media and build a reel | Build creates a linked standalone SceneFlow entry. Imported media can become timeline clips (C) | An editor entry is not an assigned child. Avoid importing the same media ID again |
| C11 | Import tasks / Update a project copy | File import creates or updates external tasks. Export writes a downloadable copy (C) | Match file name plus title, then external item ID. Rename can fork the import. A changed file does not sync automatically |

### QBoard and Messages

| ID | Source action | QBoard or Messages result in v72 | Expected state and edge cases |
|---|---|---|---|
| Q01 | Use editor Messages or task chat | Project and task conversations read shared messages. A focused item can add context and a linked task (L3, B2, C) | Preserve channel, task and audience. A draft in the dock is not a delivered post |
| Q02 | Reply from Chat or the editor dock | Chat opens a root thread. The hosted Cutroom dock failed on Reply (L4) | Display the same authorized root in both places. Avoid making a new top-level post on missing context |
| Q03 | Post to project, team or direct pair, attach, mention or react | Direct messages excluded from normal channel helpers. Rules, explicit routes and mentions can change public visibility (C, R22) | Distinguish a people mention from an audience. A reaction changes a message, not task state |
| Q04 | Set task Post to / Receive from | Default outgoing routes include project unless personal, plus departments. Receive adds eligible human posts to task chat (C, R22) | Empty outgoing list and absent list have different meanings. DMs must not enter subscribed task feeds |
| Q05 | Message options → Create task from text | Saves an unassigned task from up to 160 trimmed characters, links its ID in `m.linked` (C) | Under eligible source task or personal list. Repeated explicit actions may create more. A network retry must not |
| Q06 | Composer → Find or create task | Selecting an existing reference stages the link. Create saves work before Send (C) | Cancelling the draft can leave the new task. Make this visible and retain correct reference on send |
| Q07 | Submit, approve, return or finalize | Updates task and review records. Return with feedback creates human Feedback. Other transitions create notices (C) | Do not treat Flow status projection as a verified approval. Enforce children, role and revision constraints |
| Q08 | Share, unshare, rename, delete or disable a source | Visibility and labels may change. Historical mentions, route strings or module origins may survive (C, R07) | Resolve references by immutable ID. Hide inaccessible data. Display a missing source without deleting valid work |
| Q09 | Change an asset task's owner, dates, completion or gallery | Writer refresh imports unseen art, conditionally updates matching cells and caches stage/completion for reopening (C) | Preserve local edits and restore the earlier stage on reopen. Do not reshare a picture on readback |
| Q10 | Improve → select UI region → send comment or voice memo | Writes an improvement record and a direct Feedback message to the chosen recipient, with optional capture/audio (C, 1639–1645) | Keep separate from task return feedback and SceneFlow review notes. No automatic work |

## Findings and reproduction

P1 affects audience, review integrity, collaboration or work ownership. P2 affects data quality, navigation or reliability. Severity is a QA judgment. Handler fixtures describe client risks, not proof that any private content was delivered to another user.

| ID | Priority and evidence | Reproduce and observe | Acceptance condition |
|---|---|---|---|
| G01 | P1 · L4, B2 | Open Cutroom → Messages → Reply on a root. No thread appears. Same root works in Chat. Dock renders `chatHistory(list,false,false)` at 3701. The resulting `focusReply` action at 201,353 looks for a reply box that does not exist. A separate click handler at 2444 also treats the dock's `data-side` at 3395 as a navigation toggle and reads `hidden` on null | Open the exact thread once from either surface, show the author and audience, preserve the draft and log no error |
| G02 | P1 · R04, R10 | Inject a draft without a clip in Manual mode under another author. A task is created. Separately, add a new actor reply to an unlinked clip draft as a non-lead. A Studio message is created in memory. Two replies with equal timestamps collapse | All task and reply paths reject drafts before dispatch. Missing private recipient gives a local-only result. Distinct reply IDs survive equal times |
| G03 | P1 · R13–14, C | Clear all routes on a linked asset. The host still emits an Item only message with `postChannels:[]`. Activity All selects non-DMs. In a separate fixture a project-root task match also enters board history despite empty routes | Item-only records stay inside their authorized context. A zero-route share creates no global post or upload. Test with a second account |
| G04 | P1 · R05–06, C | Manually issue already-done feedback, then resync unchanged. Stored task remains In progress and readback returns pending. A later status edit can jump directly to Complete without a finalizer or review notice | Initialize consistently. Preserve actor, authority and review receipts. Show blocked transitions instead of changing approved work silently |
| G05 | P1 · P | In a synthetic Portal desk, create an unassigned Writer task with a different supervisor. The adapter selects the current actor as owner and reads the supervisor as the desk boss. Readback collapses assignees | Retain null, explicit supervisor, all assignees and team routes. Never turn a blank owner into an implicit assignment |
| G06 | P1 · P | Pass unknown task and parent IDs directly to Portal's post adapter. It creates a top-level project post. Reuse the same message ID with edited text and the first payload wins silently. Normal composer validation rejects an unknown reply earlier | Validate again at the write boundary. Reject stale IDs and changed payloads under reused keys. Never widen audience on fallback |
| G07 | P2 · L1, R07, R19–20 | Move a feedback time, change only its version or remove it. Caption stays stale, version-only change is missed, removal leaves work. Pasted `from≠at` loses a regular range. A production link can parse to generic ID `board` despite a valid panel | Display time from the current resolved source, retain historic take and range, and show missing-source state. Use explicit panel/card IDs |
| G08 | P2 · B2, R12, R15 | Post a routed board root, then an inline reply. Only the root crosses over. Deliver a child before its root to the item log and the child disappears. A generic Mood board chip lacks board/card fields | Identify local vs shared replies, tolerate out-of-order delivery and restore precise card focus. Keep explicit board sharing distinct |
| G09 | P2 · R16–17, C | Connect via inspector, edit the item, then compare with an origin-bound task. Only primary follows changes. Two batch jobs with one origin resolve to the first match | Expose primary vs related. Exactly one primary drives projection while every related task remains discoverable |
| G10 | P2 · C, P | Rename a project or introduce a duplicate title. Project channel labels can change. Editor keys omit some dimensions. In a Portal handler probe a second board replaced the first board's wait list for the same actor and scope | Immutable IDs and board-scoped scheduling. Replaying one board cannot remove another board's pending notes |
| G11 | P2 · C | Disconnect after saving the source but before its projection. Flow queues a retry in the open tab. Writer discussion failure shows a warning, and Writer item sync does not check the boolean save result. A schedule failure relies on another change | Expose separate save and delivery states, retain retry identity, verify the repair and never present a queued projection as delivered |

## Reference client contracts

### Architecture and state boundaries

The shell owns `db.tasks`, `db.messages`, routing, the item index, calendar markers and a workspace revision. Editable Writer and Flow mount in same-origin iframes. They call methods on `parent.qStudio`. The host exposes `save`, `boardStatus`, `discuss`, `log`, `linkTask`, `make59`, `boardJobs`, `sendMoment`, `saveStory` and navigation helpers. View access can render a reduced reader. Lead, module enablement, role and position tabs decide which surface appears (90–96, 2921–2927, 3115–3198, 3775–3851). A visible profile switch or button is not evidence of server authorization.

| Boundary | v72 client behavior | QA implication |
|---|---|---|
| Workspace · 16–31, 6105–6107 | GET `/api/state` with optional `known` and `pack` returns `{revision,data}`. A successful empty result triggers seed and save. PUT uses `{revision,data}` and `x-profile`. Guarded polling every 7 seconds | Busy saves may return false. Conflict/failure rolls back or refreshes. Failed load is not permission to replace existing records with seeds |
| Editor · 2946–3054, 3123–3179 | GET/PUT `/api/module?scope=…&kind=<engine>`, using writer, flow or story, optional compact, stream or revisioned parts. PUT `{revision,data}`, `x-base-revision`, optional gzip. Ordered document saves, separate workspace writes | Acknowledged module save can precede failed task sync. Writer 409 requires reconciliation. Never replay the source edit just to repair a projection |
| Messages · 390–425, 3445–3456, 3816–3820, 4090–4097 | Global composer, item share and task chat use POST `/api/message` with a message object. General module dock and Flow reply projection append through workspace save | Different write paths. POST retries a transient error once with the same message ID. Server deduplication remains unverified |
| Media · 59, 3144–3147 | POST `/api/media` before attaching a result. Ordinary uploader checks 16 MiB, editor upload 96 MiB | Limits belong to particular client paths. Upload success alone does not create a post |
| Browser | `localStorage` for profile, read indicators, view preferences and `delivery:<scope>:<actor>`. `sessionStorage` for session cutoff and navigation. Channel drafts and retry jobs in memory. Writer shows Device copy saved. Folder handles may use IndexedDB | Device state can disappear or differ across profiles. A local save label is insufficient evidence of successful sharing |
| Editor coordination · 5768–5855 | Story has its own revision. `BroadcastChannel('cut/'+scope)` carries `writer`, `story` and map updates with before/after revisions. Script changes may realign coverage by block ID | Same-origin tab notification is not durable delivery. Fetch the referenced revision before replacing another view |

### Identity and payloads

The following are the fields used by these workflows. They describe client objects rather than a server schema. Absent optionals, empty strings and empty arrays occur in v72. Times on clips are fractional seconds. Feedback and reply creation values are epoch milliseconds. QBoard message time is ISO UTC. Schedule dates are calendar days.

```ts
type Scope = `p/${string}` | `d/${string}`
type Review = 'pending' | 'done' | 'approved' | 'complete'
type Photo = { url: string, name?: string, filename?: string, type?: string }
type Shot = {
  id: string, category: 'Shots', name: string, shot: string, scene?: string,
  shotCode?: string, start: number, length: number, offset: number, speed?: number,
  owner?: string, status: Review, stage?: string, version?: string,
  url?: string, filename?: string
}
type Feedback = {
  id: string, category: 'Feedback', name: string, created: number,
  author: string, authorId?: string, owner?: string, department?: string,
  status: 'draft' | Review, level?: number, scene?: string, shotCode?: string,
  clipId?: string, shot?: string, version?: string, time: number,
  sourceTime?: number, url?: string, filename?: string,
  replies?: { text: string, author: string, authorId?: string, createdAt?: number }[]
}
type WriterItem = {
  id: string, category: string, name: string, assetKey?: string,
  anchor?: string, anchors?: string[], description?: string, pictures?: Photo[],
  owner?: string, start?: string, due?: string, stage?: string,
  level?: string, plan42?: unknown
}
type Ref = {
  kind: 'writer' | 'flow', scope: Scope, id: string, name: string,
  category?: string, assetKey?: string, link?: string, clipId?: string, flowName?: string,
  version?: string, time?: number, sourceTime?: number, at?: number,
  rangeStart?: number, rangeEnd?: number, shared36?: boolean,
  mode?: string, shot?: string, panel?: string, board?: string,
  boardMode?: string, folder?: string, card?: string, item?: string, image?: string
}
type DeskMessage = {
  id: string, task: string, by: string, text: string, kind: string, time: string,
  channel?: string, board?: string, direct?: [string,string], to?: string,
  postChannels?: string[], sharedChannels?: string[], reply?: string,
  linked?: string[], itemKey?: string, fromAsset?: string, sourceDiscussion?: string, sourceReply?: string,
  reference?: Ref, media?: Photo, photos?: Photo[],
  mentions?: {kind:string, id:string, name:string, scope?:Scope, assetKey?:string}[]
}
```

- **SceneFlow** calls `save({saved,shots,items})`. `saved` is the editor snapshot. Non-spacer shots use active take metadata. Feedback uses its own version, `time = timelineTime ?? sourceTime`, `owner = assigneeId`, `level = difficulty`, and text, joined tag labels or a kind-based fallback for the name. Summaries combine sequences by ID. The directory uses profile names as IDs.
- **Writer** publishes a debounced snapshot roughly 500 ms after an edit, including `{global46,connected:true,inventory:true,rows,boardPreviews,boardTabs,scriptTags,items,update}`. `update` encodes the Yjs document. Selectors include `scene/<rowId>`, `note/<conversationTaskId>`, an asset key or `category/UPPERCASE_NAME`. Previews contain placement ID, board, folder, key, label, position and available image. Retain the actual asset or row ID across renames.
- **Scope** `p/<rootId>` can mean a project or standalone file. `deskProject()` follows a standalone file's `moduleParent` if it resolves. `d/<department>` is a different scope. `qFind` returns the first task with matching `origin.scope`, `origin.kind` and matching source ID, nonempty asset key or `group/Shot/<sourceId>`. `relatedItems` does not satisfy it. Item routing keys are `JSON.stringify([scope,assetKey || id])` without editor kind. Project channels use `Project · <title>` with ` (<id>)` on title collision.
- **Tasks** use independent generated IDs. Quick creation initializes `{id,parent,title,caption,creator,owner,assignees,team,start,due,status:'In progress',priority:2,final:true,supervisor}`. Owner and dates can be empty. Start defaults to due in this path. `origin` copies the item with kind and scope. Enrichment may add scene, shot, seconds, level, stage, description and pictures. Do not equate the copied caption with current source state (949–953, 3055–3063, 3608–3634).

### Dispatch, sync and readback

1. **Save.** The editable Flow host queues the latest document and the earliest outstanding previous snapshot. It runs `qSync` before `deskSyncMedia` on a document save. On load and on the 30-second delayed-mode timer it runs the feedback pass only. A busy host defers 350 ms. Failure backs off from 1.2 seconds to 60 seconds. These timers do not prove delivery after close (3064–3114, 3131–3159, 3177–3179).
2. **Eligibility.** The exact automatic filter is `category === 'Feedback' && (qFind(i) || !i.clipId || qDue(i))`. Only `qDue` checks `(authorId || author) === actor`, non-draft, truthy creation time and immediate or elapsed-hour mode. Project waiting entries are `{scope,by:actor,item}` replaced per scope and actor. Manual selection rechecks unmatched, non-draft and actor/lead eligibility. Finish session uses own notes after `session/<scope><actor>`, inclusive, or all own unsent notes if absent (3260–3305, 3426–3430, 4161–4164).
3. **Grouping.** Find `group/Shot/<clipId>` or `group/Scene/<scene>`, then an existing clip task, then create the parent with a link to the clip. No group key means a direct child of the project/list. One issue per selected feedback ID. Group owner prefers lead, selected owner, then source owner. A created child uses selected owner/team, dates and supervisor. Remove dispatched IDs from waiting.
4. **Update.** Feedback compares only status, name, owner, URL, department and time. A triggered update copies the source into origin, updates available level, shot and scene, preserves a customized title, replaces assignees for a recognized changed owner, and applies nonempty changed department. A changed status or absence from the old summary triggers mapping. Manual issue alone starts at In progress. Source deletion has no inverse handler here.
5. **Linked shot.** Compare name, owner, status, URL, stage, length, start, offset and speed. Preserve origin ID/category, record clip link, scene and shot. Update positive duration to three decimals only when incomplete and previously unset or still equal to the previous duration (4077–4089). Shot workflow and all feedback get status/assignee readback on editor load, with clip iteration limited to the active sequence. This is not continuous bidirectional conflict resolution.

| Flow status | QBoard raw write on a mapped change | Typical display | QBoard → Flow on load |
|---|---|---|---|
| pending | In progress | To plan if owner or due is missing, Assigned if start is future, else In progress | pending |
| done | Submitted | In review | done |
| approved | Approved | Approved | approved |
| complete | Complete | Complete or Finalized by view | complete |
| No distinct Flow revision state | Returned via QBoard Return with feedback | Needs revision | pending, losing the distinction |
| draft | No mapping | Should remain editor-only | Existing links can overwrite draft state on readback |

Normal QBoard transitions (64–65, 550, 2033) are separate. The assignee's Submit control requires a due date. Submission records actor, day and delivery deadline. Supervisor approval records approver. The studio lead finalizes Approved work, or a delegated supervisor can finalize Submitted or Approved work. All children must be complete. Finalization snapshots assignees, supervisor and delivery metadata. Plain Return clears review fields and writes a Status notice. Return with feedback requires a reason, allows a photo, clears review fields and creates a human Feedback message. There is no matching automatic creation of a new SceneFlow annotation from this QBoard message.

### Writer work and conversation routing

- **Task paths.** Host capture (281–305) can give a single source to a group or child, or add a relation if already bound. Inspector and batch `make59` (4280–4343) can set the same origin on several children. `linkTask` adds distinct related keys (3828–3836). Dock linking (4143–4151) checks for an available primary. Batch undo checks unchanged snapshots and rejects untracked children.
- **Fields.** Writer saves refresh the compact item index. Matching planner-editable primaries compare name, stage, start, due, owner, description and pictures. Changed dates may clear, recognized owner replaces assignees, description overwrites caption, nonempty non-Complete stage can map to a custom stage. A new picture URL can produce `{kind:'Progress', text:'Concept art', task, photos, fromAsset}`. Initial eligible pictures may set `profilePhoto` (3614–3634, 3852–3854, 4056–4075). Writer readback restores eligible art and planning fields if still equal to the prior snapshot. `deskCompleted` remembers the earlier item stage/completion to restore on reopen.
- **Discussion keys.** Asset → `assetKey`, free card → `boardCard/<cardId>`, image → `boardCard/image/<imageId>`. Writer stores discussions locally first. Source IDs include `board:<rootId>` or `art:<rootId>`. Page threads such as `script:<rootId>` lack this routing key. Free/image settings are Writer `discussionRouting` entries `out/<key>` and `in/<key>`. Asset destinations use `itemThreads[itemKey]`, then `departmentThreads[JSON.stringify([scope,category])]`, then resolved team or project/Studio, plus distinct `extraThreads[itemKey]` (3608–3613, 3757–3773).
- **Root delivery.** `discuss(key,body,id,images,routes)` requires editable item and ID. The host converts eligible data images before checking the destination. It uses explicit routes if supplied, otherwise inherited non-Item-only routes. First channel or Item only becomes `channel`, all chosen names become `postChannels`. It passes `sourceDiscussion`, `itemKey`, optional task, photos and reference to `deliver`. Empty-route board cards return without sending. An asset may still emit a stored message. On failure, Writer warns that sharing failed (3800–3821).
- **Inbound.** Item history matches authorized human messages by key, scoped ID or asset key, primary task, mention or a previously visited parent. `q.log` omits the mirrored root and merges subscribed, non-direct posts. Writer polls this projection. It does not insert those posts into the document. Raw reply order matters (3687–3695, 3800–3805).
- **Flow reply.** Filter replies by actor, `createdAt >= deskOpened` and absence of the same timestamp under the previous feedback. Deduplication key is `scope + '/' + feedbackId + '/' + createdAt`. Append a Message with feedback reference and task team, department or Studio channel. A lead replying without a task to another owner adds a direct pair. It does not set `reply` to a QBoard root. Missing timestamps are skipped. See G02.
- **Chat.** A QBoard reply points at the root in `reply`. Task links include the current and parent `task`, `linked[]` and Task mentions. Explicit routes override the ordinary channel. Replies inherit parent routes when omitted. Rules, keywords and department tags can add `sharedChannels`. DMs are excluded from channel routing. `@person/team`, `#thread`, `!item/project/folder`, `%task` resolve by displayed names in the desk. Update, Comment, Feedback, Progress, Message and empty kind count as human. Other kinds normally appear as notices (343–380, 1000–1043, 2000–2014, 2358, 3704–3738, 5553–5558).

### Navigation contract and time units

| Entry | Example with synthetic IDs | Behavior or limit |
|---|---|---|
| QBoard task | `/?task=T4` | Resolve current user's visible task. Origin Open source uses the link override or source ID |
| Feedback | `/?module=flow&scope=p%2FP&source=F1` | Resolve feedback and current placement by source frame and version. A missing or inactive sequence can make it unavailable |
| Frame/range | `/?module=flow&scope=p%2FP&source=C1&at=3&from=3&to=5` | Standard editor uses `at` or clip start and optional `to`. Pasted-link resolver retains range only if `from===at` and end fits the cut. It allows `at===clipEnd` while playback is half-open |
| Animatic | `/?module=flow&scope=p%2FP&source=&shared36=1&mode=animatic&shot=S1&panel=P1&from=1&to=4&at=2` | Production links preserve panel, shot and independent playhead. Prefer panel, then shot. Out-of-range playhead falls back to start |
| Cutroom | `/?module=writer&scope=p%2FP&source=scene%2FR1` | Resolve row anchor or asset. Inherited items need their owning document |
| Moodboard | `/?module=writer&scope=p%2FP&source=&shared36=1&board=main&boardMode=Freeform&folder=D1&card=K1` | Explicit share can target a placement. Generic discussion preview only carries `source=boardCard/…`. Exact card focus from that generic link is unverified |

For a cursor moment, select the top visible clip on `start <= at < start + length`. Use `sourceTime = offset + (at - start) * speed`, default offset 0 and speed 1. A gap with no matching clip returns no reference. A pasted regular URL must match the current origin, enabled scope, supported kind and item. Production links take a different parser path. Copying alone makes no post. Opening Share with a shot also attempts a clipboard write before Send (5898–5901). See 3336–3362, 3468–3491, 3732–3739, 4346–4372 and 5857–5906.

## Portal comparison

Paths are relative to `portal/`. These observations describe the audited checkout before the frontend changes.

| Area | Portal at `868c0f0` and remaining gap | Source |
|---|---|---|
| Host and storage | Static demo intercepts selected requests with IndexedDB `khp/browser-demo/v1` or a temporary fallback. A failed established write can return 507. Desk overlays separately use `khp/qboard/v2/preview` or `protected/<id>`. Reopening in the same origin/profile can retain some state. No shared durable service inferred | `demo-client.mjs:1–50`, `desk-local.jsx:35–80`, `qboard-store.mjs` |
| Frames | Parent sends `{type:'khp:threads',project,posts,jobs,teams}`. Host checks origin, source and project. Return messages include `khp:inbox`, `khp:task`, `khp:card`, `khp:navigate`. Local modules skip project thread synchronization | `studio/pages.jsx:31–116`, `studio/host.js:35–80` |
| Scope and routes | `portalBoard` narrows origin matching but older unqualified records may match. `#/SceneFlow/P/B`, `#/Cutroom/P/B` or `#/Storyboard/P/B` support an encoded selection suffix. Reader identity is rebuilt locally. Malformed selection can open the board without focus | `studio/routes.mjs:3–90`, `studio/source/src/suite.js:45–70` |
| Flow | Similar timing and grouping, stronger draft rejection. No-clip non-draft still bypasses the timer. Reply deduplication includes board, actor and reply ID or time. Eligible DM or linked task only. Missing recipient stays local. G04 and G10 still apply | `module-threads.mjs:188–200`, `studio/delivery.mjs:4–66`, `studio/source/src/connected.js:509–532` |
| Cutroom | Explicitly routed shares wait for flush and use stable delivery IDs. Failed shares remain in a tab queue. Shared Writer replies can cross back to the original root. Dock requests actual reply actions and restricts the side toggle to navigation buttons (also see `studio/source/src/artwork.js:78`). Item-only sends are blocked in normal composition | `studio/source/src/connected.js:99,189–267`, `studio/delivery.mjs:71–103`, `module-threads.mjs:202–222` |
| Project Moodboard | Board only on entry. Project Messages shares selected new comments. Card routes use a text suffix `#/Moodboard/<project>/<board>/<card>?discussion=<id>` and board/file links. The root key is `board-discussion/<board>/<thread>`. Losing the suffix risks losing card focus. Ordinary Writer item synchronization is skipped for `portalMood` | `studio/host.js:177–224`, `module-threads.mjs:226–271`, `studio/source/src/suite.js:144` |
| Audience | Editor thread labels can filter **one project post**. They are not independent department delivery or private access boundaries. Send to teams explicitly creates separate team copies. DMs use a sorted pair channel. Do not promise identical v72 channel audiences | `studio/records.mjs:721–804`, `message-tools.jsx:270–322` |
| Messages and identity | Adapter maps Studio keys to Portal task/post IDs. Legacy matching may use a prefix or unique author/time/text. Composer rejects missing roots, lower-level adapter may drop stale associations (G06). Portal Make task prefills a form with a 100-character title and body. No equivalent automatic original-message back-link was found | `module-threads.mjs:87–180`, `studio/records.mjs:721–804`, `message-tools.jsx:423–437` |
| Work and review | Maps Portal phases/review into desk status. Editor Approved does not grant Portal approval. Active review blocks conflicting phase changes. Hierarchy and some fields are Studio metadata. Unassigned and supervisor readback need correction (G05). Source reference deduplication by document/scene/clip can collapse separate feedback | `studio/records.mjs:487–493,588–612,821–965` |

## Frontend contract for implementation

**Target design.** Use a single in-memory workspace store with normalized records, stable IDs and selectors for Tasks, Messages, item history, the timeline and Calendar. Editors own their document content. QBoard owns assignments and review decisions. Messages owns threads and audiences. Apply one command once, then notify every view from the resulting records. A render, a copied URL, a change of filter or a readback event must never create work.

### Command vocabulary

This is a proposed TypeScript boundary for the local reducer and future API. It replaces implicit name matching and ad hoc snapshot diffs at the boundary. It is separate from the v72 wire shape above. A client can generate UUIDs once per user intent. IDs below are opaque strings. Each command is bound to one workspace and authenticated actor. `projectId:null` is allowed for a personal document or workspace-level conversation. A personal document can only be shared after an explicit authorized project association.

```ts
type Id = string
type Day = string                         // YYYY-MM-DD
type Media = {fileId:Id, versionId:Id}
type Point = {
  engine:'flow'|'writer'|'story', documentId:Id,
  entity:'feedback'|'clip'|'scene'|'asset'|'card'|'image'|'shot'|'panel'|'document',
  entityId:Id, revision:number, assetId?:Id, rowId?:Id,
  boardId?:Id, cardId?:Id, imageId?:Id, folderId?:Id, boardMode?:string,
  sequenceId?:Id, clipId?:Id, takeId?:Id, sceneId?:Id, shotId?:Id, panelId?:Id,
  media?:Media, mode?:'edit'|'view'|'feedback'|'storyboard'|'animatic',
  atSec?:number, sourceSec?:number, range?:{fromSec:number,toSec:number}
}
type Plan = {
  title:string, ownerId:Id|null, assigneeIds:Id[], teamId:Id|null,
  departmentId:Id|null, supervisorId:Id|null, start:Day|null, due:Day|null,
  description?:string, stageId?:Id|null, seconds?:number, hours?:number,
  level?:number|string, costMinor?:number, currency?:string
}
type State = 'in_progress'|'submitted'|'approved'|'returned'|'complete'
type Policy = 'immediate'|'after_1h'|'manual'
type Audience =
  | {kind:'channels', channelIds:Id[]}
  | {kind:'direct', memberIds:[Id,Id]}
type Grouping = 'shot'|'scene'|'individual'
type Note = {
  source:Point, authorId:Id, createdMs:number, status:'draft'|Review,
  anchor:'clip'|'project', plan:Plan
}
type Post = {
  text:string, media:Media[], taskId:Id|null, linkedTaskIds:Id[],
  mentions:{kind:'person'|'team'|'department'|'thread'|'task'|'source',id:Id}[],
  source:Point|null, discussionId:Id|null
}
type Call = {source:Point, day:Day, startMinute:number, durationMinutes:number,
             sequence:number, title:string, thumbnail?:Media}
type Action =
  | {type:'delivery.set', documentId:Id, policy:Policy}
  | {type:'feedback.save', note:Note}
  | {type:'feedback.dispatch', documentId:Id, reason:'timer'|'finish'|'selection',
     entries:{feedbackId:Id,revision:number,overrides:Partial<Plan>}[],
     group:Grouping, groupOwnerId:Id|null, sessionStartMs?:number}
  | {type:'feedback.reply', source:Point, replyId:Id, createdMs:number,
     text:string, draft:boolean, recipientId:Id|null}
  | {type:'source.update', source:Point, patch:Partial<Plan>,
     review?:Review, pictures?:Media[]}
  | {type:'source.remove', source:Point}
  | {type:'work.create', rows:{rowId:Id,source:Point|null,plan:Plan}[],
     parentTaskId:Id|null, groupPlan:Plan|null, fromMessageId:Id|null}
  | {type:'work.link', taskId:Id, source:Point, role:'primary'|'related'}
  | {type:'work.plan', taskId:Id, patch:Partial<Plan>}
  | {type:'work.review', taskId:Id, verb:'submit'|'approve'|'return'|'revise'|'finalize',
     reason:string, media:Media[]}
  | {type:'routes.set', target:Point|{taskId:Id},
     postTo:Id[]|null, receiveFrom:Id[]}
  | {type:'discussion.add', source:Point, discussionId:Id, commentId:Id,
     parentCommentId:Id|null, text:string, media:Media[], share:boolean}
  | {type:'message.send', post:Post, audience:Audience}
  | {type:'message.reply', rootId:Id, text:string, media:Media[], commentId?:Id}
  | {type:'schedule.replace', documentId:Id, calendarId:Id|null, calls:Call[]}
type Command = {
  schemaVersion:1, commandId:Id, workspaceId:Id, projectId:Id|null, actorId:Id,
  expectedVersion:number, issuedAt:string, action:Action
}
type Change = {
  type:'feedback.saved'|'dispatch.scheduled'|'dispatch.cancelled'|'dispatch.completed'|
       'source.updated'|'source.removed'|'task.created'|'task.changed'|'task.linked'|
       'review.decided'|'discussion.saved'|'message.created'|'message.linked'|
       'routes.changed'|'delivery.changed'|'schedule.replaced'|'notice.created',
  entityId:Id, version:number, operation:'upsert'|'tombstone'
}
type Receipt = {
  commandId:Id, workspaceVersion:number, eventId:Id, committedAt:string,
  changes:Change[], disposition:'applied'|'queued'|'local_only'|'no_change'
}
```

`Review` is defined in the reference types. Use numeric seconds, including zero, and finite nonnegative epoch milliseconds. ISO timestamp strings use UTC. Business dates use the configured studio timezone, initially Asia/Dhaka. Reject nonfinite values, invalid dates and reversed intervals. Omitted patch keys preserve existing values. Null clears only nullable fields. Use integer minor units with a currency when storing cost.

### Reducer rules and ownership

| Input | State transition and emitted changes | Reject, suppress or recover |
|---|---|---|
| `delivery.set`, `feedback.save` | Record policy by actor and document, default after_1h. Save note. New published eligible note → pending, queued until creation + 3,600,000 ms, or issued immediately. Emit delivery.changed, feedback.saved and applicable dispatch/task changes | Draft → editor-only, cancel pending work. Require the correct author for automatic delivery. Explicit project anchor can issue directly after eligibility. Missing clip for a clip anchor → unresolved |
| `feedback.dispatch` | Validate every selected source and revision. Resolve an existing primary before creating. Reuse one group per stable shot/scene or eligible clip task. Upsert one child per feedback, remove waiting row. Emit task.created/changed, task.linked and dispatch.completed | Timer must recheck time, author and current policy. Finish requires own session, selection allows authorized lead. No partial assignment on invalid plan. Replayed IDs return previous results |
| `feedback.reply` | Save the local reply. New published reply from the actor → feedback task, clip primary, or confirmed eligible owner pair. Emit discussion.saved and optionally message.created | Never infer Studio as a fallback. Suppress drafts, old snapshot echoes and self-DMs. If a previously intended destination disappears, stop and show a retryable error |
| `source.update`, `source.remove` | Refresh origin revision, links and media. Patch eligible primary fields only, under the rules below. Tombstone removed source, cancel its waits and show Source unavailable on retained work | Ignore older revisions and duplicate media. Preserve customized title, locked duration, approved work and user comments. Never reuse a deleted source ID |
| `work.create`, `work.link` | Create parent if requested and rows in order. Distinguish source-less tasks, related items and the primary. A conversion from a message writes the source link both ways. Emit task.created/linked and message.linked as needed | Reject cycles, ambiguous primary, wrong project or inaccessible message. Repeated explicit creation with a new command can create additional related work |
| `work.plan`, `work.review` | Apply authorized plan changes. Review updates state, appends an immutable decision and associated notices or revision feedback. Refresh editor read models without generating a new user action | Shape and permission checks at the reducer and future API. Return with reason requires text. A source edit cannot manufacture approval |
| `routes.set`, `discussion.add` | Save explicit post routes independently from receive subscriptions. Append a local comment. A shared root resolves destinations once and writes one message plus memberships. Shared inline reply reuses an existing shared root | `null` inherits, `[]` disables. No share on a zero-route or local-only action. Never backfill prior roots. If routes changed, require an explicit choice before sharing to a different audience |
| `message.send`, `message.reply` | Root gets one stable message ID. Reply inherits original audience, project and task after revalidation. Store optional comment correlation. Project to authorized task, item and inbox views by ID | No destinations, invalid member, stale root or task → reject. Never silently create a new root. Missing older events remain buffered for readback |
| `schedule.replace` | Replace calls only for that story document, one per shot or panel. Reuse marker IDs across date/calendar changes. Emit schedule.replaced | Null calendar requires empty calls and clears publication. Reject duplicate subjects, out-of-day times or missing calendar rights |

**Task fields.** Store a separate snapshot of the last projected name, duration, planning fields and revision. Apply source changes only to fields that still equal that snapshot unless the operator confirms an override. An explicit null owner preserves unassigned work. If set, owner must occur in unique assignees. Keep supervisor distinct. Numeric level must survive round trip. Picture additions use unique file versions. A new Concept art event references the task and file, without granting additional access.

**Review rules.** Initialize the proposed state using the mapping above, then apply the same authorization and prerequisite checks as a manual transition. A new task requesting an unavailable state stays in progress with `review_requested` metadata and a visible reason. Store requested status separately from accepted state. Changes to submitted work cannot erase an active review. Return and revise reopen display as pending in Flow with a separate revision-requested indicator where applicable.

**Audience.** Resolve project, division and team channels by ID. Apply the intersection of current membership, source visibility and task visibility on read. A project-visible labeled post and a team-restricted post are different choices. Show the actual recipients before Send. Label filters and Receive from never grant access. For a direct pair, require two distinct eligible people including the actor. Do not derive destinations from free text without resolving and previewing them. Keep the reference's local reply behavior as the default for document-only conversations. For Portal's shared-reply extension, require a visible share choice and a valid unchanged audience.

**Navigation.** Resolve workspace → project → document → source → version under the reader's current profile. Do not switch actor from a URL. Preserve the original selection separately from the resolved playhead. For a recut, locate the same take and frame first, then compute `start + (sourceSec - offset) / speed` for positive speed. Validate finite `0 ≤ fromSec < toSec ≤ duration`. Seek within that interval, otherwise start at its beginning. Use a visible missing-version state when the historical take is unavailable. Do not silently substitute another take, board or person.

### Worked example

Assume the seed contains project P, editor document D, clip C1, take V1 and eligible users A and B. The default policy is after_1h. Versions below are illustrative. A fake clock makes the cutoff deterministic.

```json
{
  "schemaVersion": 1, "commandId": "cmd-17", "workspaceId": "W", "projectId": "P",
  "actorId": "A", "expectedVersion": 40, "issuedAt": "2026-12-30T06:00:00Z",
  "action": {
    "type": "feedback.save",
    "note": {
      "source": {"engine":"flow","documentId":"D","entity":"feedback","entityId":"F1",
                 "revision":1,"clipId":"C1","takeId":"V1","atSec":3,"sourceSec":9},
      "anchor":"clip","authorId":"A","createdMs":1798610400000,"status":"pending",
      "plan":{"title":"Check shadow","ownerId":"B","assigneeIds":["B"],
              "teamId":null,"departmentId":null,"supervisorId":"A","start":null,"due":null}
    }
  }
}
```

At version 41 expect one feedback, one pending job, zero new tasks and zero posts. At 06:59:59.999 UTC nothing is due. At 07:00:00 UTC issue the following command, provided a visible editor or an explicit test tick runs.

```json
{
  "schemaVersion":1,"commandId":"cmd-18","workspaceId":"W","projectId":"P",
  "actorId":"A","expectedVersion":41,"issuedAt":"2026-12-30T07:00:00Z",
  "action":{"type":"feedback.dispatch","documentId":"D","reason":"timer",
            "entries":[{"feedbackId":"F1","revision":1,"overrides":{}}],
            "group":"shot","groupOwnerId":null}
}
```

At version 42 expect one new group G on C1 and one child T with `parent=G` and primary origin F1. The task is in progress, displayed To plan because due is missing. No pending job or human message remains. Retrying cmd-18 returns the original receipt and task IDs even after the workspace reaches version 42. A different command racing for F1 must resolve the same primary or report a version conflict.

### Examples for item, card and message adapters

Each action below goes into its own Command envelope with a fresh command ID and the last accepted workspace version. For this example, A has access to both named channels. If the Portal adapter supports project labels only, it must disclose that audience and obtain a project share intent before sending. A requested restricted team delivery cannot silently become a labeled project post.

```ts
const sceneRef: Point = {
  engine:'writer', documentId:'D2', entity:'scene', entityId:'R1',
  rowId:'R1', revision:7
}
const cardRef: Point = {
  engine:'writer', documentId:'D2', entity:'card', entityId:'K1',
  boardId:'B1', cardId:'K1', folderId:'F2', revision:8
}
const actions: Action[] = [
  {type:'work.link',taskId:'T8',source:sceneRef,role:'primary'},
  {type:'source.update',source:{...sceneRef,revision:8},
   patch:{title:'Exterior, night',due:'2027-01-05'}},
  {type:'routes.set',target:cardRef,postTo:['project-P','team-animation'],receiveFrom:[]},
  {type:'discussion.add',source:cardRef,discussionId:'Dsc1',commentId:'N1',
   parentCommentId:null,text:'Use the amber version',media:[],share:true},
  {type:'message.reply',rootId:'M1',text:'Approved for lighting review',media:[]},
  {type:'message.send',audience:{kind:'direct',memberIds:['A','B']},
   post:{text:'Check these two seconds',media:[],taskId:null,linkedTaskIds:[],
         mentions:[],discussionId:null,source:{
           engine:'flow',documentId:'D',entity:'clip',entityId:'C1',revision:3,
           clipId:'C1',takeId:'V1',sequenceId:'SQ1',atSec:3,sourceSec:9,
           range:{fromSec:3,toSec:5}
         }}}
]
```

T8 must already exist and both sides of the primary link must be free. Its eligible fields change without creating a task. Assume the fourth receipt's message.created ID is M1. The root has two memberships and one source. The fifth action adds a single reply under M1. Its text has no review effect. The last action creates an independent direct post, with zero additional tasks or channel memberships. The adapter must use the actual ID returned by the fourth receipt in place of the illustrative M1.

### Session, failure and replay behavior

1. Load a fresh fixture into maps keyed by stable ID. Keep a separate actor-scoped preference map, a pending dispatch map, an idempotency ledger and an event buffer. A single pure reducer accepts a command plus clock and returns the new state and receipt. Publish only after validation succeeds.
2. Validate identity and membership, then look up `(workspaceId,actorId,commandId)` before comparing versions. Same canonical command → original receipt, no extra event. Different content under the same key → conflict. Enforce business uniqueness as well as request deduplication. On a stale independent command reload the affected records, recompute and ask for a new explicit decision when intent has changed.
3. Use an injected clock. Recheck on save, policy change, mount, resume and every 30 seconds while an editable view is open. Deliver on the first eligible tick. A closed page does no work. A memory-only reload loses pending jobs, receipts and edits. Optional local snapshots must have an explicit version, scope, migration, storage error path and reset. Rehydrate the queue and receipts together or mark them unavailable.
4. If separate adapters are required, record source success independently. Show Saved locally, Delivery pending, Delivered, or Delivery failed with a scoped Retry. Retry only the failed projection using the same command identity. A permanent authorization or validation failure needs a new decision. Never convert a failed DM into a channel post.
5. Consumers remember event IDs and the last workspace version. Apply all changes in a receipt together. Ignore duplicates, fetch gaps, buffer unresolved roots and request a fresh authorized snapshot when history is incomplete. Restore focus and preserve unsent text. Do not call editor-save handlers while applying a readback.

## Backend handoff

These are proposed interfaces and constraints. No service, migration, webhook or deployment was added. An in-memory implementation should satisfy the same tests using a fake clock and a local event bus.

### API and events

| Interface | Minimum behavior |
|---|---|
| `GET /v1/workspaces/{w}/snapshot?projectId=P` | Return `{workspaceVersion,serverTime,permissions,documents,sources,tasks,links,conversations,messages,routes,dispatches,markers}` scoped to the reader. Return opaque media references only for authorized files |
| `GET /v1/workspaces/{w}/documents/{d}?revision=n` | Return `{id,projectId,engine,revision,content,items,shots}`. Support a compact index, pinned revisions and revision-safe chunking for large snapshots |
| `PUT /v1/workspaces/{w}/documents/{d}` | Body `{commandId,expectedRevision,content,actions}`. Actions are a list of the typed Action objects above for this document. Compare document revision, commit content and enqueue projections atomically. Return `{revision,receipt,pendingProjectionIds}`. A projection retry must not create another document revision |
| `POST /v1/workspaces/{w}/commands` | Body Command. Require `Idempotency-Key` equal to commandId. Derive actor from the session and reject a conflicting actor or workspace. Validate authority, relation IDs, membership and expectedVersion. Return Receipt with 200 or 202 for queued handling |
| `GET /v1/workspaces/{w}/messages?conversationId=C&rootId=M&cursor=…` | Page by stable cursor with root, reply IDs, task/source references and recipient-appropriate visibility. Root ID optional. Return tombstones for deleted ancestors where allowed |
| `POST /v1/workspaces/{w}/media` | Validate type, ownership and size, create a versioned file reference. Request key prevents duplicate attachment creation. Expire unused staged media. Recheck rights at download |
| `GET /v1/workspaces/{w}/events?after=v` | Return ordered receipts and a next cursor, or stream them over SSE. A filtered stream must advance a safe cursor across hidden events. Never include another audience's text in a gap notification |
| `GET /v1/workspaces/{w}/sources/{id}/resolve?revision=n` | Return accessible locator, original version and current resolution, or unavailable. Deep links never grant permission |

Return `{code,commandId,retryable,currentVersion?,field?}` on failure. Use 400 for malformed payload, 403 for denied action, 404 for unavailable or intentionally hidden sources, 409 for stale version, duplicate primary or key-content mismatch, 422 for invalid date, audience, range or state transition, and 503 for a transient outage. A failed transaction must leave no partial task, delivery or notice. If the source was already committed, retain the failed projection and report it independently.

**Transactional outbox.** Commit business rows, receipt and one outbox event in the same transaction. A dispatch worker claims due jobs by lease, rechecks the note revision, actor, policy and existing link, then creates or updates work atomically. Uniqueness protects against timer/worker/manual races. Retry transient failures with bounded backoff, track attempts and last error, and provide operator replay for failed work. Only a deployed, monitored worker can support a closed-tab guarantee.

**Webhook contract.** For opted-in consumers, POST `{schemaVersion:1,workspaceId,projectId,actorId,receipt}` to the approved endpoint after commit. `receipt.changes[].type` is the event vocabulary above. Include stable event ID and timestamp headers and a verified delivery signature. Send IDs and versions by default. Consumers fetch authorized details, deduplicate by event ID, process changes in workspace order and acknowledge after durable handling. Delivery can repeat. Retry timeouts, 429 and 5xx with the same ID. Quarantine permanent failures. Suppress echo to the originating reducer. No webhook is required in the local build.

### Relational requirements

Every workspace-owned table needs a workspace key. Composite foreign keys must keep projects, source documents, users, channels, tasks and file versions in the same permitted scope. Use generated immutable IDs, revision counters, UTC audit timestamps and soft deletion for referenced entities. The constraints below describe minimum logical tables, independent of database vendor.

| Entities | Foreign keys and invariants |
|---|---|
| `workspace`, `user`, `membership`, `project`, `project_member`, `team`, `team_member`, `module_grant` | Unique membership per user/scope. Model role, team and view/edit grants separately. Names are mutable. Store user IDs for owner, supervisor, creator, actor and reviewer |
| `document`, `document_revision`, `source`, `source_alias` | Document → workspace, optional project, owner, engine. Unique revision per document. Source → document, unique (document, entity type, external ID). Aliases map legacy IDs within a document. A rename retains the same source |
| `scene`, `asset`, `board`, `placement`, `picture`, `sequence`, `clip`, `take`, `panel`, `file_version` | Typed source IDs. Placement → board and optional asset/image. Clip → sequence, take → clip and file version. Panel → story shot. Preserve original placement and active take separately. Enforce valid intervals and existing file versions |
| `feedback`, `feedback_reply`, `dispatch_policy`, `dispatch_job` | Feedback → source, author, optional assignee, clip and take. Require clip and take for clip-bound published notes. Reply → feedback and author, with stable ID. Policy unique per actor/document. At most one active job per feedback. Store due time, revision, lease and attempts |
| `task`, `task_assignee`, `task_source`, `task_group`, `review_decision` | Task → project or personal owner, optional parent task, team and supervisor. Reject cycles. Unique task/person, task/source pair, one active primary per source and at most one controlling primary per task. Unique group by document, grouping kind and stable subject. Keep source snapshot, overrides, requested review and append-only decisions |
| `discussion`, `comment`, `discussion_delivery` | Discussion → source. Comment → discussion, author and optional parent in same discussion. Delivery → comment and message. Unique shared root per discussion and audience policy, one mirrored message per comment. Record local-only intent independently |
| `conversation`, `conversation_member`, `message`, `message_route`, `message_task`, `message_source`, `message_media` | Message → author, canonical conversation, optional root in the same conversation. Unique direct pair by sorted user IDs within workspace. Unique message/route, message/task and message/file-version joins. Multiple routed views share one message. Replies cannot widen the root audience |
| `route_preference`, `subscription`, `read_cursor`, `notification` | Store inherit vs explicit-empty mode. Separate inbound subscriptions from post destinations. Scope per-user cursors by conversation. Dedupe notices by recipient, cause and type |
| `calendar`, `shoot_call`, `marker` | Call → story document, shot or panel and calendar. Unique current marker per (document, subject type, subject ID). Store day, minutes, time zone and shoot order independently. Moving calendars retains logical identity |
| `id_map`, `command_receipt`, `outbox`, `consumer_inbox` | Map (workspace, engine, document, type, external ID) to one internal ID. Unique actor-scoped command key with canonical payload fingerprint and receipt. Unique event ID and workspace version. Unique consumer/event pair |

Never reuse one origin pointer for every task associated with a shared asset. On import, select a primary explicitly and preserve other relations. On deletion, retain task and review history, remove queued jobs, hide unavailable previews and keep historical links as tombstones. Reassignment, membership loss and deleted parents must invalidate affected caches and subscriptions without revealing previously inaccessible content.

## Acceptance and replay

### Reproduce the measured results

Run the companion from this directory with Node 22 or newer. It reads an unmodified host bundle, verifies its digest and executes selected functions against synthetic objects. It makes no HTTP requests. The optional first command fetches only the public JS asset. Use a retained original if the hosted bytes have changed. A hash mismatch stops the run.

```powershell
$bundle = Join-Path ([IO.Path]::GetTempPath()) ("studio-v72-" + [guid]::NewGuid() + ".js")
Invoke-WebRequest -UseBasicParsing -Uri "https://kazi-house-studio-desk.kazihouse123.chatgpt.site/app.js?v=72.0" -OutFile $bundle
node .\replay-reference.mjs $bundle
```

Expected at the pinned build — **22 passed, 0 failed**. These are characterization tests. A case titled “gap” passes when the documented defect reproduces. Other cases also capture differences that the target should correct. The replay stubs successful saves, simplified delivery and role checks. It does not exercise UI, server validation, timers in real time, full editor serialization or persistence. B1–B3 used a separate temporary browser fixture.

From the Portal repository root, run the separate existing suite.

```powershell
node --test portal/studio.test.mjs portal/module-integration.test.mjs portal/module-threads.test.mjs portal/creative-links.test.mjs
```

Measured at `868c0f0` — **31 passed, 0 failed**. This covers core model and adapter behavior with sample accounts, including media, roles, deep links, revision conflicts, threads and calendars. G05, G06 and G10 include supplemental in-memory probes outside those 31 tests. To repeat them, use the sample project from `portal/studio.test.mjs` with user `th`, project `head`, script `head-script` and flow `b2`.

- For G05, save a new Writer task with origin `scene/scene-1`, empty owner, and a supervisor different from the actor. Compare `studioDesk` before and after `saveDesk`, including owner, assignees and supervisor.
- For G06, call `postMessage` on that synthetic context with `{id:'staleQa',text:'Test only',task:'missingQaTask',parent:'missingQaRoot'}`. Inspect the new post's project, parent and task. Repeat with the same ID and different text.
- For G10, call the Flow host's `qSync` in delayed mode for two board summaries in the same scope as the same author. Supply a different fresh clip note on each. Compare `feedbackQueue` before and after switching boards.

### Target release gates

Run against a disposable project with two editors A and B, one lead L, one excluded user X, two documents that reuse local IDs, a known clip with two takes, and a card with a distinct image ID. Count persisted **logical** entities in the chosen test store, including hidden or unplanned work. Check UI visibility separately. These are pending target acceptance tests.

| Test | Action | Required observation |
|---|---|---|
| T01 · S01–05 | Run the worked example, then manual and immediate modes. Repeat across two boards. Race Send with a timer, replay the receipt | One eligible child per note, correct parent count, no queued duplicate, no cross-board loss, no automatic post |
| T02 · S05, S09 | Submit draft, linked draft, draft without clip, missing owner, self-owner, invalid recipient and equal-time replies with distinct IDs | No draft work or broad fallback. No invalid DM. Both distinct eligible replies retained. Repeat delivery adds zero |
| T03 · S06–08, Q07 | Edit a title, recut, change take only, clear owner, override duration and attempt an unauthorized approval. Submit, revise, resubmit, approve and finalize with incomplete then complete children | Stable task ID, preserved override, valid source version, no silent reassignment. Only authorized transitions produce receipts. No feedback loop |
| T04 · S10–13 | Copy, attach then cancel, send tagged moment, try unknown tag, reopen at zero and nonzero range, change sequence, remove original take | No post until Send, exactly one afterward. End-exclusive playback, correct panel and take or explicit unavailable state |
| T05 · M01–05, C07–08 | Add local root, choose two destinations, share a second root, reply from each surface, clear routes, subscribe to a third feed and deliver child before root | One shared root, old notes remain local, one shared reply per intent, no echo. Cleared routes and subscriptions never publish. Reply opens the correct composer |
| T06 · M06–08, C01–06, Q09 | Create two scene jobs, link another, assign member twice, sync pictures, resolve a page comment and complete/reopen the primary | One primary, all relations visible, no duplicate assignees or picture posts. No page-driven status change. Correct stage and owner after reopening |
| T07 · C09–11, S12 | Renumber scene, repeat import, republish shot and panel, move the calendar, clear destination | Explicit mapping survives renumbering. No duplicates on retry. Other projects' calls remain. Schedule changes add no tasks or chat |
| T08 · Q01–06, Q10 | Convert a post, retry, cancel a separate composer, reply with a stale parent, open direct thread as X, test UI feedback in a mock | Back-link survives conversion, no duplicate on retry. Stale reply fails. Excluded user sees no body, existence hint, media or unread count. UI feedback remains direct |
| T09 · Q08 | Rename channels, duplicate project titles, revoke access, delete card or source, replay old and out-of-order events | No identity changes, lost replies, orphan assignments or unrestricted previews. Deleted links show unavailable to otherwise authorized readers |
| T10 · All | Simulate source success then projection failure, timeout after commit, storage full, conflicting editors, offline reload and browser close | Durable result never claimed by the memory build. Recoverable errors visible. No repeated source edit or duplicate delivery. No background guarantee without verified infrastructure |

**Remaining verification.** Repeat critical paths under non-admin roles, on narrow/mobile layouts and across independent signed-in devices before production approval. Physical capture, large-media recovery, actual external notifications, financial writes, destructive actions, live cross-user delivery, database constraints and background scheduling were not certified in this audit.
