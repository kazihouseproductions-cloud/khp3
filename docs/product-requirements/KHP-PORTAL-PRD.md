# KHP PORTAL · Product requirements

**Connected preview, 1 January 2027.** The connected portal accepts new passwords of 8–200 characters under the [password policy](../backend/SECURITY.md). The following behavior applies to the PC preview and approved NAS site. In My tasks → Project assistant, keep project lookup local and separate from one-off drafts. Default to local Qwen when configured. Only a preview administrator can explicitly send a separate prompt to OpenAI after seeing the external processing and cost notice. Never attach project records or retry with a different provider. Clear draft content on provider changes and closure. See the [connected contract](../backend/API-STUDIO.md#chatbot-and-mood-board) and [release limits](../backend/IMPLEMENTATION-STATUS.md#release-decision).

**Version 4.2 · 28 December 2026**  
**Audience**  Kazi House production leads, studio operations, product design, backend engineering and QA  
**Reference build**  KHP PORTAL v0.1alpha · [Architecture context](KHP-PORTAL-Architecture-Context.md) · [Run the preview](../../portal/README.md)

**Production target**  `https://portal.synology.me/` · [Deployment brief](KHP-PORTAL-Deployment.md) · [Projects and Divisions](../../portal/PROJECTS-AND-DIVISIONS.md) · [Editor behavior](../../portal/studio/README.md)

## 1. What the team is building

KHP Portal is the studio's project workspace for work stored on its NAS. A person should be able to find the right project, understand what needs attention, open the exact material, contribute and see who acts next. Studio staff, people working from home and external collaborators use the same project records. What they see and what they can change depend on their role and assignments.

**My tasks is home.** After sign-in and any mandatory password replacement, open My tasks by default. Open the authorized tree from Projects. Honor an explicit link to an authorized item. For example, an artist responding to feedback should land on the relevant delivery of the blink task. A freelancer opening the same link without access should get a safe unavailable state and a way back to Projects.

Use the [KHP3 decisions](../backend/README.md) for authentication, authorization, live behavior, data and hosting. The reference app and protected invitation service describe earlier implementations. Section 9 lists acceptance scenarios. Check the [screen readiness matrix](../qa/frontend-readiness.md) for the distinction between rendered UI and integrated behavior.

| Delivery scope | Result |
| --- | --- |
| Reference alpha | Functional interface, local accounts, seven sample users, project and organization rules, JSON state, file revisions, Projects and Divisions, Moodboard, Cutroom, Storyboard, SceneFlow, simulated punches and shared updates in local tabs. |
| KHP3 target | Username sign-in, one-use temporary password, server-enforced access, reviewed grants, recoverable files, private cases, scoped live updates and verified attendance. [Production acceptance](../backend/PRELAUNCH.md) precedes release. |
| Deferred | Library indexing and derivatives, payroll, outbound email and push, simultaneous canvas editing, and automatic synchronization with older KHP tools. Library supports permission-filtered sample assets. Live NAS indexing remains **Under construction**. |

## 2. People, authority and hierarchy

Three questions determine every action. Is the account active? Can this person see this particular record? Does their role or relationship permit this operation? The same answers must apply to the interface, API, search, attachments and direct URLs.

| Default access role | Project visibility | Responsibilities |
| --- | --- | --- |
| Admin | All projects | Create root folders, manage accounts, grants and reporting lines, manage production, give final approval and inspect studio shifts. Private cases still require participation. |
| Executive | All, subject to personal exceptions | Manage phases, assignments, subprojects, direct subproject sharing, revisions, extensions and in-scope delivery approval. Review assigned staff requests and see studio shifts. |
| Supervisor | Granted projects | Manage production, approve deliveries in scope and review assigned staff requests. |
| Contributor | Granted projects | Create own work, update assignments, collaborate, comment, request time and submit deliveries. |
| Freelancer | Granted projects | Collaborate on assigned work. Find and message all active colleagues and view aggregate workload. Only authorized projects, task details and rooms are visible. |

**ORG-01 · Organization.** A person has a job title, one access role, a work mode, at most one home department and one direct supervisor. A person can also belong to several groups. Leads participate in the team. A lead, a project manager and the assigned reviewer of a private request can be different people. Keep these relationships separate. The Admin role is fixed. Admin can configure other roles, including final approval, which includes production management.

**ORG-02 · Project rules.** A direct grant or exclusion applies to one node or its entire branch, including future children. Admin has access to every node. Otherwise the closest applicable personal rule wins. Without one, apply the all-projects capability or a grant from any current team. A team exclusion only removes that team's contribution. A team listing is a shortcut and grants no access. For a shared child, show enough ancestor names to locate it. Do not expose parent files, siblings, discussions or restricted counts. Apply [one-hop supervisor access](../backend/PERMISSIONS.md) dynamically unless personally excluded.

**ORG-03 · Changes and offboarding.** Admin reviews the access gained or lost, affected work, reassignment and case routing before saving. Show the impact again if it changed. Block self-suspension, self-demotion, reporting loops and unauthorized role changes. Provision a single initial Admin. Until an independent reviewer exists, hold cases that would require self-review. Require the acting password for sensitive changes. On suspension, end sessions and remove the user from active pickers. Transfer open tasks to an active person with access, close obsolete deadline requests and reroute responsibilities. Preserve prior authorship, closed outcomes and audit history. Reactivation does not undo handoffs.

See [Administration and reporting](KHP-Portal-Administration.md) for a worked departmental transfer.

## 3. Getting back to work

| ID | Surface | Acceptance criteria |
| --- | --- | --- |
| NAV-01 | Projects | Show a compact, expandable tree with text rows, small member icons and no project thumbnails. Expose Files, Tasks and Thread directly. A child project owns its own pages, workflow and discussions. Display progress over accessible descendants and page counts for that node. Allow a folder without a task workflow. |
| NAV-02 | Returning user | Prioritize relevant mentions, assigned work, reviews, revisions, approaching dates, recent folders and personal stars. Preserve personal choices. A folded parent indicates activity below it. Selecting the indicator reveals the actual path, page and item. |
| NAV-03 | Navigation | Use the KHP PORTAL v0.1alpha text mark, consistent type and muted accents, distinct task columns and unobtrusive scrollbars. Center every icon on the collapsed rail. Position the alert dot independently so the Projects glyph never shifts. Show meaningful labels to keyboard and assistive technology users. |
| NAV-04 | Search | Show results inline without a popup. Match accessible projects and boards, tasks, messages, replies, task comments, files, creative projects, teams, contacts and personal cases. Favor exact and prefix title matches. Show path and type. Clearing the query restores the current workspace. |
| NAV-05 | Divisions | Show assigned departments and cross-department groups. Open the roster, channel, relevant projects and tasks. Intersect all content with the viewer's access. A team lead cannot open a member's private cases by virtue of leadership. |
| NAV-06 | Mobile and return | Move between list and detail on narrow screens. Close board, Close project and Back restore the previous context where available. Keep long boards and timelines independently scrollable. Restrict horizontal overflow to the surface that needs it. |

### Project and division workspaces

| ID | When | Required outcome |
| --- | --- | --- |
| SPACE-01 | An administrator creates a project or a manager adds a child | Ask only for Name, Inside, optional Description and permitted people or departments. Default Inside to Projects root for Admin or the selected parent. Start with To do, In progress and Completed. Preserve applicable inherited access. Confirm initial project-only grants in the [same review](../backend/API-ACCESS.md#initial-project-access). Configure production details and phases later. Series generation is a separate operation. Archive preserves links. Root Trash requires name confirmation and hides the branch until Admin restores it. [Acceptance](../qa/frontend-readiness.md#space-01-project-creation) |
| SPACE-02 | Someone opens an overview | Let that person add, replace, resize, reorder, fold or stack panels. Save a separate layout per person and workspace. A linked panel follows its source permissions. After revocation replace the result with an unavailable state. |
| SPACE-03 | A member organizes Directory | List and icon views operate on the same folders, notes, links, files, modules and task shortcuts. Preserve source records when a shortcut is removed. Folder removal lifts its contents one level. Distinguish comment, edit, upload and module creation permissions. |
| SPACE-04 | A lead assigns production work | Open a source from Breakdown. Link a task or plan several distinct items with dates and owners. Count each leaf task once in Progress. Keep the episode view, shot list, gallery, player, credits and schedule scoped to permitted work. |
| SPACE-05 | A lead manages a division | Show permitted projects, people, smaller teams, work and the existing division conversation. A division position never grants access to a project on its own. Project teams can assign editor levels and visible tabs. A planning org chart cannot change real reporting lines. |
| SPACE-06 | A lead schedules an absence or shift | Preserve shift changes and restrict staff notes to authorized leads. Keep the planned calendar separate from attendance. A project budget or receipt uses the same project ledger from the division and creative tools. Manager decisions retain their actor and time. |

## 4. Notifications

**NTF-01 · Two entry points.** The bell opens the user's short list. A project alert opens that project's relevant updates. Both offer **View all notifications** even when the short list is empty. The link opens the full, unfiltered inbox at `#/Notifications`. A new visit through this link clears a prior filter.

**NTF-02 · Finding an event.** Show newest first, grouped by date, with actor, context, event type, read state and action when relevant. Provide **All**, **Unread** and **Needs action**, counts, text search and source filters for Messages, Tasks, Files and Reports. Task comments belong to Tasks. Filter counts and results to the current viewer. An empty search gives a way to broaden the query.

**NTF-03 · Reading and acting.** Opening an item acknowledges that user's alert and opens the correct reply, file, task section or report. Back restores the inbox context. A filtered bulk action acknowledges only matching unread entries. Marking everything read must never approve work, change a due date or dismiss a pending decision. Keep acknowledged actions visible until ownership or state changes.

**NTF-04 · Signal quality.** Respect quiet projects and direct-only preferences. Preserve actionable work, personal mentions, relevant replies and direct messages. Avoid a duplicate alert for an upload already represented by the same message or submission. A person with project file access outside a private chat can see an ordinary file update without the chat text. Private cases never appear in project counters.

**NTF-05 · History.** The protected service retains earlier task and request updates and file versions. All shows 50 items initially and supports loading older results. Earlier events have no active badge. Only current work can require action. A recipient who loses access also loses the matching history. The file link from a revision update opens those exact bytes. Live dates such as Overdue are calculated from the current schedule. The preview keeps its lighter current-state feed.

## 5. Conversations and project files

1. **MSG-01 · Choose a conversation.** Support project threads, replies, direct messages and group channels. Keep selection, search and list scroll position independent of conversation content. Scrolling down to a person and changing chats must keep the list in place. On mobile, returning to the list restores the previous rows and filter. Opening a different conversation resets only its content area.
2. **MSG-02 · Compose.** Offer replies, member mentions, attachments and links to tasks, saved file revisions, Moodboards, Cutroom scenes or SceneFlow projects. Preserve the selection on a shared storyboard or animatic link. A task comment is one post visible in task detail and the project Thread. Replying to a reply keeps the discussion root and the referenced reply. Keep drafts separate by account and conversation. Preserve input on a recoverable failure.
3. **MSG-03 · Choose storage.** Project posts use that project. For a direct or team conversation, offer only projects shared by all participants. Show the destination before upload and explain that other project members can see the file. If no shared folder exists, allow plain text and suppress invalid attachments. A private conversation stays private.
4. **FILE-01 · Save once.** Store the bytes in the project's Files area. Link the exact saved version to a post, task or delivery. Reject duplicate names within the same project, ignoring case. Offer a new revision of the same format or a different name. Keep author, size, time and older bytes available after subsequent uploads.
5. **FILE-02 · Read safely.** Preview supported formats, allow download of a specific revision and support video seeking. On lost access, remove sensitive linked metadata and deny the file request. A still-authorized conversation can retain its text. The preview caps uploads at 100 MiB. Production needs resumable transfer, visible progress, retry and failure recovery for studio files.

**MSG-04 · Discussions from creative tools.** A message sent from a project editor must appear once in the owning QBoard conversation. Show the audience before sending. Preserve the original thread, linked task and source when a reviewer replies or opens the item. Support filtering by module and editor thread. Keep direct conversations within the pair. Receiving a thread must not publish document notes. Clearing all outgoing destinations stops new shares and leaves prior posts intact. The Portal Moodboard starts with Board only and offers explicit Project Messages sharing. Project members can read a project post even when an editor thread label is selected. For a linked asset, Item only saves an item message without posting to any channel. An unrouted board-only card stays local. For feedback replies prefer the correction, then the shot, then the eligible direct pair. Otherwise use the feedback department or Studio. Never change an earlier direct audience on retry. See the [frontend acceptance record](../context/QBOARD-PRD-PARITY.md).

## 6. Work, deadlines and creative review

### One task across the app

**TASK-01 · Project-specific boards.** Choose a project from Taskboard or open its board from Projects, Divisions, task detail, a conversation or search. Show that project's ordered phases. A simple project might use *To do → In progress → Completed*. Another might use *Backlog → Blocking → Animation → Review → Submitted → Completed*. Managers can rename, add, reorder and remove phases. Require unique names, one completion phase and a destination for every occupied phase being removed. Apply the change to the whole project together. Closing the board returns to its entry point.

**TASK-02 · Detail.** Use one task ID across the project, My tasks, Calendar, Divisions, messages, links, search and alerts. Keep title, brief, assignee, priority, start and due dates, phase, blocker, checklist, working file and revision, comments, delivery rounds, extension history and activity together. Owners can update their work. Only production managers can assign other eligible project members. Reject invalid dates and a start after the due date.

**TASK-03 · Calendar.** Support Day, Week, Month and Year, project scope and personal filtering. Draw multi-day work as a connecting span, clipping at week or viewport boundaries. Continuations open the same task. Avoid repeated daily cards. Respect the studio's Asia/Dhaka work date. A pending deadline request leaves the committed bar unchanged.

### Changes to a deadline and delivery

| ID | Actor and transition | Expected result |
| --- | --- | --- |
| TIME-01 | Owner requests a later deadline with a reason | One pending request per open task. Require a current due date and a later date no earlier than today. Show old and proposed dates, requester and eligible decision makers. |
| TIME-02 | Requester withdraws, or another authorized manager approves or declines | Approval changes the task date and calendar together. Decline requires a reason. A manager can record a direct extension with a reason when none is pending. Reassignment, completion and final approval close obsolete requests. Keep all outcomes. |
| REV-01 | Owner or manager submits work | Pin an existing file revision, create a file or revision with submission, or submit a descriptive note. Capture author, time, note and due date for this round. A newer file never silently replaces the submitted version. |
| REV-02 | Manager requests changes | Require feedback. Optionally record a valid later deadline. Preserve the round and show the owner which revision needs work. A resubmission creates another round. Prevent a stale decision from attaching to it. |
| REV-03 | Person with final approval signs off | Decide only the current submitted round. Preserve older rounds and notify the assignee. Board phase and delivery approval are independent. Moving a card into a column named Submitted does not submit a delivery. |
| REV-04 | Manager opens My tasks → Review queue | Prioritize extensions and then submitted deliveries. Show a task requiring both decisions once with both actions available. Keep private staff decisions in Reports. |

### Creative projects

**CRE-01 · Moodboard.** Provide All boards, My boards and Shared with me within the accessible set. Create under an authorized project. Open the same board from its folder, a message, linked task context or inline search. Preserve the KHP2-style canvas, layout, references, notes and file links through save and reopen. **Close board** returns to the prior surface.

**CRE-02 · SceneFlow.** Use equivalent ownership filters for projects. Keep the existing editor's timeline, clips, timing, playback and media references. Save, reopen, play and close back to the originating surface. Check project access on the editor, document, linked media and save operation. A stale editor must report a conflict and offer recovery. The pilot can use one committed revision at a time.

**CRE-03 · Cutroom.** Create or import a screenplay in its project. Retain the editable script, scene IDs, breakdown, artwork and version history. Open a scene from a linked task. Publishing a shooting schedule to Calendar creates one call per scheduled item. Moving or removing it updates the same call.

**CRE-04 · Storyboard and animatic.** Maintain a project sequence with stable shots, panels, artwork, frame lengths and timing. A change in one panel must preserve unrelated panels. Moving from drawing to playback and back keeps the current selection. A recipient opens a timed link using their own access.

**CRE-05 · Connected work.** Start from Files, a Moodboard image, a script scene, a review note or an exact frame. Create or link work in the owning project. A task opens its precise source. A delivery pins its submitted take and file revision even after the edit changes. Keep unavailable originals identifiable without exposing restricted metadata.

**CRE-06 · Image breakdown and Library.** A manager can mark regions on a saved image version, link or assign work, group it into a checklist, review estimates and export CSV. Reopen the correct region from task detail. Link permitted sample Library assets as project file revisions. Choosing a new version must preserve older links. The production index and proxy generation require a separate NAS integration.

**CRE-07 · From review to work.** Keep sharing a frame separate from creating an assignment. A saved frame or range link must reopen the correct source for an authorized recipient. Exclude drafts from automatic task creation and reply sharing. For clip feedback, support immediate, one-hour and manual delivery. A due project note must be released once on the next eligible workspace read even if the editor has closed. Recheck the saved source, author, permission and any task created in the meantime. Group a selected batch by shot, scene or individual note. Reuse linked work and preserve Portal review authority. A scheduled shot or panel produces one calendar entry when published. Keep document edits, sharing, scheduling and task updates independently verifiable. See the [module acceptance checks](../context/MODULE-CONNECTIONS.md#acceptance-checks).

## 7. Shifts and private requests

**ATT-01 · Source determines mode.** Every check-in from the app records **WFH**, including for a studio employee. An authorized reader IN records **Studio**. Show on-shift status, source, start and end and whether reader data is delayed. Only the matching source can close a shift. Signing out never clocks someone out. A Remote-exempt freelancer has no check-in obligation.

**ATT-02 · Production integration.** Automatically ingest punches after the studio approves the device and identity mapping. Deduplicate retries. Retain original occurrence and receipt times. Hold unmapped, conflicting or out-of-order events for reconciliation. Do not invent shifts during an outage. Tie an overnight OUT to its IN work date. Route corrections through Reports and preserve the original events. The preview uses sample records. The optional NAS collector polls each office every five minutes and can run with all browsers closed.

**ATT-03 · Operations.** Show each office, connection, last successful read and unresolved count. Warn at 15 minutes without success and on a communication failure. An admin can queue a read, place a PIN on hold, assign it by inclusive date range, and confirm, exclude or reverse a punch with a reason. Keep the original device details and the operator’s history. Approval of a correction request documents the decision. An admin applies the corresponding reader correction separately. A planned schedule never creates a shift.

**ATT-04 · Direction.** Identify the physical Ogopogo F22/ID and Mayapur F18 individually. Verify a witnessed IN and OUT pair at each. The prior Mayapur sample had only one direction code. Until verified, hold its events for manual direction review. Never alternate punches to guess an outcome. Verification applies to newly received records only.

**REP-01 · Routing.** Show the recipient before submission and provide a receipt with a stable ID. Show My requests, Needs me, Assigned to me where applicable and Closed. Only the requester and currently assigned reviewer can inspect the case. Links inside a case require separate access to the linked object.

| Request | First reviewer | Normal path |
| --- | --- | --- |
| Leave or early leave | Direct supervisor, with operations as fallback | Pending → Approved or Declined with a reason for refusal |
| Attendance correction | Studio operations | Pending → Approved or Declined. Keep a traceable correction separate from the punch. |
| Equipment issue | Direct supervisor, then operations if escalated | Submitted → In review → Resolved with a note |
| Bug report | Studio operations | Submitted → In review → Resolved with a note |

**REP-02 · Exceptions.** A reviewer may ask for information. The requester answers and the case resumes its previous stage. A requester may withdraw an eligible open case or reopen a resolved issue with an explanation. An eligible supervisor can escalate with a reason. If operations would review their own case, route to the independent reviewer. Never allow self-decision. Recompute open routing after transfers, retaining escalations and closed history. Remove the previous reviewer's access and pending action when the assignment changes.

**PEO-01 · Profile and people.** Users can change their own unique display name and introduction. Retain assignment, mention and comment identity by user ID. Admins set the job title, reporting line, role, department, work mode and direct grants. A department listing, a project grant and a team position have separate meanings. Review the impact before committing a change. Use a unique username and a privately delivered, expiring one-use temporary password. Contact email is optional. Verify a person and require the Admin’s own password for ordinary recovery. Only the NAS operator may recover an Admin or the cashbook owner.

**PEO-02 · Team review.** Profile → My team and People show each authorized person’s latest shift state and delivery rating. Allow the person, their direct supervisor, their division lead for members of that division and active admins. Limit each rating to visible completed tasks with dated submissions. Average submission attempts per task, then average tasks equally. Preserve the existing rule of 110% early, 100% on time, minus ten points per late day with a floor at zero. Show Unrated when there are no eligible tasks. Attendance totals count finished shifts in the last 30 Dhaka dates. Remote contracts are exempt. Neither attendance nor a rating authorizes payroll or personnel actions.

**FIN-01 · Accounts.** Towsif alone has the studio cashbook. Bind this entitlement to a verified account UUID at initialization. Names, role changes, project management and Admin access cannot transfer the grant. Record BDT income and expenses with date, category and description. Filter, export matching rows and void with a reason while retaining history. This first scope is a cashbook. Division and project expenses retain their independent approval paths. Payroll and bank operations remain outside scope.

**ACC-01 · Personal controls.** Sign in with username and password. Require replacement of a temporary password before any workspace access. Profile → Security supports changing username or password with the current password, viewing redacted devices, closing one other session or all others, and sign-out. Clear private views on expiry, revocation or sign-out. Preserve eligible unsent work only through the [recovery rules](../backend/COLLABORATION-PROTOCOL.md#local-journal). No production identity picker or invitation flow. [Acceptance](../qa/frontend-readiness.md#acc-01-session-and-recovery).

## 8. Failure and usability requirements

- **Access changed.** Remove affected rows, counts, suggestions, previews and alerts. Recheck a pending upload or open editor on save. Show a neutral explanation and a safe return path.
- **Concurrent edits.** Preserve the user's input, identify the newer version and offer reload or retry. No duplicate posts, files, requests, approvals or punches after retries.
- **Connection interrupted.** Indicate pending, failed and saved states distinctly. Allow retry using the original operation ID. A failed NAS transfer cannot become an available revision. Delay indicators must reflect actual integration health in production.
- **Usability.** Keep primary actions reachable on mobile and desktop. Support keyboard navigation, visible focus, usable labels and non-color cues for action, unread and blocked states. Treat long file names, nested paths, mixed-language text and empty results as normal cases.

## 9. Release acceptance and decisions

Run these checks with fresh test identities and storage. Use two independent sessions for cross-user cases. A check passes only when both the interface and server state agree.

| Gate | Test | Evidence required before rollout |
| --- | --- | --- |
| A · Scope | Grant only Paint and Finish samples to a freelancer. Remove Paint while a file and editor are open. | No parent content, sibling counts, revoked hints, media bytes, search results or edits through a saved URL. An allowed conversation remains usable. |
| B · Find work | Fold an active branch, collapse the rail, open its alert, view all, filter Reports and mark results read. Open a case and return. | Centered glyph and visible dot. Other unread sources are intact. The pending case still needs action. The filter survives return. |
| C · Conversations | Scroll near the end of Messages. Switch twice, then repeat on mobile with a filter. Send an attachment to a shared project and revise it. | The list keeps its place. Only the intended people see the chat. The original message opens v1 and Files offers v2. |
| D · Production | Request an extension, approve it, submit v1, request changes, resubmit v2 and sign off. Remove an occupied phase. | Dates agree on all four calendar views. Two review rounds remain. A stale decision fails. All affected cards have valid phases. |
| E · Privacy | Change supervisor during leave review. Request more information on an equipment case and escalate. Suspend a user with assignments. | Correct next actor, previous reviewer loses access, no case text in team activity, explicit handoff, historical authorship and session revocation. |
| F · Creative | Save and reopen a Moodboard, screenplay, storyboard and timeline. Compete from two sessions, then retry after refreshing. | Playback and references survive. The stale write cannot overwrite a newer document. Closing returns to the right place. |
| G · Attendance | Replay duplicate and late punches and an overnight OUT on a test connector. Check in from the app as studio staff. | One valid shift per sequence, exceptions retained, source-correct Studio and WFH, correction trail. No live reader required for the reference tests. |
| H · Recovery | Interrupt an upload, restore a backup in isolation and replay queued work. | Complete revisions have matching hashes. Access and ownership survive. No double alerts, posts or decisions. |
| I · Workspaces | Run [SPACE-01](../qa/frontend-readiness.md#space-01-project-creation). Save a linked panel. Update division roles, then revoke the source project. Remove a shortcut and restore a trashed branch. | The panel reveals no restricted data. Source files survive and each restored item has the correct effective access. |
| K · Profiles and Accounts | Run [ACC-01](../qa/frontend-readiness.md#acc-01-session-and-recovery). Add a contributor, change title and role separately, rename the person, and move their supervisor. Try the cashbook link as Towsif and as admin. | Authorship stays linked, roster metrics follow current permission, private entries exist only in the entitled view. |
| J · Connected work | Plan an image area and a scene, link a task to a frame, submit a take and change the edit. Publish a call twice. | Task links retain their source, delivery keeps the submitted version, and the calendar contains one call. |

**Confirmed for KHP3.** Use [username credentials](../backend/SECURITY.md), [in-scope delivery approval including self-approval](../backend/PERMISSIONS.md) and [NAS storage decisions](../backend/DATABASE-STORAGE.md). Verify reviewer coverage, roster reconciliation, storage capacity, retention and recovery before release.

For detailed test journeys, see [Tasks, reports and account access](KHP-Portal-Task-and-Request-Workflows.md). For the HTTP contract, proposed data model, integration order and migration checks, see [Architecture context](KHP-PORTAL-Architecture-Context.md).
