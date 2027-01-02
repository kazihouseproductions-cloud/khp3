# KHP PORTAL · Architecture context

> **Historical 4.2 reference and earlier proposals.** For KHP3 follow [finalized decisions](../backend/README.md), [session screens](../backend/API-FRONTEND.md#khp3-screen-integration) and [typed project reviews](../backend/API-ACCESS.md#initial-project-access). The email and invitation flow, SQLite data service, polling and proposed endpoints below are superseded.

**Backend handoff · v4.2 · 28 December 2026**  
[Product requirements](KHP-PORTAL-PRD.md) · [Local runbook](../../portal/README.md) · [HTTP exercise](../../scripts/portal-smoke.mjs) · [Generate a sample response](../../scripts/portal-sample.mjs)

**Production target**  `https://portal.synology.me/` · [Deployment brief](KHP-PORTAL-Deployment.md) · [Projects and Divisions](../../portal/PROJECTS-AND-DIVISIONS.md) · [Studio editor bridge](../../portal/studio/README.md)

## 1. Start here

Release 4.2 includes the portable demo and a separate protected service for a small, single-instance pilot. The [deployment runbook](KHP-PORTAL-Deployment.md) is authoritative for that service. Sections 2–4 below describe the shared application and local preview contract. Sections 5–10 describe the longer-term, normalized backend and migration plan. PostgreSQL, external identity and a legacy NAS folder adapter remain options for that migration.

### Protected runtime shipped in 4.2

| Boundary | Implementation and verification |
| --- | --- |
| Startup | [Build script](../../scripts/portal-prebuild.mjs) bundles the same server twice. The preview is pinned to sample mode on loopback. The protected entry requires an explicit staging or production mode, initialized absolute store and prebuilt UI. It refuses preview data. |
| Identity | [Service](../../portal/service.mjs) owns a login table separate from the user directory. Email at activation is a stable sign-in identifier. An invitation has 32 random bytes, stored as a digest, expires in 24 hours and is consumed atomically. Salts are independent. The password KDF uses scrypt with N 131072, r 8, p 1, concurrency limited to two. Process-local attempts are throttled per handle and globally. Add proxy throttling. See [OWASP password guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). |
| Session | A random opaque cookie points to process memory. Production uses a host-only Secure, HttpOnly, SameSite=Strict cookie and checks origin on writes. Lifetime is 12 hours, with expiry after an hour without requests. Open screens poll and count as requests. Password changes revoke other sessions. Restart signs everybody out. The query selector can reject a mismatched tab and cannot grant identity. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). |
| Data | SQLite on a local NAS filesystem, WAL and FULL synchronous writes. The workspace lives in one revision-checked JSON row, separate from login and security events. Clone, validate and commit before publishing state. One Node writer per store. The transaction guards stale snapshots. This is a capacity tradeoff for the first studio pilot. Load-test realistic sizes before widening rollout. |
| Media | [Revision storage](../../portal/revisions.mjs) writes fresh UUID objects with exclusive creation, flush and a SHA-256 checksum. Both normal and Studio uploads use it. The [backup command](../../portal/provision.mjs) snapshots metadata and verifies each referenced copy. If a crash leaves an unreferenced blob, retain it until a verified backup and inventory reconcile it. Project folders are application records. External SMB folder edits are outside this service. |
| Person and cashbook | [Staff rules](../../portal/staff.mjs) project only authorized metrics. Profile edits carry the organization version. A single configured UUID owns the private journal, with integer minor units and attributable voids. API responses omit the journal for everybody else. NAS operators who control storage can still access backups. |
| Updates | [History](../../portal/history.mjs) saves recipient pointers for changed tasks and cases in the same workspace commit. [Updates](../../portal/updates.mjs) rechecks source visibility, reconstructs labels, separates old and active items and retains exact file versions. History currently loads in the scoped snapshot, then the UI reveals 50 at a time. An append-only external event store remains a later scaling option. |
| Attendance | [Reader rules](../../portal/attendance.mjs) and the [worker](../../deploy/collector/collector.py) use separate physical reader IDs. The private API on 4319 accepts bearer-authenticated GET /jobs and POST /sync. There is no public mapping. Each read includes reader, readAt in UTC milliseconds, rows of string pin, integer at and code, then a final complete or failed marker and optional request ID. Uniqueness is reader + PIN + occurred time + code. The public admin endpoint POST /reader-review filters 50 records per page and rejects non-admin viewers. |
| Test | Run [the service rehearsal](../../scripts/portal-service-smoke.mjs) to exercise authentication, authorized writes, reader isolation, WFH and a restored snapshot. [The runtime check](../../scripts/portal-runtime-check.py) repeats it with only the Dockerfile COPY subset. |

The single-writer service has no high availability or built-in MFA. Keep it behind an approved private gateway during the pilot. Keep secrets, backups, local fixtures, worker queues and device records in separate access-controlled locations.

