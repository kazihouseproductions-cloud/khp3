# KHP3 roles and module permissions

[Decision log](README.md) · [Sign-in and security](SECURITY.md) · [Application modules](SYSTEM-PLAN.md) · [Attendance](ATTENDANCE.md)

**Scope.** This is the authorization specification for the new FastAPI backend. It describes how the application should behave. Its presence in this folder does not mean the controls have been implemented. The starting role names come from the [Portal role definitions](../../portal/organization.mjs#L29) and [product requirements](../product-requirements/KHP-PORTAL-PRD.md#2-people-authority-and-hierarchy).

## How to decide access

A person's **role** sets the operations available to them. **Membership** sets where they can act. **Tool and folder grants** narrow actions within that location. **Ownership, participants and assigned reviewers** protect specific items. A job title, attendance PIN, workplace, IP address or assigned task alone gives no additional privilege.

**Example.** A freelance animator can be assigned to one shot project, watch its SceneFlow clips and submit a revision to their task. Editing the timeline needs SceneFlow Edit on the Edit tab. Uploading a take also needs upload permission for its destination. The animator cannot open the parent project's files, change the due date, assign a colleague or approve a delivery simply by opening the editor.

### At launch and after a promotion

Use the [prelaunch roster](PRELAUNCH.md) to provision one verified Admin and every other real ZKTimer user as a **Contributor**. Initial Contributor access includes their own workspace, the directory, aggregate workload, messaging and their own reconciled attendance. It does not expose any project automatically. Project rights, creative editing, uploads and cost review each need a valid source.

Only an Admin changes roles through **Admin → Users → select person → Role → Review changes → Confirm**. Show the before and after result, including approval rights, direct reports, creative grants, affected assignments and cost access. Require the acting Admin's current password for the reviewed change. On success, record the prior and new role, actor, time and impact. Refresh authorization immediately. Replaying the import must preserve the new role.

### Starting roles

| Capability | Admin | Executive | Supervisor | Contributor | Freelancer |
| --- | --- | --- | --- | --- | --- |
| Project scope | All | All, except personal exclusions | Granted | Granted | Granted |
| Create top-level projects, recycle or restore roots | Yes | No | No | No | No |
| Manage production within scope | Yes | Yes | Yes | No | No |
| Share an accessible subproject directly | Yes | Yes | No | No | No |
| Give final delivery approval, including own submission | Yes | Yes | Yes | No | No |
| See detailed project costs, labor rates and receipts | In scope | In scope | Explicit grant | Explicit grant | Explicit grant |
| Discover and message any active colleague, see workload total | Yes | Yes | Yes | Yes | Yes |
| Eligible to review assigned staff cases | Yes | Yes | Yes | No | No |
| Studio-wide shift monitoring | Yes | Yes | No | No | No |
| Manage users, roles, reporting lines and access rules | Yes | No | No | No | No |
| Administer physical reader mappings and corrections | Yes | No | No | No | No |
| Read the private cashbook by role | No | No | No | No | No |

**Granted** means the project is in the person's effective scope. All subsequent rows assume an active, fully authenticated account and access to the named record. A **manager** below is someone with Manage production on that project. A **team lead**, **direct supervisor**, **project manager**, **reviewer** and **cashbook owner** are distinct relationships. Being one does not confer the others.

Admin is a protected role. Admins can create and customize other roles using the existing six capabilities of All projects, Manage production, Share subprojects, Final approval, Review staff requests and Studio attendance. Final approval includes Manage production. These capabilities never imply Admin, private conversation access, cashbook ownership or NAS access. Reassign people before deleting a role. Directory discovery, direct messages and workload totals are common to all active users. A restricted Library or narrow project grant still applies to resources.

## Project access and reporting lines

Evaluate access in this order for every page, direct URL, editor, search, upload and background operation. Store the reasons for access so an admin can preview exactly what changes on transfer.

1. **Account.** Require an active person and a valid full session. A suspended user or change-only session sees no project data. A recycled branch is unavailable in normal views. Only Admin can restore a root.
2. **Personal scope.** Admin has all active projects. For others the nearest applicable personal rule wins, including a one-project exception inside a broader branch. A personal exclusion outranks role, team and supervisor-derived access. A grant to one child reveals ancestor names for navigation only.
3. **Ordinary grants.** Absent a personal rule, use All projects or the union of current team and department grants. The nearest team exclusion removes just that team's contribution. Merely listing a project on the division page creates no grant.
4. **Direct supervisor.** Determine the report's ordinary effective project membership first. Add a distinct reason for their active direct supervisor on each qualifying project, including team and inherited access, unless the supervisor is personally excluded. Stop after one hop. Never propagate a derived grant up another reporting level. Recompute for existing and newly created projects, transfers, exclusions, membership changes, suspension and reactivation.
5. **Expiry.** Remove each reason as its report leaves or changes supervisor. The previous supervisor loses the project when the last qualifying report and independent access reason disappear. Never write the derived reason as a permanent personal grant. Preview gains, losses, displaced tasks and rerouted cases before a change becomes effective.
6. **Action.** Evaluate the viewer's own capabilities within the result. The newly visible project allows an actual Supervisor to exercise their own production and approval powers. The reporting relationship alone never confers a new role, Admin privileges, separate finance access or permission to read private cases. Narrow further by tool, folder, record, audience and operation.

**Example.** Two artists give the same supervisor derived access to Project A. Transferring the first artist retains access. Removing the second drops it immediately unless a separate grant still applies. An explicit personal exclusion blocks access even while both artists remain.

## Members, workload and messages

* All active accounts, including freelancers, can find and initiate a direct message with every other active account. Return a minimal profile including display name, avatar, job title and permitted department information. The ordinary directory excludes inactive people, login credentials, private contact data, reader PINs, attendance logs, pay and staff notes.
* Show one ongoing-work count per active person. Count distinct unfinished task IDs across all active projects, including additional assignees. Do not count a person twice on the same task. Exclude recycled work, unpublished drafts, personal reminders and private staff requests. A visible count never entitles the viewer to see a task.
* Only display details and clickable links for work the viewer may open. A person with six ongoing tasks, two visible to the viewer, appears as **6 ongoing · 2 visible to you**. Return only the scalar total and the authorized rows. Prevent filters or a per-project breakdown from isolating hidden tasks.
* Universal direct messaging does not open project folders, team channels or another person's DM history. If two people share no suitable project, allow text and block project attachments. If a share loses access later, keep only the still-authorized conversation and hide the reference and its metadata.

## Delivery rules

**Admin, Executive and Supervisor may give final approval on any project within their scope, including a round they submitted themselves.** This replaces the previous Admin-only default. A designated reviewer can receive the queue item without becoming the sole possible approver. Custom roles need the explicit Final approval capability. Contributors and freelancers have no final approval by default.

* Verify the current project, assignee, due date, submitted round and pinned revision. The approver may approve or request changes. Record the submitter, decision maker, time, exact round, version and whether the decision was self-approval. Use a visible self-approval label in history. No other person's approval is required for that delivery.
* Submission, approval and completion are separate commands. Only the current submitted round can be approved. A newer revision cannot silently replace it. An authorized owner or manager can complete approved work after all direct children are complete. Retain earlier rounds if work is returned.
* A delegated editor or plan review remains a separate workflow. It does not give a Contributor the Portal Final approval capability. Approval itself grants no access to a hidden document or another person's private information.
* The self-approval exception applies only to delivery. Keep independent decisions for deadline requests, staff cases, attendance corrections and project expense claims.

## Financial rules

**Admin and Executive can see detailed project costs within their project scope.** Any other person, including a Supervisor, needs a separate project cost-review grant. Access to a project alone never reveals rates or receipts. Only Admin can issue or revoke that grant, after access review and password confirmation. Removal of project access immediately blocks it.

* A summary-only grant returns totals without labor rates, individual breakdowns, receipts or source identifiers. A submission view exposes only the submitter's own claim and status.
* As an implementation default, a named cost reviewer can review the underlying evidence and approve or decline another person's claim within that project. Admin and Executive maintain rates and budget settings. Snapshot accepted rates and log changes. Giving a person a review grant must not let them edit rates or their own claim outcome.
* The private Accounts cashbook is separately bound to one verified account ID. Neither a cost review grant nor the Admin role can reveal it. A sensitive export requires the owner's own password. Recovery is restricted to the [NAS procedure](SECURITY.md#account-recovery).

## Module matrix

### Identity, administration and personal work

| Module | Ordinary access | Additional authority and limits |
| --- | --- | --- |
| Sign-in, Profile and Security | All roles change their own password, close sessions and update display name, photo, introduction and preferences. | Admin manages usernames, roles, work modes and reporting lines. Changing a display name must preserve authorship. A temporary-password session cannot open the workspace. |
| Admin, People and organization | Use the permitted directory and assignment pickers. | Admin alone creates or suspends users, reviews access impact, assigns roles and maintains departments and groups. For password resets follow [account recovery](SECURITY.md#account-recovery). |
| My tasks, My week and personal calendar | Own work, authorized linked records and personal scheduling. | A manager uses a separate scoped team view. Opening someone’s profile never signs in as that person. |
| Personal boards, bookmarks, drafts, reminders and General files | Owner only unless explicitly shared through a supported workflow. | A project administrator does not automatically see personal drafts. Publishing requires a destination, disclosure of the audience and permission to create there. |
| Notifications, global search and recent items | Own permitted results. Read, dismiss and mute only for oneself. | Check current access before returning titles, snippets, mentions, counts or previews. Reading a notification never decides a request. |

### Projects and production workflows

| Module | Ordinary access | Additional authority and limits |
| --- | --- | --- |
| Projects and divisions | See allowed nodes, breadcrumbs, overviews and shortcuts. Customize personal panel layouts. | Admin manages roots and organization rules. Managers create subprojects and configure production in scope. A division lead manages only that division's workspace and eligible members. A listed project still needs access. [Initial assignment](API-ACCESS.md#initial-project-access) follows the same sharing limits as later grants. Admin may assign a department as a single node rule. Other authorized sharers can only add eligible direct people to children. Verify access impact and password at commit. |
| Project People, team positions and tools | Read the visible roster and one's own effective access. | Managers configure positions, tool switches and tab grants for project participants. Only Admin changes inherited rules and exclusions. Share subprojects permits simple direct membership changes on non-root projects. Never elevate global roles through this screen. |
| Taskboard, plans and checklists | Read scoped tasks, create personal or self-assigned work and update one's own assigned work. Keep unshared plans private. | Managers publish shared plans, assign others, change phases and manage schedules. A co-assignee may contribute but cannot replace the primary owner. Preserve deliberate manual assignments on editor sync. |
| Calendar, scheduling and calls | Update own reminders and propose date changes. | Managers publish or change project dates and shooting calls with a preview. Moving a calendar item uses the same deadline rules as Taskboard. A shift schedule cannot create attendance. |
| Deadline requests | Owner requests a later date with reason and may withdraw a pending request. | A different scoped manager decides. Reassignment or closure invalidates stale requests. Preserve the old date until approval. Require a reason for a direct manager extension. |
| Delivery, review queue and finalization | Owner or manager submits an identified version or note against an assigned, dated task. | Managers request changes with reasons. Apply the [delivery rule](#delivery-rules) to the current round. Moving a card never substitutes for submission or approval. |
| Progress, breakdown, shots, gallery, episodes, player, credits and reports | Only visible tasks, documents and media. Personal performance belongs to the viewer. | Managers plan work and review project aggregates. Check every linked asset. Score only eligible delivered work and avoid counting children and parents twice. Budget and private staff data require separate checks. |
| Import, export, bulk updates and undo | Export only records one can currently read and export. Self-service import can create only one's own eligible work. | Apply normal permissions to every row. Preview scope and effects. Only the original actor may undo a still-eligible change without overwriting later work. A bulk endpoint cannot bypass version checks. |

### Files, collaboration and AI

| Module | Ordinary access | Additional authority and limits |
| --- | --- | --- |
| Directory, folders and shortcuts | Viewer reads, Commenter can add comments, Editor can update entries. Upload and Create module are separate flags. | The closest applicable folder rule controls the entry. A folder grant cannot admit someone to a project. Sharing requires the relevant sharing right and an eligible recipient. Moving an entry requires rights at both ends. Removing a shortcut preserves its target. |
| Files, Library, media and transfer queues | Authorized users may preview, seek and download an allowed version. Upload or add revisions only in a writable destination with Upload. | Limit freelancers to resources linked in their authorized projects. Check source and destination on copy. Recheck each range, preview, thumbnail, resume and final publish. A readable task does not grant its restricted attachment. |
| Project threads and task comments | Current project participants can read, post, mention eligible people and reply. | A topic label changes organization only. The entire project is the audience. An item-only note stays off the feed. Do not publish earlier drafts on a later share. |
| Direct messages and team rooms | Only the pair or current room members can read and reply. | Admin has no automatic access. Attachments require storage shared by every recipient and permission to upload. Explain when the file is visible to a wider project audience. Plain text can work without a common folder. |
| Editor messages and feedback delivery | Read only the allowed item or conversation. Reply within that original audience. | Check author, target, original recipients and source version again at dispatch. Reject ambiguous or changed destinations. Creating an assignment requires task permission separately from permission to post feedback. |
| [Local chatbot and semantic search](AI-CHAT.md) | All fully authenticated active users including freelancers can ask within their scope. Close chat to discard it. Only the owner may save, retrieve, change or forget a personal response preference. | Recheck permissions before retrieval, response and citation access. Exclude attendance, personnel, private conversations, finance and credentials. Require a reviewed, confirmed domain command for any workflow change. No automatic approvals. |
| [Mood Board image generation](AI-IMAGES.md) | Editors can connect text and one optional image. Generate or Regenerate explicitly requests placement on the same board. | Require active project access, Mood Board Edit, input reuse rights, a qualified local model, file create or revision rights and Upload. Recheck inputs, destination and audience before publication. Do not broaden access beyond the board or source policy. |

### Staff, attendance and finance

| Module | Ordinary access | Additional authority and limits |
| --- | --- | --- |
| My performance and team summaries | See one's own eligible results. | Direct supervisors see direct reports, team leads see their members and Admin sees eligible staff. Scores use visible work. A summary does not expose raw punches, private notes or a cashbook. |
| Staff notes and planned shifts | People see their own published schedule. | Authorized leads maintain plans and restricted notes within their team. Keep case text, shift evidence and project notes separate. |
| WFH, Studio and attendance history | Own shift history. Eligible Studio and WFH staff check in and out only for themselves through the app. Remote-exempt staff have no punch obligation. | Every app check-in is WFH. Only the private collector can submit physical records. Studio attendance permits monitoring, including authorized shift history. A role or logout cannot close another person's shift. |
| Sync status, PINs and reconciliation | Authorized monitors see office health, delay and exception counts. | Admin alone queues a read, inspects raw exceptions, manages effective PIN dates and holds, or confirms, excludes and reverses punches with a reason. No device administration through Portal. |
| Reports, leave, early leave and equipment | Create and track one's own case. Only requester and currently assigned reviewer see case content. | Direct supervisor first, then operations and an independent substitute. An escalation or transfer rechecks the new reviewer and removes obsolete access. Never decide one's own staff request. |
| Attendance correction and bug reports | Requester can provide evidence and respond to questions. | Operations or an independent substitute reviews. Approving a correction records the decision. An authorized admin applies the adjustment separately, preserving the original event. |
| Project expenses, budgets, labor and receipts | Project members may submit eligible expenses and see their own submission status. An explicit summary grant reveals totals only. | Admin, Executive and explicitly granted project cost reviewers can inspect details, labor rates and receipts in scope. Follow the [financial rules](#financial-rules) for decisions and rate changes. |
| Accounts and cashbook | Only the separately verified owner ID may read, write, void or export. | No role or project grant unlocks it. Keep disabled until the owner is verified. Changing a name, taking over a project or creating another Admin never transfers ownership. |
| Security audit, integrations and NAS operations | People can inspect and close their own sessions. | Admin sees redacted administrative history. NAS backup and restore belong to the authorized NAS operator. The reader, media and AI workers have separate, minimal service identities and no interactive access. |

## Creative tools

Use the [newer AT-14 behavior](../context/QBOARD-PRD-PARITY.md#acceptance-rules) for the conflict between [frontend access](../../portal/frontend-rules.mjs#L2) and the [old server default](../../portal/spaces.mjs#L187). Keep **Off, View and Edit** as the visible tool levels. Display commenting, uploading, exporting and sharing separately from editing. A new tool member gets no implicit upload permission. Project Files can permit a standalone upload without granting the right to insert it into an editor.

| Action | Off | View | Edit |
| --- | --- | --- | --- |
| List documents, open permitted tabs, preview and play | No | Yes | Yes |
| Read existing discussions | No | Within the discussion audience | Within the discussion audience |
| Write a review or comment | No | Only with comment permission and the relevant tab | With comment permission and the relevant tab |
| Change document content, timing or layout | No | No | Only on authorized tabs |
| Upload a take or attach a file | No | No document mutation | Also requires applicable tab and destination Upload |
| Create a new group, board or document | No | No | Also requires Create module at the destination |
| Assign work, publish a call, change access, approve a delivery | No authority from the editor | No authority from the editor | Separate domain check for each action |

### Tool and tab boundaries

| Surface | Required access | Special rule |
| --- | --- | --- |
| Cutroom screenplay and scene cards | Cutroom with Script or Scene cards, respectively | Editing text and importing require Edit. Restore as copy requires authorized source access and destination Create/Edit. Check linked sources separately. |
| Cutroom Sheets, Word, Slides and resources | Cutroom and the document or Resources tab | Respect the file audience. A file stored in General remains owner-only until deliberately shared. |
| Cutroom breakdown, inventory, picture breakdown, departments, reports, coverage, languages, review and Organizer | Cutroom and the corresponding approved tab or explicit document permission | Production actions use the task and calendar rules. Reject an unknown tab mapping until explicitly assigned. Never default a missing mapping to unrestricted access. |
| Mood boards and Canvas | Cutroom and Mood board permission, corresponding to `writer/mood` in the existing client | Keep standalone Canvas, individual Mood boards and group boards isolated by record and parent IDs. Board-only notes stay local to that board. |
| Storyboards | Standalone requires SceneFlow Storyboard and animatic, corresponding to `flow/story`. An embedded Cutroom storyboard also requires its parent group. | Preserve the current parent binding and check both parent and referenced resources. No access through a same-named group or shortcut. |
| SceneFlow Edit, Upload, Feedback, View | SceneFlow and the specific tab | Playback can be read-only. Feedback permits a comment only with an audience and comment grant. Timeline mutation or changing a take requires Edit. |
| Linked task, take, discussion, frame, calendar or file | Permission on both the originating item and target for the requested operation | A source link is a reference, never a grant. A blocked link in an otherwise permitted conversation reveals no restricted metadata. |

### Combining permissions

1. Resolve project membership first. A module grant cannot restore a missing project. A project-wide disabled tool blocks everyone, including managers, until an authorized manager re-enables it. Preserve saved content.
2. Everyone without a tool grant starts at **View**, including leads, approvers, Admins and freelancers within an enabled, authorized project. A lead can manage permitted assignments without automatically becoming a content editor. An Edit grant does not include Upload. Explicitly grant both for a person who must edit and upload. Record elevated grants and their author.
3. For any member with explicit assignments, evaluate each grant **per tool and tab**. Take the strongest applicable positive grant for that exact tab. A group's Off gives nothing through that group. No matching grant means Off once explicit assignments exist. A personal exclusion and project switch take precedence. A tab list alone can never turn View into Edit.
4. Avoid combining an Edit level from one group with a different group's permitted tabs. For example, someone with Edit on SceneFlow Upload, destination Upload and View on Feedback can upload a take but cannot edit the timeline or change another person's feedback. Return per-tab capabilities to the frontend, including a reason when an action is unavailable.
5. For a shared file or a tool operation, apply any narrower folder, source and record restrictions last. The destination must independently permit creation. An original stored as an independently shared project file remains governed by that file's explicit access. A tool-only derivative stays protected by its parent.

[Existing position presets](../../portal/spaces.mjs#L72) are shortcuts for selecting tabs. Writer selects Script and Scene cards. Storyboard artist selects those two, coverage and SceneFlow Storyboard. Editor selects SceneFlow Edit, Upload, Feedback and View. Reviewer selects Cutroom Review and SceneFlow Feedback and View. Custom selects an explicit list. These positions do not confer delivery approval or staff review authority.

### Live editing and version recovery

Apply these rules to every [creative tool](COLLABORATION-EDITORS.md). A viewer can receive permitted committed changes and share a selection. Restrict participants to the authorized document part. Use names and selections only. A short move or trim reservation requires Edit and confers no additional permission. Playback is independent. Recheck the actual tab, source and operation during each command, offline replay and peer delivery.

**Restore as copy** creates a separate document. Require permission to view and copy the chosen source revision and permission to create and edit in the destination. Verify each referenced resource and destination audience. Never transfer a restricted asset to General through a copy without authorization. Preserve the active original. This rule covers creative file versions. Restoring recycled projects and NAS disaster recovery remain separate operations.

## Enforcement and access review

Use a shared FastAPI policy function for each action. Resolve the signed-in actor, tenant or workspace, target, role, relationships, resource version, audience and any required password confirmation server-side. Ignore client-supplied privilege flags. Validate the same conditions before a queued job runs and inside the write transaction. Derive a small list of allowed actions for UI buttons. Deny unknown actions, unknown resource types and missing policy mappings.

For **Admin → People → Effective access**, show the selected person, location, action, result and why. For instance, “SceneFlow · Upload denied — View only” or “Project visible through two direct reports”. Reveal grant explanations only to authorized administrators. Preserve a review record of role, membership, cost access and reporting-line changes. Reject changes that grant oneself extra rights, remove the last Admin, create reporting loops or orphan protected decisions. A change in eligible approver or target revision requires a fresh decision.

### Acceptance checks

Run each case through the UI and by calling the protected route directly with independent identities. Repeat applicable actions through the Studio adapter, bulk operations and background jobs. These checks specify expected behavior for the future backend.

| ID | Case | Required result |
| --- | --- | --- |
| P01 | Initial Admin signs in using a temporary password in two tabs | Only one exchange succeeds. No workspace or admin endpoint opens until replacement. |
| P02 | Admin resets a contributor, then attempts to reset another Admin or the cashbook owner | Ordinary sessions end and the one-time replacement requires a change. Both protected web resets are denied. |
| P03 | A role edit changes after the password prompt, or the same confirmation is reused | No second or altered change. Return a conflict or require another review. |
| P04 | A freelancer opens Members, finds someone with six ongoing tasks and sees two of them | Total six, only two accessible records. Plain-text DM works. A file with no eligible shared storage is rejected. |
| P05 | A supervisor has two reports on a project. Remove one, then both, then repeat with a separate grant and with an exclusion | Access survives one departure, expires after the last, respects the independent grant and is blocked by the exclusion. No access for the supervisor's supervisor through this chain. |
| P06 | Executive and Supervisor try approval inside and outside their respective scope | Eligible project and current submitted round succeed. Self-approval succeeds and is labeled. An excluded or unrelated project, stale decision and ordinary contributor are denied. |
| P07 | Move an unreviewed card to Done or close a parent with an open child | No bypass through Taskboard, Calendar or the editor. |
| P08 | A viewer tries to write a canvas, add an unauthorized take or use a disabled module via a saved URL | Deny the operation. Switching back on preserves the document and prior permissions. |
| P09 | Combine Edit on Upload with View on Feedback, then attempt a timeline edit | Only explicitly authorized actions succeed. No cross-tab elevation. |
| P10 | Remove access during file transfer, scheduled correction or AI retrieval | Reject the next range, upload commit, queued dispatch or model response. Remove stale previews and citations. |
| P11 | Admin opens an unrelated DM or private request. Transfer the assigned reviewer | Admin receives no private text by role. The prior reviewer loses access and only the new reviewer and requester can open the case. |
| P12 | A direct supervisor opens staff summaries, then requests raw PIN records or applies a correction | Only authorized summaries appear. Admin review is separate. The collector cannot act as a user. |
| P13 | A person with a budget summary grant requests rate or receipt data. A non-owner Admin requests the cashbook | Both private reads fail. Only authorized cost reviewers see the project details. The cashbook owner must confirm an export with their own password. |
| P14 | A disabled identity attempts a saved session, restored backup token, search, media link or pending retry | Deny each path, without exposing project metadata. |
| P15 | A worker repeats a feedback command after the user has lost access or the audience has changed | No duplicate task or rerouting to a broader audience. Show a private error to an authorized operator. |
| P16 | A Supervisor has production access but no finance grant. Admin grants review for Project A only, then revokes it | No rates or receipts before the grant, only Project A during it, no access after revocation. No cashbook or rate changes. |
| P17 | A manager without a creative grant tries to save a project script, then receives Edit alone | View initially. Script edit succeeds after the grant. Upload still requires a separate permission. |
| P18 | Import the same source twice after promoting a Contributor to Supervisor | Preserve exactly one account per verified identity, the changed role, issued credential state and all previously adjudicated attendance records. |
| P19 | An Admin reviews a promotion, then someone changes the project roster before confirmation | Require a fresh impact review. A contributor attempting the same operation directly receives no administrative access. |
| P20 | A newly imported Contributor opens the workspace before and after password replacement | Only password replacement is available at first. Afterwards the person can find colleagues, message and see their own records. Project details stay restricted until access is granted. |

## Reference points

* [Project grant precedence](../../portal/organization.mjs#L209), [role definitions](../../portal/administration.mjs#L200) and [directory extension](../context/PRD.md#member-directory-and-supervisor-access) explain the original rules. The KHP3 decisions above supersede conflicting older defaults, especially final approval and freelancer discovery.
* [Task review](../../portal/task-work.mjs#L142), [creative editor checks](../../portal/studio/records.mjs#L273), [Canvas access](../../portal/canvas-model.mjs#L17), [staff summaries](../../portal/staff.mjs#L70), [project costs](../../portal/studio/costs.mjs) and [private cashbook](../../portal/staff.mjs#L146) are reference behaviors to test independently.
* Apply [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) across requests, caches, file handling and background work.
