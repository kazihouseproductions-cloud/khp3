# KHP Portal local preview

The [KHP3 screen walkthrough](../docs/context/TESTING.md#khp3-frontend-checks) uses a synthetic session. Run `npm run preview:access` from the root and open the printed HTML file. Ordinary local launchers use the reference workspace. Its sample accounts and the [pilot invitation service](../docs/product-requirements/KHP-PORTAL-Deployment.md) are separate from [KHP3 authentication](../docs/backend/SECURITY.md).

The developer ZIP includes a ready-to-run preview. From the extracted KHP-PORTAL folder, run `node portal/preview.mjs` with Node 24. To work from source, stop that process and install dependencies with `npm ci` in the workspace root and `npm ci --prefix portal` for the editors. Start the preview with `npm run portal`. The server bundles the client and listens only on [127.0.0.1:4317](http://127.0.0.1:4317/). Restart it after changing source files. Run `npm run test:portal` for isolated tests with fresh records.

The first screen is Projects. Choose the bell or a project's update indicator → **View all notifications** to open the [full inbox](http://127.0.0.1:4317/#/Notifications). Reading an item leaves pending actions in the queue. In Messages, switching chats preserves the list position and returning on mobile restores the search. Use Settings → Preferences → Open preview controls or use [the preview controls](http://127.0.0.1:4317/#/Preview) to switch sample users. Accounts share one local data store. Two browser tabs can act as different people. A change usually appears in another tab within four seconds.

| Sample role | Try this |
| --- | --- |
| [Towsif · Accounts](http://127.0.0.1:4317/?as=tw#/Accounts) | Test private BDT income, expenses, search, export and void history. |
| [Tariq · Admin](http://127.0.0.1:4317/) | Create a project, open a review from the bell, inspect the saved attachment and give final approval. |
| [Arif · Executive](http://127.0.0.1:4317/?as=aa) | Configure phases, move tasks out of a removed phase and request revisions. |
| [Nadia · Studio artist](http://127.0.0.1:4317/?as=nt) | Check the blink task, open its model sheet and compare task status with the review state. |
| [Samiul · WFH artist](http://127.0.0.1:4317/?as=si) | Check in from home, check out and inspect the WFH entries. |
| [Lina · Freelancer](http://127.0.0.1:4317/?as=lk) | Open Paint, post a reply, upload a JPG revision and compare the original post with the current version. |
| [Rafi · Fabricator](http://127.0.0.1:4317/?as=rm) | Inspect the Eye System and Test projects and use My tasks to locate a blocked print. |

For project setup, divisions, team permissions, planning, linked panels and scheduling, see the [Projects and Divisions walkthrough](PROJECTS-AND-DIVISIONS.md).

## Creative review walkthrough

Open [Head → Creative](http://127.0.0.1:4317/?as=th#/Projects/head/Creative). Projects remains the landing page. The first run backs up existing preview data to `data/before-production-links.json` before adding sample links. It leaves any previously edited **Blink & turn** timeline alone.

1. Open the second storyboard panel. Adjust the drawing and duration or open Animatic. Use **Connect work** to pair another Moodboard image and SceneFlow frame. Open **Links → Storyboard** for the original reference pairs.
2. In **Blink & turn**, open **Links → Shots → Compare** to scrub two versions. The sample blocking pass holds frames of the original turntable. Open a feedback card’s **Link** to create a task, attach it to an existing assignment or start a project discussion. Use **From project** to add a saved clip as a shot or as a version.
3. On **Head studies**, choose **From project → Project work** to place a task, shot or scene card. Project and Library images use saved file versions. Open the card to return to its source.
4. In **The first blink**, switch between **Script**, **Scene Cards** and **Breakdown**. Choose **From project** to attach artwork to a scene. Make a task from the dock to try its link back to that scene. Use **Switch tool** to open another script, timeline, storyboard or animatic.
5. Open [Nadia’s project](http://127.0.0.1:4317/?as=nt#/Projects/head/Creative) in a second tab. Submit a saved take from the assigned shot or task. Check the admin’s review notification and open the delivery. The delivery keeps the submitted take and file revision as the edit evolves.

The demo starts at 24 fps. Shot cards follow the current shot. Frame links and deliveries keep the referenced source. If the frame leaves the edit, the preview shows its saved media when available. Library uses six sample assets with project grants. Linking one adds a versioned Project Files entry that reuses the original bytes. For script imports, shooting schedules, file storage and verification, see the [Studio Desk integration notes](studio/README.md).

## Project panels and picture breakdowns

Open [Head → Overview](http://127.0.0.1:4317/?as=th#/Projects/head) and choose **Customize**. Drag a handle or use the arrows to reorder panels. Add, replace, hide or resize panels and save the layout. Each person can arrange each project separately. **Reset** restores the default panels when you save.

Open [the marked eyelid](http://127.0.0.1:4317/?as=th#/Projects/head/File/sheet/1~eyelids) or choose **Breakdown** on the same image in **Head studies**. In Files, select an image version to see its areas. Managers can draw boxes or outlines, attach an existing task, create assignments individually or combine areas into one checklist. Review the changes before saving. Estimates and CSV export are available to managers. Anyone with project access can follow a task's **Marked references** back to the exact image version and area.

The preview backs up existing data to `data/before-picture-areas.json` on first use and adds sample marks to the Head and Alif demo images where available.

## Administration

Open [Admin](http://127.0.0.1:4317/?as=th#/Admin) as Tariq to manage accounts, roles, departments, cross-department groups, reporting lines and project access. The [administration guide](../docs/product-requirements/KHP-Portal-Administration.md) describes the permission rules, private request routing and handoffs. The server keeps a one-time copy of an existing workspace in `data/before-organization.json` before adding the sample organization. Initial project memberships and work are retained.

## State and scope

- Profile → Security lets a sample account set or change its local password and end other sessions. Profile → Sign out clears unsent message drafts for that account and leaves attendance unchanged. Until a password is set, anyone with local access can enter that sample profile. Use sample material and unique test passwords only. The preview has no studio identity connection, recovery email, live NAS, reader, payroll, mail or push service.
- Local accounts use a separate `accounts.json` with salted password hashes. Sessions are held in memory for up to 24 hours. Restarting the server ends existing sessions. Reload after a restart. Open the same hostname to keep browser drafts and cookies available.
- On its first run with this update, the preview saves the existing portal state to `data/before-production-week.json` when present, then adds a sample production week. The marker in `portal.json` prevents duplication. Files already saved in the store stay where they are.
- The Admin preview controls generate simulated device punches. Only a device IN starts Studio. Every app check-in starts WFH, even for studio staff. Close an open Studio session with a simulated device OUT before using the app. A demo contractor is exempt.
- Browser drafts and pending attendance requests are local to that browser and origin. The ignored `portal/data` folder holds project state, uploaded bytes and per-user preferences. Copy it as a unit with the server stopped to preserve a snapshot. The preview never clears it on restart. The sample clock and deadlines are set on first creation.
- For a separate test instance, set `PORTAL_PORT` and `PORTAL_STORE` for that process. Use a different unused port and an empty directory outside the shared data folder. Relative store paths resolve from `portal/`. For a source run, the optional `PORTAL_BUILD` setting selects a separate output directory for the Portal frontend and creative editors. The ready-to-run preview uses its packaged `portal/prebuilt` assets.
- Projects, Divisions, task details, conversations and inline search link to project boards. Close board returns to the prior view. Divisions lists only assigned departments and groups, with projects filtered again for the viewer.
- Uploads are limited to 100 MiB per file. Library provides scoped sample references. NAS indexing is under construction. Mounted-folder jobs are outside this preview.
- Moodboard uses the local KHP2 editor. Cutroom, Storyboard and SceneFlow use the Studio Desk v72 source with Portal project access, revision checks and file storage. The Studio editors accept media up to 96 MiB. Open the same record from project links, search, Messages or each creative file list. Reload to see another editor’s latest changes. Presence, simultaneous editing, server media processing and KHP2 feedback synchronization are outside this build. Shared links do not carry a user identity. A link without a role uses the last explicitly signed-in sample account in this browser and defaults to the sample admin on first use.
- The text mark reads KHP PORTAL v0.1alpha. Shared text and accent tokens are in `portal/theme.css`. The Inter font license is in `portal/media/LICENSE`. The runtime demo images, model and video are included. No art generation step is needed.

See the [task, request and access guide](../docs/product-requirements/KHP-Portal-Task-and-Request-Workflows.md) for practical test journeys and routing decisions. The [product requirements](../docs/product-requirements/KHP-PORTAL-PRD.md) cover the role matrix, workflows and pilot checks. The [architecture context](../docs/product-requirements/KHP-PORTAL-Architecture-Context.md) separates the local HTTP contract from the proposed production design.

From the project root, run `node scripts/portal-smoke.mjs` for HTTP checks with a dedicated temporary store and port. Use `node scripts/portal-sample.mjs lk` to print the freelancer's fresh sample view. Replace `lk` with `nt`, `th`, `aa`, `si`, `tw` or `rm` to compare accounts.