**Boundary.** This is the standalone Portal alpha. The older KHP Workspace and KHP2 services are separate systems. The KHP2 Moodboard and Studio Desk v72 Cutroom, Storyboard and SceneFlow sources are included. There is no running dependency on the older services, their credentials, a NAS or an external account. Do not expose the sample server to the network. It lets a local person assume an unprotected demo identity.

## 2. Reference implementation

Run the package root commands from the ZIP's README. In the larger workspace use `npm ci`, `npm ci --prefix portal`, `npm run portal`, `npm run test:portal` and `node scripts/portal-smoke.mjs`. Node 24 runs the server, tests and build. The ZIP has a small standalone root package and lockfile so the developer can skip the rest of the workspace.

| Source under `portal/` | What to read or replace |
| --- | --- |
| `server.mjs`, `accounts.mjs` | Node HTTP handler, cookie sessions, build, polling, mutation checks, storage and media. The public sample filenames are demo assets only. |
| `model.mjs` | `view(state, user)` builds the scoped response. `apply(next, user, action, now)` validates and changes a candidate copy. Read these two functions together. |
| `organization.mjs`, `administration.mjs`, `admin.jsx` | Role capabilities, inheritance, roster, routing, impact preview, handoff, confirmation and audit. |
| `task-work.mjs`, `tasks.jsx`, `calendar.mjs` | Submission and extension state, mentions, task UI and date spans. |
| `requests.mjs`, `reports.jsx` | Case validation, routing, transitions, action owner and private views. |
| `main.jsx`, `shared.jsx`, `project-pages.jsx`, `conversation.jsx`, `account.jsx` | Hash routes, fetch/poll, view preferences, chats, dialogs, project pages, notification center and account controls. |
| `updates.mjs`, `search.mjs` | Derive alerts, inbox filters, suggestions and ranked inline results from the authorized snapshot. |
| `creative/build.mjs`, `creative/local.js`, `creative/mood.jsx`, `creative/scene.jsx` | Tailwind CLI and esbuild bundles, same-origin editor frame, file URL mapping, document reads and revision saves. Change this client as well as the main client when replacing endpoints. |
| `spaces.mjs`, `spaces.jsx`, `space-*.jsx` | Project setup, division workspaces, smaller teams, directory grants, shift planning, production breakdown and bulk assignment. |
| `project-panels.jsx`, `picture.mjs`, `picture.jsx` | Linked panels and personal layout changes, image areas by saved file version, estimates and task creation. |
| `creative-links.mjs`, `production.mjs`, `production.jsx`, `creative-pages.jsx` | Resolve allowed references to projects, scenes, takes, frames and feedback. Assemble pinned delivery context and sample Library references. |
| `studio/pages.jsx`, `studio/routes.mjs`, `studio/host.js`, `studio/source/` | Route Cutroom, Storyboard and SceneFlow into project-scoped frames. Preserve explicit selections when sharing a link or switching tools. |
| `studio/http.mjs`, `studio/records.mjs`, `studio/costs.mjs` | Serve Studio requests, check access and revisions, save the editor state, link tasks, store media and maintain a project expense ledger. |
| `seed.mjs`, `examples.mjs`, `media/` | Generated examples and runtime assets. Exclude the seed, stand-in identities, sample media routes and automatic example upgrades from production. |
| `*.test.mjs`, `../scripts/portal-smoke.mjs` | Behavioral tests plus a disposable server for HTTP checks. Keep them as acceptance fixtures while replacing the store. |

**Startup and state.** `portal/server.mjs` changes directory to `portal/`, builds the React shell and editor bundles with `build.mjs`, then listens on `127.0.0.1` at `PORTAL_PORT` (default 4317). `PORTAL_BUILD` selects the web output directory for source runs. The separate `scripts/portal-prebuild.mjs` bundles the server dependencies into `portal/preview.mjs` and pins its web output to `portal/prebuilt/`. The distributed preview needs Node 24 and the accompanying runtime files. It works before npm setup. Restart the source server to see edits. The TypeScript editors bundle with esbuild. The supplied tests exercise runtime behavior and do not certify independent editor type checks.

`PORTAL_STORE` defaults to `portal/data` when running with the default settings. The first run creates `portal.json` from fixtures. Later runs reuse that file. There are one-time backups for older example and organization upgrades. UUID-named upload bytes and optional `accounts.json` live beside the store. A write clones the in-memory state, applies one action, writes any blob, writes a temporary JSON file and renames it. A failed metadata write can leave unreferenced bytes. Use one process per store. The archive includes no live store or generated user uploads.

**Client state.** Routes live after `#` and can be deep-linked. Typical paths include `#/Projects/head/Tasks`, `#/Projects/head/Task/t0/delivery`, `#/Messages/head`, `#/Notifications` and `#/Reports`. The message list keeps its filter, selected target and scroll offset in a per-tab ref above the keyed conversation. Avoid remounting the list on every chat or refetch. Keep unread and pending-action counts separate. Drafts and pending WFH attempts can be browser-local. Do not move per-user private data into an unscoped cache.

