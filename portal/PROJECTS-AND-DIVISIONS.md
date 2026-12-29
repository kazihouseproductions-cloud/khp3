# Projects and Divisions in KHP Portal

This is a guide to the local Portal implementation of Studio Desk v72. Projects remains the first screen. A division is a department or group from Admin. Each workspace can have smaller teams.

Under People, use Manage members to change access or New team to create a team inside the workspace. Choose one member at a time to set the local position and tool permissions. A title describes the work and the access role governs privileges. Team leads see attendance and delivery summaries for their members. Profile → My team also brings direct reports together across divisions.

## Quick walkthrough

1. Open [Projects](http://127.0.0.1:4317/#/Projects). **To plan** finds open tasks missing dates or an assignee. Select a count to see the tasks. The progress bar uses the completion phase of each task's own project.
2. Open [Head](http://127.0.0.1:4317/#/Projects/head). Use **Customize** to add or change panels. Drag them or use arrows, stack them, resize them, link an accessible project or division as a source and save. Hover by the top left of a panel to fold it. Layouts are personal.
3. Open [Directory](http://127.0.0.1:4317/#/Projects/head/Directory). Try the list and icon views, filters, search, breadcrumbs, drag and drop, and **Add**. Use **Module or shortcut** to choose a new document or link an existing one. Project Files remains the version history for uploads. A directory shortcut opens the original record. Removing a folder lifts its entries one level. Removing a shortcut preserves its source.
4. Open [Breakdown](http://127.0.0.1:4317/#/Projects/head/Production/Breakdown). The sheet collects script scenes, inventory, image regions, SceneFlow clips and storyboard panels. Select an item to open its source. **Plan** links an existing task or creates a new one. Select several unplanned items and use **Plan selected** to set dates and owners together. Use **Columns** to reorder and save the visible fields.
5. In **Production**, use **Progress** to expand departments, teams and people. The summary counts leaf tasks once. Filters change the rows and preserve the totals. **Episodes** shows the branch, runtime, credits and delivery status. **Shot list**, **Org chart**, **Gallery**, **Player** and **Calendar** use the same project context. Select a destination project before capturing behind-the-scenes media in a division.
6. Open [Divisions](http://127.0.0.1:4317/#/Divisions). Expand a roster, hide a division from your personal index or open [Animation](http://127.0.0.1:4317/#/Divisions/Animation). Projects and assignments are filtered by existing membership and access. The thread is the same conversation as the division channel in Messages. The former Teams links still work.
7. Open **Work calendar** to compare weeks in grouped, overlay or card views. A lead may schedule hours, mark an absence or clear a day. Member profiles show shift history and staff notes to leads. Scheduling does not create attendance events. A delivery score only appears when there is a completed task with a dated submission.
8. **Project expenses** in project options and **Expenses** in a division use the same project ledger as the editor. Pick a project, submit a receipt or request a budget. Managers can review. All changes stay in the local preview.

## Setup and access

- An admin can create a root project. A project manager can create a subproject. Choose the parent, production type, departments, structure, workflow, dates and runtime. A series can generate seasons and episodes. Children use the existing branch grant rules.
- The project options menu contains **Project settings**, **Manage phases** and **Members**. A cover selected from Files appears inside the workspace. Project lists stay thumbnail-free. Archive keeps links available. Admin deletion of a root project is reversible from **Trash** and hides the branch from project views until restored.
- **People** contains membership, member order and local teams. Use a position preset or select individual tabs and set module levels. Project membership is the outer access check. Tab choices from participating project teams combine. Admin and project managers retain editing rights. Division positions do not automatically confer project permissions.
- **Sharing & permissions** controls directory collaboration for existing members. A more specific grant overrides an inherited one. Upload and module creation can be set separately. A shared link uses the recipient's own session. Underlying project file access, project membership and editor permissions are independent.
- The org chart is a planning diagram. Approval routing and actual reporting lines remain in Admin. The chart supports assigned positions, connectors, drag, zoom, fit, saved layout and a shareable link.

## Storage and implementation

- The preview server uses the existing request ID, revision and session checks. Project setup and scoped actions live in `spaces.mjs` and `model.mjs`. Workspace records live in `spaces["p:"+projectId]` or `spaces["d:"+divisionId]`. The legacy team IDs and chat channels are unchanged. Projects, boards, files, messages, assignments, attendance and expense rows retain their existing stores.
- Personal layouts use `prefs.layouts`. A source is resolved from the current user's visible spaces on every render. Removing source access leaves an unavailable panel. Select another source or remove the panel.
- Directory grants are collaboration controls. Portal serves files based on project access. This preview does not set Synology ACLs, create NAS folders, import live staff schedules or synchronize device punches.
- Changes to Studio Desk's project data are not imported automatically. The production sheet reads the Portal copy of the creative editors. The score uses dated Portal delivery rounds. No historical Studio Desk scores, overrides or finance records have been imported.
- Run `npm run test:portal` and `node scripts/portal-smoke.mjs` from the workspace root. For manual tests use an isolated `PORTAL_STORE` with fresh sample data and a distinct `PORTAL_PORT` and `PORTAL_BUILD`.
