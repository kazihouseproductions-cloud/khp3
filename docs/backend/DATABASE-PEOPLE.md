# People, access and spaces

[Database map and notation](DATABASE.md) · [Authentication](SECURITY.md) · [Permission matrix](PERMISSIONS.md) · [Roster](PRELAUNCH.md)

## Identity and login

One studio has a single directory. A person can have work and attendance history even before they have a login. The person ID survives username, department, role and account changes. Keep retired identities reserved. A PIN or old workplace membership cannot open Portal.

```mermaid
erDiagram
    PEOPLE ||--o| ACCOUNTS : "can sign in through"
    ACCOUNTS ||--|{ USERNAMES : reserves
    ACCOUNTS ||--o{ SESSIONS : opens
    PEOPLE ||--o{ MEMBERSHIPS : joins
    WORKSPACES ||--o{ MEMBERSHIPS : contains
    ROLES ||--o{ MEMBERSHIPS : authorizes
    MEMBERSHIPS ||--o{ TEAM_MEMBERS : joins
    TEAMS ||--o{ TEAM_MEMBERS : includes
    MEMBERSHIPS ||--o{ REPORTING_LINES : reports
    MEMBERSHIPS ||--o{ REPORTING_LINES : supervises
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `org.people` | Global ID, display name, introduction, status | One human per verified identity. Use a separate restricted contact record. Flag display-name collisions for review without merging roster identities. |
| `auth.accounts` | Global ID, unique person, state, credential version, session generation, NAS recovery restriction | One login per person at most. Separate suspension from temporary-password state. A former protected identity stays restricted until released through the NAS. |
| `auth.usernames` | Global unique normalized key, original spelling, account, retired time | NFKC, trim and case fold. Exactly one current name per account. Never authenticate a retired alias or drop its reservation. |
| `auth.contacts` | Global unique person, optional email, verification state | No email requirement. No directory access to private contact data. |
| `auth.credentials` | Global account key, purpose, Argon2id verifier, issued by, issued at, expiry, exchanged at | One current verifier per account. A temporary verifier expires after 24 hours and can enter change-only mode once. Replace it on completion. |
| `auth.sessions` | Global unique token digest, account, purpose, generation, credential version, issued, active, idle and absolute expiry, revoked at | Change-only lasts at most 10 minutes. Full sessions expire after 60 minutes idle or 12 hours total. Index live sessions by account and expiry. |
| `auth.confirmations` | Global session, action, reviewed record/version, policy version, digest of non-secret inputs, expiry, consumption | Prefer password verification in the write. If split, allow one exact action within two minutes. No password-bearing request digest. |
| `auth.throttles` | Global operation, pseudonymous account or source bucket, window, failures, next allowed time | Unique bucket per operation/window. Shared limits across workers with bounded expiry. No raw credentials, session values or reusable codes. |

Lock the account on first use, reset and suspension. Check generation and expiry before changing purpose. Consume the restricted session and replace the verifier in one commit. A reset revokes sessions, confirmations and earlier temporary access. A repeated command may return the original account ID but never its password. A restored backup cannot reactivate old sessions. See [security and recovery](SECURITY.md).

## Organization

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `org.workspaces` | Root ID, label, timezone, organization revision, policy version | One KHP studio at launch. All workspace-owned rows refer to this root. |
| `org.memberships` | Unique person in workspace, role, status, job title, optional home department, published avatar version | The key `(workspace_id, person_id)` is the parent of authors, assignees and reviewers. Only explicitly published avatars appear in the directory. Require active membership, account and full session for workspace access. |
| `org.roles`, `org.role_capabilities` | Unique role key, display label, protected flag. Unique role/capability pair | One active role per membership. Preserve built-in identity separately from the editable label. Six flags cover all projects, manage, share, approve, supervise and attendance. Approval includes management. |
| `org.teams`, `org.team_members` | Kind department or group, name, color. Unique team/person, lead flag, joined and left times | A home department must be an active department membership. Manage additional teams independently. Record changes in dated history. |
| `org.reporting_lines`, `org.work_modes` | Person, effective interval, direct supervisor or Studio/WFH/Remote mode, actor, reason | One current interval of each kind at most. Exclude overlaps, self-reporting and cycles across intersecting dates. Unknown mode blocks self check-in until reviewed. |
| `org.routing_settings` | Unique workspace, operations reviewer, independent substitute, version | Distinct active eligible people when enabled. Bootstrap with one Admin is valid. Leave reviewer-dependent submissions unavailable until a valid independent route exists. |
| `org.access_reviews` | Actor, affected person or team, proposed change, prior and proposed impact, organization and policy revisions, expiry, outcome | Preview rights, active work and staff routing. Confirm the precise change, re-evaluate and reject drift. Keep sensitive changes restricted. |

Start with Admin, Executive, Supervisor, Contributor and Freelancer. Protect Admin by immutable key. Only an Admin can assign a role or change access rules. Keep the private cashbook binding independent. Block self-elevation, removing the last Admin, an invalid route, a role deletion in use and orphaned live assignments. Use the same policy for bulk operations. A reporting-line or role change updates affected reviewers, pending requests, assignments, session generation and policy version together. Stored role IDs, including Executive, govern role-specific financial rights. A custom role with the same display name has none of those extra rights. Retain authorship.

Index active team members both ways, role memberships and current reports by supervisor. For the directory expose an allowlisted profile and a single distinct unfinished task count per active person via a restricted aggregate. Include co-assignees. Exclude private work, drafts, recycled branches and completed tasks. Never accept a hidden-project filter on that count. Fetch the separate list of visible tasks through the caller's own scope.

## Projects and effective rights

```mermaid
erDiagram
    PROJECTS o|--o{ PROJECTS : contains
    PROJECTS ||--o{ PROJECT_RULES : scopes
    PROJECTS ||--o{ PHASES : configures
    PROJECTS ||--o| SPACES : "project location"
    TEAMS ||--o| SPACES : "division location"
    MEMBERSHIPS ||--o| SPACES : "personal General"
    SPACES ||--o{ ENTRIES : contains
    ENTRIES o|--o{ ENTRIES : "parent folder"
    ENTRIES ||--o{ ENTRY_GRANTS : restricts
    SPACES ||--o{ TOOL_GROUPS : defines
    TOOL_GROUPS ||--o{ MODULE_GRANTS : permits
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `space.projects` | Optional parent project, kind, name/key, description (up to 3,000 characters, empty by default), order, lifecycle, series/season/episode numbers, project supervisor, cover version | One parent at most. Unique active sibling key including roots. No cycles. Provision one space, default phases and optional node rules together on [ordinary create](API-ACCESS.md#initial-project-access). Generate series and episode nodes only in a separate reviewed batch. Description is distinct from a published brief. Child work is independent. |
| [0042_lifecycle](../../backend/migrations/versions/0042_lifecycle.sql) | space.project_transitions stores project, actor, request, old and new parent, name and state. The recycled root retains its prior state. | Reserve active and archived sibling names. Restore rechecks the current tree and grants. A recycled ancestor removes the whole branch from the policy query. |
| `space.project_briefs` | Project, revision, author, text, effective time | Unique project/revision. Immutable versions for published briefs and authorized AI references. |
| `space.project_rules` | Project, exactly one person or team, allow/exclude, node/branch, issuer | One current rule per project and subject. A direct member is a personal node allow. Removing an override restores inheritance. |
| `space.team_listings` | Unique team/project, display order | Navigation only. A listing never grants access. |
| [0024_locations](../../backend/migrations/versions/0024_locations.sql) | `org.team_history`, `space.people_order` and `space.spaces.people_version` | Dated reviewed membership changes, display ranks and an independent order version. Use the active scoped roster on each read. Listings sort by creation time and project ID. |
| `space.phases` | Project, ID, label, sort key, color, completion flag | Unique phase key per project. One completion phase for a configured board. Lock workflow edits and remap referenced phases before removal. |
| `space.spaces` | Kind and exactly one unique owner FK to project, team or member | One location per project, division or person's General. Provision with its owner. Expose unique scope keys for typed child references. |
| `space.tool_switches` | Unique space/tool, enabled | Disable blocks every tab and saved link while retaining content. |
| `space.tool_groups`, `space.tool_members` | Space, name, position preset. Unique group/person in space | Project positions group tool rights separately from organization teams. Only eligible members participate. |
| `space.module_grants` | Space, one person or tool group, tool, tab, level, comment/upload/create/share/export flags | Unique subject/tool/tab. Explicit Off is meaningful. Keep a project exclusion above all positive permissions. Deny unknown tabs. |
| [0043_tools](../../backend/migrations/versions/0043_tools.sql) | Switches, groups, position membership, exact grants and tool history in the project's space | Retiring a position removes current membership and grants and retains the dated changes. No transfer of role, standalone file access or financial authorization. |
| `space.entries` | Space, parent folder, kind, name/key, order, lifecycle, original parent, optional typed target | A folder has no target. File, group, individual document, URL and shortcut kinds have the corresponding single target. Unique active name per parent including root. Validate target and ancestry on move and restore. |
| [0040_directory](../../backend/migrations/versions/0040_directory.sql) | Versioned folder, note, URL and same-space task, file or document shortcuts. space.entry_history records every committed row including lifts and restores. | Preserve the last parent on a recycled entry. Validate both adjacent IDs on move. A normalized sibling collision aborts the command. Additional grant types and canonical published source entries remain open. |
| `space.entry_grants` | Entry, one person or team, level and separate upload/create/share/export flags | Closest applicable folder or entry rule narrows actions. General starts private. Only explicit supported shares can reveal a private item. |
| `space.panels`, `space.layouts` | Space defaults, panel type, visibility, optional linked target. Unique person/space layout, versioned positions, sizes, collapsed flags | Reset removes only personal overrides. A hidden panel or revoked link cannot be restored by layout JSON. |
| `space.org_charts` | Space, revision, canvas layout and validated member links | Planning cards, zoom, fit and connections never change actual reporting or case routing. |
| [0041_views](../../backend/migrations/versions/0041_views.sql) | Append-only space.layouts and space.org_charts versions, with owner or shared scope and actor | Typed positions, card IDs, edges and panel references are stored together per revision. Resolve labels and access on read. Reset appends a version with no personal overrides. |

For exclusive choices use typed nullable FKs plus a one-of check and unique indexes for each subject type. A shortcut stores a distinct target entry FK in the same workspace and may cross locations only through the explicit link workflow. Check both sides on every read. Do not follow a shortcut as a parent. Enforce one canonical entry per published file, group or standalone document. Tool-only files and group children can lack a separate entry.

**Membership is a query.** Walk the project and its ancestors. Admin has all active projects. Otherwise the nearest matching personal decision wins. If none exists, combine All projects and the nearest applicable rule per team, then add one reason per eligible direct report using only that report's ordinary scope. A branch rule applies below the named node. A node rule stops there. An exclusion for one team removes only that team. Remove derived reasons when reports leave. Never copy reasons into permanent grants. A child-only viewer gets minimal breadcrumbs.

**Tool access is a second query.** On an accessible enabled project the default is View, including for managers. Once assignments apply, resolve the exact tool and tab within each grant as described in [combining permissions](PERMISSIONS.md#combining-permissions). A permission from another tab cannot supply missing Edit. Check folder rights and linked resources separately. On a division use current division rights. On General use ownership and explicit sharing. Review parent, prior and destination audiences before moving data.

**Indexes and writes.** Index projects by parent/order, rules by subject/project, entries by space/parent/order and grants by subject and entry. Lock the organization revision for competing hierarchy edits. Validate moves against the proposed final graph. Use a partial unique index for at most one completion phase and a deferred check on the configured board for at least one. A recycled ancestor hides its descendants. Restore must recheck names, grants, linked resources and conflicts before exposing the branch.

[0079_team_edits](../../backend/migrations/versions/0079_team_edits.py) retains team records and marks archives. Every row in a multi-person review uses the same actor and request ID. Team and person complete the history key so a home department transfer can record both memberships and the old and new home references.