## 3. Current HTTP contract

The loopback host and origin must match. For a local fixture use `?as=nt` consistently and keep the account cookie. The default sample is `th`. The query selector is a demo convenience. Production must take identity exclusively from an authenticated session.

| Request | Local behavior |
| --- | --- |
| `GET /account?as=nt` | Returns `signedIn`, `choices` and `protected` or an unavailable result. An unprotected sample may auto-sign in. In-memory sessions last up to 24 hours. Cookie is HttpOnly and SameSite Strict. Restart clears sessions. |
| `POST /account?as=nt` | Header `X-KHP-Account: 1`. JSON `action` is `login`, `password`, `others` or `logout`. Password changes accept `current` and `password`. Test password hashes use salted scrypt. |
| `GET /api?as=nt` | Entire authorized JSON view. Add `&rev=N` for polling. Equal `rev` returns 204 with no body. The main client polls about every four seconds. |
| `POST /api?as=nt` | Encoded metadata header and a JSON command or raw upload. Success returns the current filtered view, except for an organization preview. |
| `GET /media?as=nt&id=sheet&v=1` | One-based saved revision. Optional `download` forces attachment. A single byte range can return 206. The sample Library also has image widths 360 and 720. |
| `GET /editor?as=nt&board=b1` | Checks access and serves the matching editor frame. The shell receives the close event from the frame. |
| `GET /canvas?as=nt&board=b1` | Returns `{board, doc}`. A new document can be null. Save through `op: "creative"`. |

### Studio requests

The Studio host opens `/studio` with a viewer, `project`, `scope=p/{projectId}`, `module=writer|flow` and the applicable `script` or `flow` ID. Its embedded editor uses `/writer` or `/flow`. Storyboard and Animatic run inside the flow editor. A copied `/open-studio` URL redirects to the Portal hash route, stripping the actor and preserving allowed selections. Keep the recipient’s session authoritative.

| Preview path | Contract |
| --- | --- |
| `/studio-api/module` | GET reads a revision and data. POST saves `{revision,data}`. The kind is `writer`, `flow` or `story`. Validate project scope, module rights, media and document revision. A competing save can return 409. |
| `/studio-api/state`, `/studio-api/message` | Read or save project dock state. Send a message to the corresponding Portal conversation. Authorize all referenced records independently. |
| `/studio-api/ensure`, `/studio-api/copy` | Create the required writer or flow board when allowed, or create a separate board for a copy or import. |
| `/studio-api/media`, `/media/{uuid}` | Upload raw bytes into Project Files. Map a stable media URL to the authorized file revision. The demo derives editor context from a same-origin referrer and checks the session. Production must use the persisted project relationship and the authenticated session. |
| `/studio-api/ledger` | POST a project expense operation. Retain separate manager permissions, receipt data, history and revision. See `studio/costs.mjs`. |

Studio writes carry `X-Portal-Studio: 1`. They use their own document revision checks and do not inherit the general `/api` request-key replay behavior. Add durable retry protection to both paths. The shell checks request bodies at 100 MiB. The Studio client requests a proxy under 96 MiB for large source media.

### Response shape and fixtures

Run `node scripts/portal-sample.mjs nt` to print a fresh, viewer-specific response without reading a working store. Example IDs are short strings. New records generally use UUIDs. Treat all IDs as opaque. Event instants are milliseconds since the Unix epoch. Task and attendance business dates are `YYYY-MM-DD` with the studio day in Asia/Dhaka.

| Response fields | Meaning |
| --- | --- |
| `rev, contentRev, orgVersion` | Poll cursor, general content precondition and organization version. These numbers can differ. |
| `user, people, rights, contacts, supervisor, directReports, reviewer, reportRoutes` | Current user ID, display directory, capabilities, contactable IDs and reporting context. Historical actor names do not grant messaging rights. Only Admin gets the full `admin` object. |
| `projects, teams, tasks, files, posts, boards` | Shared records after permission filtering. Projects include path, ordered phases, completion phase, participants, managers and approvers. A file has a one-based external version mapped to its zero-based `versions` array. |
| `reports, events, delayed` | Requester or assigned-reviewer cases, authorized attendance events and simulated reader-delay state. |
| `read, prefs, refs, library` | Personal receipt IDs, preferences, project references and sample assets. Live indexing remains deferred. |
| `spaces, production, recycle` | Workspace views use `p:{projectId}` and `d:{divisionId}`. `teams` holds the directory of accessible divisions. The production view exposes scoped planning details. Only administrators see the list of trashed roots. |
| `taskReferences, connections, pictures, shoots, storyboards` | Authorized source links, connection edges, image breakdowns, calls and panel summaries. Recheck access for linked objects and for sensitive fields when the scope changes. |

