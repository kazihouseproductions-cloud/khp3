# KHP Portal backend readiness

See the [implementation tracker](IMPLEMENTATION-STATUS.md) for the current FastAPI build and [local verification](../../backend/README.md). No feature has production verification on the DS923+.

31 December 2026 · Working tree against Portal 4.2 · [Proposed architecture](ARCHITECTURE.md) · [Decisions for discussion](SYSTEM-PLAN.md)

This inventory describes the checkout before the uncommitted setup and media edits. Those edits do not establish production readiness. The NAS-only constraint now also applies to AI. No external AI provider is proposed.

**Historical baseline.** Existing means present in the reference implementation only. The [agreed KHP3 backend](README.md) is a new FastAPI application with PostgreSQL and Qdrant. No production Node service is planned. Reuse test cases and editor formats. Redesign persistence, authorization, provisioning and recovery.

**Design update.** The [PostgreSQL module map](DATABASE.md) now covers the design gaps identified in the original inventory, including [live co-editing](DATABASE-LIVE.md), cross-device private work, durable dispatch, BDT costs and version retention. The labels below describe the earlier implementation review. Consult the [decision log](README.md) for current choices.

## What “ready” means

| Status | Meaning | Examples |
| --- | --- | --- |
| Existing | Capture the expected behavior and verify the Python replacement | Invitations, sessions, organization review, project tree, primary assignments, delivery rounds, changes of deadline, versioned files, basic messages, reports, WFH, restricted Accounts and backups |
| Ready to build | The behavior, existing integration point and a failing case are specific enough to start | Protected tool switches and editor rights, strict reply validation, request reuse checks, progress on remote media, independent storyboard storage |
| Design required | A user flow exists but a shared record, authority, conflict rule or migration choice is missing | Shared QBoard plans and reviews, wider directory access, cross-device preferences, durable dispatch, budgets and score adjustments |
| External dependency | Site access, approval, equipment or capacity must be verified | NAS release, remote HTTPS, reader identities and direction, local model capacity, migration of existing storage |

