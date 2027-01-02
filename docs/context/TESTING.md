# Frontend verification

## KHP3 frontend checks

31 December 2026 · [Coverage and open release work](../qa/frontend-readiness.md) · [Frontend handoffs](../COORDINATION.md#frontend-handoffs)

Run from the repository root with Node 24 and the two installed dependency trees. Chrome and Playwright must be available to the test environment. The original HTTP preview and service checks use the reference artifacts described below. The KHP3 UI bundle and browser fixtures need no real accounts or NAS connection.

```powershell
npm run build
npm run check
npm run preview:access
node portal/frontend-tests/access.e2e.mjs
node portal/frontend-tests/desk.e2e.mjs
$env:PORTAL_BUILD = Join-Path $PWD "portal/dist-qa-khp3/demo"
node portal/build.mjs --web-demo
node portal/frontend-tests/members.e2e.mjs
node portal/frontend-tests/screens.e2e.mjs
node portal/frontend-tests/ai.e2e.mjs
Remove-Item Env:PORTAL_BUILD
```

Open the HTML printed by `preview:access` to try the new session, security, Admin and project controls. It runs offline with synthetic responses. The fixture has no real identity, password, persistent access or project. The default output is `portal/dist-qa-access`. Set `PORTAL_ACCESS_PREVIEW` to change the output for both build and test.

Local verification passed the standard and web-demo builds, lint, 281 Node tests, all three reference HTTP suites and the five Chrome suites above. The screen sweep checks 53 paths at each of two widths. Run [API01–API14](../backend/API-FRONTEND.md#acceptance-checks) with real server enforcement before release.

> **30 December 2026** · Run the [QBoard PRD acceptance checks](QBOARD-PRD-PARITY.md) alongside the existing suite. They include a controlled clock, repeated reads, item-only visibility, child completion and permission changes.

## Canvas verification

The local Canvas run passed 273 Node tests, lint, three HTTP smoke suites, targeted type checks, production and demo builds and the desk, members and AI browser suites. The broader Portal JavaScript check retained 52 existing diagnostics. The static demo also preserved a sticky note after an immediate close, kept a second canvas blank, listed the first canvas in the Messages attachment picker and left the existing Writer board available separately. These checks used isolated fixtures.

Run `node --test portal/canvas-model.test.mjs` for document identity, empty initialization, image version retention, role and tab checks, task visibility and linked project replies. Run `node portal/frontend-tests/desk.e2e.mjs` with Playwright and Chrome for the original KHP editor in a temporary Portal workspace. The browser suite covers the following flows.

- Verify **Tools** contains Cutroom, SceneFlow and Canvas. Each location selector starts with **General** then **Shared with me**. Open a shared project and switch tools. Check that each empty group starter is one keyboard-accessible button with readable muted previews. In Canvas, create a blank canvas, save a board-only note and explicitly share another comment to Project Messages.
- Reply as a second project member. Follow Open comment to the selected card. Verify that project replies stay out of the document and the board-only text stays out of the message feed.
- Make a task, use its reference to return, place the task and change its phase in another tab. The live pin must update to In review, including the same status symbol as Portal. Reload to verify the pin. Check the canvas stays out of Cutroom’s individual file list.
- Manually verify the board name, save indicator, project picker and toolbar at 375 pixels. Use the desktop tools to create a sticky note, open a project task, and check the current project inbox. Verify an existing Writer Mood board still opens in Writer.

The separate Canvas editor type check uses TypeScript with `--noEmit --allowJs --allowImportingTsExtensions --jsx react-jsx --target ES2023 --moduleResolution bundler --module esnext --skipLibCheck --types react portal/creative/mood.jsx` and the installed React type declarations.

## Cutroom and SceneFlow verification

Run `npm run check` and `npm run build` from the repository root. Run `node portal/frontend-tests/desk.e2e.mjs` separately with Chrome and Playwright. The tests use a temporary preview fixture. The members and AI browser suites use the web demo build. The navigation checks exercise both studio pages, project retention, legacy bookmarks, duplicate names, independent panels and file access. A second browser profile cannot test synchronization of new group panels because they live in local IndexedDB.

The split-page run passed 269 Node tests, lint, all three smoke suites, the production and demo builds and the desk, members and AI browser suites. The targeted frontend type check passed. The wider `--checkJs` run on `portal/main.jsx` retained 52 earlier diagnostics. The separate Writer and SceneFlow check had 527 diagnostics, down from 529 in the same checkout. A separate Chrome pass opened all nine Cutroom and four SceneFlow tools and checked that each editor link kept the group ID and tool. At 375 pixels the project selector replaced the rail with no page overflow. These are local checks with no production deployment.

## Assistant and Moodboard verification

### Check KHP Chatbot in the standard application

The 31 December local run passed the standard build, source lint, 278 Node tests, HTTP smoke tests and the desk and AI browser suites. The desk suite used a temporary Portal store. The AI suite used isolated synthetic responses. No live provider was exercised.

Use Node 24. After `npm run setup`, start with `npm start` and open [My tasks](http://127.0.0.1:4317/#/My%20tasks). Use an isolated workspace for tests that save changes.

1. Open the robot button labeled **KHP Chatbot**. On a phone open **More**. Ask “Show active tasks in Head” immediately. Check the source paths, then ask “Show the Dream Stage project brief” and verify that the project changes. Clear the project to return to workspace search.
2. In a project context, review a task and cancel. Verify no write. Confirm a separate change only in a test workspace. Check that a personal preference clears after reload.
3. In a project Cutroom, open Mood board → Freeform → Generate image. Choose a note and check the prompt. **Generate** must stay disabled. Confirm there are no requests to `/ai/` from standard local chat or image cards.
4. Run `node --test portal/standard-tools.test.mjs` and `node portal/frontend-tests/desk.e2e.mjs`. The browser suite uses a temporary store and checks the starter previews at 375, 1320 and 1800 pixels.

### Optional synthetic adapter checks

Use the automated suite below for isolated regression tests. To check sample image generation manually, use a separate checkout after setup with `PORTAL_BUILD` unset. The static packaging script always writes to `portal/dist`, which is also the output directory of the standard local app.

```powershell
npm run build -- --web-demo
node scripts/portal-vercel.mjs
npm exec --yes --package=serve@14.2.8 -- serve -n -l tcp://127.0.0.1:4322 portal/dist
```

Open [Head in Cutroom](http://127.0.0.1:4322/?as=th#/Cutroom/p:head). Choose **The first blink → Mood board** and stay in Freeform. Add a note, then choose **Generate image** beside **Image**. Use **Choose notes** to select the note, review the prompt and click **Generate**. Reload and check that the sample image stays on this board. **KHP Chatbot** in the editor should show the same Cutroom title. Stop the preview with Ctrl+C.

The [AI plan](QBOARD-AI-PLAN.md#what-you-can-try-today) lists the other workflows. General files, Canvas, read-only boards and projects without the Mood board tab do not offer **Generate image**.

### Automated checks

Run from the repository root after setup using Node 24, Chrome and Playwright. The browser test loads `playwright` from the test environment. The AI suite serves a synthetic build through Playwright request routing. It rejects outbound and unhandled AI requests. It does not call a provider, spend credits or exercise protected AI endpoints.

```powershell
node --test portal/ai.test.mjs
$env:PORTAL_BUILD = Join-Path $PWD "portal/dist-qa-ai-check/ai-verify"
node portal/build.mjs --web-demo
node portal/frontend-tests/ai.e2e.mjs
Remove-Item Env:PORTAL_BUILD
```

For broader regression coverage, use the handoff's generated preview assets. A fresh Git checkout omits `portal/prebuilt`, `portal/preview.mjs` and `portal/protected.mjs`. The existing `npm run build:preview` command generates those files for the full smoke suite. The AI checks above run independently.

```powershell
npm run check
$env:PORTAL_BUILD = Join-Path $PWD "portal/dist-qa-ai-check/build"
npm run build
node portal/frontend-tests/desk.e2e.mjs
$env:PORTAL_BUILD = Join-Path $PWD "portal/dist-qa-ai-check/demo"
node portal/build.mjs --web-demo
node portal/frontend-tests/members.e2e.mjs
Remove-Item Env:PORTAL_BUILD
```

The Cutroom update passed 13 AI tests and all 274 tests in the full Node suite, lint, three HTTP smoke suites and the scoped TypeScript check. The broader Portal JavaScript check retained the same 52 diagnostics by file, code and message. A separate export of the staged frontend passed both builds and the AI Chrome suite after installing both lockfiles. The packaged static demo also passed the manual path above in headless Chrome.

The original pilot passed 12 AI tests and 263 tests overall. Its separate Writer check passed for ImageGenerator and recorded 211 existing diagnostics across the broader ProjectMoodBoard imports.

- `portal/ai.test.mjs` checks source resolution, project boundaries, duplicate decisions, cancellation, stale review, lost-reply receipt lookup, personal isolation, shared memory, permission changes, active-module and budget gates, imported text selection, link direction and versioned image jobs. It rejects a stale Cutroom script, a missing Mood board tab and reuse of an image request on another board.
- `portal/frontend-tests/ai.e2e.mjs` covers task review, reassignment, changed input, two rapid clicks, a simulated lost response, memory controls, a late reply from a previous project, phone navigation and returning to a citation draft. It creates a project Cutroom through the directory, generates a sample and reloads the saved result. It then opens a separate Mood board file, checks isolation, reverses two notes, reloads a running demo job, retries a failed attachment without another version and changes a note while a job runs.
- Before enabling protected AI, repeat access revocation during retrieval and attachment, duplicate decisions across tabs and devices, actor changes, history deletion, memory expiry, exact file permissions, price changes, budget limits and recovery after a service restart. Test real message previews with read receipts disabled. These require service fixtures outside this frontend change.

## QBoard 70.1 update

The previous QBoard update passed 241 local tests and frontend lint. See [verification on the updated checkout](QBOARD-PRD-PARITY.md#verification-on-the-updated-checkout) for the browser checks and limits. Earlier results below document the original handoff.

## Members and access verification

The Members update passed all 251 Node tests, including 10 directory and reporting tests. Lint, the source, preview and protected service smoke tests, the production build, the static demo build and both Chrome suites passed. The scoped TypeScript command passed. The wider checkJs diagnostic still reports 52 existing issues across the Portal imports, down from 56 before this update. Comparison by file, code and message found no new diagnostics. All browser and service checks used local fixtures.

Run from the repository root with Node, Chrome and Playwright available to Node. The browser test loads a separate synthetic build through Playwright request routing and never targets a live workspace.

```powershell
node --test portal/member-directory.test.mjs
$env:PORTAL_BUILD = Join-Path $PWD "portal/dist-qa-members"
node portal/build.mjs --web-demo
node portal/frontend-tests/members.e2e.mjs
Remove-Item Env:PORTAL_BUILD
node portal/frontend-tests/desk.e2e.mjs
npm run check
npm run build
```

- The directory tests check search routes, inactive accounts, partial counts, duplicate assignees, completed work, private conversations, distinct project grants, reporting changes and branch exclusions.
- In the isolated demo, Lina sees Nadia’s ten ongoing assignments as a total. She sees no hidden task or project names. An admin sees the ten rows, can open Head’s Overview and Directory, and can follow a task assignee back to the profile. The test covers global search, message sender links and a 360 px screen.
- Change Samiul to Supervisor and assign Lina to him. He can open her four ongoing tasks and Paint. Restoring her previous supervisor removes that access. The test changes only its disposable fixture.
- The separate preview suite checks that the project editor includes Lina and Samiul in one administrator review. Neither grant is saved before confirmation. It also covers the standalone module viewer’s access, blocking unapproved completion and keeping document replies local. The full browser runs are separate from npm run check.

## Setup and commands

Use the KHP-PORTAL root with Node 24. The handoff has separate root and portal dependency trees. Both were already installed for this run. On a fresh checkout with no modules, npm run setup installs both locked trees. The project has no npm typecheck script and no bundled browser test runner. No package versions, scripts or lockfiles were changed.

| Command | Scope |
| --- | --- |
| npm run lint | Existing ESLint checks on the Portal, Studio, creative and script globs |
| npm test | Node test runner over portal/*.test.mjs. npm run test:portal is an alias |
| node --test portal/desk.test.mjs portal/task-views.test.mjs portal/qboard.test.mjs portal/modules.test.mjs portal/project-access.test.mjs portal/resource-rows.test.mjs | Frontend unit and workflow tests with synthetic users, projects, posts and files |
| npm run test:http | Isolated session and HTTP tests using the source build |
| npm run test:preview | HTTP tests using the portable preview |
| npm run test:service | Protected service smoke test with a disposable service store |
| npm run check | Runs the five lint, test and smoke commands together. Does not run the standalone browser suite or TypeScript |
| npm run build | Minified production browser bundles for Portal and the creative editors. PORTAL_BUILD can select an absolute output directory |
| node portal/frontend-tests/desk.e2e.mjs | Standalone React component and end-to-end checks in headless Chrome |

The browser suite needs Playwright available through Node module resolution or NODE_PATH and a browser channel installed locally. It uses createRequire so an external installation works. This run used Playwright 1.62.1 and the installed Chrome channel. PORTAL_BROWSER can select another compatible channel. The script selects a free loopback port, creates a temporary preview store and build directory below portal, launches its own server and closes it after the test. It does not accept an external service URL.

## Module connection checks

Run `node --test portal/conversation-list.test.mjs portal/module-integration.test.mjs portal/module-threads.test.mjs portal/studio.test.mjs portal/creative-links.test.mjs portal/production.test.mjs portal/notifications.test.mjs` from the repository root. Use [the two-account scenarios](MODULE-CONNECTIONS.md#acceptance-checks) in an isolated browser demo for the actual dock, card and conversation controls. Keep these sample writes off the active website. A browser-only run cannot establish separate-device delivery or a background scheduler.

## Type checking

Use the TypeScript 5.9.3 CLI. For PowerShell, set $tsc to the absolute path of an existing typescript/lib/tsc.js. If the tsc command is on PATH, replace the first two tokens of each command with tsc. The first check covers the new runtime files using their @ts-check directives and declarations.

```powershell
node $tsc --noEmit --allowJs --jsx react-jsx --target ES2023 --moduleResolution bundler --module esnext --skipLibCheck portal/desk-data.mjs portal/cutroom-file.mjs portal/desk-types.d.ts portal/dashboard.jsx portal/task-sheet.jsx portal/resource-desk.jsx portal/task-import.jsx portal/desk-local.jsx portal/calendar-tools.jsx portal/message-tools.jsx portal/qboard-model.mjs portal/qboard-store.mjs portal/qboard-flow.jsx portal/qboard-exchange.mjs portal/qboard-workspace.jsx portal/task-status.mjs portal/task-symbol.jsx portal/project-navigation.jsx portal/workspace-navigation.mjs portal/module-model.mjs portal/module-store.jsx portal/modules.jsx portal/project-access.mjs portal/project-access.jsx portal/resource-rows.mjs portal/conversation-list.mjs portal/studio/mood-file.mjs portal/studio/delivery.mjs portal/task-picker.jsx portal/task-views.mjs portal/member-directory.mjs portal/members.jsx portal/demo-members.mjs portal/member-directory.test.mjs
```

The broader diagnostic enables checkJs across the full Portal entry point and its imports, including modules shared with the service.

```powershell
node $tsc --noEmit --allowJs --checkJs --jsx react-jsx --target ES2023 --moduleResolution bundler --module esnext --skipLibCheck portal/main.jsx
```

## Fixtures and coverage

- portal/desk.test.mjs uses in-memory project and assignment fixtures with a year boundary, an incomplete checklist, version pins and an unrelated project. Assertions cover request fields, range moves, deadline policy, cycle checks, totals, zero overrides, footage parsing, scoring, exclusions, XML equations, escaped CSV, URL validation and scoped message matching.
- portal/qboard.test.mjs contains 36 cases for project and account scoping, parent cycles, concurrent edits, undo and redo, credit splits, delegation, requested changes, visibility, role loss, ledger pricing, read-only access, routes, reactions, vote removal, backup validation, stable import keys, timed alerts, approved schedule proposals, status changes on future assignments, old dashboard links, staff access and project ancestry.
- The file tests construct a Yjs document, encode a Cutroom envelope, update one task and read it back. They check completion flags, invalid input, unknown fields, another task, script text and the unchanged input. No user project file is needed.
- The browser suite mounts the real React shell. It exercises project filter clearing, dialog focus return, empty results, column visibility, draft assignment, grouped capture, plan validation, task rescheduling, extensions, calendar reset, reminders and keyboard shortcuts. It reads back the preview projection to distinguish local records from persisted Portal tasks. It verifies the position of Save plan inside the dialog.
- Task view tests cover phase-only review, explicit review decisions, the configured finish phase, participant scope and multiword search. Chrome checks My tasks as the landing page, navigation order, the three-dot menu, keyboard dismissal, empty picker results, project switches and supervisor persistence after creation and reload. A transfer test drops a supervisor who lost eligibility. A supervisor without administrative rights sees the queues and cannot open user management.
- Browser checks also cover moving and connecting cards, reload, module filtering, image votes, score previews, workbook download, supervisor navigation, Cutroom import and download, labor undo, saved posts, an image crop and undo, drawing, upload, sending and feedback recipient selection. A second preview identity checks that the first person's board, restricted project and supervisory controls are unavailable.
- Cross-account checks open a second tab in the same browser context, observe a new production stage, accept a handoff and review a delegated request. A proposed brief is approved by the project lead. The test verifies that Portal review and description remain unchanged. Budget access is granted and revoked while the recipient’s dialog is open.
- The suite saves filters, reloads a draft, verifies a dismissed reminder stays off the bell and keeps the agenda item. It downloads a personal backup and restores it into a new browser profile. A task list import is staged for review, assigned and inspected for its caption and stage. A renamed Cutroom file is checked in another profile.
- The module tests cover the nine Cutroom and four SceneFlow choices, group identity, per-tool permissions, legacy bindings, panel revisions, folder and archive visibility, type and text filters, file grants, linking, view-only access and revision conflicts. The browser creates a General Word document, types text, closes and reopens it, tests a viewer and revocation in a second tab, checks the directory link and launches a project Sheets file. It also verifies layout persistence, search reset after creation and loading both variable fonts.
- The browser suite checks two direct sidebar links, no Modules entry, project retention when switching, reload, type isolation and individual creation. It creates two Cutrooms with the same name, edits Word, visits Sheets and Slides and returns to Word. The second document must stay blank. Two SceneFlow groups in one project must keep their storyboard panels separate when switching to Edit and reopening the first group. Run `node --test portal/module-groups.test.mjs portal/modules.test.mjs` for model coverage and the desk browser suite for these flows.
- For a manual check, select Cutroom, choose a project and add a group. Switch to SceneFlow and confirm the same project is selected. Add a SceneFlow, check each list shows only its own group and open each tool. Use the Studio tool switcher. Reopen each group after a reload, check the saved links and verify the 375-pixel layout has no horizontal overflow. Test existing project storyboards separately. Additional group panels only persist in the current browser profile.
- A focused browser run opened a new Mood board in General and a project, placed Model_Sheet.jpg from the project, reloaded it and confirmed the same file ID and version. The 375-pixel dialog had no horizontal overflow.
- The conversation tests cover interleaving all three types, preserving avatars, folder and team icons, starring, reply activity, search, reload and selection. The browser explicitly sends one project post to two permitted team channels. The editor inbox posts a direct message under the original pair. The fresh account starts with Newer messages. The suite checks the icon-only board action, red counts, persistence across reload, reading one thread, closing the bell without reading and marking Portal updates read separately from local alerts.
- The board test follows both legacy editor links, checks an old board without creating a revision, posts a board-only note, subscribes to a team and shares a second comment. The fixture drops the response after accepting the post. Retry produces one root. The second account replies in Messages and the first replies on the card. The unrelated script stays unchanged.
- The integration tests exercise stale board revisions, image and task pins, archived access, filtered task and team rows, different post IDs, failed share retries and private feedback recipients. A synthetic browser fixture cannot confirm delivery on another device.
- A project path link must keep focus through the next paint. Enter opens the corresponding project and Back restores My tasks. A separate regression run repeated this path 12 times.
- Resources tests cover legacy URLs, search, Library filters, linked-copy deduplication, permissions and previews. The project options test verifies the two dividers and borderless rows, keyboard focus, people and team search, a team grant with a personal exception, draft recovery, confirmation, reversal and the full Admin editor. A separate account can edit direct subproject membership. Another sees a read-only list. A 320 px check covers the access dialog and all five resource tabs.
- The browser checks 21 routes at 375, 768 and 1320 CSS pixels for overflow of the main region. Each My week, My performance and Supervision section has a border on all four edges at each width. The tests cover Supervision within Admin and the absence of the old sidebar entry, legacy hashes, Back with an active workload filter, account isolation and both empty and populated delivery views.
- In Dream Stage, move Prepare projection tests from To do to In progress, Completed and back. The assigned diamond changes to a circle, a star and a diamond. Check the board action, task rows, sheet and weekly schedule. Open a parent or child project from a path using the mouse or Enter. Verify that the notification path opens Overview and the task title still opens its record. Intentional horizontal scrolling within the sheet and canvas is allowed. Browser exceptions fail the suite.
- Source and preview smokes cover linked editors, media ranges, sessions, request replay, stale saves, private read state, permissions and revocation. The protected service smoke exercises the existing service separately. No live service was targeted.

### Mocked API example

Successful browser writes use the disposable preview. A simulated HTTP outage intercepts the Portal API, leaving the account gate intact. The browser test removes the interception and uses Retry now to verify recovery.

```js
await page.route("**/api?**", route =>
  route.fulfill({ status: 503, body: "Offline" })
)
await page.goto(base + "/?as=th#/My%20tasks/Week")
await button("Retry now").waitFor()
await page.unroute("**/api?**")
await click("Retry now")
await page.locator("main .deskWeek").waitFor()
```

The suite also intercepts the second task in a grouped capture and returns HTTP 409 with the following body. The dialog retains only the unsaved row. The test then removes the mock, retries and verifies that there are two records and one tab-only parent link. For permission failures it simulates a browser denying microphone and display access, then verifies that a sketch can still be sent.

```json
{"error":"A newer version was saved. Reopen this item before saving."}
```

## Original handoff results

| Check | Observed result |
| --- | --- |
| Runtime | Node 24.19.0 |
| Unit and integration tests | 191 passed with no failures, skips or cancellations. Includes conversation ordering, editor connections, project access grouping, task views and searchable choices |
| Lint and HTTP checks | Passed in npm run check, including source, preview and protected service |
| Browser components and routes | Passed in headless Chrome using isolated fixtures. Visually reviewed My tasks, My week, My performance, Admin → Supervision, project overview, board, notifications, chat, Modules, the creation dialog, Word, Sheets, Resources, Library, project options and access at desktop or mobile widths |
| Production build | Passed. All 14 emitted assets matched portal/dist and portal/prebuilt after refresh. The running local preview served the current main.js, main.css, mood.js, mood.css, scene.js, scene.css, studio.js and studio.css. The separate web demo build also passed |
| Targeted TypeScript check | Passed for the frontend files in the command above |
| Broad JavaScript diagnostic | 54 pre-existing diagnostics before and after this pass. No differences when comparing file, code and message without line locations. The optional full check still exits with errors |

Check git status --short and git diff --check. The generated portal/dist and portal/prebuilt folders are ignored by Git. Compare SHA-256 inventories of the handoff tree, installed dependencies, original working folder and source archive for scope verification. The original distribution checksum manifest describes the initial extraction and is not a checksum for an edited working copy. The browser build was staged separately. Do not use build:preview for a frontend-only refresh because it also regenerates service code.

Separate browser smoke runs launched all 12 choices from General and from the Dream Stage fixture. The project run checked the editor modes and tested the explicit Open module link with pop-ups blocked. It opened the saved file once. Launch coverage does not establish every editor operation. The existing optional /spelling/en-us.txt request returns 404 in the local fixture. The supplied source lacks this dictionary. Word creation, editing and reopening passed without it.

## Manual follow-up

On a supported device, check microphone, dictation and screen-sharing permission prompts, cancellation, recording codecs and playback. Review project audience before posting media. Check native PDF display, a real spreadsheet application's recalculation and long task lists. Exercise screen readers, physical touch drag, reduced motion and alternate browsers. Rehearse conflicts with another signed-in user before enabling a shared replacement for the preview data layer. Hardware readers, live NAS deployment and full visual validation of every embedded editor are outside this run.
