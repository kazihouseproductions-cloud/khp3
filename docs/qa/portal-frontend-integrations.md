# KHP Portal frontend integrations

See [current KHP3 readiness](frontend-readiness.md) for screen coverage, project creation, authentication, verification and the open FastAPI acceptance cases.

> **Historical verification** · The [QBoard 70.1 changes and test results](../context/QBOARD-PRD-PARITY.md) supersede the permission, routing, retry, reporting and test counts below.

30 December 2026 · KHP Portal 4.2 · Working tree based on `868c0f0`

This report covers the KHP Portal implementation. [QBoard in the reference app](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/) was the comparison target. In Portal, the corresponding surfaces are My tasks, the project task board, the editor task dock and Messages. The [reference audit](module-integration-spec.md) records the original behavior, the feature inventory, the pre-change gaps and the proposed future API and database contract.

**Verification result.** All 227 tests passed, including 36 new tests. Both frontend builds and the lint checks passed. An isolated browser run exercised SceneFlow, Cutroom, the project Moodboard, task details and Messages with synthetic data. No service, database, migration, webhook or deployment was changed. The reference site and the live Portal received no test writes.

## Where the changes run

| Surface | Behavior |
|---|---|
| Static Portal frontend built with `--web-demo` | The full implementation runs in the browser. `demo-client.mjs` intercepts the existing same-origin client calls. `browser-demo.mjs` and `browser-integration.mjs` adapt synthetic records. A failed write discards the working copy. No app server is required. |
| Standard frontend build | The UI changes, task and discussion controls, editor synchronization, and message links compile against the existing transport. The browser adapter is excluded. A connected service would have to support the new fields and validation for equivalent round trips. This work does not certify a connected deployment. |
| General or standalone files | These continue to use the separate local-module bridge. Opening a local copy does not publish it into a project, create a team conversation or grant anyone access. |

The demo can retain synthetic state in IndexedDB under `khp/browser-demo/v1`. The desk overlay uses `khp/qboard/v2/preview` with personal rows scoped to the demo identity. Delayed delivery preferences use local storage. A browser without available storage may use temporary state. An established store that fails a write returns an error. Only a same-origin, same-profile reload was exercised for the specific saved items described below. Closing a tab loses in-flight retries. Another device does not receive these changes.

## Workflows and acceptance criteria

