# KHP3 PostgreSQL schema and storage design

The [Alembic revisions](../../backend/migrations/versions) are the executed subset of this design. [Implementation status](IMPLEMENTATION-STATUS.md) maps the current revisions to tests. The dictionaries below also cover planned relations. Synthetic tests use a separate PostgreSQL cluster and runtime roles.

[Backend decisions](README.md) · [Architecture](ARCHITECTURE.md) · [Module plan](SYSTEM-PLAN.md) · [Permissions](PERMISSIONS.md) · [Verification matrix](#verification-before-implementation-and-release)

**1 January 2027 · FE-003.** [0071_portal_reactions](../../backend/migrations/versions/0071_portal_reactions.py) follows 0070_chat_slot and validates an expanded check on `chat.reactions.choice`. It adds `seen` and `done` with no row conversion. The Portal reuses `space.projects` and `space.project_history` for reviewed project settings, `space.layouts` for per-user panels, `work.task_references` for immutable media pins and the existing draft, batch and preference records. Validation so far used disposable PostgreSQL only. The NAS schema is unchanged.

**31 December 2026 · Planning baseline.** One KHP studio, one PostgreSQL database and one FastAPI application on the Synology. A PostgreSQL schema groups related tables inside that database. Business modules can commit related changes together. The sections below define the logical records, relationships, access boundaries and storage lifecycle before migrations. There is no new running database or deployed application.

## Decisions from this review

| Decision | What it means in Portal |
| --- | --- |
| One studio | One person, account, directory and inbox. Keep the five ZKTimer workplaces as attendance provenance. Project and department access remains selective. |
| Clean production start | Provision the real ZKTimer accounts and reconcile attendance. Start with empty projects and creative tools. Leave KHP2, QBoard and existing unrelated NAS folders untouched. |
| Live collaboration everywhere in the creative tools | Everyone with Edit can work on the same file simultaneously. Show names and selections only. Reserve moves briefly, merge text, retain replacement history and keep playback independent. Protect offline edits. Restore into separate copies. |
| Cross-device personal work | Save private General files, personal boards, preferences, saved filters and drafts on the NAS under their owner's access. Unsent changes and device-specific settings stay local. |
| Direct shared-drive editing | Use designated project working copies. Publish verified saves as new versions, mirror confirmed renames and automatically recycle confirmed deletions. Preserve the version someone approved. |
| Keep history | Keep published versions and messages. Recycle ordinary deletions. Review storage before enabling permanent removal. Explicit privacy deletion and secret expiry still apply. |
| BDT only | Project estimates, labor, receipts, budgets and the owner-only Accounts book use BDT. Accepting a cost freezes its rate. |

### Follow one piece of work

An editor uploads **take 3** and an artist comments on frame 35. The file version, clip, take and feedback have separate IDs. Publishing the correction can create one task. My tasks and Calendar both read its deadline. The delivery round pins take 3. If somebody saves take 4 through the shared drive tomorrow, the original note and approval still open take 3 for authorized people. The deadline, message, file and approval each have one owner for writes.

```mermaid
erDiagram
    PEOPLE ||--o| ACCOUNTS : authenticates
    PEOPLE ||--o{ MEMBERSHIPS : joins
    WORKSPACES ||--o{ MEMBERSHIPS : includes
    WORKSPACES ||--o{ PROJECTS : owns
    PROJECTS ||--o{ TASKS : plans
    TASKS ||--o{ DELIVERY_ROUNDS : submits
    FILE_VERSIONS o|--o{ DELIVERY_ROUNDS : pins
    FILES ||--o{ FILE_VERSIONS : versions
    FILE_VERSIONS ||--o{ TAKES : supplies
    TAKES o|--o{ FEEDBACK : anchors
    TASKS ||--o{ TASK_SOURCES : links
    SOURCES ||--o{ TASK_SOURCES : identifies
    DOCUMENTS ||--o{ SOURCES : contains
    MEMBERSHIPS ||--o{ SHIFTS : works
    PROJECTS ||--o| PROJECT_LEDGERS : costs
```

The diagram shows the project workflow. Personal tasks use their owner's General space. In the detailed diagrams a double bar means exactly one, a circle means optional and a fork means many.

## Module map

Each row points to its table dictionary. Names such as `work.tasks` mean the `tasks` relation in the `work` schema. Some relations are typed projections or joins. They do not imply a separate service or independently editable copy.

| Portal area | PostgreSQL authority | Relationship or storage rule |
| --- | --- | --- |
| Login, profile, temporary passwords, recovery, sessions | [Identity](DATABASE-PEOPLE.md#identity-and-login) · `auth`, `org` | One person has at most one account and many historical names and sessions. |
| People, roles, departments, reporting, access reviews | [Organization](DATABASE-PEOPLE.md#organization) · `org` | One role per active membership. Teams and dated reporting lines remain independent. |
| Home, projects, divisions, panels, directories, tool access | [Spaces](DATABASE-PEOPLE.md#projects-and-effective-rights) · `space` | A location belongs to one project, division or person. Evaluate effective rights on each request. |
| Taskboard, planning, review queue, approvals and deadlines | [Work](DATABASE-WORK.md#tasks-plans-and-delivery) · `work` | One task has many assignees, links and rounds. Each round has at most one decision. |
| Personal boards, My week, production views and shooting calendar | [Scheduling](DATABASE-WORK.md#calendars-personal-boards-and-production-views) · `work` | Derive dates from source records. Maintain one published marker per shooting subject. |
| Threads, DMs, discussions, watches, mentions and alerts | [Communication](DATABASE-WORK.md#messages-discussions-and-alerts) · `chat` | Many views share one post. Keep restricted notes and personal read state separate. |
| Cutroom, Canvas, Mood boards, Storyboard and animatics | [Documents](DATABASE-STUDIO.md#documents-and-versions) · `studio` | Scope each source and version to its document, parent and location. |
| SceneFlow timelines, clips, takes, feedback and dispatch | [SceneFlow](DATABASE-STUDIO.md#sceneflow) · `studio` | A timed annotation pins the original take and frame. Creating work and sharing a post are separate. |
| Simultaneous editing, presence, undo and reconnect | [Live editing](DATABASE-LIVE.md) · `studio` | Sequence accepted operations by document. Store checkpoints and replay changes. Presence expires in memory. |
| Shift plans, team performance, staff notes and private requests | [Staff](DATABASE-OFFICE.md#shift-planning-private-cases-and-performance) · `staff` | A plan never creates a punch. Only the requester and assigned reviewer see each case. |
| Roster history, readers, WFH, shifts and corrections | [Attendance](DATABASE-OFFICE.md#import-and-attendance) · `attendance` | Preserve observations and decisions separately. One active shift per person across sources. |
| Budgets, expenses, labor, receipts and Accounts | [Money](DATABASE-OFFICE.md#project-costs-and-accounts) · `finance` | One ledger per project. Only the verified owner sees the separate cashbook. |
| Files, Resources, Library, gallery, media, drive and transfers | [Storage](DATABASE-STORAGE.md#file-storage) · `media` | [Media transfers](MEDIA.md) store resumable parts, immutable versions and checked dependencies for complete layered playback. |
| Search, chatbot, response preferences, reviewed actions and image jobs | [AI design](AI.md) · [Storage](DATABASE-STORAGE.md#assistant-and-search) · `ai` | Conversations end when closed. Rebuild separate Qdrant indexes for permitted project sources and explicitly saved private preferences. |
| Imports, exports, retries, workers, audit and recovery | [Operations](DATABASE-STORAGE.md#commands-and-workers) · `ops` | Commit business receipts and events together. Rehearse restore across PostgreSQL and files. |

## How to read the table dictionaries

These conventions apply to every dictionary. The examples show logical keys for future migrations.

| Convention | PostgreSQL design |
| --- | --- |
| Identity | Immutable generated `uuid` primary key for each entity. Pure join tables can use the listed composite pair as the primary key. External IDs, usernames, display labels, staff PINs, paths and editor keys are separate values. |
| Scope | Every workspace-owned table has a required `workspace_id`. Include it in all listed unique and foreign keys unless explicitly global. Authentication and the underlying person are global. Use `(workspace_id, person_id)` for member participation. |
| Location | Files, entries, work and creative documents carry a required `space_id`. The space has exactly one project, team or personal owner. For project-specific children enforce `(workspace_id, space_id, project_id)` against the space. Require the actual kind and matching owner. |
| Change history | Mutable aggregates have positive `bigint` version, UTC created/updated instants and creator/last actor. Initial editor revision zero means no saved content. History is append-only with sequence, actor and reason where required. For replaceable creative fields and [ordinary task edits](API-WORK.md#task-screens-and-ordinary-edits), use the last accepted field value and retain previous values. Transitions and reviewed operations require current versions. |
| Time | Use `timestamptz` for instants, `date` for business dates, `time` plus IANA zone for wall-clock schedules. Keep raw device local `timestamp` without zone with original zone and precision. Derive the work date in Asia/Dhaka. See [PostgreSQL time types](https://www.postgresql.org/docs/current/datatype-datetime.html). |
| Values | Bounded text and stable checked state codes. Use integer frame positions and rational timebases, `bigint` byte counts, decimal money, typed booleans and positive revision numbers. Validate lengths, range ends and mutually exclusive fields. |
| Structured data | Normalize identity, ownership, joins, money, permissions, deadlines, assignments and status. Use schema-versioned, bounded `jsonb` for legitimate editor payloads, display options and reviewed plans. Use `bytea` for bounded collaborative updates and digests. No media Base64 or live permissions inside documents. |
| Lifecycle | Use lifecycle, deleted time, actor and original location on recyclable objects. Restrict deletion of referenced business rows. Cascade only owned disposable rows such as expired session state. Remove access to hidden data immediately. Restore with a fresh policy and name-collision check. |

### Keys that prevent incorrect links

For readability, **W** means workspace and **S** means space. Parent tables expose the complete listed key as a primary key or non-partial unique key. Required scope columns cannot be null. For an optional relationship require all optional components together or none. Check discriminators and require every mandatory component explicitly. Nullable FK columns alone cannot enforce a one-of rule.

| Child key | Required parent | What this rules out |
| --- | --- | --- |
| Task `(W, project_id, phase_id)` | Phase `(W, project_id, id)` | A phase borrowed from another project |
| Task `(W, S, parent_id)` | Task `(W, S, id)` | A personal task parented under a production assignment |
| Task assignee `(W, person_id)` | Membership `(W, person_id)` | A person outside the studio. Check live eligibility in addition. |
| Delivery `(W, S, file_id, version_id)` | File version `(W, S, file_id, id)` | Pinning a version from another file or location |
| Source occurrence `(W, S, document_id, revision_id)` and `(W, S, document_id, source_id)` | Revision and source keys of that document | Mixing same-named scenes from separate groups |
| Take `(W, S, revision_id, clip_id)` | Clip in the exact timeline revision | Substituting another clip's take. Apply the inverse key to the active pointer. |
| Reply `(W, conversation_id, reply_to_id)` | Message `(W, conversation_id, id)` | A reply in another conversation. Also validate the actual thread root. |
| Evidence `(W, request_id, file_version_id)` | Separate request and protected file-version parents plus matching audience | Using a public project attachment as private case evidence |

For a shared link across permitted spaces, store typed FKs to each endpoint in the same workspace and check both scopes. References in discussions, saved items, recent items, citations and batches need typed join tables or exclusive FK columns. Never authorize by a free-form type/ID pair. Audit and outbox IDs are historical references that cannot be dereferenced without a fresh domain check.

### Database constraints and concurrency

* Use [foreign keys, row checks and unique constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) directly. Use [partial unique indexes](https://www.postgresql.org/docs/current/indexes-partial.html) for a single pending decision, live role assignment or active controlling link. Include null roots explicitly with separate root and child indexes for sibling names. Index child-side lookup columns used for joins and removals.
* Enforce disjoint intervals with [range exclusion constraints and btree_gist](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT). Use half-open `daterange` for effective dates and `tstzrange` for active work instants. A null upper bound denotes an open interval. Adjacent intervals may touch. Check nonempty ranges and restrict exclusions to active records. Validate extension availability in the selected PostgreSQL image.
* Cross-row requirements such as exactly one primary on an assigned task and a valid completion phase need a locked aggregate with a [deferred constraint check](https://www.postgresql.org/docs/current/sql-createtrigger.html) where needed. Serialize hierarchy edits under a common parent or workspace revision lock to prevent concurrent cycles. Use [consistent lock order](https://www.postgresql.org/docs/current/explicit-locking.html) across affected scopes and rows, then allocate the workspace event number. Retry transient contention within a bound using the original command ID.
* Default to short read-committed transactions with version checks. For sensitive writes lock the current policy version against concurrent changes, re-evaluate membership and expected object state, then commit. Never hold database locks while waiting for a person, a transfer, a reader or a model. A delayed worker rechecks permissions. Return a conflict with safe current state on stale destructive writes. Apply [the live editing rules](DATABASE-LIVE.md#what-merges) to permitted independent or replaceable fields.
* Start with ordinary indexed tables, no sharding or time partitions. Use keyset pagination with stable ID tie-breakers. Review query plans on representative data and monitor pool wait, table and index size, slow queries, WAL growth, long transactions and vacuum health. Add specialized indexes or partitioning only after measurement. Budget connections per process, never per open WebSocket.

### Access inside PostgreSQL

Use distinct migration, API, job, restricted ingestion and backup roles. Runtime roles cannot own protected tables, create objects in trusted schemas or bypass row security. Qualify names and restrict the [schema search path](https://www.postgresql.org/docs/current/ddl-schemas.html#DDL-SCHEMAS-PATH). Give the collector only the private ingest API. Keep the model away from SQL and the browser away from every raw database.

FastAPI enforces the [permission matrix](PERMISSIONS.md). Add [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) as a second check on workspace scope and private records, with both read and write policies. Set trusted actor and workspace context locally inside each transaction after authenticating the session. Deny missing context. Use a non-owner runtime and force policies where appropriate. Test pooled connection reuse and privileged paths. Ordinary users cannot query the underlying unrestricted workload rows. Expose a narrowly scoped fixed aggregate for the permitted scalar only. Keep private file policies effective on direct object requests, workers, searches and exports.

## Frontend coverage

The numbers below refer to the [61 numbered workflows](../context/FEATURES.md) in the reference inventory. They locate the replacement design. They do not imply importing sample or production projects. KHP3 uses the current [authentication decisions](SECURITY.md) in place of the legacy invitation flow.

| Inventory rows | Where the state lives |
| --- | --- |
| 1–7 | [Identity, organization and session lifecycle](DATABASE-PEOPLE.md), [attendance](DATABASE-OFFICE.md) and [reconnect](DATABASE-LIVE.md) |
| 8 | [Command receipts and undo](DATABASE-STORAGE.md#commands-and-workers), [collaborative undo](DATABASE-LIVE.md#what-merges) |
| 9–13 | [Project tree, layout, directory and organization charts](DATABASE-PEOPLE.md#projects-and-effective-rights), [search](DATABASE-STORAGE.md#assistant-and-search) |
| 14–18 | [Progress, breakdown, credits and dashboards](DATABASE-WORK.md), [gallery and player](DATABASE-STORAGE.md#file-storage) |
| 19–21 | [Module catalog](DATABASE-STUDIO.md), [Library](DATABASE-STORAGE.md#file-storage), [personal boards](DATABASE-WORK.md#calendars-personal-boards-and-production-views) |
| 22–29 | [My tasks, Taskboard, task sheets, capture, plans, handoffs and review](DATABASE-WORK.md#tasks-plans-and-delivery) · [API catalog](API-WORK.md) |
| 30–33 | [Scheduling, reminders and rescheduling](DATABASE-WORK.md#calendars-personal-boards-and-production-views), [import mappings](DATABASE-STORAGE.md#commands-and-workers) |
| 34–40 | [Conversations, alerts, watches, votes, captures and attachments](DATABASE-WORK.md#messages-discussions-and-alerts) |
| 41–46 | [Pictures, scripts, scene assets, documents, maps and storyboards](DATABASE-STUDIO.md#cutroom-and-visual-boards) |
| 47–53 | [Animatics, shooting calls, SceneFlow, feedback and boards](DATABASE-STUDIO.md), [live edits](DATABASE-LIVE.md), [media versions](DATABASE-STORAGE.md#file-storage) |
| 54–58 | [Schedules, staff notes, performance, expenses and financial access](DATABASE-OFFICE.md) |
| 59–61 | [Synology, transfer and recovery](DATABASE-STORAGE.md), [security](SECURITY.md) and [architecture](ARCHITECTURE.md) |

Portal also includes [private cases and reader ingestion](DATABASE-OFFICE.md), [cross-device drafts and preferences](DATABASE-WORK.md) and the [NAS-only assistant and image tools](DATABASE-STORAGE.md#assistant-and-search).

## Verification before implementation and release

**Design checks.** Review the diagrams with the [reference durable model](../product-requirements/KHP-PORTAL-Architecture-Context.md#6-suggested-durable-model), [feature inventory](../context/FEATURES.md), [browser formats](../context/SCHEMA.md) and [integration requirements](../qa/module-integration-spec.md#relational-requirements). New product decisions in this folder take precedence.

**Future database and application tests.** These are required scenarios for implementation. No PostgreSQL test has been executed by writing this specification.

| Test | Expected result |
| --- | --- |
| Import twice, promote someone between imports, retain conflicting PIN evidence | One verified identity per person. No second password, reverted role, duplicate punch or duplicate shift. |
| Revoke the last supporting report, reuse a connection as a different user, then try a saved URL and WebSocket | No leaked membership, draft, reply, cached file, vector hit or background delivery. Independent grants still work. |
| Supply a foreign phase, task parent, source, take, reply root or file version | Database rejects invalid scope. Cross-space sharing checks both authorizations. |
| Two managers approve simultaneously, or one changes a due date while a decision is pending | One decision for the identified round, no silent reassignment and a fresh review on drift. Self-approval is recorded only where allowed. |
| Two collaborators edit different fields, then the same field, reconnect and undo | Independent edits survive. Both clients display the last accepted replacement. Undo never erases a later edit by a peer. |
| Race timed dispatch, manual send and worker restart. Move a shooting call between calendars | One intended task or message per action. One marker per subject. No public post from a private note. |
| Save, rename and delete through the drive during an upload. Disconnect the share | Keep exact published versions. A verified delete recycles. An outage cannot recycle. Conflicts preserve both candidates. |
| Approve an expense, change a rate, request a cashbook export as Admin | Frozen BDT amount, no self-decision, no access to owner-only data. |
| Fail after object placement or database commit, then recover a complete backup | No invisible loss or duplicate publication. Replay remaining changes and unsent events. Old credentials cannot regain access. |

Run [M01–M12](MEDIA.md#release-checks), [V01–V08](MEDIA-MOHO.md#moho-acceptance-fixtures), [L01–L12](COLLABORATION-PROTOCOL.md#release-checks), [P01–P20](PERMISSIONS.md#acceptance-checks) and [T01–T10](../qa/module-integration-spec.md#target-release-gates) with these scenarios. Include two distinct users, a viewer, a revoked user and a reconnecting overseas client.

**Implementation boundary.** The decisions at the top are settled for planning. Table naming, indexing, checkpoint intervals, conflict controls and [recovery targets](DATABASE-STORAGE.md#retention-and-recovery) are engineering defaults to verify. Confirm reader evidence, actual folder authorization and capacity, backup objectives and public TLS before live use. Begin migrations only after the planning review. No pilot period is assumed.
