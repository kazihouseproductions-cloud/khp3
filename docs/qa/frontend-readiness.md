# KHP3 frontend readiness

## FE-003 · Original application acceptance

Review the [original workflow ledger](../ORIGINAL-PORTAL-TRACKER.md) against [the handoff](../ORIGINAL-PORTAL-HANDOFF.md). Use the same viewport on both builds and compare each route with comparable synthetic data. Check saves again after reload, inspect project access with a second identity and verify persisted values in PostgreSQL. The older alternate-workspace results below do not establish original-screen parity. The protected release remains on hold.


31 December 2026 · [Frontend handoffs](../COORDINATION.md#frontend-handoffs) · [Backend progress](../backend/IMPLEMENTATION-STATUS.md) · [Feature inventory](../context/FEATURES.md) · [API acceptance](../backend/API-FRONTEND.md#acceptance-checks)

**Ready for backend integration. Production acceptance remains open.** The reference Portal still runs on its original data sources. The KHP3 session, administration and project forms are exported from [khp3.jsx](../../portal/khp3.jsx) and exercised with synthetic client responses. The new screens cannot grant access on their own. The backend tracker still lists steps 0–7 as planned.

## What was checked

* Node 24 source build, browser demo build, lint, 281 Node tests and source, prebuilt preview and protected reference smoke suites. The protected smoke suite exercises historical invitation behavior.
* [Chrome route sweep](../../portal/frontend-tests/screens.e2e.mjs) of 53 paths at 1366 and 375 pixels. Checks cover rendered content, page errors, outer overflow and neutral responses to forbidden Admin, private cashbook and missing project links. This is a rendering check. The suites below exercise specific interactions.
* [Desk](../../portal/frontend-tests/desk.e2e.mjs), [members and project creation](../../portal/frontend-tests/members.e2e.mjs), [AI](../../portal/frontend-tests/ai.e2e.mjs) and [KHP3 access](../../portal/frontend-tests/access.e2e.mjs) in isolated Chrome fixtures. See the [commands](../context/TESTING.md#khp3-frontend-checks).
* Real sessions, generated types, PostgreSQL transactions, media and live infrastructure, cross-device authorization, production AI, reader hardware, TLS, recovery and NAS deployment remain unverified. The offline walkthrough saves no data. Do not enter real credentials.

## Screen coverage and remaining connections

The numbers follow the [61 inventory entries](../context/FEATURES.md). A screen can cover several actions. The 58 user-facing groups include workflows that still use preview fixtures or browser storage. The last three entries belong to the service. Use the [route map](../backend/API-FRONTEND.md#routes-and-initial-queries) for exact initial queries.

| Groups | Where the user goes | What still needs the connected application |
| --- | --- | --- |
| 1–3, 7 | Sign in, mandatory replacement, Profile → Security, Admin → Users, Roles, Reporting lines, Access, Activity | Mount the [session entry](../backend/API-FRONTEND.md#khp3-screen-integration), connect accounts and revoke access across tabs. Replace all legacy invitation and sample selectors. Test [account controls](#acc-01-session-and-recovery). |
| 4–6, 12 | Members, profile, Departments, People, project tools, org chart and display settings | Authoritative rosters, live reporting changes, separate granted tabs and upload rights. One-hop access cannot become a permanent personal grant. |
| 8–11, 13 | Workspace data, My tasks, Projects, options, settings, directory, panels, search, links and Trash | Reviewed changes, undo eligibility, scoped page reads, server history and restore. See [creation checks](#space-01-project-creation). |
| 14–16 | Production → Progress, Breakdown, Shot list, Episodes, Gallery, Player and Calendar | Authoritative aggregation, shot and credit IDs, pinned media, reviewed batch planning and the separate series action. |
| 17–18, 22–29 | My tasks, Week, Performance, Review, Sheet, Taskboard, Quick capture, task detail, delivery, extensions and Admin → Supervision | Integrate drafts, owners, stage handoffs, approval history, latest accepted fields, delegation and one reviewed transaction per batch. Test API03–05 and task gates. |
| 19–21 | Tools, General, Shared with me, Resources, Library, Compare, Personal boards and file details | Private cross-device data, independent sharing rights, thumbnails, uploads, version checks and authorized downloads. |
| 30–33 | Calendar, reschedule, shooting calls and Cutroom task import | Persist dates, proposals, markers and shot links exactly once. Recheck import versions before one commit. |
| 34–40 | Messages, project and division threads, task replies, editor inbox, feedback, Notifications and comparison | Live delivery, foreground read rules, reconnect, private unsent drafts, version pinning, mentions and audience checks. Run API06–08. |
| 41–46, 52 | Picture breakdown, Cutroom, Mood board, Canvas and Storyboard | Bind immutable documents and independent editor tabs. Presence, conflict recovery, sheet and drawing reservations, restore as copy and live multi-user editing need [collaboration checks](../backend/COLLABORATION-PROTOCOL.md#release-checks). |
| 47–51, 53 | SceneFlow storyboard, timeline, feedback, media picker and project files | Worker-owned delayed dispatch and sequence preparation, resumable bytes, transparent and layered playback, cancellation and reconnection need [media checks](../backend/MEDIA.md#release-checks) and API09–10. |
| 54, staff | Work calendar, Attendance, Sync status, Reports and private requests | Enforce case ownership, verified reader mappings, correction review, sensitive confirmations and actual device reconciliation. |
| 55–58 | Project expenses, budgets, labor, Accounts, team review and personal performance | Keep cashbook and project cost grants separate. Use verified owner, dated prices, adjustment history, password confirmation and redacted views. Run API11. |
| Additional AI | KHP Chatbot, Ask about this task, preferences and Mood board image node | Replace reference lookups and synthetic jobs with authorized local inference. Verify ephemeral chat, private saved preferences, one-click generation and recovery with [AI checks](../backend/AI.md#release-checks). |
| 59–61 | Provisioning, enforcement, databases, jobs and recovery | Backend responsibilities. Use the [prelaunch checklist](../backend/PRELAUNCH.md). No public first-user or privileged recovery screen. |

## SPACE-01 Project creation

1. Check New project, New subproject, the empty project list and Production child shortcuts. Focus Name. Inside defaults to root for Admin or to the chosen parent. Only Name, Inside, optional Description and eligible assignments are present. Escape returns focus. Whitespace alone cannot create. A duplicate name keeps the draft.
2. Select and remove people or departments by keyboard. Check a narrow screen and long paths. Change Inside. Re-evaluate access and defaults for that location. An unavailable selection requires correction. A person without sharing rights cannot add recipients. A non-Admin cannot select root or add a department. In KHP3, load recipients on demand. With the directory offline, creation without recipients must still work. Previously selected recipients must be validated or removed.
3. Confirm a project, reopen its settings and verify description and phases. Department rules stay scoped to one node and follow current membership. Test personal exclusion, one-hop supervisors, a direct child sharer, unrelated accounts and changes to authority during review.
4. In the reference preview the new project already exists when Admin reviews grants. Back to editing opens access for that project. Cancel leaves it unshared apart from existing rules. Retry access without creating another project. The bundled Chrome check also verified that a department member could open the created project and that all three default phases survived.
5. For KHP3 run [API13](../backend/API-FRONTEND.md#acceptance-checks). Cancel, stale data, denied access or a bad field leaves zero committed rows. Confirm once, lose the response and retrieve the receipt. Exactly one node, workspace, workflow, permitted rules and audited outcome exist. Check the opened immutable ID. Configure Series separately. Review 2 seasons of 10 episodes and reject more than 250 descendants. No partial tree on collision or stale parent.

## ACC-01 Session and recovery

1. Follow a protected bookmark. Test generic sign-in failure, retry, a valid temporary password and an expired one. Only replacement, session check and logout are allowed before rotation. No bootstrap or media in that state. Preserve the hash while removing old identity selectors.
2. Accept Unicode and spaces without altering passwords. Reject lengths outside 8–200 characters, mismatch, reuse and server blocklist violations. Race temporary-password use in two tabs. Disconnect after login or replacement. Check session status without repeating credentials. Bootstrap must match the active person.
3. Change username and password with the acting password. List devices, close one and close others. Check idle warning, expiry, revocation in another tab and sign-out with lost acknowledgement. No private content can appear for the next user.
4. Admin creates a user with username, optional contact email and role. Review changes and re-enter the acting Admin password. Check a lost response via sanitized receipt. Never repeat issuance automatically or reveal a secret twice. Verify ordinary reset with reason and identity check. Deny suspended targets. Send Admin and cashbook-owner recovery to the NAS operator.
5. Run API01, API02, API04, API07 and API14 against the implementing service. Test origin, CSRF, cookie rotation, throttle, audit redaction, session generation and signed-out direct links on the server. A fixture cannot demonstrate these properties.
