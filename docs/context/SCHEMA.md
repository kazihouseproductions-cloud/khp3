# Frontend data shapes and validation

The handoff uses JavaScript modules and JSX. The new modules opt into TypeScript checking with @ts-check and import types from [desk-types.d.ts](../../portal/desk-types.d.ts). Types describe the subset used by the browser. They do not create server fields or validate JSON at runtime. Portal has no Zod schema for these flows. Native form constraints and small parsing functions check input before the existing service validates shared writes.

## Scoped data

| Type or property | Meaning |
| --- | --- |
| rev and contentRev | Numeric view cursor and last content revision |
| people, rights, summaries | Person lookup by ID, available capabilities and authorized staff summaries. A visible person need not have a visible summary |
| projects[] | Project IDs, parent ID, name, path, participants, phases and done phase. IDs are strings. Project links follow accessible parent IDs |
| tasks[] | Assignment records plus existing review, delivery, extension and history data |
| posts[], read[] | Visible messages with IDs, channel in project, optional parent and record links, plus read post IDs |
| files[], boards[], library[] | Project files with ordered versions, accessible creative records and shared library assets |
| CivilDay | YYYY-MM-DD. Empty form values represent an unset endpoint. Portal converts instants to Asia/Dhaka days. Store timestamps in milliseconds for local history |
| Assignment | id, project, owner, title, phase and priority. Optional start, due, description, blocked, department, group, checks, file, version, review and extensions. Each check is a pair of text and completion flag |

Read task-work.mjs for delivery and pending extension selection, calendar.mjs for ranges and seed.mjs for civil dates. Refer to model.mjs for complete service projections. Do not spread a complete view record into a mutation.

## Resource and project access views

Resource rows use kind, id, name, space and location. A File keeps its project and file ID. A Link or Note keeps its directory space and entry ID. A Library asset uses its source ID and folder. The merged list suppresses a duplicate source when a project copy is present. The Library filter still resolves to the source record.

Access drafts map user:{id} or team:{id} to inherit, allow, tree, deny or exclude. The existing organization action carries kind projectAccess, the project id, version and value.rules. Preview supplies the impact, revision and review token for confirmation. The separate members action carries project and an array of direct member IDs. Read-only rows use only the visible participants and teams. Search text and the Users or Teams filter stay in the dialog.

## Example actions

The following JSON examples use illustrative IDs and an example project phase. Actual IDs, phases and owners must come from the current view. The transport sends a single action per request.

```json
{"rev":42,"request":"e40b75d4-731e-4917-8def-c2115ff95c45"}
```

The preceding metadata goes in X-Portal-Action as URL-encoded JSON. A new Quick capture task uses the same identifier for requestKey in its JSON body.

```json
{
  "op": "task",
  "project": "p1",
  "owner": "u1",
  "title": "Check scene timing",
  "phase": "To do",
  "priority": "Normal",
  "start": "",
  "due": "2027-01-05",
  "description": "",
  "blocked": "",
  "checks": [],
  "requestKey": "e40b75d4-731e-4917-8def-c2115ff95c45"
}
```

| Operation | Required client behavior |
| --- | --- |
| task | Use taskAction for an edit. Include task ID in task, existing project, editable assignment fields, checks and pinned file/version. Pass only intended changes as the patch. Preserve server-owned history. The supervisor selection is separate local metadata |
| move | Send project, task and phase. Respect locked, completed and review states |
| extension | Send task, status of Requested or Extended, to and reason. A pending request blocks another deadline change. A later date must be today or later. An extension does not change the start |
| post | Send the conversation in project, text and applicable taskId, reply or record references. QBoard decisions use local ReviewTicket records and do not post messages |
| read | Send `{ "op": "read", "ids": ["…"] }` with the targeted message or update IDs. Recompute unread totals from the returned projection and the local alert list |
| upload | Put op, project and name alongside request and rev in the header. Send file bytes. Link the resulting version from the message |
| ledger labor | POST to the Studio ledger with op of labor, scope, revision, token, date, item as a project member name, kind of Hours or Days and positive qty. Rates and per-entry prices stay in browser storage |
| ledger undo | Use the same token, matching project and returned revision. Only the last change by the same actor can be reversed |

A successful Portal write normally returns the updated projection. A ledger read returns scope, revision and rows. Failures return an HTTP error with an error string when JSON is available. See [Backend architecture](BACKEND_ARCHITECTURE.md) for exceptions and proposed contracts.

## QBoard browser data

The QBoard IndexedDB database is khp/qboard/v2/preview on the preview origin. Protected mode adds an account-specific database under khp/qboard/v2/protected/. The workspace object store holds the production document with rows, history and redo. Rows carry kind, key, actor, at, token, value and optional project. A key combines kind and record ID plus an account ID for personal and per-member data. Changes run in read/write transactions. A stale write fails when the expected record has changed. A BroadcastChannel signals peers to reread after commit.

The projection filters stored rows against current task, member, project and post access. Login changes recalculate the visible set. Saved data survives logout. This is a browser simulation of business rules. A person with direct access to the browser profile can read browser storage. Do not store sensitive real personnel or pay data here.

