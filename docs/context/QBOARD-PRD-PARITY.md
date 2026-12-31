# QBoard 70.1 requirements and frontend status

30 December 2026 · Portal 4.2 · Based on the supplied QBoard product requirements and module connections, Studio Desk v70 and NAS 70.1.0.

## Acceptance rules

| Scenario | Required result in Portal | Local check |
| --- | --- | --- |
| AT-03 | A published project correction waits one hour. The next workspace read can release it once even if SceneFlow has closed. Recheck the current author, saved source, access and existing work. | A synthetic note waited at 59 minutes. At 72 minutes the latest saved title reached a child under a shot parent. A second read added nothing. |
| AT-06 | Use the linked correction before the shot. Otherwise use a direct lead-to-assignee conversation when eligible, then the feedback department or Studio. | A missing or ambiguous named direct recipient blocks that delivery. A pending retry cannot silently switch audiences. |
| AT-09 | Store a linked asset message with zero public destinations for Item only. Keep a board-only card local until the author chooses a route. | The demo stores an item record separately from project posts. A repeated delivery did not create a second record. |
| AT-12 | Require all direct children to be complete before closing a parent. Average recorded leaf progress and count only delivered footage. | The editor and main task action both rejected completion over an open child. |
| AT-14 | Keep a switched-off module inactive through reload. Preserve its work. Non-leads without a grant start at View. | The demo retained the disabled setting, refused a direct editor read and restored the same document. |

## Portal member directory extension

