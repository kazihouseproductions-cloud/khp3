# Production, personal work and communication

[Database map and notation](DATABASE.md) · [Permissions](PERMISSIONS.md) · [Studio links](DATABASE-STUDIO.md) · [Task and request journeys](../product-requirements/KHP-Portal-Task-and-Request-Workflows.md)

## Tasks, plans and delivery

[0029_plans](../../backend/migrations/versions/0029_plans.sql) keeps the private typed item list, named review and closed publication under project and participant row policies. The review version binds the plan and a delegated reviewer retains the original grant ID. Edits replace the item set and clear the review. Each command adds an immutable plan snapshot with the actor and request ID. Task updates and history share the publication transaction.

[0028_task_reviews](../../backend/migrations/versions/0028_task_reviews.sql) stores the current stage and artist on the task. One version-bound ticket table supports handoffs and typed reviews. A task version change retires superseded proposals. Delegations bind project, lead, recipient, kinds and interval. Work notifications join the same recipient inbox as chat and private requests under row security. Project stage catalogs, stage duration and detailed credits remain separate work.

```mermaid
erDiagram
    PROJECTS ||--o{ PHASES : defines
    PHASES o|--o{ TASKS : groups
    TASKS o|--o{ TASKS : parents
    TASKS ||--o{ TASK_ASSIGNEES : assigns
    MEMBERSHIPS ||--o{ TASK_ASSIGNEES : participates
    TASKS ||--o{ TASK_SOURCES : connects
    SOURCES ||--o{ TASK_SOURCES : originates
    TASKS ||--o{ EXTENSIONS : requests
    TASKS ||--o{ DELIVERY_ROUNDS : submits
    FILE_VERSIONS o|--o{ DELIVERY_ROUNDS : pins
    DELIVERY_ROUNDS ||--o| DELIVERY_DECISIONS : receives
```

Taskboard, My tasks, Week, Calendar, the supervisor desk and Studio use one task ID. General tasks live in the owner's personal space. A published project task also carries the project bound to its space. Team views select permitted project tasks. Drafts and editor to-dos do not reserve an assignment.

[0021_drafts](../../backend/migrations/versions/0021_drafts.sql) stores personal saves in `work.drafts`. Row policies require the current account's space or conversation rights. Triage expands read and assignment access only to included managers who still qualify. Consumption links one task in the original space or one message in the original conversation. Closed rows retain IDs and versions, clear the text and cannot be updated by the API. Offline recovery and additional draft references remain open.

[0027_relationships](../../backend/migrations/versions/0027_relationships.sql) uses composite foreign keys for same-space dependencies and pinned file references. Task history records earlier and accepted values. Reopening updates each affected ancestor in the same transaction. `delivery_floor` excludes prior rounds from the current approval check and leaves the original review history intact.

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `work.drafts` | Owner, optional destination project, kind, draft data, visibility, consumed task, optional consumed message, revision | Personal by default. Keep unsent offline form edits on the device. An intentional save creates a NAS draft. Consume one task or message draft only once. Project triage requires deliberate sharing. Lock once on assignment. Validate proposed parent, dates and participants before consuming. |
| `work.tasks` | Space, optional project, parent, phase, title, brief, priority, start/due dates, blocker, sort key, lifecycle, working file version | Project and phase are paired. Enforce same space on parents, project on phase and file. Start cannot follow due. Personal work cannot be assigned to another person. |
| `work.task_assignees` | Unique task/person, primary or helper, assigned at, assigned by | At most one primary by partial unique index. An explicitly unassigned task has no primary. Require one on an assigned task at commit. Preserve previous assignments in history. |
| `work.dependencies`, `work.checklist_items` | Unique predecessor/successor in space. Checklist item ID, task, label, order, checked by/at | Reject dependency and parent cycles. A completion check must include every direct child. |
| `work.plans`, `work.plan_items` | Author, space, version, draft/reviewed/published state. Item with stable key, optional task, parent item, proposed fields, expected task version | Unpublished work is private or explicitly routed to its reviewer. Publish a validated plan in dependency order in one transaction. No live changes on failed validation. |
| `work.task_details`, `work.stages` | One detail row per task. Type, level, stage, stage owner, optional preferred supervisor, estimate hours, footage seconds and progress override. Project stage ID, label, color, order | A null override requests calculation. Zero is deliberate. Bound progress to 0–100 and quantities to nonnegative values. Keep cost fields in finance. Validate preferred supervisor separately from staffing authority. |
| `work.handoffs`, `work.task_history` | Task, from/to, state, request/decision times. Unique task/event order, actor, changes, participants, elapsed seconds and reason | Only the intended eligible recipient accepts a handoff. Retain prior stage, ownership, dates, reopening and completion. No private case details. |
| `work.delegations`, `work.review_tickets` | Project, lead, delegate, validity. Task, type, sender, reviewer, proposed and previous values, expected revision, decision and note | Recheck delegation at decision. An approved brief or edit updates the task atomically. A plan review cannot grant final delivery approval. |
| `work.task_groups`, `work.task_sources` | Group unique by document, grouping kind and subject source. Unique task/source with optional group, source revision, relation, snapshot, manual field overrides | One active primary task per source and one controlling source per task. Validate task and source in the same project. Additional links can coexist. Preserve manual ownership, dates and field edits during resync. |
| [0049_source_work](../../backend/migrations/versions/0049_source_work.sql) | Same-space task and exact pinned occurrence with per-field projection, protected fields and last observed task version | Partial unique indexes prevent competing controllers. Recheck both ends on read. Preserve link transitions separately from task history. Authoritative data on assignments and approvals stays on the task. |
| `work.extensions` | Task, requester, owner at request, original and proposed start and due dates, reason, state, deciding person/time, response | One pending per task. Proposed due must be later. Withdrawal, reassignment or closure ends eligibility. A different scoped manager decides. |
| `work.delivery_rounds` | Unique task/round number, submitter, assigned owner, submission time, due snapshot, pinned file version or note, state | Require assignment and deadline, and at least a version or nonblank note. At most one submitted round. New uploads cannot replace its evidence. |
| `work.delivery_decisions` | Unique round, reviewer, decision, feedback, decision time, self-approval flag | Append once for the current round. Derive self-approval by matching submitter and approver. A return requires feedback. Changes can include a separately validated extension. |