| Collection | Shape and rules |
| --- | --- |
| drafts | ID to UnassignedDraft with title, description, optional project and dates. Assignment opens the standard form. Creator controls private drafts. Project leads can triage. A confirmed write consumes the draft, applies any imported plan in the same project and clears its undo history |
| plans | Task ID to LocalPlan. A parent must be a visible task in the same project and cannot create a cycle. helpers excludes the primary owner. Stage changes retain the former stage, next stage, timestamp, actor, people and seconds. A handoff records the proposed recipient, requester, time and outcome. Accepted handoffs can set stageOwner. An approved description appears as the production brief |
| plans.supervisor | Optional participant ID on LocalPlan. The empty string restores the project default. Options come from settings.supervisor, managers and approvers within project participants, excluding the owner. A task edit preserves the other plan fields. Draft consumption merges the choice into the imported plan. The sheet and review picker use this preference. Reads, transfers and writes recheck eligibility. It does not create a delegation or change project settings |
| plans numeric fields | Nonnegative hours, cost in BDT, seconds and progress from 0 to 100. Accept footage as decimal seconds or minutes and seconds. Empty uses computed totals, explicit zero overrides. Task progress comes from completion, child average or checked items. Hours, footage and cost sum independently |
| scores and ratings | Task ID to Adjustment with optional final due date, excluded attempt IDs, override and reason. Person ID to a list of dated ratings between 0 and 100 with a reason. An adjustment log stores actor, time, reason and final score. The preview leaves service summaries untouched |
| favorites, saved, reactions, votes | Personal favorites and post bookmarks. Count one reaction per member and post and one vote per member and file version. The view derives reactionCounts and voteCounts |
| rules, routes | WatchRule with id, source, optional thread, contains and optional destination. Private watches match case-insensitively. A project route lists source posts in the destination for users with both projects |
| markers | CalendarMarker with id, date, calendar, title, optional project, remind flag and optional HH:mm time. Show alerts on that Dhaka day at or after the selected time while the app is open. Dismissal is personal and keyed by marker, day and time |
| boards | PersonalBoard with id, title, BoardCard array and pairs of connected card IDs. Cards have kind, source, title, parent, date and x/y coordinates |
| imports | A JSON tuple of project ID and document ID or conversationTasks maps source IDs to Portal tasks. New task request keys start with cutroom/ and encode project, document and source task ID. Without a document ID, distinct files reusing a task ID in one project can collide. Inspect matches before updating |
| company, teamColors, visibility, policy, columns, filters | Studio label, department colors, personal flags, manager visibility policy, ordered columns and saved selection and sort. Personal filters exclude search text. A hidden workspace section stays hidden for non-managers |
| tickets, delegations | ReviewTicket stores project, task, sender, recipient, creation time, type, reason and Pending, Approved or Returned status. Structured edits include a proposed value and previous description or stage. A decision records reviewer, time and note. A delegation identifies the lead, reviewer and time. Confirm the current delegate again on final approval |
| ranges | ProposedRange carries request ID, proposed deadline, original start and proposed start. Clear on decision in the same workspace |
| rates, prices | Project, actor and Hours or Days identify the unit rate. Freeze the first available rate per ledger entry. Missing rates or ambiguous names leave labor unpriced. Amounts use BDT with rounding per line |
| accessDraft, limits, costs | Lists of project participants who may see local BudgetTotals, a per-project ceiling and the latest manager-read summary. Exclude rejected entries and show pending requests separately. Rates, ledger detail and authority stay restricted |
| dismissed | Personal alert identifiers for marker instances, handoffs, incoming reviews, decisions and watched posts |

## Module files and Studio envelopes

The frontend validates these shapes in module-model.mjs and module-store.jsx using JavaScript guards. There is no new database table, Zod dependency or server DTO. General is the default location. A project uses p:{id} and a department uses d:{id}.

| Value | Fields and checks |
| --- | --- |
| Project creation | Existing action with op "board", name, type, project and destination containing space, parent and tool. The type is Cutroom, SceneFlow or Moodboard. A tool can select an editor mode, such as Sheets under Cutroom or Edit under SceneFlow |
| Project Mood board | Retain the stored type `Moodboard`. The Studio URL selects `module=writer`, `board=main` and `portalMood={boardId}`. The optional card, folder, board and boardMode select a location. No script ID is substituted. |
| Project board document | The existing creative action carries id, project, expected and doc. The revision increments once. The client keeps title and present.items for media and pin lookups. Inside this existing document, writer contains a Base64 Yjs update, rows, items and boardPreviews. Read older cards in memory until an edit occurs. |
| Local catalog | khp/modules/v1/preview or khp/modules/v1/protected/{user}. The workspace store holds the production document with files keyed by UUID |
| File | id, name, tool, scope, parent, owner, grants, comments and updated in milliseconds. The picker accepts up to 160 characters. A folder must permit creation. Links change scope and clear parent. The owner and grants remain intact |
| Authorization | Owner may link or change grants. Viewer can read, Commenter can also add comments and Editor can also write. Remove deletes a grant. Comments have by, at and text. The form accepts up to 2,000 characters. Preview roles only apply within this browser profile |
| Editor data | The catalog namespace plus /{fileId} holds optional state, writer, flow and story records with revision and data. New records start at zero. The view derives the current actor and access from the catalog on read |
| Frame exchange | A khp:module message carries api, kind and body with a reply port. Reads return the visible envelope. A stale document revision returns status 409. A browser attachment uses a data URL and accepts up to 96 MiB before browser quota limits. Copy creates a separate file in General |