| Fresh sample | Projects | Tasks | Files | Boards | Divisions | Private cases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `th` Admin | 18 | 49 | 29 | 14 | 5 | 6 |
| `aa` Executive | 18 | 49 | 29 | 14 | 5 | 5 |
| `nt` Studio artist | 12 | 34 | 21 | 11 | 2 | 2 |
| `si` WFH artist | 10 | 33 | 18 | 11 | 1 | 1 |
| `rm` Fabricator | 8 | 24 | 16 | 6 | 2 | 1 |
| `lk` Freelancer | 2 | 5 | 4 | 2 | 1 | 1 |

The board count includes Moodboard, Cutroom and SceneFlow records. Storyboard is project-scoped. These are fixture counts before interaction. Never hard-code them. The number of alerts also depends on the date and read state.

### Mutation example

This example assumes `d` is the current local view and the browser has its session cookie. Keep the same request key for a retry of the same intent.

~~~js
const command = {
  op: "post", project: "head", taskId: "t0",
  text: "@Tariq Hasan please check the eyelid pose.",
  links: [{ kind: "File", id: "sheet", version: 1 }]
}
const request = crypto.randomUUID()
const response = await fetch("/api?as=nt", {
  method: "POST",
  headers: {
    "X-Portal-Action": encodeURIComponent(JSON.stringify({
      request, rev: d.contentRev
    }))
  },
  body: JSON.stringify(command)
})
const result = await response.json()
if (!response.ok) throw new Error(result.error)
~~~

For upload, put `op: "upload"` and its metadata in the same encoded header alongside `request` and `rev`. Send the file as the raw body. The preview buffers at most 100 MiB per request. It does not implement multipart uploads or resumption.

### Operations accepted by the alpha

