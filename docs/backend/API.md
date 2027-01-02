# Portal API and frontend integration

**31 December 2026 · Target contract and incremental implementation.** Keep the existing React and Studio interfaces, editor formats and bookmarks. Switch their network and saved-data clients directly to the new FastAPI service on the Synology. No Node backend, legacy HTTP action router or second QBoard session. The catalogs below cover the full target.

Use the [current implementation tracker](IMPLEMENTATION-STATUS.md) for coverage. Export the actual public schema with [khp.generate](../../backend/README.md#contract-and-code). The [contract test](../../backend/tests/test_contract.py) verifies each implemented method, path and unique operation ID against its catalog and compares the generated TypeScript. Catalog entries alone do not establish coverage of every field, permission or acceptance case.

[Backend decisions](README.md) · [Connecting the current frontend](API-FRONTEND.md) · [Security](SECURITY.md) · [Permissions](PERMISSIONS.md) · [Database](DATABASE.md)

## Endpoint catalog

See [registration by operation](API-COVERAGE.md) for the generated comparison of the five catalogs and the FastAPI schema.

Use this index with the [existing feature inventory](../context/FEATURES.md). Each operation row gives its unique planned identifier, method, relative URL, inputs, result and main authorization rules. All browser HTTP paths are relative to `https://portal.synology.me/api/v1`. The live channel uses `wss://portal.synology.me/api/v1/live`. Private infrastructure and collector interfaces are explicitly separate.

**What is counted.** The five catalogs define 289 browser HTTP operations including the independent drafting request, one WebSocket connection and two private collector operations. The count separates methods on a shared path. Shell navigation, private health probes and individual live frames are outside the count. These operations belong to one modular backend. A normal page requests only the few operations it needs.

| Feature IDs | Frontend surface | Contract |
| --- | --- | --- |
| 1–6 | Username login, temporary password, profile, Admin, role and access review, divisions, Members | [Session states and devices](API-ACCESS.md#sign-in-and-sessions) · [Access review and recovery](API-ACCESS.md#administration-and-access-review) · [Attendance summary](API-OFFICE.md#attendance-and-reader-administration) |
| 7–8 | Reconnect, conflicts, receipts and undo | [Session events](API-FRONTEND.md#live-events-and-refresh) · [Batches and undo](API-FILES.md#reviewed-batches-and-exports) |
| 9–13 | Project tree, folders, layout, organization charts, search, links and recents | [Single-project creation and initial grants](API-ACCESS.md#initial-project-access) · [Spaces](API-ACCESS.md#projects-and-spaces) · [Navigation](API-ACCESS.md#startup-and-common-reads) |
| 14–18 | Progress, breakdown, production, credits, gallery, week, workload and supervision | [Production views](API-WORK.md#plans-dashboards-and-production) · [Performance](API-OFFICE.md#shifts-reports-and-performance) |
| 19–21 | Creative browser, General, Library, Resources, personal boards | [Documents](API-STUDIO.md#finding-and-opening-a-file) · [Resources](API-FILES.md#file-versions-resources-and-library) · [Personal work](API-WORK.md#calendar-and-personal-boards) |
| 22–29 | My tasks, sheet, capture, assignments, plans, checklists, handoffs, approvals and extensions | [Tasks](API-WORK.md) · [Review queue](API-WORK.md#reviews-and-production-handoffs) |
| 30–33 | Calendar, shifts, shooting order, reminders, rescheduling, Cutroom task exchange | [Calendar](API-WORK.md#calendar-and-personal-boards) · [Import](API-FILES.md#reviewed-batches-and-exports) |
| 34–40 | DMs, channels, alerts, reactions, mentions, comments, recordings, captures, votes and comparison | [Messages](API-WORK.md#messages-comments-and-notifications) · [Files](API-FILES.md) |
| 41–46 | Picture areas, scripts, breakdown, Sheets, Word, Slides, Organizer, maps and storyboards | [Editor operations](API-STUDIO.md#the-editing-connection) · [Sources](API-STUDIO.md#creative-sources-and-linked-work) |
| 47–53 | Animatics, calls, SceneFlow, feedback, Mood Boards, Canvas, media and sharing | [Studio](API-STUDIO.md) · [Playback](API-FILES.md#playback-and-prepare-ahead) · [Live protocol](COLLABORATION-PROTOCOL.md) |
| 54–58 | Shifts, private reports, expenses, project budgets, rates, cashbook, performance | [Office APIs](API-OFFICE.md) |
| 59–61 | NAS deployment, private services, sessions, recovery, database and streaming | [Operations](API-FILES.md#operations-and-health) · [Private collector](API-OFFICE.md#private-collector-transport) · [Architecture](ARCHITECTURE.md) |
| Additional | English chatbot, personal preferences, confirmed actions, Mood Board generation | [AI endpoints](API-STUDIO.md#chatbot-and-mood-board) · [Local models](AI-RUNTIME.md) |

## Decisions for the user interface

| Situation | Agreed behavior |
| --- | --- |
| Opening a page or selecting Refresh | Fetch that page's current authorized data. Preserve its filters, scroll anchor and unsent edits. No continuous full-workspace polling. |
| A colleague changes an ordinary task, schedule or dashboard | Show their changes on the next open or manual refresh. Apply the current person's own successful writes immediately from the canonical result. |
| Messages and alerts | Deliver live. Mark a message read only when visible in the active conversation. Offer an explicit Mark all read bounded by the latest observed message. |
| Creative collaboration | Keep simultaneous edits, presence, reservations, offline reconciliation and restore as copy. Playback stays independent. |
| Access is lost or a job is running | Process revocations immediately on every surface. Show the status of transfers, preparation, AI and other requested operations while subscribed. These exceptions do not refresh unrelated pages. |
| Two ordinary task edits collide | Send only dirty fields. The latest accepted value wins on the same field, retaining the previous value in history. Workflow transitions still validate their exact state. |
| Task or message goes offline | Keep an unsent device draft and ask the person to submit after reconnect. Resolve an uncertain earlier commit first. No unattended submission. |
| Bulk task entry or import | Preview every row. Correct errors and review again. One atomic commit for the reviewed set, no hidden partial success. |

## Common HTTP contract

**One typed contract.** During implementation, define a FastAPI router per domain and closed request and response schemas per operation. Reject unknown mutation fields, wrong types and invalid union variants. Filter outgoing fields through explicit [FastAPI response models](https://fastapi.tiangolo.com/tutorial/response-model/). Use the HTTP operation names in the catalogs as [unique operation IDs](https://fastapi.tiangolo.com/advanced/path-operation-advanced-configuration/). Export the public OpenAPI schema from the application for [TypeScript client generation](https://fastapi.tiangolo.com/advanced/generate-clients/) at build time. Keep the internal listener in its own schema. Define typed WebSocket frames and byte-stream contracts separately. No public interactive API console is needed.

* **Identifiers.** Use snake_case JSON, immutable UUID strings for new records and a typed reference with `kind`, `id` and a pinned version or location where needed. Keep a file's display version number separate from its immutable version ID. Browser route aliases and imported editor keys never choose a database row without a scoped lookup.
* **Values.** Use an explicit business date in `YYYY-MM-DD`, offset-bearing instants normalized to UTC, and IANA zone for wall time. Studio dates use Asia/Dhaka. Send BDT and rate values as decimal strings, PINs as strings, bytes as bounded integers, frames as integers with rational timebase. Serialize big revision counters as decimal strings to preserve precision in JavaScript.
* **Reads.** Lists accept an opaque `cursor` and bounded `limit` (default 50, maximum 100, Admin reader evidence fixed at 50). Apply visibility and filters before sort, counts and pagination. Use a stable ID tie-breaker. Bind cursors to the principal, policy, filters and ordering. A page cursor never doubles as an event cursor. Use read-only POST for structured queries or private search terms. Keep bodies out of logs.
* **Writes.** JSON unless a contract says otherwise. Send `X-Request-ID` as a fresh UUID for one deliberate mutation, retained across retries. Include `base_version` in mutable JSON commands and expected versions for every dependent aggregate. For a bodyless DELETE send `X-Base-Version`. New creates carry a parent revision when position or scope depends on it. An omitted patch field is unchanged. Explicit null clears only a nullable field. Use absolute values, never a blind toggle.
* **Response.** Successful JSON uses `data` for the permitted object or array and `meta` for server time, trace ID, next cursor, version and authorized receipt where applicable. A receipt identifies the original request, outcome and allowed affected IDs. No full global state. Use 200 for reads and updates, 201 for completed creation, 202 for accepted asynchronous work with a status reference and 204 for a defined empty result. HEAD, raw bytes, tus responses, private probes and WebSocket frames have their own contracts.
* **Limits.** Bound request bytes, item counts, filters, time ranges, editor frames and per-account concurrency. Start ordinary JSON at 1 MiB. Use a reviewed import file or a separate media transfer for larger content. Paginate large results. Do not send large binaries or payload metadata in request headers. Serve personalized data with `Cache-Control: no-store`. Cache immutable content-hashed frontend assets separately.

### Sessions and authorization

Use a host-only Secure, HttpOnly, SameSite=Lax cookie and [session-bound CSRF protection](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). Configure exact host and origin validation, trusted reverse proxy addresses and same-origin browser credentials. Each browser POST, PATCH, PUT and DELETE carries `X-CSRF-Token` from the current session or pre-login challenge. No token in a URL, log, storage or embedded editor message. No identity selection with `as`. Pass no client role, password hash or database paths.

Load current role, project, parent, team, folder, tab, object and audience permissions at execution. Narrow further for each linked version and field. Use 404 for hidden targets. Client action flags affect presentation only. The [security plan](SECURITY.md) decides which changes require the actor's current password. Submit it on that exact protected request over HTTPS. Never log, echo, cache or hash a password-bearing request for idempotency. Do not persist previews containing secrets.

### Review, retry and failure

1. Where review is required, issue a server-owned preview tied to actor, session, operation, approved fields, before and after state, audience, dependencies, policy version and expiry. Display all effects. Editing invalidates it. A batch may preserve its draft for correction. AI proposals expire with the panel.
2. Authenticate and authorize before resolving the request ID. Enforce a unique studio, actor and request ID, operation and canonical non-secret field fingerprint. Serialize concurrent requests with the same ID. If already committed, check current permission to see the receipt and return only that authorized outcome, even after the preview was consumed. Reject changed inputs under the same ID with 409. For a new confirmation, validate the still-active preview and all expected versions. Credential commands keep a non-secret status only. Never return another temporary password on replay.
3. Apply the domain change, prior-value history, review consumption, receipt, audit and outbox atomically. Do not hold database locks during an upload, human review or model request. A worker rechecks actor, versions and audience before any delayed effect.
4. After a timeout, recover the receipt first. A missing receipt can mean the server is still committing. Retry a known identical command with the same ID only after the user requests it. Never replay a password or an expired approval. Upload offsets, editor change IDs and collector batch receipts use their specialized recovery rules.

Use [RFC 9457 problem details](https://www.rfc-editor.org/rfc/rfc9457.html) with `application/problem+json`. Provide stable `code`, HTTP `status`, safe `title`, trace ID, retry guidance and field errors where helpful. Do not include rejected raw values, credentials, internal stack traces or unauthorized current versions.

| Status | Client behavior |
| --- | --- |
| 400 or 422 | Invalid transport or invalid fields. Keep the form. Show errors beside the affected fields or row keys. |
| 401 | End protected activity, clear private data and return to sign-in. On the login route show a generic failure. |
| 403 or 404 | Remove access or show a neutral unavailable message. Never use stale cached permission to keep displaying content. |
| 409 | A reviewed version, identity, audience, upload offset or workflow precondition changed. Use the reason code to reload, re-review or resume. Ordinary dirty task fields follow the agreed last-save rule. |
| 410 | Cursor, upload, export or preview expired. Reacquire a scoped page or a new review. |
| 413, 415 or 416 | Explain size, unsupported content for a particular purpose or invalid byte range. Retain an eligible original. |
| 429 or 503 | Respect Retry-After, show status and back off reads. Never silently resubmit a business change. |
| Network failure or unexpected 5xx | Keep a safe unsent draft and verify whether the command committed. Show a safe support reference. |

## Example contracts

These are synthetic wire examples. Use the same object names in generated client types. Never place secrets into example data.

**Ordinary task edit.** The sheet calls `editTask` with `PATCH /api/v1/tasks/42ec13dc-0051-48a5-b84a-bba64c4a7cee`, the session CSRF header and `X-Request-ID` matching the receipt below. It sends only the changed title.

```json
{
  "base_version": "12",
  "changes": { "title": "Adjust the lamp reflection" }
}
```

A colleague already accepted version 13. The title is still editable, so the server commits version 14. A description changed by the colleague remains intact.

```json
{
  "data": {
    "id": "42ec13dc-0051-48a5-b84a-bba64c4a7cee",
    "title": "Adjust the lamp reflection",
    "version": "14"
  },
  "meta": {
    "trace_id": "t-62",
    "server_time": "2026-12-31T12:15:16Z",
    "receipt": {
      "request_id": "45f619e6-96f0-439e-bc0c-4f0ebad98ca9",
      "outcome": "committed",
      "previous_version": "13",
      "overwritten_fields": ["title"]
    }
  }
}
```

**Different rule for approvals.** If the submission now points at a new round, `decideDelivery` returns a conflict. Fetch the authorized review and let the person inspect the new evidence before confirming again.

```json
{
  "type": "urn:khp3:problem:review-changed",
  "title": "The submitted round changed. Review the current delivery.",
  "status": 409,
  "code": "review_changed",
  "trace_id": "t-63",
  "retryable": false
}
```

**Paged read.** An empty authorized task page from `listTasks` is a successful response, distinct from session failure.

```json
{
  "data": [],
  "meta": {
    "next_cursor": null,
    "server_time": "2026-12-31T12:16:00Z",
    "trace_id": "t-64"
  }
}
```

## Delivery sequence

[Frontend screen coverage](../qa/frontend-readiness.md) maps the reference screens and the [KHP3 components](API-FRONTEND.md#khp3-screen-integration) to the implementation sequence. FE-001 and FE-002 refine existing operations without adding routes.

1. Freeze sanitized frontend examples and route coverage. Build the typed contract, session, access and policy layer first. [Cutover checks](API-FRONTEND.md#acceptance-checks) describe the required evidence.
2. Wire one path end to end through login, project list, task sheet, permission checks, one title change and a lost acknowledgement. Use the same client pattern for the remaining work screens, messages and alerts.
3. Connect file transfer, Studio, live changes, media playback and durable jobs. Bring the private office, finance and collector routes online behind their separate authorization tests. Wire AI capabilities after source permissions and jobs.
4. Verify every retained frontend entry point with the protected build, block old action routes, test restart and restore, then release matching frontend and backend versions together. These are implementation steps after planning. No separate pilot period is assumed.
