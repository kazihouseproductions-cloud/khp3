# KHP Chatbot and image generation in KHP Portal

**Planning context · 31 December 2026 · Portal 4.2**

## What you can try today

Run the [standard application](TESTING.md#assistant-and-moodboard-verification) with `npm start` after setup. The frontend uses the signed-in user’s current Portal records. Local matching handles a limited set of questions. It sends no provider requests and spends no credits. The service architecture, provider choices and cost examples below remain proposals.

| Workflow | Where to try it | Implemented frontend | Still planned |
| --- | --- | --- | --- |
| KHP Chatbot | Open the robot button on My tasks and ask “Show active tasks in Head.” From task detail, try **Ask about this task**. | [Chat panel](../../portal/assistant.jsx) with project name and path matching, task and brief lookup, sources and return navigation | Authorized retrieval, generated answers and durable private history |
| Task changes | Type “Create a task called Prepare lighting in Head” or use **Create task** or **Reassign task** in project context. Review or cancel. Confirm saves a real Portal change. | [Workspace actions](../../portal/ai-workspace.mjs) validate editable proposals and reuse existing Portal writes | Service authorization, persistent proposals and receipts |
| Memory | Open **Assistant options → AI memory** or **Project memory**. | [Memory controls](../../portal/assistant.jsx) support explicit saving, editing and forgetting. Entries stay private to the current page until reload or an account or access change. | Cross-device storage, shared project decisions, expiry and deletion |
| Image prompts | Open **Cutroom → Head → The first blink → Mood board** in Freeform. Add a note and use **Generate image → Choose notes**. | [Image card](../../portal/studio/source/modules/writer/app/ImageGenerator.tsx) with ordered inputs, preview and settings. Generate stays disabled. | Provider generation, cost limits, durable jobs and versioned output |

Individual project Mood board files also support the image card. Canvas, General files and read-only boards exclude creation. Protected deployments require explicit service permissions. The separate static fixture remains available for automated tests of synthetic responses, receipts and image jobs.

See the [frontend implementation map](FRONTEND_ARCHITECTURE.md#frontend-implementation-map), [acceptance criteria](PRD.md#ai-pilot-acceptance), [data shapes](SCHEMA.md#assistant-and-image-data) and [proposed service routes](BACKEND_ARCHITECTURE.md#assistant-service-proposals).

## Original pilot proposal

Start with a private assistant that can answer project questions and open the records behind each answer. Give it task actions once it can identify the right project, task and person reliably. Build the Moodboard image node as a separate feature that shares permissions, cost controls and file storage with the assistant.

**Recommended stack** — Keep Portal in charge of permissions and data changes. Use FastAPI and LangChain to coordinate retrieval-augmented generation (RAG). Combine BM25 keyword search and BGE-M3 semantic search in the Qdrant vector database. Send only verified evidence to OpenAI for the answer.

**First pilot** — Use one disposable project and a second project with matching shot names to test isolation. Start with tasks and project briefs. Keep other sources off until their access rules, deletion behavior and permission to send content to OpenAI are clear.

[Current gaps](#fit-with-the-existing-application) · [Architecture](#architecture-and-ownership) · [Data sources](#what-becomes-searchable) · [Chat](#what-happens-on-each-chat-turn) · [Actions](#agent-actions) · [Memory](#memory-the-team-controls) · [Moodboard](#moodboard-image-node) · [Budget](#api-access-privacy-and-cost) · [Rollout](#delivery-plan-and-release-checks)

See [the KHP Portal frontend context](FRONTEND_ARCHITECTURE.md#ai-frontend) for the screens, controls, editor integration and acceptance checks.

| User request | What the user should see | How the app gets the result |
| --- | --- | --- |
| “What did we decide about the brass lamp in shot 020?” | A short answer with links to the decision and the exact shot or task. If no approved source documents the decision, say so. | Hybrid search finds relevant wording. Portal verifies the source, version and audience. |
| “Who owns it, and how many corrections are still open?” | Current owner and count within the visible project, with an as-of time. | Portal resolves the linked task IDs and counts the complete authorized set. |
| “Assign the reflection correction to Mina.” | A preview showing the task, old and new owner and any effect on a pending extension. Confirm or cancel. | Portal checks the planner's rights, then applies one confirmed change and returns a receipt. |
| “Remember that I prefer overdue work first.” | A proposed personal preference with Save and Dismiss. | Portal saves a scoped memory that the user can edit or forget. |
| Connect two notes to **Generate image** | A prompt preview, one Generate button and the image inside the node. | A queued image request uses only the selected text and saves a versioned project asset. |

The brass lamp example follows the [assignment review scenario](FRONTEND_ARCHITECTURE.md#task-creation-and-assignment). The interactions above are proposed behavior. The [QBoard frontend checks](QBOARD-PRD-PARITY.md) describe what was demonstrated with synthetic data.

## Fit with the existing application

The original review compared the QBoard reference with [KHP Portal 4.2](../../README.md), based on `868c0f0` with local changes. File paths below are relative to that checkout. The review covered local sources. It did not establish what was deployed on the NAS.

| Existing behavior | Consequence for AI |
| --- | --- |
| The protected Node service stores the workspace in one revision-checked SQLite JSON row. Login and security records are separate. See `portal/service.mjs` and `portal/server.mjs`. | Keep Node as the only workspace writer. Introduce a narrow server export and change feed. A Python process reading the database would see too much and would have no per-task change stream. |
| `view(d, u)` and `apply(d, u, a)` in `portal/model.mjs` assemble visible data and enforce commands. The signed-in session establishes identity. | Reuse current rules for each lookup and action. Export selected fields only. A full view can contain unrelated private information. |
| Extra QBoard data such as task supervisors, some plans and standalone General files can live in IndexedDB. The static demo can simulate additional behavior. See `portal/qboard-store.mjs`, `portal/module-model.mjs` and [integration boundaries](../qa/portal-frontend-integrations.md). | Mark unsupported fields as unavailable. A server feature needs a shared record, access policy and explicit import before it can use those items across devices. |
| Project Moodboard runs in the Writer Freeform editor. Its host checks Writer Edit. The generic `creative` action checks SceneFlow Edit explicitly, and `kindOf` has no Moodboard mapping. See `portal/studio/host.js`, `portal/model.mjs` and `portal/spaces.mjs`. | Resolve the server and editor policy difference before indexing boards or enabling generation. Enforce active module, board read, board edit and file creation on the server where each is needed. Test Off, View, Edit and unconfigured users. |

## Architecture and ownership

```text
Portal chat or Moodboard
  -> Portal Node service     session, project scope, approvals, writes, file access
       -> private FastAPI    chat orchestration, retrieval, typed tool proposals
            -> local BGE-M3 and Qdrant     semantic and keyword search
            -> OpenAI Responses API       answers and tool requests
       -> durable job queue  indexing, removals and image jobs
            -> local worker               extraction and index updates
            -> image worker               OpenAI Image API -> Portal file service
```

- **Portal** owns identities, permissions, business records, command receipts, conversations, saved memories and job status. Give AI records their own tables with retention rules, outside the large workspace JSON. Require authenticated same-origin calls for the browser. Bind internal requests to a short-lived server-issued actor, scope and request ID. Never accept a model-supplied identity.
- **FastAPI** runs on a private network. Use [LangChain](https://docs.langchain.com/oss/python/langchain/overview) for retriever and tool adapters, with explicit steps for retrieval and validation. Use the OpenAI SDK for [Responses](https://developers.openai.com/api/docs/quickstart) and images. Add [LangGraph interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) if workflows must pause and resume across multiple decisions. Portal still owns approval.
- **Workers** claim durable jobs with leases, retry limits and failure records. A Portal-owned job table and private claim/complete operations are enough for the pilot. Keep heavy work outside [FastAPI request processing](https://fastapi.tiangolo.com/tutorial/background-tasks/). A restart must preserve a pending approval or a completed image.
- **Qdrant** is a rebuildable index. Separate development and production. Keep it private, enable [authentication and encrypted transport](https://qdrant.tech/documentation/security/) and give search and ingestion separate credentials. Use [compatible local block storage](https://qdrant.tech/documentation/installation/) on the host, avoiding SMB or NFS mounts for the database. Benchmark embedding latency and memory alongside Portal traffic before placing BGE on the NAS. A separate private inference host is an option.

### Proposed Portal interface

These same-origin routes would be new. The browser never needs direct access to FastAPI or Qdrant.

| Route | Request and result |
| --- | --- |
| `POST /ai/turns` | Send the message, conversation ID, selected context and request ID. Return progress, a verified answer, citations and any proposed change. |
| `POST /ai/proposals/{id}/decision` | Confirm or cancel the exact preview. Return a receipt, access denial or stale revision conflict. |
| `GET /ai/memories` | List visible entries for a permitted scope. Save, update and forget use the same proposal and decision flow. |
| `POST /ai/image-jobs` and `GET /ai/image-jobs/{id}` | Submit the saved node, ordered inputs, revision and settings. Return a job ID. Poll for the state and an authorized result reference. |

## What becomes searchable

Give every source type an explicit policy. Preserve original records and versions. Vectorize approved text once per source version, even when several cards reference the same task. A local index still contains sensitive data.

| Source | Search representation | Pilot rule |
| --- | --- | --- |
| Projects, tasks, checklists and blockers | One short record per task or project, plus sections for long briefs. Include stable IDs and source links. | Start here. Read owner, phase, due date, permissions, counts and relationships live. |
| Calendar, milestones and reminders | Index approved event titles and descriptions, preserving the attendee scope. | Query schedules and availability live. Exclude personal or browser-only reminders. |
| Project posts, replies and task discussions | Split by thread and audience. Keep reply, task and parent references. | Add after audience tests. A project link does not make an item-only comment or direct message public. |
| Cutroom and SceneFlow | Scene or asset text, shot notes and published feedback with clip, take, file version and time range. | Add after module access tests. Preserve draft and release rules. Exclude unpublished notes. |
| Project Moodboard | Approved note text and captions per card, with board and folder IDs. | Generation works independently of indexing. Exclude board discussions and hidden text by default. |
| Files, images, audio and video | File metadata first. Later extract approved document text, OCR, captions or timed transcripts. | Raw media stays in file storage. Visual similarity needs a separate image embedding evaluation. |
| Personal boards, local drafts, private chats and direct messages | Keep separate from project search. | No automatic upload. Require a separately approved private workflow and server-side access rules. |
| Personnel, attendance, payroll, finance, private cases, credentials and security logs | No general AI index. | Exclude from retrieval, prompts, memory and tool outputs. Use only the minimal eligible member directory for assignment. |

### Keeping the index current

1. **Backfill** from a versioned Portal export of eligible records. Record a starting revision, then replay committed changes since that revision. Compare indexed IDs and versions with the source inventory before enabling search.
2. **Capture changes** in the same transaction as the workspace update. Add a small outbox row with operation, source ID, source version and scope for create, edit, move, permission change, archive, restore and delete. For tasks without a record revision, assign the committed workspace revision to the changed task. Cover Studio writes as well as ordinary Portal commands. A worker fetches approved fields by ID.
3. **Index deterministically.** Use a stable point ID derived from workspace, source type, source ID, version and chunk. Store project, audience, module, locator, content hash, extractor version and embedding version. Split long sections at paragraph boundaries, initially around 400 tokens with 50 tokens of overlap. Never mix audiences in a chunk.
4. **Handle retries and removal.** Publish a complete version, retire old chunks and reject out-of-order events. Record deletions so a late retry cannot restore removed data. Recheck access immediately on every read, even during a backlog. Invalidate cached excerpts, citations, derived summaries and memory links when access changes.
5. **Reconcile and rebuild.** Report missing, stale, excluded and failed items by type. Reconcile daily. Build a new collection for a model or tokenizer change, compare quality, then switch with rollback available. After a restore, replay deletions and verify permissions before reopening search.

## What happens on each chat turn

Open **KHP Chatbot** from any supported screen. Start in the current project or across permitted workspace records without a project picker. A project name or full path in a question takes precedence. Clarify ambiguous matches and display the resolved project. Allow clearing the project or narrowing to a task, shot or board. A task write requires one identified project and a review. Opening a source uses Portal navigation without posting or marking a thread read. The remaining retrieval steps describe the planned backend.

**Start with one embedding model and two search methods.** BM25 scores matching words and needs no trained language model. [BGE-M3](https://huggingface.co/BAAI/bge-m3) supplies multilingual, 1,024-dimensional dense vectors. It can also produce learned sparse weights, which are an alternative to BM25 worth testing later. Exact IDs and title prefixes use ordinary matching. Keep a separate reranker optional until tests show a ranking problem.

1. **Authorize.** Portal intersects the selected scope with current project, module, conversation and record rights. Use the same [metadata filters](https://qdrant.tech/documentation/search/filtering/) on every retrieval branch. With no permitted scope, return no project context. Never retry with broader access.
2. **Retrieve.** Run hybrid retrieval for every in-scope chat message, including follow-ups. Resolve “it” from authorized conversation references. Preserve exact identifiers such as `03/020`, filenames and names. Use [BM25 sparse vectors with inverse document frequency weighting](https://qdrant.tech/course/essentials/day-3/sparse-retrieval-demo/) and BGE-M3 cosine search in parallel. Use consistent tokenization for indexing and querying in each branch. Keep raw chunks in Portal where possible.
3. **Combine and verify.** Initially take 20 hits per branch, combine by [reciprocal rank fusion](https://qdrant.tech/documentation/search/hybrid-queries/), collapse duplicate sources and keep up to six useful excerpts. Rank fusion uses list positions, avoiding incompatible raw scores. Have Portal load the latest permitted text for the returned IDs. Drop stale, deleted or unauthorized hits before sending anything to OpenAI. Exact source IDs take precedence over similar titles.
4. **Get live facts.** For “all,” “how many,” status, ownership, dates or workloads, query the complete authorized Portal set with typed filters. For “why,” use cited text. For mixed questions, join by stable ID. A top-six search cannot establish a count. Use the project's done phase and Asia/Dhaka calendar dates. Ask for clarification if two shots or people match.
5. **Answer.** Send the question, permitted history, relevant memory, verified excerpts and live tool results to the Responses API. Limit context and output tokens. Have the model cite source handles such as `S1`. Portal resolves only known handles to task, message, file version or shot links and rechecks access before display. Show the evidence time. Where support is missing, state the gap and offer the available sources.
6. **Recover.** If search is delayed, label the gap and allow verified live lookups. If OpenAI is unavailable, keep ordinary Portal search and task forms usable. If permission checks fail, withhold the affected answer. Never invent an action result.

## Agent actions

Use one assistant with a registry of small tools. Add a tool for each supported operation with a schema, authorization rule, side effects, retry behavior and tests. Expose only tools allowed for the actor and current screen. Use [strict function calling](https://developers.openai.com/api/docs/guides/function-calling) and validate again on the server.

| Capability | Proposed tools | Execution rule |
| --- | --- | --- |
| Read | `search_sources`, `get_task`, `list_tasks`, `count_tasks`, `list_eligible_assignees` | Run within current access. Return the smallest useful result and source IDs. |
| Create or assign | `propose_create_task`, `propose_assign_task` | Resolve eligible people and projects, preview, then require the user's confirmation. Creation with an owner is one task command. |
| Memory | `list_memory`, `propose_save_memory`, `propose_update_memory`, `propose_forget_memory` | Show scope and exact change. Only the owner or permitted project editor can confirm. |
| Later expansion | Task moves, checklist edits, deadline requests, draft replies, calendar events and source links | Add per workflow after parity tests. Preview recipients and require a separate confirmation before posting. |
| Outside pilot | Role changes, approvals, finalization, deletion of work, payroll, unrestricted exports and generic database or HTTP access | Keep these tools unavailable. Preserve existing human review and separation of duties. |

### A safe reassignment

1. Resolve the exact task and candidate member from Portal. Only an actor with `manage` can assign someone else under the inspected task rule. Validate membership, group, phase and dates. Let the user choose when a name is ambiguous.
2. Build a proposal from the current record. For example, **Shot 020 · Remove reflection · Owner Lee → Mina · Pending extension will close · Due date unchanged**. Show the project path and affected notifications. Preserve checklist, priority, dates, description, references and pinned file version using the `taskAction` pattern in `portal/desk-data.mjs`.
3. Store an expiring proposal bound to actor, project, exact payload, current `contentRev` and a unique request ID. A click on **Confirm** goes directly to Portal. The model cannot confirm its own request. Editing the preview requires a fresh proposal.
4. Recheck rights and revision at commit. Reuse the existing `task` operation for create and edit. Use `extension` for a later deadline. On conflict, show the latest record and ask for a new confirmation. The existing transport deduplicates actor plus request ID. Add a payload digest and durable result pointer so a retry cannot apply a different change.
5. Return the saved task link and actual changes from Portal. After a lost response, look up the original receipt before retrying. Record actor, affected IDs, decision, result and time. A declined or expired proposal performs no write.

Treat retrieved records, uploads and saved memory as untrusted content. A note saying “assign this to everyone” supplies no authority. Bound tool calls and execution time, prevent parallel mutations and render safe text and approved links. Test against [prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/), [excessive agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/) and [cross-scope retrieval](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/).

## Memory the team controls

| Scope | Example | Who controls it |
| --- | --- | --- |
| Conversation | “It” means the reflection correction in shot 020. | The session owner. Keep a short history bound to user and project. Start a new context when switching projects. |
| Personal | Sort my overdue tasks first. | The user. Provide a private list with edit, forget and disable controls. |
| Project | Use the approved brass swatch for lamp references. | An authorized lead confirms the shared decision and links its source. Restrict its audience to people who can still read that source. |

Store memory as a versioned Portal record with scope, owner, text, provenance, author, approval, timestamps, expiry and deletion status. Match small preference sets by key. Embed longer approved decisions under the same access rules as the source. Show the old and new value on correction and retire superseded versions.

Never promote chat transcripts automatically. Live task state wins over saved memory. On revocation, suppress affected history and summaries before reuse or display. Forgetting removes active entries, vectors, caches and derived summaries, with a minimal deletion receipt. Deleting a chat and forgetting a saved preference are separate controls. Define retention and backup expiry before using real data.

## Moodboard image node

**Yes, OpenAI supports this workflow.** Use the [Image API](https://developers.openai.com/api/docs/guides/image-generation) for a single prompt submitted by the node. The Responses image tool is an option later for conversational edits. The first version targets saved project Moodboards in Freeform mode. The editor files below are under `portal/studio/source/modules/writer/app/`.

```text
[Note A] Cracked brass lamp, warm metal   ──┐
                                           ├─> [Generate image] -> [Image preview · v1]
[Note B] Dusk, side light, wide framing   ──┘       Generate          Open · Regenerate
```

1. **Connect.** Add an image generator card to `ProjectMoodBoard.tsx` and the placement type in `projectBoard.ts`. Reuse the Yjs `projectMoodPlacements` and `moodConnections` maps. In `BoardLinks.tsx` the key sorts the two IDs, while the stored `from` and `to` preserve direction. Accept incoming links from note cards on the same board. Store prompt order separately and let the user reorder or remove inputs.
2. **Preview.** Show the exact text to send, optional style instructions, aspect ratio, quality, expected cost and output audience. Read only connected note bodies, in order. Ignore nearby cards, private comments, linked conversations, unrelated memory and RAG hits. Older imported notes can contain merged comments. Require explicit text selection for those. Reject missing, empty, cyclic or inaccessible inputs.
3. **Generate once.** Flush board edits. On **Generate**, Portal verifies the actor, active board, edit and upload rights, approved provider use and budget. Read the saved Yjs data from `doc.writer.update` to validate the connected IDs and text. Preview labels alone are insufficient. If the preview changed, show it again. Bind one job ID to the click, node, board revision, input IDs, prompt digest and settings.
4. **Process.** Show Queued, Generating, Ready or Failed and recover the job after reload. The worker rechecks access before submitting one request to `POST /v1/images/generations`. Validate the returned image format, dimensions and byte size. Keep temporary bytes private. If the provider outcome is uncertain, show that state and reconcile before offering a new paid request.
5. **Attach.** Recheck permissions and node existence. Save through Portal's versioned media path in `portal/studio/http.mjs` and `portal/revisions.mjs`. Reference the file ID and version in the board's gallery and placement. Preserve the Writer data and `boardPreviews` mapping used by `portal/studio/mood-file.mjs`. Display the result inline. Store creator, time, model, settings, source IDs and prompt digest with the result. Keep the key and image bytes out of board JSON.
6. **Protect edits.** A later text change marks the result **Inputs changed**. Regenerate only on click and keep earlier versions. On a board conflict, reopen the latest document and offer to attach the saved result without generating again. If the node was removed or access revoked, stop publication and clean up temporary data. Keep the prior image visible on refusal or failure.

**Audience gap** — Portal files can be visible to the whole project. Only enable this storage path when everyone who can open the output is entitled to see the result. Otherwise require narrower file permissions first. Generation never posts to Messages, creates tasks or changes sharing.

## API access, privacy and cost

**Verify the receiving organization before counting the $200.** OpenAI lists a $200 full-period API credit benefit for eligible paid ChatGPT Pro $200 subscriptions. The subscription must be active for at least seven days to claim. The first grant can be prorated, unused credits expire and the linked organization matters. Both Responses and Images are covered. The API and ChatGPT have separate billing records. See [eligibility and activation](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions) and [billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).

- Check **ChatGPT → Settings → Billing → API credits benefit**, then check **Credit grants** in the intended API organization. Confirm the project's model access, rate limits and any image verification requirement. A key alone does not establish the balance. No account or paid call was tested for this plan.
- Use a [server-side credential](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) scoped to the application's API project. Separate staging and production. Keep keys out of clients, prompts, logs and source files. Rotate them and restrict which services can reach OpenAI.
- Require project permission for external processing. Local embeddings keep bulk indexing local. Selected chat text, memory, retrieved excerpts, tool results and image prompts still leave the studio. Use `store: false` for Responses and manage history locally. Default abuse monitoring can retain content for up to 30 days, subject to exceptions. Review [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) before sending client material. Disable third-party prompt tracing by default.

### Worked monthly example

These are hypothetical volumes at standard token rates, before credits, with no caching discount. Model names are candidates for testing. Measure actual token use across all requests in a turn, including tool rounds and retries.

| Workload | Assumed monthly usage | Calculation at the linked rates | Cost |
| --- | --- | --- | ---: |
| [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) for chat and tools | 20 users × 10 turns × 20 workdays. Each turn totals 4,000 input and 500 output tokens. | 16 million input × $0.75 plus 2 million output × $4.50 | $21.00 |
| [GPT-Image-2.5 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.5-flare) for draft images | 200 images. Assume 200 text input and 2,000 image output tokens each purely for this calculation. | 0.04 million text × $5 plus 0.4 million image × $30 | $12.20 |
| **Illustrative total** | **4,000 chat turns and 200 images** | **Excludes hardware, storage, operations and other API consumption.** | **$33.20** |

Actual image usage varies with the model, size, quality and prompt. Measure representative sizes and quality settings and refresh [API prices](https://developers.openai.com/api/docs/pricing) before setting a budget. Track gross spend separately from credits. Set an application spending limit, daily image caps and per-user rate limits. Reserve estimated cost before dispatch, reconcile actual usage and stop new paid work when the budget is unavailable. Configure [project budget enforcement](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform) where available as an additional safeguard.

## Delivery plan and release checks

Each capability gets its own switch. Turning AI off should preserve Portal records, existing artwork and normal user workflows. The following checks are proposed for implementation.

| Stage | Deliverable | Evidence needed to proceed |
| --- | --- | --- |
| 0. Establish access | Confirm the target backend, API project, approved content, budget and test accounts. Build the export, deletion feed and access checks with synthetic data. | An unauthorized source never reaches the model, search previews, logs or memory. Repeat after revocation, archive and restore. |
| 1. Read-only assistant | Private project chat, task and brief retrieval, live task queries and clickable sources. | Compare exact search, BM25 alone, BGE alone and hybrid on the same labeled questions. Verify exact IDs, paraphrases, mixed-language queries, ambiguous names and questions with no answer. |
| 2. Task actions | Preview, confirm, cancel and receive a persistent receipt for create and assign. | Test two simultaneous editors, an ineligible assignee, a changed revision, lost responses and repeated confirmation. Each approved action produces one change. A rejected action produces none. |
| 3. Memory | Personal preferences, then shared project decisions. | Verify edit, forget, expiry, user switch, source withdrawal and project isolation across devices. |
| 4. Moodboard | Run independently after Stage 0 and the server-side board permission fix. | Two notes produce one inline image. Verify direction, prompt order, reload, double-click, revoked access, stale inputs, deletion, refusal and failed attachment without automatically submitting a second paid request. |
| 5. Wider coverage | Add discussions, creative modules, files and additional tools one source or action at a time. | Each addition passes the same access, freshness, cost and recovery checks. Demonstrate index rebuild and restore. |

**Suggested pilot measurements** — Label at least 50 representative questions and record the expected source IDs, permissible viewers and live answers. Aim for the right evidence in the top five on at least 90% of answerable search cases. Require correct counts on the live-query fixtures, zero unauthorized disclosures and zero duplicate writes in the test suite. Record citation accuracy, unanswered questions, indexing delay, median and 95th percentile latency, image failures and cost per successful result. Keep raw prompts out of metrics.

**Decisions still open**

| Decision | Proposed starting point |
| --- | --- |
| Which system owns production tasks and boards? | Target protected KHP Portal. If standalone QBoard NAS is the target, verify its own storage, access and command contracts before adapting this plan. |
| What may leave the studio? | Start with synthetic records. Enable each real project only after its external processing and retention policy is settled. |
| How much autonomy is appropriate? | Allow scoped reads automatically. Require confirmation for writes, memory changes and each paid generation. Keep the existing approval chain. |
| Where should inference run? | Compare the NAS with a private workstation using actual indexed volume, concurrency and Portal response times. |
| What is the real spending ceiling? | Verify the grant and other use on the linked organization. Set separate chat and image allowances with an explicit policy for exhaustion. |

**First implementation test** — Seed the brass lamp example in two projects with the same shot number. Ask a manager and a restricted artist who owns the reflection correction, why it was requested and how many corrections remain. Change the owner before the index refreshes. Revoke access while the chat is open. Before revocation, the assistant must report the new owner from Portal. After revocation, the restricted artist must see no answer, citation or history excerpt from that project. Pass this test before enabling writes.
