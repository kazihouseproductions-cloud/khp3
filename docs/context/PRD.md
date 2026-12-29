# Portal workspace and production tools

## Goal

A studio member should be able to plan a week, find references, give feedback and return to the original assignment without opening a second workspace. The Portal project tree, session, permissions and existing records remain authoritative. The product baseline is the 4.2 handoff. The comparison is QBoard NAS 70.1.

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

## QBoard and module connections

Use the [active v72 comparison and acceptance checks](MODULE-CONNECTIONS.md) for cross-module work. It supplements the NAS 70.1 inventory and [Portal requirements MSG-04 and CRE-07](../product-requirements/KHP-PORTAL-PRD.md). A project message, a document note, a task update and a scheduled call are different actions. Show the destination before sending and retain the source when the recipient opens it.

## QBoard acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| Discuss a Cutroom item | Choose a posting thread. Another project member sees one project post and can open the item. Replies in either direction keep the root. Clearing all destinations stops further sharing. Receiving a thread does not publish local notes. |
| Review a SceneFlow moment | A shared shot, frame or range opens at the saved selection under the recipient’s account. Copying a link alone creates no post. Draft feedback stays out of automatic task and message dispatch. |
| Share from a Mood board | Use the same Freeform editor for project and General boards. A project card opens with Board only selected. Project Messages shares the new comment. Keep earlier notes on the board, preserve the exact card and show incoming replies. A failed share offers Retry sharing. General files stay local. |
| Find the source | Conversation tools can filter the owning project by linked module and available editor thread. Keep matching replies with their root. A private reply retains the same participants. A thread label within a project does not grant access to another conversation. |
| Sort conversations | Default to Newer messages. Group by type remains available. The newest-first view shows one list across projects, teams and direct messages. A new reply moves a conversation up. Starred rows follow time order. Keep the thread, search, icons and unread counts. Remember the choice for this account on this browser. |
| Choose an audience | All conversations inside an editor opens the same Portal inbox. Direct replies stay private. Only the author can choose Send to teams on an unrestricted project root. Require a shared source project for every team member, show the destinations and send once per selection. Each copy has its own replies. An incoming team feed is a personal viewing preference. |
| Find a module | From the sidebar, expand Modules and choose a tool. Switch between General, a project and a department. Filter by name and type, clear an empty result and reopen the saved list or icon layout. |
| Create a file | Show + Add New as plain text above 12 shortcuts. Keep names, icons and order identical to New module. Only the tiles and creation buttons initiate creation. Switching type keeps a custom name. Pick an available destination and create once. The selected editor opens in a new tab or an explicit link appears if blocked. Returning to Modules shows the destination without stale filters. |
| Work without a project | Save a General document, reopen it, share with a sample profile and revoke that profile while its editor is open. A viewer cannot save. Linking the file shows it in the destination directory and preserves its grants. Its contents stay in browser storage. |
| Reopen a project board | Legacy tool indexes lead to Modules. Existing board, card, image and timeline links keep the selected record. Opening an older board makes no write. Editing it must preserve project and file identity, reject stale saves and leave other scripts untouched. |
| Use the refreshed interface | Page titles, sections, selected navigation, primary actions and focus are easy to distinguish at desktop and mobile widths. Keep project paths actionable and preserve the user’s own artwork, text formatting and task symbols. |
| Check my performance | My tasks → My performance shows my completed tasks, delivery score and on-time submissions. Missing dates yield an empty history. Personal views leave team comparisons, adjustments and staff ratings in Admin → Supervision. |
| Find a resource | A single Resources entry opens a searchable list of files, links, notes and visible Library assets. A linked project copy retains version history and discussion. The Library view can still preview and link the original. Existing Library and Asset Browser bookmarks open this view. |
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