| Source and action | Task result | Messages result | Conditions and failure behavior |
|---|---|---|---|
| SceneFlow → save feedback | The author's published feedback becomes eligible immediately, after an hour by default, or on manual dispatch. A note can be unanchored. | No post merely for creating work. | Exclude drafts, stale clips and missing takes. No automatic dispatch for another author. The open editor checks delayed work every 30 seconds. |
| SceneFlow → Turn into tasks | Use a shot or scene parent, or individual tasks. Reuse the parent and link the note once. Show All tasks after dispatch, including unassigned work. | No automatic conversation. | Recheck the current note, rights and selected items after flushing. A manual send removes only matching queued notes. A changed or missing source stops the selection. |
| SceneFlow → edit, recut or switch take | Keep the task identity. Update generated text, frame, shot, stage, level and eligible plan fields. Preserve manual changes and prior media references. | A prior shared selection keeps its own source. | A missing source retains the task and shows an unavailable state. A review or finalization request cannot silently authorize itself. |
| SceneFlow → reply | Reuse the linked feedback or shot task. | Address the task conversation or an eligible private pair. | Without an authorized destination the reply stays in SceneFlow. A retry with a changed audience pauses for Retry or Keep in SceneFlow. Distinct equal-time replies are retained. |
| SceneFlow → share a moment, range, storyboard or animatic | No new assignment. | A send carries a selection. Copy or cancel creates no message. | Preserve the playhead independently of the range start. Seek to the correct sequence and frame. A missing take must not silently substitute a different take. |
| Cutroom → Make task or Connect | One primary controls the matching source fields. Other created or connected jobs remain discoverable as Related. | A task link alone creates no discussion. New eligible artwork may create a progress post. | Keep a manually edited plan. Skip duplicate assignees and artwork. Plain page comments and document assignments stay in Writer. |
| Cutroom or Moodboard → post a discussion | No implicit task. | A project share creates one root across its project topics. Explicit teams receive one separate room post each. A team-only message skips the shared document and project feed. | Empty routes keep the note on the item. Receive from is read-only. Verify all recipients can access the project before delivery. Mixed routes can complete independently. |
| Writer → reply from the item or Portal | No implicit task or change of phase. | A shared inline reply follows the selected root. A Portal reply returns to the relevant item. | Resolve roots after mapping IDs. A quick reply waits for its root. Clearing the share leaves later comments local. Team conversations have their own replies. |
| Project Moodboard → card discussion or explicit share | Card tasks support Make task, Connect and the full planner. | Board only is the default. Open comment routes to the placement, tab, folder, mode and discussion when present. A folder-only share does not invent a card. | A gallery image can have several placements. Match the placement first. Keep a readable legacy permalink. An inaccessible target cannot be restored from the URL alone. |
| Task chat → configure Post to and Receive from | Preserve both route lists on the synthetic task. | An absent list uses the default project and department topics. An empty outgoing list prevents broadcasting. An incoming team subscription reads the eligible room. | A mention or a matching department label does not grant room access. Direct messages stay outside public subscriptions. |
| Messages → Create task from text | Make an unassigned draft using up to 160 trimmed Unicode characters. A project reply can inherit its existing task as parent. On assignment, keep the original source and show the assigned task in place of the draft. | The original post or reply shows the draft, then the live task title and phase. Source reply opens the exact conversation. | A repeated command uses one key. A new explicit conversion has a new key. Make task remains available for immediate project assignment. |
| Team or direct conversation → Create task from text | Only the creator gets the private draft. Promotion requires a new public title. | No private body, original room ID or private source link goes to the shared project task. | Hide inaccessible sources. Opening a private draft never prefills shared task text. |
| Studio → assign, unassign or change supervisor | A blank owner stays blank. Preserve the supervisor and secondary assignees. Mine includes secondary assignees. | Assignment metadata does not create a public post by itself. | Only existing authorized users may change work. Being a secondary assignee grants no additional write privileges. |
| Storyboard → publish or clear shooting calls | Update this scope's calendar markers. | No task or chat side effect. | A successful storyboard save can precede a failed calendar update. Retry only the calendar, coalesce newer snapshots and leave other scopes intact. |

## Finding register