The [member directory requirements](PRD.md#member-directory-and-supervisor-access) add full profiles, private task totals, clickable member identities and automatic supervisor access to the Portal. This is a Portal product decision beyond the comparison table. The [service boundary](BACKEND_ARCHITECTURE.md#members-and-reporting-lines) distinguishes browser behavior from the existing service. See [member verification](TESTING.md#members-and-access-verification) for the isolated checks.

## Boundaries

The demo operates on synthetic browser data. Existing projects, accounts, media and the live service are outside this change. A module switch and a role grant are separate. A tab choice cannot elevate edit permission. An editor save, a task and a message have separate success conditions.

## Audit trail

The earlier [v72 reference review](MODULE-CONNECTIONS.md) and [original frontend verification](../qa/portal-frontend-integrations.md) remain available. Use the results on this page for the 70.1 corrections.

## Testing the frontend

1. On the Head project, open People. In Project tools, turn SceneFlow and Storyboard off. Reload and follow the Blink & turn link. The editor must stay closed. Switch the module back on and check that the same clip opens. Cutroom has a separate switch.
2. Save a published correction in SceneFlow at the default one-hour setting. Close the editor after the save settles. Check Tasks before and after the hour and again after a reload. There should be one correction in its shot group. Sending it manually before the hour should still produce one correction.
3. Reply to an unlinked note as an editor who is not a lead. Use a department, then repeat with no department. Check the matching topic and Studio. A lead’s early private message to a named participant must remain direct after creating the task.
4. On a linked Cutroom asset clear the outgoing channels and post a top-level comment. Check the asset and the primary task. The comment must stay out of the project feed. A note on an unrouted reference photo stays on the board. Native nested replies stay in the document.
5. For two leaf tasks at 100% and 50%, check Episodes for 75%. Attempt to finish the parent first. Verify the child warning. Complete a task with a duration and check the delivery month on the dashboard.

## Which data is shared

- The static demo uses the existing browser workspace and its sample identities. Module switches apply to every demo profile in that browser. Permissions are checked again on editor reads, document changes and scheduled delivery.
- The standard frontend supplements the existing single-owner response with this browser’s assignment details and channel-free item records. Browser preferences cannot enforce account policy or grant access on another device. The standard frontend only checks the signed-in author’s pending work while a workspace is open.
- The editor keeps retry information under a key that includes the current profile, project, editor and document. It retries a saved document’s outstanding task and shooting updates separately. A failed explicit share offers Retry sharing. Clearing site data removes local recovery information.
- The standard service, credentials, authentication lifetime, database, NAS deployment and production data are unchanged. Server-side delivery and access enforcement still require a separate connected implementation and verification.

## Related corrections

- For a recognized source-owner change, replace the prior assignment while the source still controls the owner. A manually changed primary owner remains independent. Adding an artist through a task card preserves the primary owner. The standard browser retains co-assignees, an empty assignment and a selected supervisor on reload.
- Scene grouping tries a matching scene group, then the linked clip. Fresh groups add one parent. Individual adds none. The ordinary one-hour path still ignores drafts and stale takes.
- Require an owner and due date for submission. A designated supervisor can return an approved delivery with a reason in the demo. A second submission retains the earlier review. Finalization and approval remain separate. The demo checks open children on both task and editor actions.
- The Episode tracker counts each leaf once. Completed work contributes 100%. Other recorded values stay between 0% and 100%. A checklist supplies progress if a percentage is absent. Generic counts still show completed tasks. The dashboard credits positive footage after completion, using the latest submission month or the completion month. Delivery-stage ownership takes precedence, then final assignees and current assignees.
- Project behind-the-scenes material uses a separate SceneFlow board in the same project. The demo can use its sample project videos. An uploaded production source and a generated picture sequence still need connected media checks.
- Separate team rooms keep their own posts and membership rules. The project board can add project topics without duplicating the project message. A project topic is visible to the project audience.

## Verification on the updated checkout

Both frontend builds succeeded. The lint check and all 241 Node tests passed, with zero skips. The standard preview assets were refreshed from the ordinary frontend build. The demo was built with the browser adapter. No server build, service smoke test, data migration or deployment was run.

| Evidence | Result |
| --- | --- |
| Browser profile and project controls | A lead disabled SceneFlow in Head. A reload preserved Off. A deep link showed Module inactive. Re-enabling opened the same editor. The sample artist saw View only. Cutroom and the project Moodboard also loaded. |
| Delayed project feedback | With a synthetic saved note and a controlled browser clock at 72 minutes, a workspace read committed one correction and its shot parent to IndexedDB. Two reloads produced the same correction ID and an empty queue. Unit checks also covered 59 minutes, prior manual work, stale drafts and a disabled module. |
| Item record | A linked sample message appeared on its Portal task and was absent from the project thread. Component checks covered routing from the asset, the category override and explicit Item only. |
| Episodes | An isolated Head project with two leaves at 100% and 50% displayed 75% in the browser. The main action and editor paths rejected a parent with unfinished work in automated checks. |
| Recovery | A saved source and pending reply were seeded in a fresh browser profile. Reopening SceneFlow delivered the reply once, cleared its pending record and retained the same post ID after reload. Controlled failures also covered retry while open and scoped calendar replacement. |
| Behind-the-scenes reel | The Cutroom asset control used a bundled project video to create and open a separate SceneFlow timeline. The main project timeline remained available. |
| Plans and review | Tests covered reloading a selected supervisor, co-assignees and unassigned work. A delegated supervisor could approve, return with a reason, and review a resubmission. The owner could finish the approved work. |
| Network boundary | The isolated browser checks used a static localhost preview. They sent no application writes over the network. They do not establish connected multi-user behavior. |

### Repeating the checks

Run these commands from the Portal root with the existing frontend dependencies installed.

```powershell
node --test portal/portal-parity.test.mjs portal/flow-integration.test.mjs portal/board-connections.test.mjs portal/flow-calendar.test.mjs
node --test portal/*.test.mjs
npm.cmd run lint
```

The browser cases used disposable sample profiles, controlled times and isolated records. The review did not wait a real hour. Reload recovery needs the same browser storage, user, project and document. A different device will not inherit local records. Neither the automated suite nor this browser review replaces the connected NAS pilot. Account invitation expiry, password minimums and session policy are unchanged.

### Source map

| Area | Frontend files under portal |
| --- | --- |
| Workspace access, scheduling and persistence | `browser-demo.mjs`, `demo-client.mjs`, `browser-integration.mjs`, `frontend-projection.mjs`, `feedback-release.mjs` |
| Task and report rules | `frontend-rules.mjs`, `main.jsx`, `tasks.jsx`, `dashboard.jsx`, `space-shared.jsx`, `space-production.jsx`, `space-people.jsx` |
| Message destinations and recovery | `module-threads.mjs`, `studio/delivery.mjs`, `studio/browser-retry.mjs`, `studio/host.js`, `studio/source/src/connected.js`, `studio/source/src/suite.js`, `studio/source/src/studio36.js` |
| Regression cases | `portal-parity.test.mjs`, `flow-integration.test.mjs`, `module-integration.test.mjs`, `board-connections.test.mjs` |
