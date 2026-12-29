# KHP Portal creative editors

The source in `source/` comes from the studio-owned [Kazi House Studio Desk](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/) v72 checkout at `48bd4a5363b7707997f75566ee70b0cfcbed3d90`. This is the client dependency tree used by the creative workspace. The Sites hosting project, accounts and production records stay on the source service. Local adaptations affect navigation, branding, shorter screens, project files, user scoping, local backups and save handling. Keep the font and PDF license files with their assets.

## Run and verify

Use Node 24. From the repository root run `npm ci`, `npm ci --prefix portal` and `npm run portal`. The preview starts on [Projects](http://127.0.0.1:4317/#/Projects). The server bundles the Portal, Moodboard and Studio Desk editors on startup. Restart after changing the code.

- Run `npm run test:portal` for model, permission, save, schedule and routing checks. Run `node scripts/portal-smoke.mjs` for a fresh temporary store and real HTTP sessions. The standalone developer ZIP also offers `npm run test:preview` to exercise the bundled server.
- For manual editing tests use a separate `PORTAL_STORE`, `PORTAL_PORT` and `PORTAL_BUILD`. Stop the process before restoring a backup. Keep the JSON file and upload directory together. Files in the ignored data directory may contain private project material.

## What to try

1. Open [Head → Creative](http://127.0.0.1:4317/?as=th#/Projects/head/Creative). Pick a storyboard thumbnail, duplicate a panel, set its frame length and play Animatic. Close and reopen that panel from the project overview.
2. In Cutroom choose **From project**, select a scene and attach an image. With that scene active, open **Tasks**, create a task and leave the scene link selected. In the assignee’s project tasks, open the reference to return to that scene. Check the inspector for the artwork.
3. Open **My screenplays** to create or import another screenplay. The original keeps its ID and local version history. Try **Switch tool** to open a different timeline or the project storyboard. Close returns to the original Portal page.
4. Start an empty storyboard in a project with a script, choose the scene count, then switch to Edit in the SceneFlow toolbar. The first render creates animatic footage for the new shots. **From project** in Edit inserts a video as a shot or a take. In Storyboard it inserts an image. **Links** connects work to Portal Moodboard, Files and tasks.
5. From Cutroom’s shooting schedule choose a destination calendar. Scheduled shots and panel calls appear once on the Portal calendar. Open a call to return to its storyboard. Clearing the destination removes the calls.
6. Share a timed selection from an animatic. Open the message in Portal. Check the board, panel and loop endpoints. A shared link carries its project and selection. The browser resolves the reader’s own preview account.

## Code and storage

| Component | Responsibility |
| --- | --- |
| `build.mjs`, `source/modules/writer` and `source/modules/flow` | Bundle the original React editors, including the original Storyboard, sheet, drawing and animatic tools. The two editors run in same-origin frames to keep keyboard shortcuts and styles separate from Portal. |
| `host.js` and `source/src` | Run the Studio Desk docks in the current project. Flush pending editor writes before switching tools. Bridge file selection and Portal navigation to the parent with origin and window checks. |
| `pages.jsx` and `routes.mjs` | Build the project storyboard list and deep links. The optional encoded segment preserves selection, scene, panel, mode, time and range. `/open-studio` redirects a copied link into the normal Portal router. |
| `http.mjs` and `records.mjs` | Validate the preview session and project access. Adapt editor saves and the task dock to Portal records. Read, validate and commit each change against the current local state. |
| `costs.mjs` | Store the editor’s project expense submissions and manager reviews in the local demo. No financial service or payroll integration is enabled. |

- Cutroom keeps the complete Yjs update in `studio.scripts[boardId]` and projects ordered scenes into the existing board. Scene IDs keep their links. The device copy and version history use an account, project and script key. A new script or import creates another board.
- SceneFlow keeps `documents[boardId]` as the editable timeline. Portal stores file ID and version pairs. The adapter maps those to stable same-origin media URLs and checks the active project and account on each request, including byte ranges. Imported media and rendered shots are stored in Project Files. A change to one editor does not replace another editor’s revision.
- The storyboard is shared within a project, following the Studio Desk project model. `studio.stories[projectId]` stores the full sequence, preferred timeline and script, panel summaries, schedule and known artwork links. Existing image-to-frame connections seed it. Reopening a board preserves edits and deletions while admitting new links.
- `studio.desks[projectId]` stores editor-specific planning and discussion metadata. Portal owns the project tree, permissions, primary task owner, phases, delivery approvals, messages and file versions. The dock maps editor IDs to native Portal tasks and posts. A message shared privately uses the pair’s Portal conversation.
- The Portal Moodboard remains its existing editor. Cutroom’s internal moodboards, breakdown sheets and artwork stay inside the screenplay. Use project files and explicit links to connect them. The two canvas formats are separate.

## Limits of this preview

The store is local JSON and files. Studio uploads retain the original 96 MiB proxy limit. Playback, recording, PDF support and exports depend on the browser’s available codecs and document support. The local preview supports revision checks and browser backups. Simultaneous multiuser merging, cross-project studio directories, external translation services, live NAS indexing, hosted accounts and production rendering services need backend work. Portal permissions take precedence over source-site controls. An outdated save is rejected. Keep an export of unsaved edits before reopening a newer version.
