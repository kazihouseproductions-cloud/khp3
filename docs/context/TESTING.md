# Frontend verification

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
node $tsc --noEmit --allowJs --jsx react-jsx --target ES2023 --moduleResolution bundler --module esnext --skipLibCheck portal/desk-data.mjs portal/cutroom-file.mjs portal/desk-types.d.ts portal/dashboard.jsx portal/task-sheet.jsx portal/resource-desk.jsx portal/task-import.jsx portal/desk-local.jsx portal/calendar-tools.jsx portal/message-tools.jsx portal/qboard-model.mjs portal/qboard-store.mjs portal/qboard-flow.jsx portal/qboard-exchange.mjs portal/qboard-workspace.jsx portal/task-status.mjs portal/task-symbol.jsx portal/project-navigation.jsx portal/workspace-navigation.mjs portal/module-model.mjs portal/module-store.jsx portal/modules.jsx portal/project-access.mjs portal/project-access.jsx portal/resource-rows.mjs portal/conversation-list.mjs portal/studio/mood-file.mjs portal/studio/delivery.mjs portal/task-picker.jsx portal/task-views.mjs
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
- The module tests cover shortcut order, all 12 editor choices, folder and archive visibility, type and text filters, file grants, linking, view-only access and revision conflicts. The browser creates a General Word document, types text, closes and reopens it, tests a viewer and revocation in a second tab, checks the directory link and launches a project Sheets file. It also verifies layout persistence, search reset after creation and loading both variable fonts.
- The creation test compares all 12 labels across the sidebar, page and modal. It checks that + Add New is a heading with no button. A focused browser run opened a new Mood board in General and a project, placed Model_Sheet.jpg from the project, reloaded it and confirmed the same file ID and version. The 375-pixel dialog had no horizontal overflow.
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

## Results for this handoff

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