| `op` | Key command fields and behavior |
| --- | --- |
| `project`, `members` | Reference app only. Create with `project` as parent ID (empty for root), `name`, `phases[]`. For direct membership use `project` and `members[]`. Inherited exceptions use Admin. | KHP3 uses [one project review](../backend/API-ACCESS.md#initial-project-access) for initial access.
| `phases` | `project, rows[{old,name}], move, done`. The move map sends each removed occupied name to a retained phase. Validate before moving cards. |
| `task` | `project, task?, title, description, owner, priority, phase, start, due, blocked, checks, file?, version?, requestKey?`. An absent task ID creates work. Checklist entries are pairs of text and boolean. |
| `move`, `check` | For a move supply `task, project, phase`. For a check supply `task` and `text` to append or `index, done` to toggle. |
| `extension` | `task, status, to, reason` for Requested or directly Extended. Supply `requestId` for Approved, Declined or Withdrawn. |
| `review` | `task, status, file?, version?, note?, round?, due?`. Status is Submitted, Changes requested or Approved. Use the current round ID to decide. |
| `upload` | `project, name, file?, delivery?`. Existing file ID adds a same-format revision. Optional `delivery: {task,note}` submits this exact revision as one command. |
| `post` | `project, text, taskId?, parent?, replyTo?, folder?, links[]`. Target is a project ID, `team:<id>` or `dm:<sorted-id>:<sorted-id>`. Folder is the common project for shared links. Resolve File, Task, Moodboard, Cutroom and SceneFlow references within that project. Each link uses `kind,id` and a file also has `version`. |
| `board`, `pin`, `creative` | Create with `project, name, type`. Pin with board `id` and `file`. Save with `id, project, expected, doc`. New expected revision is 0. Require `doc.revision = expected + 1`. Moodboard uses `title, present.items`. SceneFlow uses `project.title, project.clips` inside the document. |
| `report`, `decision` | `type, date, reason, request` plus leave type/end, time, equipment, system/summary or linked task where applicable. A decision uses `id, status, note, expected`. Expected is the event count. See `requests.mjs` for permitted transitions. |
| `read`, `prefs` | `ids[]` merges into this viewer's receipts, capped at the last 5,000 distinct IDs. `value` merges personal preferences. |
| `wfh`, `device`, `delay` | `key, dir` with IN or OUT. WFH uses the session user and server time. Admin simulator adds `user, at?`. Delay toggles the simulated health state. |
| `organization` | `kind, id, value, version, transfer?`. Kinds are `user, role, status, team, access, projectAccess, routing`. Two-step review described below. |
| `ref` | `project, asset` links a sample reference. This operation is retained for compatibility with local data. |
| `space`, `recycle` | For workspace changes use `space, action, value`. Settings, archive, group, order, chart, shift, staff notes, directory entries, comments and sharing are scoped separately. Root recycle requires `project, confirm` or `project, restore:true`. The historical action supports `setup` for structure and season generation. The simplified form creates only one node. |
| `layout`, `picture` | Send `project` or `division` with `panels` for a personal layout, or null to reset. An image change uses `project, file, version, revision, items` plus optional source and assignment details. |
| `planWork`, `linkTask` | Plan up to 100 distinct `work[]` items by source key with an existing task or new assignment fields. Link a reference with `project, task, reference`. Revalidate the source and owner. |
| `useAsset`, `connectWork`, `captionPanel`, `movePanel`, `disconnectWork` | Link a sample asset into Project Files or update project-local connection edges and linked panels. These are separate from the Studio storyboard document. |
| `scriptScene` | Compatibility operation for a scene on a board without a full Studio script. Full screenplay edits use the Studio module endpoint. |

## 4. Consistency and error handling in the reference

- **Polling and writes.** `rev` advances on state changes. `contentRev` advances for most project changes. It stays unchanged for `read, prefs, layout, post, device, wfh, report, decision, delay, creative`. The POST precondition compares against `contentRev` except for `read, prefs, layout, device, wfh, post, report, decision, ref, creative`. Some exceptions validate their own version or business state. These two sets differ.
- **Replay.** A persisted `user:request` key skips duplicate application and returns the latest scoped view. The alpha does not check whether the key was reused with different input. `requestKey` on a task and `key` on a WFH punch are separate application fields.
- **Admin review.** Send `preview: true` with `version: d.orgVersion`. Example access edit uses `id: "user:nt"` and `value: {rules: {head: "deny"}}`. Review `impact`, including handoffs, without mutating the store. Resend the identical command without preview using a fresh request ID, the returned `revision` in the header and `reviewed` in the body. The server recomputes the impact digest for the actor before commit. A changed impact requires another review.
- **Failures.** The local server generally returns `{error}`. Validation and many business denials use 400, including an editor revision conflict. An expired session uses 401, host or origin rejection 403, unavailable media or editor 404, content or review conflict 409, oversized body 413 and invalid supported range 416. Remap these explicitly when introducing the production API.

## 5. Proposed production design

Start with one modular API and a background worker from the same codebase. Keeping project, permission, case and workflow writes in one relational database lets them commit together. PostgreSQL is the suggested metadata store. Place revision bytes on a controlled NAS volume. A studio-approved HTTPS gateway should expose only the application. The diagram describes a proposal, with no access to the live studio environment required for development.

~~~mermaid
flowchart LR
    UI["Portal and editor frames"] --> GW["HTTPS gateway"]
    GW --> API["Portal API and access policy"]
    API --> ID["Studio identity provider"]
    API --> DB[("PostgreSQL")]
    API --> FS["File service"]
    FS --> NAS[("NAS revisions")]
    DB --> OUT["Outbox worker"]
    OUT --> DB
    OUT --> FS
    OUT --> FEED["Scoped update stream"]
    FEED --> UI
    READER["Approved punch connector"] --> ING["Attendance ingest"]
    ING --> DB
~~~

**Responsibilities.** The API owns validation, decisions and access checks. The identity adapter maps an immutable provider subject to a single active user. The file service alone maps a revision ID to a physical path. The worker processes committed events, notification fan-out, previews and reconciliation. Keep each module independently testable. A separate database or process per feature is unnecessary for the initial pilot.

**Trust boundaries.** Remove `?as=`, auto-login, sample credentials, role-switching, simulator commands and public demo media aliases. Derive the user from a revocable server session. Protect browser writes against cross-site requests, use secure cookies over HTTPS and check origin on editor messages. Validate request shape, lengths and content types on the server. Limit authentication and upload retries. Never send mount credentials, absolute filesystem paths, reader secrets or raw organization state to ordinary clients. Keep case text, session material, attachment contents and personal punch identifiers out of logs.

## 6. Suggested durable model

Choose stable IDs for all entities. Keep business dates as dates, instants in UTC, and Asia/Dhaka as the studio timezone. Keep an explicit version on mutable aggregates. Use foreign keys for ownership and typed joins for links. Do not infer identity from a display name or a folder path.

| Tables or records | Core fields, constraints and useful indexes |
| --- | --- |
| `users, roles, role_capabilities, sessions` | Unique identity subject, active flag, role, job title, mode, home department and optional supervisor. Check supervisor eligibility and cycles. Scope sessions by user and expiry. Revocation must work across instances. |
| `teams, team_members, team_project_listings, routing_settings` | Department or group, unique membership with lead status, navigation shortcuts, operations reviewer and independent reviewer. Enforce distinct active reviewers. |
| `projects, project_rules, project_phases` | Parent FK, display name, description, storage mapping, sort order and version. Prevent cycles. Unique normalized sibling names including roots. One rule per project and subject. Index parent and rule subject. Phase IDs survive renames. Exactly one completion phase for a configured board. |
| `tasks, checklist_items, task_history` | Project, phase, owner, start, due, blocker, priority, description, working revision and version. A composite phase FK keeps a task in its own workflow. Index project/phase/order and owner/due. Preserve dated actions and old/new values. |
| `extension_requests, delivery_rounds, delivery_decisions` | From/to dates, requester, reason, status, timestamps, decision maker, pinned file revision and due snapshot. Unique pending extension and pending round per task separately. Unique decision per round. |
| `conversations, conversation_members, posts, mentions, post_links` | Project, team or canonical pair of users. Each post stores author, root post, reply target, optional task and time. Validate parent and reply in the same conversation. Index conversation/time/ID and task/time. Store mentions by user ID. |
| `files, file_revisions, upload_sessions` | Stable project file, unique normalized project/name, immutable revision number, opaque storage key, checksum, size, author, media type and verification state. Unique file/number and upload intent. File links pin the revision ID. |
| `creative_projects, creative_revisions` | Project, type, creator, summary, schema version, document JSON and media links. Unique board/revision. Keep source media as file references. Enforce schema and project ownership on every referenced object. |
| `spaces, directory_entries, entry_grants, project_teams, module_grants, personal_layouts` | Key each workspace to one project or division. Protect entry ancestry against cycles. Resolve directory collaboration rules separately from project membership, file reads and editor capabilities. Preserve membership changes in the audit history. |
| `script_revisions, story_revisions, timeline_revisions, media_bindings, work_links` | Preserve the Yjs script update, ordered scene IDs, shared project storyboard, timeline document and versioned media pointers. Link a task or message to the exact authorized source, including shot, panel, feedback or frame range. Store overflow media outside metadata. |
| `picture_areas, work_assignments, shooting_calls` | Areas belong to a specific file revision. Keep source keys stable and deduplicate scheduled calls by originating record and destination calendar. |
| `planned_shifts, staff_notes, project_ledgers, expense_events` | Plans are independent of punches. Restrict private staff notes, receipts and financial decisions. Record the reviewer and revision. Keep one ledger per project across entry points. |
| `staff_requests, request_events` | Requester, current reviewer, type, state, resume state, fields and ordered transitions. Index reviewer/state and requester/created time. A linked task conveys no case visibility in the reverse direction. |
| `punch_identities, punch_events, shifts, adjustments` | Effective-dated employee mapping, unique source event key, occurrence and receipt times, work date, mode, issue and decision link. At most one open shift per user. Keep raw events append-only. |
| `notification_events, recipients, user_preferences` | Event ID, kind, resource ID, actor, time, recipient, read time, action owner and resolution. Unique event/recipient. Index recipient/time/ID and pending actions. Store personal preferences per user. |
| `operation_keys, outbox, audit_log` | User, operation ID, input digest and result pointer. Event type, aggregate ID/version, retry count and publish time. Actor, action, changed object, timestamp and trace ID. Keep restricted details separate from the general activity log. |

### Evaluate access before querying content

1. Resolve the current active user and role. Admin bypasses project restrictions only. A private case still requires requester or assigned reviewer, a DM requires participation, and attendance needs self or the attendance capability.
2. Walk the requested node up to the root. A node rule applies on that node. On an ancestor only branch rules apply. Use the nearest applicable personal rule. Existing explicit members correspond to node grants. In the alpha, `allow` and `tree` are positive, `deny` and `exclude` are negative and `inherit` removes the override.
3. When no personal rule exists, allow the role's all-projects capability or any positive team result. Resolve each team separately using the same nearest-rule calculation. Otherwise deny. Restrict the operation again by capability, ownership and current state.
4. Apply the scope before counting, paginating, ranking, suggesting, expanding links or delivering notifications. Revalidate on media reads and before committing a long-running upload. Key permission caches by user and policy version. Invalidate on grant, role, membership, hierarchy and account changes.
5. Preserve a location label for a shared descendant when permitted by the studio. Never return hidden ancestor records just to draw a breadcrumb. For a team or DM attachment validate that the entire active audience shares its destination, then check each recipient again on read.

**Example.** Animation receives Alif as a branch and an exclusion on Paint. A member with a personal grant on Paint still sees Paint. Another member with only Animation access does not. Removing membership also removes its inherited grants. A home department reassignment must preserve independent group memberships and personal grants.

**Inside an authorized project.** A division listing gives a shortcut. Project access still controls entry. Workspace groups combine the viewer’s permitted tabs. In the preview, a viewer without explicit team restrictions defaults to Edit inside an accessible project. Storyboard follows the flow level and can be switched off by tab permissions. Directory grants cover collaboration on entries. They do not set NAS ACLs or narrow the project-wide file read policy. Review these defaults with production leads before enabling external users. Recheck the active policy when opening a linked panel, resolving a source, saving a document, reading media or writing a receipt.

**Keep the original records.** Store the complete script update in `studio.scripts[boardId]`, editable timeline in `documents[boardId]`, timeline extras in `studio.flows[boardId]`, storyboard in `studio.stories[projectId]`, dock details in `studio.desks[projectId]` and expenses in `studio.costs[projectId]` during a compatible migration. Panel summaries and search rows alone cannot restore the editor. Link file versions by ID. A schedule entry and a punch are different records. A planned org chart cannot reroute a private case.

## 7. Transaction and integration rules

### Writes, conflicts and retry

For every command, authenticate, authorize the operation, validate the payload and bind a request ID to the actor and a canonical payload digest. Lock the affected records or compare the supplied aggregate version. Recheck state and permission inside the transaction. Write business changes, audit events, result reference and outbox entries together. Return an already completed result only after rechecking current access. Reject an existing key with a different payload.

- **Workflow.** Lock the project and affected phases while remapping tasks. Require the current task version, pending request ID or delivery round ID. Apply a due-date change, task history and decision together. No automatic sign-off from a phase name. A newly uploaded file by itself never changes the earlier submission.
- **Admin.** Compute the impact at a specific organization version. On confirmation re-evaluate actors, grants, open owners and outstanding reviewers. Reject drift. Commit access updates, transfers, routing, closed extensions, policy version, revocations and audit together. Keep private request text out of the preview. Revoke existing sessions when an account is suspended.
- **Creative documents.** Compare the expected revision and insert the next document and summary together. A conflict returns the new revision and a way to recover an unsaved draft. Validate all media references. The preview's minimal array check is insufficient for production.

### NAS file lifecycle

1. Request an upload slot with the destination project, optional existing file ID, display name, expected size and operation ID. Validate audience, quota, duplicate name and extension. Resolve storage using a server-owned project mapping. Keep externally mounted originals read-only until the studio authorizes a write policy.
2. Stream chunks into a staging location with an expiry, size limit, resumable offsets and checksum. Reject a path that escapes the configured root. Resolve symlinks safely. Inspect content and isolate untrusted types before serving. Use a unique generated storage key. A user-supplied name is display metadata.
3. Verify size and checksum, then finalize immutable bytes on the NAS. Recheck access, lock the logical file and publish the revision in the database. Include the post link or delivery in the same metadata transaction where the product promises one action. A file referenced by several posts still has one physical revision.
4. Track incomplete and failed sessions explicitly. Retry idempotently and reconcile unreferenced bytes after a grace period. Never advertise a missing file as available. Serve authorized ranges and downloads by revision ID. Restore a consistent database and NAS snapshot together and verify hashes.
5. Decide whether external SMB edits should be imported as new revisions before enabling any watcher. Keep a stable project ID across renames. Physical moves, file deletions and retention purges need their own reviewed policy.

### Notifications and read state

Publish a durable event only after a successful commit. The worker expands recipients through current scope and preferences. Deduplicate by event and recipient, using a common operation ID to combine a message with its upload. Keep a separate permitted file event for project viewers outside a private chat. Resolve action flags from the task or case state. Acknowledging an event sets only the recipient's read time.

Paginate by descending occurrence time and ID. Apply permission checks to history and counts even after a role changes. Scope a bulk read to explicit IDs or a frozen filter and high-water cursor so later arrivals stay unread. For long-lived clients, stream minimal invalidations and refetch the permitted resource. Support reconnect and polling fallback. Avoid remounting Messages or moving the selected chat when polling.

### Attendance and reports

Use a separate authenticated connector for device events. Match the external identity at the punch time. Keep unknown mappings in a review queue. Deduplicate by source and external event ID. Record event time and ingest time separately. Serialize shift changes per employee, pair an OUT with its open IN and retain the IN work date across midnight. An app command always derives WFH from the signed-in user. No client field can request Studio. Flag a conflicting device event and reject a conflicting app action. Expose last successful sync and delay.

Assign a case server-side from the current supervisor, operations and independent reviewer. Recheck the reviewer and expected event position on every decision. A request for more information changes who acts next while retaining the reviewer. Escalation changes the reviewer. An approved attendance correction creates a traceable adjustment. Preserve the original punch. Use synthetic events and a sandbox connector until the studio approves a live sync.

## 8. Proposed production API

Start with an adapter that can assemble the existing view from persisted records. Replace snapshot reads with smaller endpoints as each module moves across. Keep the existing hash routes and visible interaction patterns. Check `main.jsx`, `account.jsx`, `shared.jsx`, `creative/local.js` and `studio/host.js` for client assumptions. The routes below are proposed under `/api/v1`. They are not served by the alpha.

| Area | Suggested operations |
| --- | --- |
| Identity | `GET /me`, `GET /me/sessions`, `DELETE /me/sessions/{id}`, `PATCH /me/preferences` and the selected identity provider's sign-in, recovery and logout flows |
| Directory and search | `GET /projects?parent=…`, `GET /projects/{id}/overview`, `POST /projects`, `GET /search?q=…` and scoped contact suggestions |
| Organization | `GET /admin/organization`, `POST /admin/changes/preview`, `POST /admin/changes/confirm`, `GET /admin/activity` |
| Work | `GET /tasks?project=…&owner=…&from=…&to=…`, `POST /projects/{id}/tasks`, `PATCH /tasks/{id}`, `PUT /projects/{id}/workflow`, extension and delivery subresources with explicit decision commands |
| Conversations | `GET /conversations`, `GET /conversations/{id}/posts?before=…`, `POST /conversations/{id}/posts` and `GET /tasks/{id}/comments` sharing the post IDs |
| Storage | `POST /uploads`, `PUT /uploads/{id}/parts/{n}`, `POST /uploads/{id}/complete`, `GET /files/{id}/revisions`, `GET /files/{id}/revisions/{n}/content` |
| Creative | `GET /boards?type=…&scope=…`, `POST /boards`, `GET /boards/{id}/document`, `PUT /boards/{id}/document` |
| Workspaces | `GET /divisions`, `GET /spaces/{kind}/{id}`, scoped directory, grants, team, chart and layout endpoints, plus `POST /projects/{id}/plan` |
| Production | Per-project screenplay and storyboard revisions, timeline media bindings, image regions, shooting calls, expense events and independently protected division shift and staff-note endpoints |
| Activity | `GET /notifications?tab=…&source=…&q=…&cursor=…`, `POST /notifications/read` and a user-scoped change stream or poll cursor |
| Staff and time | `GET /requests`, `POST /requests`, `POST /requests/{id}/events`, `GET /attendance`, `POST /attendance/wfh` and a separately authorized reader-ingestion endpoint |

Use `Idempotency-Key` for retryable writes, `ETag` and `If-Match` or an explicit version for updates. Include an opaque page cursor. Return stable machine codes with a safe message and request ID. Normalize validation to 422, stale versions to 409 or 412, missing identity to 401, forbidden actions to 403 and inaccessible objects to 404 where existence is private. Return a retryable response during a NAS outage. Preserve drafts and identify the field to fix.

A proposed conflict response for an authorized reviewer might look like this.

~~~json
{
  "code": "DELIVERY_ROUND_CHANGED",
  "message": "A newer delivery is waiting. Open the latest round before deciding.",
  "currentVersion": 8,
  "requestId": "req-example-42"
}
~~~

## 9. Build and rollout order

| Increment | Deliverable | Exit test |
| --- | --- | --- |
| 1 · Identity and tree | Migrations, authenticated session, fixture importer, role and branch policy, organization preview, scoped project read adapter | Compare the seven fixture views. Deny hidden IDs and revoke an active session. Run PRD gates A and E for the new services. |
| 2 · Collaboration | Durable tasks, project phases, threads, private conversations, mentions, outbox, inbox, search and personal state | Two clients can post, acknowledge and reconnect without duplicates. Repeat PRD B and C, including scroll retention. |
| 3 · Files and production | Staged NAS adapter in an isolated test share, immutable revisions, submissions, extensions, approvals and calendar queries | Verify byte ranges, interrupted uploads, review races and date changes. Run C and D. |
| 4 · Editors and operations | Versioned creative documents, case transitions, test punch connector and WFH events | Run E, F and G with test identities. Check privacy, conflict handling and every shift source. |
| 5 · Pilot | Restore rehearsal, monitoring, controlled imports, reviewed access matrix and rollback | Pass all gates A–J including recovery with representative studio data sizes and an agreed recovery window. |

**Migration.** Build a read-only inventory of approved legacy sources. Map external IDs to new IDs in explicit crosswalks for users, projects, parents, revisions, tasks and boards. Report collisions, orphaned links, duplicate identities, missing bytes and ambiguous permission inheritance before applying changes. Stage imports into an isolated database and share. Reconcile record counts, representative permission projections and file hashes. Never import demo users, local passwords, example punches or preview cookies as studio data.

**Cutover and rollback.** Take coordinated metadata and file snapshots. Rehearse the final delta import with writes frozen on the legacy side. Verify scope with a production lead and a restricted collaborator. Enable one group first. If integrity or access checks fail, stop new writes, preserve the change log and restore the last verified pair of snapshots or return to the approved prior system. Reconcile pilot writes before reopening either system.

**Operations.** Track request failures and latency, denied access, version conflicts, outstanding uploads, NAS capacity, checksum failures, oldest outbox item, duplicate jobs, last reader sync, unmapped punches and restore-test results. Keep trace IDs across requests and workers. Set alert thresholds from measured pilot usage and agreed studio recovery objectives.

## 10. Verification checklist for each backend change

1. Run the reference domain tests and HTTP smoke exercise. Add integration tests against the new implementation for equivalent success, failure, retry, concurrency and permission-change cases.
2. Compare permitted field shapes and relationships with the seven generated fixtures. Ignore generated timestamps and IDs where appropriate. Include negative tests for search, totals, attachment links, media, editor documents and private report metadata.
3. Test an admin, a manager, a staff member and a restricted collaborator in separate authenticated sessions. Include narrow screens, reloads, long chat lists, keyboard navigation and a dropped connection.
4. Rehearse schema rollback, interrupted NAS finalization, outbox replay and backup restore on test infrastructure. Get explicit studio authorization before connecting a real reader or changing live storage.

The [PRD acceptance gates](KHP-PORTAL-PRD.md#9-release-acceptance-and-decisions), [administration guide](KHP-Portal-Administration.md) and [task and report journeys](KHP-Portal-Task-and-Request-Workflows.md) define expected outcomes. Passing the local tests establishes reference behavior. Production acceptance requires repeating the relevant gates against the new infrastructure.