**Write boundaries.** Lock the project for competing graph edits and the affected tasks in ID order. Check all parent chains and assignees including proposed changes in the same batch. Apply a reviewed reschedule or approved extension to dates, request and history together. Pending requests leave dates intact. Direct extensions need a reason and no conflicting open request. A concurrent deadline edit requires a fresh review of the current task and round. Keep the submitted deadline snapshot.

**Ordinary task fields.** Apply only the [submitted changed fields](API-WORK.md#task-screens-and-ordinary-edits) to the current row. The latest server commit wins even if the base was older. Record the submitted base, actual predecessor, old and new values, actor, command ID and accepted version in `work.task_history`. A retry returns the original receipt. Re-evaluate permission and current workflow state before writing. Require exact versions for scheduling, assignments, hierarchy, transitions, reviews and batch commits.

Allow an extension and a delivery to be pending independently. Show one review row with both actions, extensions first. A manager may request changes. Admin, Executive, Supervisor or an eligible custom approver may approve within scope, including their own delivery. Completion is a separate command requiring current approval for reviewable production work and all children complete. No drag, import or editor shortcut can bypass it. Reopening a child must reopen affected completed ancestors in the same authorized change or be refused.

Index live tasks by space/phase/order, parent, assignee/person then task, due date and active stage. Index pending reviews by reviewer/status/time and unresolved requests by task. Derive progress over eligible leaves, using recorded overrides, completion and checklist state. Sum delivered footage once. Keep hours, footage and [costs](DATABASE-OFFICE.md#project-costs-and-accounts) separate.

## Calendars, personal boards and production views

[0037_personal_boards](../../backend/migrations/versions/0037_personal_boards.sql) restricts every row to its owner. Composite references prevent a card or edge from entering another board. Each edge has one canonical pair of endpoints and each accepted change advances the board once. The command journal retains only user fields. Resolved source data is transient.

[0036_calendars](../../backend/migrations/versions/0036_calendars.sql) binds calendar visibility to current space access, standalone marker identity to its calendar, and each private reminder state to the member, marker and occurrence. Schedule edits rotate the occurrence. Removed markers carry no pending time. Current task rows and published shifts remain authoritative. A shift projection includes a row UUID. Changes append to a private history. See [calendar tests](../../backend/tests/test_calendars.py).

[0030_production](../../backend/migrations/versions/0030_production.sql) stores ordered roles with a name snapshot and a project-wide revision. A task credit references the same project. Aggregate views read the live leaf tasks, current roster and delivery floor. Gallery pins and credit edits append their previous and new values to restricted production history.

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `work.calendars`, `work.markers` | Space, calendar name and color. Calendar, title, day, optional wall time, zone, reminder and occurrence revision | A calendar belongs to one personal, division or project space. Derive task dates and planned shifts from their own domains. A personal overlay cannot move a shared deadline. [0081](../../backend/migrations/versions/0081_personal_markers.py) lets a private marker reference a visible project space. Revocation hides the association and the marker. Moving a marker between personal calendars retains its identity and each unchanged occurrence. |
| `work.shoot_calls` | Story document, shot or panel source, day, minutes, zone, shoot order, unique marker, state | One current call and one generated marker per document/subject. The call owns schedule data. Its marker is a linked projection. Update the same marker on a calendar move. Retract on cancellation. |
| [0047_shoots](../../backend/migrations/versions/0047_shoots.sql) | A call ID also identifies its generated Calendar event. One subject per document with a checked source occurrence and a version | Project events directly from active rows under document permissions. Save before and after values in calendar_history. Cancellation and reactivation preserve the ID. |
| `work.reminder_states` | Unique member/marker/occurrence, due instant, delivered and dismissed times | Include day, time and schedule revision in the occurrence. An old dismissal cannot silence a new date. |
| `work.personal_boards`, `work.cards`, `work.card_edges` | Owner, board title, card parent, coordinates, kind, note, date and optional permitted task. Unique board/edge endpoints | Same-board FKs and no parent cycles. Keep personal notes private. Resolve shared task titles at read time. |
| `work.preferences`, `work.recent_items` | Unique member/view key, versioned display options. Member, typed target, last opened | Column order, saved filters, sort, calendar colors and personal visibility never change access. Exclude transient search text. Check current rights before displaying recents. |
| `work.credits` | Project, optional task or shot, credited person, function, order | One credit per subject/person/function. Check project and subject together. Keep approved authorship on rename. |

Store Dhaka work dates and display timed events in the viewer's timezone. Keep shoot order independent of panel order. Use indexes on calendar/day, due reminders and call subject. Publish or move calls and reconcile markers atomically. Never create a second event on retry. For project-wide imports and undo use the [operation records](DATABASE-STORAGE.md#commands-and-workers).

Home, progress, monthly output, division breakdowns, the gallery, episode player and comparisons are projections over permitted projects, task leaves, credits, shots, file versions and deliveries. Filter before grouping or ranking. The personal workload scalar is the only exception to visible-task totals. No second writable dashboard database. [My week and Supervision](../../backend/khp/desks.py) join live assignments, routed reviews, dated submissions and the participant's published shift projection. No additional writable relation.

## Messages, discussions and alerts

[0033_discussions](../../backend/migrations/versions/0033_discussions.sql) binds task comments to a project task and revision. Row policies intersect original participants and live scope. Reply FKs include the discussion ID. A unique link between a comment and a project message records which side initiated it. One shared root per discussion and channel prevents echo on linked replies.

[0032_watches](../../backend/migrations/versions/0032_watches.sql) keeps rules private to the recipient. Current rights on both channels limit cross-project matches. A fixed-search-path trigger filters only message alerts in the posting transaction. Senders cannot read other people's preferences.

[0031_message_links](../../backend/migrations/versions/0031_message_links.sql) adds actor-owned saved items, reactions, typed task references, versioned media links and mentions. A unique partial index prevents two task conversions. Row policies require current source and referenced-target access. Retraction hides linked metadata independently of a previously created task.

A board-only note stays on that board. An item-only discussion can appear on the linked task with no public destination. An author can share a chosen comment to Messages. Routing it into another view preserves the original post and audience. A task assignment is a separate action.

```mermaid
erDiagram
    CONVERSATIONS ||--o{ MESSAGES : owns
    MESSAGES o|--o{ MESSAGES : "reply target"
    MESSAGES ||--o{ MESSAGE_ROUTES : appears
    CONVERSATIONS ||--o{ MESSAGE_ROUTES : displays
    DISCUSSIONS ||--o{ COMMENTS : contains
    COMMENTS ||--o| DISCUSSION_DELIVERIES : publishes
    MESSAGES ||--o| DISCUSSION_DELIVERIES : mirrors
    CONVERSATIONS ||--o{ READ_CURSORS : tracks
    MEMBERSHIPS ||--o{ NOTIFICATIONS : receives
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `chat.conversations`, `chat.conversation_members` | Kind, project, team or sorted pair of person IDs. Unique conversation/person | One project or team channel per target, one direct conversation per distinct ordered pair. Only the pair can read a DM. Channel participation follows live membership. |
| `chat.messages` | Conversation, sequence, author, text, optional topic, thread root and actual reply target, audience policy, created/edited/retracted times | Unique conversation/sequence. Both reply FKs carry conversation. Verify reply target belongs to the supplied root. A project label narrows no audience. |
| `chat.message_revisions` | Message, revision, previous body and mention set, changed by and at, reason | Retain prior content under its original audience restrictions. Retraction removes active display and search eligibility. |
| `chat.message_routes`, `chat.mentions` | Unique message/destination and message/person, original audience rule and reviewed recipient set or revision | Additional views resolve the same message. Never broaden a root on reply. Validate mention recipients before delivery. |
| `chat.message_tasks`, `chat.message_sources`, `chat.message_media` | Unique message/target pairs with typed FK to task, versioned source selection or file version | A task comment is one project post with a task link. Check every reference separately. Recordings, sketches, screenshots and photos are protected file versions. |
| `chat.discussions`, `chat.comments` | One typed subject such as source, task, entry or file version. Comment author, parent in same discussion, visibility intent, body | Board-only and item-only intent is explicit. Keep original local comments private to their allowed surface even after another comment is shared. |
| `chat.discussion_deliveries` | Unique comment, unique mirrored message, discussion, reviewed audience, shared root | One shared root per discussion/audience policy. Share only chosen comments. Suppress echo on linked replies. Preserve retryable failed intent separately from a successful link. |
| `chat.route_preferences`, `chat.subscriptions` | Member, scope, optional thread/category, inherit/none/selected mode, explicit destinations. Inbound source, optional pattern and destination | Posting defaults, private watches and Receive from are independent. A cross-project view requires both projects. Empty destinations cannot fall back to public sharing. |
| `chat.read_cursors`, `chat.read_marks` | Unique member/conversation, contiguous seen sequence. Unique member/message exceptions | Mark visible foreground message IDs or explicitly mark all through a checked boundary. Advance the cursor through contiguous reads. Preserve targeted reads past gaps. Each reply contributes to unread and recency. |
| `chat.reactions`, `chat.saved_items`, [`chat.file_votes`](../../backend/migrations/versions/0035_library.sql) | Unique member/message reaction, typed bookmark or starred conversation, unique member/file version vote | Replace a choice, allow withdrawal. Keep saved items private and scope totals to visible evidence. |
| `chat.notifications`, `chat.alert_settings` | Recipient, durable cause ID, type, actor, created, read, dismissed, resolved times. Unique member/scope preferences | Dedupe by recipient/cause/type. Fetch action owner and status from the underlying workflow. Read and dismiss cannot decide the request. |

**Audience checks.** Direct or team attachments need an eligible destination shared by the entire audience at send time. Disclose wider project storage before posting. Require current source and destination access on linked views. When only a reference becomes unavailable, keep independently authorized conversation text and hide the restricted metadata. If the post itself is subject-bound, suppress the whole item. A changed route or explicit recipient set requires a new review before retry.

**Conversion and replies.** A reviewed post-to-task action creates the task and a unique conversion link in `chat.message_tasks` together. Other reference links may coexist. Keep the original message and back-link. Recheck who can see the new task before copying content. A composer cancellation publishes nothing. Resolve a page comment without deleting its thread. If a mirrored reply arrives before its root, defer it under its original key and audience until the parent has committed. Do not invent another root.

**Delivery and retrieval.** Commit posts, links, notification causes and outbox together. Increment conversation sequence under a short conversation lock. Index conversation/sequence, root/sequence, task/message, unread recipient/time/ID, unresolved recipient and mentions. Compute unread, search and action counts on authorized rows. Rerouting a case immediately removes the earlier reviewer's action and access.

## Original task planning · 0074_task_planning

[Migration](../../backend/migrations/versions/0074_task_planning.py) adds stage numbering, stage color and planned participants to the existing task. Stage outputs use an insert-only project-scoped relation with one key per task and stage number. The actor, artist group, level, hours and footage are historical snapshots. Read an estimate through finance row policies as of the output and keep a manual clear distinct from an explicit zero. No price is copied to a general-purpose task or change event.

The existing work.review_tickets relation distinguishes a teammate proposal from a general task change. The project delegation relation gains an optional composite reference to a single task with kind plan_final. The original project-scope grants have a null task key. Existing tasks require no data conversion. The production dialog never replaces a task assignment, delivery, phase, permission or project-wide credit.

[0078_board_history](../../backend/migrations/versions/0078_board_history.py) keeps owner-only removal, change time and two journal positions on the board. Each reversible journal entry holds an inverse, a label and a pointer to its predecessor. Restoring a removed card includes its old children and incident edges. Resolved titles and progress never enter the inverse. Existing rows remain in place. Their old edits cannot be reversed without a recorded inverse.

[0080_project_details](../../backend/migrations/versions/0080_project_details.py) extends the existing space.projects row for the original Project settings dialog. Dates are ordered when both are set. Color is a six-digit hex value. Supervisor and cover use workspace-scoped references. The project API also checks the current audience and current admitted file version. Unsupplied details survive a legacy metadata edit.
