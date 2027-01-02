# KHP Portal · Administration and reporting

Portal 4.2 · 28 December 2026

Open [Admin](http://127.0.0.1:4317/?as=th#/Admin) from the sidebar, Profile → Manage people & access, a team’s Manage team button or a project's Members → Manage access rules. My tasks is the landing page. This link uses the local sample account. Only an active Admin can manage the organization.

## Set up a person

1. Under **Roles**, choose the responsibilities the person needs. A job title describes their work. Their access role controls what they can do.
2. Under **Departments**, create the home department and any groups that span departments. Choose members, leads and the projects to list in Divisions. A listing provides a shortcut for people who can already open the project.
3. Under **Users**, enter a unique username, display name and optional contact email. Choose role, dated work mode, department and supervisor. Review the effects, confirm with your own password and privately deliver the temporary password shown once. At first use the person must replace it before opening Portal. The old preview account switcher and invitation service are reference behavior only.
4. Under **Project access**, choose By person, By team or By project. Review the effective result before confirming. The review lists folder access gained and lost, open work that needs a new owner and the number of requests being rerouted.
5. Check **Reporting lines** for the supervisor tree and the two studio reviewers. Use **Activity** to inspect a change, the admin who made it and the time. Request details remain private.

## Account controls and recovery

In Profile → Security, change your username or password with your current password. Review devices, sign one out or sign out all others. For an ordinary active account, independently verify the person, record the reason under Admin → Users, review the target and confirm using your own password. A reset ends earlier sessions. Never issue a new credential solely because the first response was lost. Check the receipt. Admin and cashbook-owner recovery require the NAS operator. Suspended users need separate reactivation. See [ACC-01](../qa/frontend-readiness.md#acc-01-session-and-recovery).

## Profile, feedback and Accounts

Profile → Edit profile changes a display name and introduction. Admin → Users manages the separate title, role, work mode, department and reporting relationship. From People, open a profile to reach the same permission editor. Use the team member selector to assign a project-specific position and tool access.

Profile → My team brings direct reports and division members together. Individual summaries follow current reporting relationships. Delivery timing uses only completed tasks with a dated submission in visible projects. A missing score is Unrated. Attendance includes completed shifts by start date for 30 days. The cashbook belongs only to Towsif’s configured identity. The Accounts grant cannot be assigned from the role editor. Independent project expenses stay in their own workflow.

## Default responsibilities

| Role | Project scope | Extra responsibilities |
| --- | --- | --- |
| Admin | Every project | Creates root projects, manages organization and access, reviews production, gives final approval and sees studio attendance. |
| Executive | All projects, with personal exceptions | Manages production, shares subprojects, approves deliveries in scope, reviews assigned staff requests and sees studio attendance. |
| Supervisor | Shared projects | Manages production, approves deliveries in scope and reviews assigned staff requests. |
| Contributor | Shared projects | Collaborates on files, threads, tasks and creative boards. Can create personal tasks, request extensions and submit work. |
| Freelancer | Shared projects | Find and message all active colleagues. Project details, files and team rooms still require access. |

Admins can customize every role except Admin. Manage production covers phases, subprojects, assignment, revision requests and extension decisions. Share subprojects controls direct roster edits. Final approval includes production management. Review staff requests makes a person eligible to supervise, lead a team or receive cases. Studio attendance exposes studio shift records. Work mode separately controls attendance expectations. Every check-in from the app starts WFH. A device punch starts a studio shift. Remote mode is exempt.

## How project access works

- During [project creation](../backend/API-ACCESS.md#initial-project-access), Admin may grant people or departments access to this node. Managers with Share subprojects may add eligible people to a child. The one-hop supervisor rule follows ordinary grants unless personally excluded.
- **This project** grants one project. **This branch** grants the folder and its current and future subprojects. Exclusions have the same one-project and branch scopes. **No direct rule** removes that entry and recomputes the result.
- Admin always has project access. For everyone else, the closest applicable personal rule wins. A personal exception can override even an all-projects role. Existing direct memberships are single-project rules, including any inside an excluded parent.
- Without a personal rule, access can come from the role or any current department or group. Team leads participate in the team. A team exclusion only stops that team’s grant. A second team or a direct grant can still provide access. The team count includes everyone who can actually open the project.
- A person's home department is singular. A transfer changes department channels and grants while preserving separate groups, reporting lines and direct project grants. Team membership alone does not expose a private request.
- The same project scope filters the directory, Taskboard, Calendar, Files, Threads, link and mention pickers, Moodboard, SceneFlow, inline search and alerts. Ancestor names can identify a shared subproject without giving access to those folders. A shared conversation may keep its text when a linked file becomes unavailable.
- Quick membership edits in a project cover simple direct grants. Use Admin for inherited grants, exceptions or removing access from someone with open tasks.

## Who decides

| Item | First recipient | What changes after a transfer |
| --- | --- | --- |
| Leave, early leave, equipment | Direct supervisor, then studio operations if there is no supervisor | Open cases follow the supervisor. Escalated cases stay with operations. |
| Attendance correction or bug report | Studio operations | Open cases follow the configured operations reviewer. |
| Deadline extension | Production managers with project access | Eligible managers see it in the review queue. A requester cannot decide their own extension. |
| Delivery or revision | Production managers with project access | Task details list the reviewers and people authorized to approve. Approval is separate from board phase. |

Requests are visible to the requester and the assigned reviewer. The independent reviewer covers a conflict when operations would receive their own request. Closed cases retain their original decisions. Reopened issues use the current reporting line. Block reporting loops, self-suspension and self-demotion. A new studio can begin with one Admin. Cases requiring an independent reviewer wait until one is available.

## Offboarding and restoration

Use **Users → Suspend user**. Review who will receive open assignments and changed reporting responsibilities. The acting admin is the default task owner. Choose another active person with access to every affected project if appropriate. Pending extensions for handed-off tasks close. Completed tasks, files, posts and decisions keep their authors. Suspension ends sessions and removes the person from active pickers. Reviewed reactivation requires fresh credentials and a new access check. Handed-off work and changed reporting lines stay with their new owners.

## Local test journey

Create a sample supervisor in Animation. Share Alif as a branch with Animation and exclude Paint for that team. In By person, check Alif, Head and Paint. Open the sample account from Settings → Preferences → Open preview controls to check Projects and Messages. Assign that supervisor to an artist with an open leave request. Check the artist’s Profile and the supervisor’s Reports → Needs me. Use Activity to review the changes.

The portable preview uses local sample identities. Anyone with local access can select a sample account until it has a test password. The account switcher is a testing tool. These controls do not provision NAS accounts, change filesystem permissions, send mail or connect to a live attendance device.