The [feature count](../context/FEATURES.md#result) measures **58 of 61** workflow groups in the frontend. It includes 42 groups using existing contracts and 16 completed with browser support. General files in row 19, additional storyboard panels and some newer parity features have their own local limits. Rows 59–61 cover deployment, identity and storage of the reference system. Portal already has implementations for parts of all three. This count says nothing about the percentage of backend work finished.

## Which documents drive the backend?

Read the first four together. The first two set the requirements and architecture. The next two explain the actual deployment and current clients.

| Document | Use |
| --- | --- |
| [Product requirements 4.2](../product-requirements/KHP-PORTAL-PRD.md) | Primary backend requirements. §§2–8 define access, workflows and failure behavior. §9 defines acceptance gates A–K and unresolved studio decisions. |
| [Architecture context](../product-requirements/KHP-PORTAL-Architecture-Context.md) | Main engineering handoff. §1 describes protected mode, §§2–4 describe the reference and §§5–10 propose normalized tables, transactions, API and migration. |
| [Deployment and recovery](../product-requirements/KHP-PORTAL-Deployment.md) | Historical instructions for the previous single-writer runtime, provisioning, proxy, private collector, backup and rollback. |
| [Backend architecture](../context/BACKEND_ARCHITECTURE.md) | Current browser-to-service contract and specific gaps. The AI routes and deferred records are proposals. |
| [Administration](../product-requirements/KHP-Portal-Administration.md) and [task and request workflows](../product-requirements/KHP-Portal-Task-and-Request-Workflows.md) | Role and grant precedence, handoffs, review authority, reporting privacy, corrections and repeatable tests. |
| [Integration spec, backend handoff](../qa/module-integration-spec.md#backend-handoff) | Proposed editor commands, source identity, receipts, outbox, relational constraints and tests T01–T10. Earlier findings describe an older checkout. |
| [QBoard acceptance](../context/QBOARD-PRD-PARITY.md), [workspace PRD](../context/PRD.md) and [module connections](../context/MODULE-CONNECTIONS.md) | Use the newer acceptance rules for timing, audiences, item-only messages, completion and access. The local scope exclusions describe that frontend delivery. |
| [Earlier AI proposal](../context/QBOARD-AI-PLAN.md) | Useful UI references and isolation tests. The [local AI decisions](AI.md) supersede its provider, budget, memory, history and image control proposals. |
| [Schema](../context/SCHEMA.md) and [frontend architecture](../context/FRONTEND_ARCHITECTURE.md) | Client shapes, browser storage, editor formats and compatibility requirements. Use these when defining serializers. A TypeScript shape alone creates no SQL tables. |
| [Features](../context/FEATURES.md) and [testing](../context/TESTING.md) | Inventory IDs, fixture coverage and checks to repeat across independent sessions. |
| [Frontend integrations](../qa/portal-frontend-integrations.md) and [replay harness](../qa/replay-reference.mjs) | Historical behavior and fixtures. Some passing reference cases deliberately reproduce defects. |

## Feature ownership and missing work

Each row is a boundary inside one application. Numbers refer to the feature inventory. Use the Portal acceptance gates and the [editor test cases](../qa/module-integration-spec.md#target-release-gates) as independent checks.

| Area | Existing behavior to keep | Next shared behavior and proof |
| --- | --- | --- |
| Identity and organization · 1–7, 60 | [Username and session screens](../qa/frontend-readiness.md#acc-01-session-and-recovery), sign-in, roles, teams, branch rules, reviewed changes, suspension | **Permissions agreed** in the [KHP3 matrix](PERMISSIONS.md). Compute access from its source, remove derived access when the last report leaves, keep independent grants. Verify revocation during an open edit and a media request. A, E, K |
| Projects, divisions and resources · 9–13, 15–16, 20 | Tree, phases, recycle, layouts, directory, project teams, linked panels and sample Library | Integrate [single-project creation with initial grants](API-ACCESS.md#initial-project-access). Check all-or-nothing confirmation and separate series setup. Test nested exclusions and removal of linked previews. A live NAS index, external edits, derivative files and legacy imports require storage policy. I |
| Tasks, plans and handoffs · 17–18, 22–27 | Primary owner, task ID, checklists, phases and basic management persist | **Design** draft visibility, atomic promotion, nullable unassigned work, co-assignees, reviewer eligibility and stage ownership. Persist IDs, reasons and credits. One primary per source. An editor must preserve manual edits. D, T03, T06 |
| Decisions, calendar and undo · 8, 28–32 | Delivery rounds, exact submitted version, extension history, ordinary phase changes and calendar | **Ready** to enforce open-child and dated-submission checks across Portal and Studio. Apply the [delivery rules](PERMISSIONS.md#delivery-rules). Apply a reviewed range atomically. Keep review of a plan separate from Portal sign-off. Undo only unchanged eligible edits. D |
| Messages, mentions, search and alerts · 13, 34–40 | Project, team and direct messages, links, read state, preferences, history and search of visible data | **Ready** to reject stale parent/task IDs, keep the original audience on retry and record a payload-bound result. **Design** personal watches, reactions, votes, bookmarks, synchronized read cursors and scoped search. Never publish drafts or direct text by conversion. B, C, T02, T05, T08 |
| Project tools and Canvas · 19, 41–46, 52 | Existing project documents, Writer updates, version-checked saves and pins | **Ready** to enforce Off/View/Edit and tab checks on the server. Persist panels by project and parent board. Preserve legacy bindings, source IDs and Writer data. Two identically named groups must reopen independently. F, I, T06, T09 |
| SceneFlow and connected work · 33, 47–51 | Clip, take, frame, shot, task and calendar links. Local delay and retry controls | **Ready** to define tests for immediate/manual/one-hour release. **Design** durable jobs and source mappings. Race manual dispatch with a due note and confirm one child. A published call moves or clears once. A shared frame creates no assignment. J, T01–T07, T10 |
| Media · 11, 16, 38–41, 49, 53 | Private immutable versions, ranges, checksums and project reads | **Designed** for [resumable uploads, combined playback, Moho transparency and temporary device caching](MEDIA.md). Verify the real NAS and export presets. Recheck access before publication and on every request. C, F, H |
| General files and personal workspace · 19, 21, 31, 36–37 | Local documents, personal boards, appointments, reminders and selected exports | **Agreed** private cross-device sync, explicit grants and recycling. In the reference build, listing a file under a project leaves its bytes in browser storage. Verify no cross-account reads. |
| Staff, attendance and cases · 6, 54 and Portal extensions | Planned shifts, app WFH, private cases, escalation, synthetic collector, review queue and audit | **Existing** reference core. See the [new sync plan](ATTENDANCE.md). Site approval and witnessed directions per physical reader precede real sync. A schedule, approved correction and actual punch are distinct. Review only as requester or current reviewer. E, G, K |
| Accounts, costs and performance · 14, 17, 55–58 | Cashbook linked to a single verified UUID, separate project ledger and automatic scoring | **Design** effective-dated private rates, frozen prices, redacted totals, adjustment reasons and visibility. Count leaves once and credit delivered footage once. Keep finance off until the owner is verified. K, AT-12 |
| Chatbot and image cards · additional scope | Local task lookup, reviewed ordinary actions, page-only memories, prompt editor and synthetic tests | **Planned** in [AI architecture](AI.md). Implement temporary conversations, explicit private preferences, scoped source retrieval, confirmed workflow commands and the shared one-click image generator. Check each model on the NAS before enabling it. |
| Operations · 59–61 | Node 24, one SQLite writer, private blobs, Compose, health check and verified snapshots | **Replace** provisioning, migrations, health checks, worker and restore procedures for PostgreSQL. Verify the new deployment independently. H |

## How KHP3 resolves differences in earlier documents

1. **Directory and reporting.** The [KHP3 access rules](PERMISSIONS.md) let all active users find and message each other and see workload totals. Project and task details remain scoped. Inherit direct supervisor access unless personally excluded. Remove only the derived grant after its last source disappears.
2. **Editor permissions.** The KHP3 default is View without an explicit creative grant. Editor writes and upload rights are separate. The existing service defaults to Edit. Canvas and individual Mood boards use Writer and its mood tab. An inactive tool must reject deep links and edits while retaining content. Review the affected existing editors before changing defaults.
3. **Review and routing.** Admin, Executive and Supervisor can approve deliveries within scope, including their own submissions. Keep plan delegation separate. For a new eligible feedback reply follow correction, shot, eligible direct pair, feedback department, then Studio. An ambiguous private destination or changed audience stops delivery. Keep board-only notes local and linked item-only records out of channel feeds. Use the newer MSG-04, CRE-07 and AT-03/06/09/12/14 over conflicting historical examples.
4. **Home and API.** Retain the current My tasks landing and authorized deep links. Use [the new API catalog](API.md) and [frontend mapping](API-FRONTEND.md) for direct cutover. No existing HTTP clients require the superseded data endpoints.

## Verification performed for this review

An isolated copy of the working files and installed dependencies passed the Node 24.22.1 prebuild, **278 Node tests**, source and preview HTTP suites, protected service with a simulated Python worker, **four offline collector tests**, backup and restore, and the Dockerfile file-subset rehearsal. These are baseline results. The rehearsal ran without Docker. None of these results establishes NAS installation, a valid public certificate, real reader behavior, real user access or ten simultaneous overseas streams.