The G numbers refer to the original [QA findings](module-integration-spec.md#findings-and-reproduction). Some observations were defects in the reference. Portal retains its safer behavior in those cases.

| Gap | Implemented behavior and evidence |
|---|---|
| G01 | The editor Reply action opened the correct thread in the browser and accepted a reply. The task chat's refreshed log also uses the reply-capable renderer. |
| G02 | Draft and actor checks run for automatic and manual work and reply dispatch. The reply tests include missing recipients, equal timestamps and changed recipients. |
| G03 | Zero routes cannot expand into a project post. The team-only composer avoids shared document writes. Verified the project feed did not contain a team-only test post. |
| G04 | An already-reviewed note stayed in review through manual dispatch and reload. Review controls retain authority over approval, completion and reopening. |
| G05 | A blank owner, explicit supervisor and multiple assignees round-trip in the browser model. A browser walkthrough verified the unassigned child and named supervisor after reload. |
| G06 | Stale task and parent IDs fail before publishing. An identical retry returns the existing result. A changed message under the same key conflicts. A dock retry retains the original ID. |
| G07 | Projected time, take, difficulty, unavailable state, ranges and current sequence are covered by the Flow tests. Open source sought the browser to the original feedback at 2.1667 seconds. |
| G08 | Structured placement links, out-of-order roots, quick replies and folder shares are covered. The browser caught a double-encoded card selection. The corrected Open comment action reopened the exact image discussion. |
| G09 | The browser created two tasks for one placement and retained one Primary and one Related after reopening. Automated checks cover independent plans, media and completion readback. |
| G10 | Delivery queues, Writer keys and task matching include document identity. Project labels follow renames. Legacy keys have a bounded fallback. Tests use duplicate local IDs in separate documents. |
| G11 | Saved editor content and pending task, reply or calendar delivery have distinct states. Task and calendar projections retry in the open tab. Explicit comment shares expose Retry sharing. |

## Frontend data contract

Paths below are relative to `portal/`. The following are the in-use frontend fields. Proposed future entities, foreign keys and event endpoints are documented separately in the [backend handoff](module-integration-spec.md#backend-handoff).

### Identifiers and ownership

| Record | Required interpretation |
|---|---|
| Project and document | Use `project`, scope `p/<project>`, module `writer` or `flow` and immutable board ID. A Writer placement uses `boardCard/<cardId>`. The item key is JSON of `[scope, kind, documentId, assetKey || id]`. The Writer index keeps other documents when refreshing one document. |
| Desk task | `id` is the Studio job key. `parent` is a Studio parent or the project ID. The synthetic Portal task has its own `id` and `studioId`. Resolve within the project. Never infer identity from the title, shot number or position in the list. |
| Work plan | The desk uses member names. Portal uses member IDs in `owner`, `studioAssignees` and `studioSupervisor`. The primary owner comes first. Empty strings and an empty array represent no assignment. Ambiguous display names fail validation. `studioRoutes` holds optional `postChannels` and `receiveChannels` arrays. |
| Source | `origin` is primary. `portalSource` can carry a related-only source. `relatedItems` contains additional scoped keys. `portalBoard` identifies the source and `writerDocument` disambiguates Writer documents. `studioSource` carries the validated route, item, title and optional unavailable or requested-status marker. |
| SceneFlow | Keep the feedback ID, clip ID, sequence ID, take ID in `version`, immutable source seconds in `sourceTime`, previous timeline context in `capturedTime` and resolved seconds in `time`. A group follows `link` to the shot. File revision numbers on Portal references are distinct from editor take IDs. |
| Delivery | Queue rows are `{scope,board,by,item}`. Preferences are keyed by project, board and actor. Save a source snapshot without private reply bodies. A reply ID is preferred to a timestamp. Legacy equal-time replies use their occurrence order. |
| Project post | `portalPostId` connects a desk message ID to the corresponding Portal post ID. `reply`, `parent` and `replyTo` must resolve consistently within the audience and task. A private pair cannot become a project conversation. |
| Card post | `studioCard` carries project, board and card, with optional discussion, tab, folder, boardMode and imageId. Validate location against the linked Moodboard. For a folder share use `studioReference` with no synthetic card. Only parameter values are encoded inside the hash selection. |
| Team delivery | An explicit `Team · Name [id]` choice resolves to `team:<id>` with `folder=<project>` and validated links. `studioDiscussion` holds the source thread, item key and board. Incoming team rows remain outside the shared desk and Writer document. A stale team choice must fail closed. |
| Message conversion | A project draft or task uses `message-task/<attempt UUID>/<original post ID>` in its creation key. A private conversion uses an opaque UUID and the creator's local `messageSources[uuid] = {post,room}`. Check access again before navigation or promotion. |

### Status and delivery transitions

- Published `pending` feedback maps to In progress. A task with no owner or planned date can display To plan. `done` maps to Submitted, displayed as In review. When a project lacks a Submitted phase the demo retains `studioReview` without fabricating a review decision.
- `approved` and `complete` describe requested transitions when the Portal state differs. The editor records `origin.requestedStatus`. Portal's actual review and finish phase control final readback. Active review conflicts return an error. Source removal sets `unavailable` and preserves work.
- A source save, a task projection and a message share are independent operations. Each write starts from a current revision. An obsolete desk save fails with 409. An unknown reply, task, room or attachment cannot fall through to an unrestricted post.
- Studio messages use a project and delivery ID plus a fingerprint of the actor and canonical payload, excluding the generated send time. Portal room posts use actor and request ID plus a payload fingerprint. Same content and key return the existing result. A changed body or destination under that key returns 409. An intentional new send uses a fresh key.
- Project topics use a single project post. Distinct team rooms receive separate posts with stable per-recipient request IDs. This preserves room access and independent reply histories. Delivery across rooms is sequential. Retrying after partial success must reuse the successful recipients' keys.
- Open-editor task and calendar retries start at 1.2 seconds and back off to 60 seconds. Source saves are not replayed to repair a projection. A missing or changed reply audience must be resolved before delivery. There is no durable background outbox.

### Parent and editor messages

Both sides check the same origin and the expected frame. The parent rechecks access when following work or creating a draft.

| Direction | Payload | Effect |
|---|---|---|
| Portal → Studio | `khp:threads {project,posts,jobs,teams,messageWork}` | Refresh the viewer's projections. Work entries contain `{post,id,title,phase,draft}`. The mapping stays outside shared task and message records. |
| Studio → Portal | `khp:messageTask {project,post,text,request}` | Validate a UUID, visible project post and source selection, then create a local unassigned draft. |
| Studio → Portal | `khp:messageWork {project,post,id}` | Resolve the current linked item and open the draft form or assigned task. |
| Studio → Portal | `khp:card {board,card,selection}` | Check the project board, then route to the card with the tab, folder, mode and discussion. |
| Studio → Portal | `khp:inbox {team? or person?}`, `khp:task {id}`, `khp:navigate {params}` | Open the validated conversation, task or editor selection. A team and a direct pair are separate audiences. |

## Verification and reproduction

Run from the Portal repository root with Node 24 and the existing dependencies. The verified runtime was Node 24.19.0.

```powershell
npm run lint
npm test
npm run build
npm run build -- --web-demo
node scripts/portal-vercel.mjs
```

The last two commands reproduce the static site in `portal/dist`. Serve it over HTTP using the existing rewrites from `vercel.json`, which map `/studio`, `/writer`, `/flow` and `/editor` to their HTML files. A local file URL cannot reproduce the frame origin or fetch behavior. Verification used temporary build directories with the same sample assets, plus ESLint on each newly bundled Studio host.

| Automated coverage | Tests | Purpose |
|---|---:|---|
| `browser-integration.test.mjs` | 11 | Synthetic adapter writes, assignment, phase fallback, message identity, routing, cards, team access, rename and retries |
| `flow-integration.test.mjs` | 8 | Note and shot synchronization, selection, delayed delivery, source changes, ranges and privacy |
| `flow-calendar.test.mjs` | 2 | Retry after source save, replacement, clearing and isolation |
| `board-connections.test.mjs` | 7 | Writer and Moodboard links, quick replies, completion, duplicate artwork and placement identity |
| `message-task.test.mjs` | 7 | Message-to-work lifecycle, private sources, exact reply navigation, visibility and request identity |
| `message-task-render.test.mjs` | 1 | Render the Portal forms, conversation and task details against a synthetic projection |
| **New / total** | **36 / 227** | All passed. Zero failures and zero skips. |

### Browser walkthrough

1. Open project Head in Cutroom using the synthetic lead. Select the explicit Animation team and send a test message. Open Animation in Messages. Verify the scene-one link and absence from the Head project feed. Convert the team post to a private draft. Verify the shared title remains empty.
2. In the project feed open the Polish the blink timing thread. Reply and choose Create task from text on the reply. Reopen the reply from the project Moodboard. Follow its unassigned link, create the task and follow Source reply back. Check the existing parent and the replacement Backlog link on the reply.
3. In Blink & turn, enable feedback and open the right panel. Set the first note to In review, select it and use Turn into tasks. Choose Shot grouping, leave the owner blank and select Arif Ahmed as supervisor. Reload the same origin. Verify the child under 01_010, its status, supervisor and owner. Follow Open source and confirm playback at 2.1667 seconds.
4. In Head studies open the Lookdev.jpg discussion. Create two card tasks. Verify Primary and Related before and after reopening. Choose Project Messages and post a comment. Follow Open comment from the Portal inbox. Verify the same placement and expanded discussion, with Board only restored for new comments.

### Implementation map and remaining limits

- Browser model and projection code lives in `browser-demo.mjs`, `browser-integration.mjs`, `module-threads.mjs`, `studio/team-routes.mjs`, `studio/host.js` and `studio/pages.jsx`.
- Editor logic lives in `studio/flow-project.mjs`, `studio/writer-project.mjs`, `studio/delivery.mjs`, `studio/mood-file.mjs`, `studio/source/src/` and the Writer and Flow modules. Source references render through `creative-pages.jsx` and `conversation.jsx`.
- Message conversion and assignment support is in `message-task.mjs`, `message-tools.jsx`, `main.jsx`, `qboard-model.mjs`, `task-views.mjs`, `task-status.mjs`, task sheets and the relevant list, project, account, calendar and production views.
- The static demo still uses included project media. Arbitrary Studio media uploads, production permissions, multi-device delivery, offline recovery after browser closure and sustained concurrency were outside the verified scope. Team message visibility does not change the underlying project file permissions.
- The timer and failure cases were tested with controlled clocks and synthetic failures. The browser run did not wait a real hour. The test result does not imply that every original release gate, device class, deployment or future backend contract has been certified.