### Conversation data

Newer messages is the default when the stored choice is absent or invalid. The browser saves `Group by type` or `Newer messages` under `khp/messages/sort/v1/{actor}`. The list takes the maximum numeric post time for each visible channel. Equal times retain source order. Conversations without a post follow dated ones.

A project card post contains a verified board link and a relative `#/Moodboard/{project}/{board}/{card}` suffix. New editor roots can append `?discussion={threadId}` for matching replies. A reply references its existing parent. The parser requires a matching project or an eligible team copy with the same folder and board. Preview text omits the suffix. An incoming team selection uses the actor, editor document and item key in local storage. Team posts and live task projections stay outside the saved board.

### Project access drafts

The project dialog derives rows from the current projection. Admin drafts are keyed by `user:{id}` or `team:{id}`. Values use the existing organization rules. `allow` applies to this project and `tree` includes subprojects. `deny` and `exclude` block the project and branch respectively. `inherit` removes the direct rule. Effective access can remain through another source. The directory filters by name, available email and team or role detail. A non-admin sharer can only change the permitted direct member IDs. Locked accounts remain visible.

### Project module example

For example, a project module can use the following existing action.

```json
{"op":"board","type":"Cutroom","name":"Shooting schedule","project":"stage","destination":{"space":"p:stage","parent":"","tool":"Sheets"}}
```

## Portable files

- Workspace data accepts a JSON file up to 8 MiB. It previews the target, additions and skipped records, then repeats the checks before one batch write. Existing records win. The first 100 labels appear in the dialog. Direct export never includes passwords, login tokens, rate tables, grants or review authority.
- `qboard-personal-1` contains user, boards, markers, saved post IDs, non-direct watch rules and favorite conversations. Require the active user ID, validate board card kinds and IDs, check folder chains for cycles and reject edges with missing or identical endpoints. Limit each board to 2,000 cards and 10,000 connections.
- `qboard-plans-1` contains project and a list of task IDs, titles and sanitized plan fields. A lead or manager must select the matching project. Restrict contributors to participants. Includes estimated costs, history and credits. Handoffs and decisions are excluded. Neither file is a complete workspace archive.
- A QBoard task list may use an object with a tasks array of up to 3,000 records. Match by ID or unique title in the chosen project. Reject duplicate source IDs. Skip ambiguous matches, existing plans and invalid parent chains. Unmatched titles become drafts with eligible plan data. Map caption, stageMode, cost59, assignees and stageHistory where available. Imported parent references must resolve to assignments. Assign parents before retrying their children. No NAS database import is performed.
- If `khp/desk/1/{id}` still exists in the current tab, Workspace data can review its personal records and eligible project plans separately. Sign-out clears that legacy tab store. Nothing is published automatically.

## Computed data and file exchange

The status symbol is computed on each render from the task, its project’s done phase and the current Dhaka date. A move can leave start, due and review intact. An explicit In progress phase still uses the circle. Navigation, symbols and performance summaries require no stored fields.

My performance uses completed tasks owned by the signed-in person. Completed tasks includes undated work. Dated work requires a recorded submission timestamp and a due date. The on-time count includes non-excluded attempts scoring at least 100. Missing scores display a dash.

- Attempt contains id, date and due. ScoreLine holds a task, owner name, attempts with value and excluded flag, optional override and nullable final result. For each dated delivery the preview gives 110 for early delivery, 100 on time and ten points less per late day down to zero. Average included attempts and round. No counted attempt yields no automatic score. An explicit zero override is valid.
- StageCredit stores an index, timestamp, actor, credited people, stage, level, seconds, hours and cost. Changing stage captures the departing work. A manual output record prevents a second credit at the same index. Divide totals among the recorded people. Completed work with no current stage credit can use its latest delivery and current plan as an estimate. Earlier missing history cannot be reconstructed.
- Task CSV quotes fields and guards leading formula characters. The delivery download uses SpreadsheetML XML with typed text, date and numeric cells and fixed formulas. It is an XML workbook.
- safeLink permits HTTP and HTTPS URLs without embedded credentials. Browser capture requires permission and an eligible project for the resulting attachment.
- TaskImport accepts a selected file up to 96 MiB. cutroom-file.mjs parses a cutroom-project JSON envelope and decodes the base64 update into a Yjs document. It reads meta, conversationTasks and conversationTaskCompletion. Each ImportItem has key, title, due, owner and done. Reject invalid envelopes, ignore mismatched IDs or blank titles and clear invalid due dates.
- A manager can match a source assignee by name to a participant. Other imports default to the active user. The existing service enforces permissions. Download writes a new copy with linked rows updated and unrelated maps and envelope fields preserved. The original file stays untouched.
