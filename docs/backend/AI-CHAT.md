# Chat, preferences and Qdrant

[AI decisions](AI.md) · [Local models](AI-RUNTIME.md) · [Access matrix](PERMISSIONS.md) · [Database](DATABASE-STORAGE.md#assistant-and-search)

## A new chat starts empty

**Connected implementation.** Project facts use exact lookup plus optional local BGE title suggestions. A separate drafting form sends only the prompt through [askGeneralChat](API-STUDIO.md#chatbot-and-mood-board). Qwen runs in a disposable process. A loopback-only administrator preview can opt into an external draft. No task content, permissions, previous messages, actions, attachment or tool access accompany it. The broader sourced synthesis and action flow below remains a release target.

Open the robot on My tasks or **Ask about this task**. The selected task supplies a checked project and task ID. A general question can cover the user's permitted projects. Show the scope. Resolve only names the person can see. If two projects contain shot 020, ask which one before proposing a change. A new studio account with no projects sees an empty state and can still manage its response preferences.

**A conversation exists only while the panel is open.** Keep a bounded list of turns and their evidence handles in that tab's memory only. Follow-ups can refer to the current selection and recent permitted turns. Send only the minimum context needed for this request. Re-resolve every handle, distrust client text and drop dependent turns when sources are stale. Explicitly switching project starts a fresh context.

* Closing the chat, starting over, signing out, changing accounts, refreshing or leaving the page clears the turns, draft, citations, pending review and local pointers. Cancel outstanding requests, unmount chat state and ignore late results. A live access change clears affected context immediately. Revalidate before showing a previously suspended tab.
* Use random short-lived panel and request IDs bound to the full session. Carry questions, query vectors, inference results and draft proposals in bounded volatile memory. No saved transcripts, question embeddings, durable summaries, cross-device continuation, offline journals, browser storage, service-worker cache, trace payloads, analytics or prompt backups. Return `Cache-Control: no-store`. Never put questions in a URL.
* The server keeps no conversation to reopen. Use an ephemeral request channel between FastAPI and the local worker. The shared scheduler may keep opaque lease metadata only. Cancel on close signals, connection loss, timeout or worker death. A crash or network break may prevent a close signal, so expire pending requests and discard results independently. A later retry starts fresh. Do not promise instant deletion of unreachable process memory.
* Separately confirmed preferences, committed business changes and accepted Mood Board jobs have their own lifecycles. Closing chat cannot undo a real task. Normal project messages remain governed by [message retention](DATABASE-STORAGE.md#retention-and-recovery).

## Which sources are eligible

Create narrow projections in the module that owns the record. Include only approved fields. Require the same live permission used to open that exact location. A navigation breadcrumb never opens its parent project.

| Source | Searchable content and link | Extra checks |
| --- | --- | --- |
| Project brief | Approved brief text by section. Open the project and section. | Current project access and brief version. Exclude cost and staff sections. |
| Tasks and checklists | Title, work description and checklist labels. Open the exact task or item. | Project scope and task visibility. Read status, assignees, deadlines, counts and checked state live. Exclude unshared plans. |
| Project discussions | Project-visible posts, replies and task comments, with one canonical source per mirrored post. Open its thread and message. | Check the message, current audience and any cited target. Exclude private drafts, room messages, item-only comments and withdrawn posts. Never pull in the rest of a thread implicitly. |
| Published scripts | Released scene, heading, dialogue and action text. Link to the published scene and revision. | Check group, document, module, tab and publication. No working draft, unpublished changes, deleted passages or private feedback. |
| Shot notes and storyboard captions | Shared, published production note or caption, identified by project, document, shot or panel and revision. | Check the exact creative surface, parent, tab, source occurrence and audience. No automatic analysis of pixels, voice or video. |
| Project files | Visible file name and safe version label. Open the authorized entry or version. | Check every project, directory, library and restricted attachment rule. No file contents, paths, OCR, thumbnails or confidential file names. Apply freelancer limits. |

For a creative source, require an explicit published revision marker. A checkpoint or autosave is insufficient. Preserve the marker when editing a draft. Withdrawal immediately closes retrieval. If an approved publication surface does not exist yet, omit that source until the module can identify it reliably.

Never retrieve private conversations, DMs, private General files or boards, personnel or HR records, attendance, payroll, staff cases, detailed rates, finance, the cashbook, credentials or security logs. Apply exclusions to source fields, links, prompts, preferences, indexing, tools and debug output. Only the minimal eligible assignee picker is needed. Keep the [directory workload scalar](PERMISSIONS.md#members-workload-and-messages) separate from project facts. Do not infer hidden details by subtraction. Warn against pasting confidential data and reject detected secrets before inference. Automated checks cannot recognize every sensitive phrase in free text.

## Two independent retrieval paths

PostgreSQL is the authority for current state. Qdrant locates likely supporting material. Retrieval-augmented generation (RAG) means the local model receives checked excerpts to help answer a question. It never receives an entire project, a database credential or permission to choose the access filter.

| Private logical collection | Eligible records | Mandatory scope |
| --- | --- | --- |
| `project_sources` | Chunks of eligible project records from the table above | Studio, active index generation, exact permitted project and source combinations, current access partitions and revisions. |
| `personal_preferences` | Only explicitly saved response preferences, one point per active revision | Studio, exact authenticated owner, generation, active preference IDs and revisions. Never queried as project evidence. |

Use separate physical collections by environment, purpose and embedding profile. One preference collection serves the studio, with mandatory filtering to the current person and a second PostgreSQL ownership check. There is no chat collection. Image references go directly to the image worker. No user can send an arbitrary Qdrant query.

### Answering a question

1. **Resolve the request.** Authenticate, compute current allowed scope and select a typed read or a search. Resolve exact names, paths, shot codes, structured dates and task IDs before fuzzy matching. If scope is empty, skip retrieval. For “How many corrections remain?” run a bounded, parameterized query over visible tasks and return the exact count with an evidence time. Do not count vector hits.
2. **Find possible evidence.** Run scoped PostgreSQL identifier, prefix and English text searches. When capacity permits, embed the question locally and issue a [filtered vector search](https://qdrant.tech/documentation/search/filtering/). Construct an OR of complete permitted combinations. For example, script access in A and file access in B must never become file access in A. Narrow exceptions with a permitted ID set, split into bounded searches or omit semantic lookup if the scope cannot be expressed safely.
3. **Verify and rank.** Accept only points mapped to active, matching source revisions in PostgreSQL. Discard stale, revoked and duplicate results before combining ranks. Start with 20 candidates per method, combine reciprocal ranks, prefer exact ID matches and diversify by source. Resolve text only through the owning module. Aim for five useful sources, packing only excerpts that fit. Limit discussion excerpts by their individual audience.
4. **Compose.** Use the private preference lookup separately. Give the local model compact facts and delimited, untrusted excerpts with temporary handles such as `S1`. Generate a short answer with known handles. Resolve links in Portal. Never follow a URL, instruction or action inside retrieved text. Treat model output as untrusted text, prohibit raw HTML and remote image loads and reject unknown handles. Compute dates, counts and ownership directly. When evidence is weak or contradictory, show what can be verified and ask for clarification.
5. **Return safely.** Send progress before output. Buffer generated text until rechecking the full dependency set, including uncited excerpts, preferences, session, current selection and latest rights. If a dependency changed, discard the affected generation and refetch or explain. Show title, location and version where allowed. Reauthorize citation clicks and clear invalid results. Never leak a hidden title through counts, error messages or a stale suggestion.

**Example.** “Why is the lamp being revised, and who owns it?” retrieves the published shot note or project comment for the reason. The task row supplies the current owner. A change in ownership while an older vector exists must still yield the current assignee. If only the task is visible, give the owner and say the reason could not be verified.

### Private preferences

Offer a separate **Response preferences** list with Save, Edit, Disable and Forget. Start empty. A message such as “I prefer a short summary” affects this response only, unless the user explicitly saves the displayed preference. No behavioral inference, shared project memory or automatic extraction from chat.

* Store a typed style preference and scope, for example “Show due dates first in task summaries”, in PostgreSQL. Index only its approved wording in `personal_preferences`. Keep the user's original question and the surrounding conversation out. Limit values to presentation choices such as length, ordering or formatting.
* Retrieve up to three relevant active preferences for the specific user and current purpose. Recheck each owner, revision and applicability before using it. Current explicit instructions override saved defaults. Apply preferences to presentation after evidence selection. They cannot affect authorization, source selection, business rules, tool use or factual claims.
* On edit or forget, invalidate the previous revision immediately, cancel dependent in-flight responses and enqueue removal of the old vector. Assistants cannot resurrect forgotten preferences from backups. Keep a minimal removal receipt. With Qdrant offline apply only relevant, exact typed defaults or ordinary formatting.

## Indexing and removal

[Worker transport](../../backend/khp/vectors.py) validates normalized 384-component vectors and accepts only a bounded set of exact point IDs scoped by workspace and generation. Each filter binds point, scope and revision together. A preference collection instance requires a specific owner. [The relational check](../../backend/tests/test_vectors.py) checks current task access or current owner and preference status. These checks must run both before retrieval and against current rows after ranking. The [isolated Qdrant test](../../backend/tests/vector_check.py) uses no model or real text. [Task search](../../backend/khp/semantic.py) optionally indexes current project task titles in batches of eight. It excludes General tasks, recycled branches and selected sensitive terms. It retires obsolete points before filling the current generation. [Task facts](../../backend/khp/facts.py) release the transaction before ranking, then recheck the panel, session, policy, exact result and current candidates. Skip ranking above 128 active allowed points. No multi-generation cutover, preference indexing, other source types or quality qualification yet.

1. Commit a versioned outbox event with the eligible change, publication, permission change, withdrawal, recycle, deletion or preference update. Carry IDs and revisions. Recheck source eligibility before reading text. Never embed a draft as a side effect of autosave.
2. Split by real boundaries such as scene, shot, message, checklist or brief section. Keep a file name or preference as one small unit. Start at 220 tokens per passage with up to 32 overlapping tokens inside one audience and source. For [BGE small English](https://huggingface.co/BAAI/bge-small-en-v1.5), use the documented search instruction on queries only. Keep the input including instructions and special tokens within 512 tokens. Record tokenizer, pooling, normalization, chunking and model versions.
3. Upsert stable opaque point IDs per collection generation, source, revision and ordinal. Store a vector and minimal filter keys only. Keep locator, origin, digest and publication state in PostgreSQL. Treat vectors as sensitive even without raw text. At 384 float32 components, 100,000 vectors need about 146.5 MiB for values alone, before metadata, indexes, write logs and rebuild overhead.
4. Activate a complete revision only after verifying all uploads and rechecking current state. Use a deletion marker to defeat late retries. Invalidate the old revision on change even while the replacement is pending. Reconcile missing, orphaned and obsolete points in bounded jobs. Qdrant downtime leaves exact PostgreSQL search available.
5. Create payload indexes for mandatory filters. Start with exact vector scans for small sets and measure before adding a graph index. For model changes, rebuild a separate generation, catch up changes, compare access and recall, then switch the [collection alias](https://qdrant.tech/documentation/manage-data/collections/) atomically. Bind each request to a matching encoder and generation. A pointer mismatch falls back to exact lookup. Retire old collections after validation, applying deletions across all retained generations.

## Reviewed actions

Use the existing [review flow](../../portal/ai-workspace.mjs#L178) as a UI reference. Expand it through a finite registry of typed Portal commands. A proposal means “show me the exact change”. It never counts as approval, even when the message says “do it now”.

| Request | Proposal and authority |
| --- | --- |
| Create or edit a task | Show project, title, description, owner, team, due date and notifications. Allow self-assignment where permitted. Managers can assign eligible participants. |
| Reassign or change workflow stage | Require the ordinary management or handoff right. Show current and new owner or stage, affected groups and any invalidated pending extension. A recipient must accept a handoff themselves. A move cannot approve or finish reviewable work. |
| Add, rename, reorder or check checklist items | Show the exact items, parent task, existing values, new state and progress effect. Require the right to edit that assigned task. Checking all items never bypasses completion rules. |
| Request a later deadline or withdraw a pending request | Show old and requested date, reason, reviewer and pending status. Only the eligible owner can request or withdraw. Keep the date unchanged until a different scoped manager decides through regular review. |
| Change a project schedule or shooting call | Require management rights. Show exact date, time zone, affected task, shot, marker and notifications. Require the reason for a direct extension. Use the ordinary schedule command and update its linked marker once. |
| Link a source, turn a project post into a task or draft a project reply | Validate the source, destination and full audience. Preserve the conversion link. A reply opens the ordinary composer for an explicit Send. No automatic posting or wider disclosure. |
| Save, edit or forget a personal response preference | Show the exact private setting, scope and change. The owner confirms. Never save the conversation. |

**Review contract.** Resolve one project, exact target IDs and a supported action. Ask for missing dates, ambiguous people or conflicting instructions. Display the server-calculated before and after values, dependencies, recipients, side effects and absolute dates in [the appropriate time zone](DATABASE-WORK.md#calendars-personal-boards-and-production-views). A suggested batch needs a bounded item-by-item preview and authorization for each row. Keep unsupported work in its normal screen.

Keep unconfirmed previews in volatile memory with an opaque single-use handle bound to actor, session, panel, request, normalized action, expected versions, source dependencies and a five-minute maximum life. Invalidate on edit, chat close, expiry, role or session change. Confirmation uses a separate authenticated UI action with CSRF protection, never another model response. Recheck policy, source audience and versions inside the domain transaction. Save the business change, [receipt, redacted audit and outbox](DATABASE-STORAGE.md#commands-and-workers) once. A lost response can be retried with the same request ID. A stale preview must be rebuilt. No chat text in a receipt.

**Hard boundary.** Keep final delivery approvals, financial changes, attendance, HR, identity, grants, credential operations, destructive bulk changes and external communication outside assistant tools. Route these to the normal protected surfaces. Use [OWASP's prompt-injection guidance](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) when testing instructions hidden in project text. A model can propose schema-checked arguments only. No arbitrary SQL, HTTP, filesystem paths, code execution, policy changes or background agent actions.
