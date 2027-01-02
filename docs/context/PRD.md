# Portal workspace and production tools

## KHP3 account entry

Use [the agreed authentication lifecycle](../backend/SECURITY.md). Users enter a username and password. A temporary password permits only replacement or logout. Preserve authorized bookmarks and otherwise open My tasks. Verify the acting password for sensitive reviews. Profile → Security manages username, password and devices. Admin → Users provides one-use handoff and verified ordinary recovery. The preview account selector and earlier invitation service are historical. [Acceptance and remaining integration](../qa/frontend-readiness.md#acc-01-session-and-recovery).

> **30 December 2026** · The [QBoard 70.1 requirements and frontend status](QBOARD-PRD-PARITY.md) define the acceptance rules for review, assignment, project modules, item messages and reporting. They supersede conflicting behavior in the earlier reference comparison.

## Goal

A studio member should be able to plan a week, find references, give feedback and return to the original assignment without opening a second workspace. The Portal project tree, session, permissions and existing records remain authoritative. The product baseline is the 4.2 handoff. The comparison is QBoard NAS 70.1.

## AI pilot acceptance

The [KHP AI plan](QBOARD-AI-PLAN.md) distinguishes the standard local app, the synthetic test fixture and the planned protected service.

- Open **KHP Chatbot** with the robot icon from the header, More or a linked editor. Task detail offers **Ask about this task**. Allow questions immediately. Use an accessible project name or path from the question, then the current screen, then the permitted workspace. Ask for clarification for ambiguous names. Show the resolved context. Switching projects clears the conversation. Opening a source and returning preserves the draft.
- A contributor can review a new task for themselves. Managers can choose an eligible project member or reassign an open task. Require a resolved project, editable review and explicit confirmation for a save. A stale preview requires another review. The local app uses existing Portal operations. Protected AI changes require durable receipts for retries.
- Personal preferences can be saved, corrected, disabled and forgotten. Locally, all entries including project notes are private to the current page and clear on reload. Sharing project decisions requires an authorized lead and audience enforcement by the backend.
- Editors can connect notes on a project Mood board and review the prompt, order and settings. Keep Generate disabled in the standard local app. An enabled service must check inputs, audience, cost and permissions before one approved job. Each board owns its own notes, jobs and results. Resuming or attaching the saved output must never start another job.
- Local matching uses only accessible tasks, briefs and temporary preferences. Exclude private messages, unsaved drafts and finance records. The separate static test fixture uses synthetic answers and bundled sample images. Live AI calls, spending, persistent private history and new service routes remain backend work. See [the implementation and release checks](FRONTEND_ARCHITECTURE.md#ai-frontend).

## People and outcomes

| Persona | User story | Observable acceptance criteria |
| --- | --- | --- |
| Artist | I need to know what to work on today. | My tasks opens on Active with Review, Complete and Sheet beside it. Review includes my submitted work and review phases. Returned work stays active. Below the list I can switch between My performance and My week without losing my task view. My week starts on the current Dhaka week. A date reveals overlapping assignments, absences and shift times where available. Selecting a task opens its existing record. Back restores the working view. |
| Coordinator | I need to schedule and distribute work without losing project context. | My tasks → Sheet supports search, sort, scope, person, project, phase and column controls. Reset clears filters. My tasks → ⋯ → Quick capture creates one assignment per nonblank line or saves unassigned drafts for the author and eligible project leads. The first title can group a batch. Existing tasks retain their owner rules, file version and checks. |
| Lead | I need to review work, hand it off and understand output. | Eligible accounts can open Admin → Supervision. Supervisors without administrative rights see only the supervision controls. Review separates extensions from submitted work. Workload retains the selected person when switching queues. A lead can jump to the real review, request changes, inspect labor and compare available delivery history. Score previews never change the source summary. |
| Freelancer | I need to contribute to my assigned work without seeing another production. | Resource options, people, boards, task selectors and calendar data only use the signed-in projection. An inaccessible reference is unavailable. Switching identity must not reveal another user's personal board. |
| Writer or editor | I need my timeline, screenplay and conversation tasks to stay connected. | The module browser opens existing editor routes. Cutroom import shows eligible rows and destination. Export creates a new file with selected Portal updates and preserves unrelated content. |
| Reviewer | I want to mark an image and give a clear response. | Compare accepts two versions. Comments use the chosen version. A drawing, cropped capture or voice recording requires a separate attach and send action. Cancel leaves the conversation unchanged. |
| Administrator | I need reliable access and financial boundaries. | Admin and Accounts retain their existing checks. A QBoard budget grant reveals summary totals only. Only managers can see labor controls, rates and receipts. Portal permissions remain independent. |

## Workflow requirements

1. Open My tasks by default. Use the portal name without a logo. Start desktop and mobile navigation with My tasks, Projects, Taskboard and Messages. Maintain existing deep links, browser history, notification targets and editor return links.
2. Show progress on first load and active saves. Preserve the last usable view during a polling failure. Expose a retry action. Explain empty results and let the user change a filter.
3. Allow calendar moves by drag or keyboard. Preview the dates before writing. Never silently extend a deadline. Retain pending decisions and the requirement for an extension reason.
4. Keep private boards, plans and preview decisions separate from shared records. Persist QBoard records across reload and sign-out. Filter records by identity and current project access on every render. Keep bookmarks and boards personal. Provide conflict feedback when two tabs edit the same record.
5. Make document names, work phases, dates and assigned people easy to scan. Prefer production images and recorded output over decoration. Keep controls usable by keyboard and contain horizontal scrolling inside large sheets and canvases.
6. Preserve review history and domain checks. Changes that need a new record type must remain local or use an explicit, supported communication action. A lead may delegate a QBoard final decision to another project member. A separate Portal delivery still requires Portal approval.

## Member directory and supervisor access

A member looking for a coworker can browse all departments or select one, then search within position groups. A job title describes the person. Only the reporting line and permissions determine supervisory access.

1. Open Members as an ordinary member. Show every active directory entry exactly once under its current position. A cleared search restores the department list. Show a reset action when nothing matches.
2. Select a member from the directory, global search, a project roster, a task or a conversation. The same addressable profile opens without a dialog. Browser Back returns to the previous view. A message action opens the direct conversation. Assignment and recipient pickers still select people.
3. Count ongoing tasks once per assignee, including additional studio assignees. Exclude finished work and projects in the recycle bin. A viewer can see the aggregate even if they can see none of the tasks. A hidden assignment must not reveal its title, status, deadline, folder or project name.
4. Select an accessible task to open its details. Each visible project path segment opens that project’s Overview. The folder button opens the task’s project Directory.
5. When a person gains project membership, their active direct supervisor gains project access as well. Include team grants and inherited membership. Changing a reporting line applies to existing projects. A lead keeps access while another report or an independent grant still qualifies. The rule stops at the direct supervisor. It grants no new role or administrative rights.
6. Keep lead notes and attendance summaries subject to their existing checks. Inactive and unavailable members show no profile data. A copied URL confers no access.

The browser demo implements these rules with synthetic records. Service mode must use the signed-in projection and identify incomplete counts as visible work. [Service requirements](BACKEND_ARCHITECTURE.md#members-and-reporting-lines) cover authoritative totals and membership reconciliation.

## QBoard and module connections

Use the [active v72 comparison and acceptance checks](MODULE-CONNECTIONS.md) for cross-module work. It supplements the NAS 70.1 inventory and [Portal requirements MSG-04 and CRE-07](../product-requirements/KHP-PORTAL-PRD.md). A project message, a document note, a task update and a scheduled call are different actions. Show the destination before sending and retain the source when the recipient opens it.

## QBoard acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| Discuss a Cutroom item | A routed top-level post appears once with its source. Item only keeps a linked asset message out of all channels. Unrouted board-only notes and nested document replies stay in the editor. Replies in Portal retain their root. Receiving a thread does not publish local notes. |
| Review a SceneFlow moment | A shared shot, frame or range opens at the saved selection under the recipient’s account. Copying a link alone creates no post. Draft feedback stays out of automatic task and message dispatch. Release a due project correction once on the next eligible workspace read. Route new replies to the correction, then the shot, eligible direct pair, feedback department or Studio, in order. |
| Share from a Mood board | Use the same Freeform editor for project and General boards. A project card opens with Board only selected. Project Messages shares the new comment. Keep earlier notes on the board, preserve the exact card and show incoming replies. A failed share offers Retry sharing. General files stay local. |
| Find the source | Conversation tools can filter the owning project by linked module and available editor thread. Keep matching replies with their root. A private reply retains the same participants. A thread label within a project does not grant access to another conversation. |
| Sort conversations | Default to Newer messages. Group by type remains available. The newest-first view shows one list across projects, teams and direct messages. A new reply moves a conversation up. Starred rows follow time order. Keep the thread, search, icons and unread counts. Remember the choice for this account on this browser. |
| Choose an audience | All conversations inside an editor opens the same Portal inbox. Direct replies stay private. Only the author can choose Send to teams on an unrestricted project root. Require a shared source project for every team member, show the destinations and send once per selection. Each copy has its own replies. An incoming team feed is a personal viewing preference. |
| Use Canvas | Choose a project, create an empty canvas, add notes, connect elements, save and reopen. Keep all Cutroom Mood boards and existing Writer project files independently editable. |
| Connect Canvas to Portal | Place an authorized project task, open it from its card, create a linked task and follow its source back. Keep the current task title and status visible. A board-only comment stays off Messages. A shared comment opens its original card, and a project reply appears there without a second root. |
| Distinguish an empty location | Use a single full-card button for **Start a new Cutroom** or **Start a new SceneFlow**. Center the action over muted module previews. Keep module names visible, with one keyboard focus stop. Retain individual links and solid borders for saved groups. |
| Find a group | Put Cutroom, SceneFlow and Canvas under **Tools**. List **General**, then **Shared with me**, then projects and applicable departments. Canvas General lists accessible canvases. Shared projects open in the selected tool. Keep the same applicable location when switching tools. Support search and a saved icon or list layout for groups. |
| Create a group | Add new Cutroom creates nine connected tools. Add new SceneFlow creates four. Each action creates only the type shown on that page. Only available tools are shown. Confirming creates one parent identity. Cancelling writes nothing. |
| Switch tools | Reopen each tool under the same group and preserve edits through reload. Creating another group starts blank even when names match. Never pair a new group with the first script or timeline in a project. |
| Create an individual file | On the relevant page choose Individual files and then New file. Switching tool keeps a custom name. Pick an available destination and create once. The editor opens in a new tab or an explicit link appears if blocked. Returning to the list clears stale filters. |
| Work without a project | Save a General document, reopen it, share with a sample profile and revoke that profile while its editor is open. A viewer cannot save. Linking the file shows it in the destination directory and preserves its grants. Its contents stay in browser storage. |
| Reopen a project board | Old links lead to the corresponding Cutroom or SceneFlow list. Existing board, card, image and timeline links keep the selected record. Opening an older board makes no write. Editing it must preserve project and file identity, reject stale saves and leave other scripts untouched. |
| Use the refreshed interface | Page titles, sections, selected navigation, primary actions and focus are easy to distinguish at desktop and mobile widths. Keep project paths actionable and preserve the user’s own artwork, text formatting and task symbols. |
| Check my performance | My tasks → My performance shows my completed tasks, delivery score and on-time submissions. Missing dates yield an empty history. Personal views leave team comparisons, adjustments and staff ratings in Admin → Supervision. |
| Find a resource | A single Resources entry opens a searchable list of files, links, notes and visible Library assets. A linked project copy retains version history and discussion. The Library view can still preview and link the original. Existing Library and Asset Browser bookmarks open this view. |
| Create a project or child | Use Name, Inside, optional Description and an optional picker for people or departments. Only Admin can assign departments. Keep project configuration in settings. Check [SPACE-01](../qa/frontend-readiness.md#space-01-project-creation). |
| Edit project access | From project options, use Edit access to search users and teams without leaving the project list. Start with people who have access, then search and add recipients. Show team membership, inherited access, exceptions and protected accounts. Admins can combine team grants and individual exceptions, review impact, return to the draft and confirm. Subproject sharers can change direct members only. Read-only users see View access. |
| Create a task | Keep New task visible. Move Import or export, Quick capture and Workspace data under ⋯. Search a project path, assignee and supervisor by keyboard or pointer. Changing project clears incompatible choices. Project-bound drafts and linked work retain their destination. Store the supervisor on the local plan for review requests. |
| Catch up on messages | Keep a red unread count in navigation, on each conversation and on the bell until its items are read. Opening and closing the notification list preserves unread state. Keep local reminders until dismissed or resolved. Show the board icon with the accessible name Open board inside Messages. Keep the primary board action on project and Taskboard screens. |
| Open a project | Each displayed project path segment opens that project’s Overview by mouse or keyboard. Selecting the task title still opens the task. The primary Open board action opens the correct project board. |
| Move a task | Moving a future assignment from To do to In progress changes its diamond to a circle. Moving it to the configured finish phase shows a star. Reopening the task restores the symbol for the current phase. |
| Resume work | Save a column order, filters, board layout and reminder. Reopen the browser on the same origin. The same account can resume work. Dismissing a reminder leaves its agenda entry intact. |
| Share a project in preview | A member can give another project participant a handoff. The recipient can accept or decline. Acceptance can change the stage owner without replacing the Portal owner. The recipient sees the work on their list. Earlier credits retain the people who did the work. |
| Decide a request | Request an edited description, another participant or a new stage. A lead can approve it or return it with a note. Approval updates the QBoard plan in the same transaction as the decision. Stale proposals fail. A project lead can nominate a final reviewer. The recipient sees the decision in the task history. |
| Move a range | A coordinator can move the start and deadline together. A requested extension keeps the current dates pending approval. A second write applies the proposed start only when the matching request is approved and the original start is unchanged. |
| Track work | Filter by contributor, record output, inspect monthly credit and check per-stage totals. Adjust an eligible delivery or exclude an attempt with a reason. The original Portal record stays available for comparison. |
| Coordinate feedback | Save or watch a thread, set a cross-project match, react to a message or vote on a version. Project routes require both projects to be accessible. One member contributes at most one reaction per message and one vote per version. |
| Cost a production | A manager can price new labor, see missing rates, compare posted and pending figures with a budget and grant or revoke access to totals. Changing a rate preserves costs already priced. |
| Recover work | Download personal data or a project plan. Inspect the receiving project, proposed additions and skips before import. Refuse another user’s personal file. Stage unmatched titles as drafts. A local undo must leave other users’ edits and Portal writes alone. |

The pilot assumes a trusted browser and sample identities. Use the same browser profile and origin for the multi-account preview. A protected login has its own workspace, so sending a local request there cannot deliver it to a colleague on a separate account. No protected collaboration rollout is implied.

## Storage expectations

General is for files on this browser. The same restriction applies to departments without an editable project. Show this before creation. Project modules use the existing Portal permissions, directory and editor flows. In protected sessions, sharing a browser file with other accounts is unavailable. Cross-device standalone storage, authoritative access control for those files and migration into shared projects require a separate service decision.

## Delivery boundaries

No API, database, identity, collector, deployment, schema migration or service changes. No production data import, real payroll, authorization delegation, automatic message forwarding, external speech service setup or new notifications infrastructure. The user can invoke browser dictation where supported. No microphone or display capture begins on page load.

## Release checks

Run the commands in [Testing](TESTING.md), inspect the matrix in [Features](FEATURES.md) and review the [proposed contracts](BACKEND_ARCHITECTURE.md) before considering shared persistence for any local feature. A local browser pass does not validate a NAS rollout, production roster, device permissions or codec support across platforms.
