# Original Portal · Screen verification

See the [workflow ledger](../ORIGINAL-PORTAL-TRACKER.md#route-and-action-ledger) for each original command, protected operation, authorization boundary, tables and remaining gaps. This checklist uses the [original browser inventory](../../portal/frontend-tests/screens.e2e.mjs) in its original order. Each screen has two comparison pairs. The gallery includes five additional desktop pairs.

## Reading the comparison

- The left side was captured from the original Windows build before integration. The right side was captured after sign-in on isolated PostgreSQL. The Head project, Animation division and example member resolve to authorized server IDs. The reference identifiers here remain readable so the routes can be replayed with fresh IDs.
- Both columns report the percentage of pixels whose largest absolute RGB channel difference exceeds 24 on the 0–255 scale. Both images in a pair have the same dimensions and are compared without scaling. These figures help prioritize inspection. They include synthetic content, account names, counts, dates, scrollbars and rendering differences. There is no pass threshold. An identical empty state would say nothing about editing.
- Every page rendered with nonempty content, no uncaught browser error and no horizontal overflow. The checks below distinguish actions with evidence from pending tests. In particular, some headings can be identical even if the selected tab or inner document is wrong.

## Workspace comparisons

| Route after #/ | Original components or controls | 1366 × 820 | 375 × 820 | Evidence and follow-up |
| --- | --- | ---: | ---: | --- |
| `Projects` | Directory, nested tree, cards, fold, stars, filters, activity | 4.1% | 5.3% | The operator created Alif with a description and member. Cards show a different task history and ranking. A second browser confirmed that the star stayed private. Collapse, expand, reload and clearing the search passed. Check unread totals. |
| `Projects/head` | Project, ProjectPanels, Customize, include subprojects | 6.9% | 2.9% | Project panels saved their widths and collapsed state. Compare the optional child scope and the return from a linked panel. |
| `Taskboard/head` | Boards, lanes, drag, focus and close | 4.9% | 4.2% | The task phase selector and an added Review column persisted. Check dragging, focus and conflicts with a second editor. |
| `My tasks` | Personal, MyPerformance, dashboard | 3.1% | 10.1% | The list contains current assignments. Check delegation, deferred work and the count of overdue tasks. |
| `My tasks/Review` | Personal, MyPerformance, dashboard | 4.8% | 8.4% | The operator has two review items. Compare delivery review and the supervisor queue against the actual assigned reviewer. |
| `My tasks/Complete` | Personal, MyPerformance, dashboard | 0.9% | 0.6% | The trial has no completed tasks in this view. Exercise completion, reopening and performance totals. |
| `My tasks/Sheet` | TaskSheet, Capture, import, drafts | 5.1% | 6.2% | A private draft became a task. Grouped capture retained its parent. Spreadsheet import and offline recovery remain open. |
| `My tasks/Week` | MyWeek, performance and reminders | 3.1% | 10.1% | Verify My week selection, reminders and moving work between days. A valid page alone does not prove the requested subsection opened. |
| `Projects/head/Directory` | EntryForm, folder, note, link, move | 2.5% | 1.1% | Created and retrieved Scene references through the directory. Verify moving, comments and inheritance. |
| `Projects/head/People` | SpacePage, groups and listings | 3.3% | 4.1% | Roster reorder and direct creative tab grants persisted. Verify team listings and tool toggles. |
| `Projects/head/Tasks` | TaskPane, new/edit dialog, priorities, checks | 2.8% | 2.8% | A task with a checklist and a separate task pinned to a file revision survived reload. Combined description and checklist editing passed. Check undo of structural edits. |
| `Projects/head/Files` | UploadForm, Preview, revisions | 2.7% | 3.7% | Confirmed text upload and exact downloaded bytes using a test verifier. Check revisions, media, resumes and the production scanner. |
| `Projects/head/Thread` | Thread, Composer, links, replies | 3.5% | 4.8% | Two signed-in browsers exchanged a project message. Bookmark and Done persisted. Verify attachment and reply branches. |
| `Projects/head/Projects` | SpacePage, groups and listings | 1.5% | 1.4% | Compare authorized child counts and the unshared child. Check add, move and breadcrumb return. |
| `Projects/head/Production/Progress` | Planner, work totals | 1.9% | 1.4% | Verify planning publication and approved totals in the original dashboard. The separate client has more planning operations. |
| `Projects/head/Production/Breakdown` | picture annotations, linked tasks, areas | 4.1% | 1.3% | No production artwork is loaded here. The annotation and linked picture work remain open. |
| `Projects/head/Production/Shot list` | episodes, season generation, shot links | 3.5% | 1.3% | Validate calls and task links against a real synthetic shot. The page opening does not establish shooting schedule support. |
| `Projects/head/Production/Episodes` | episodes, season generation, shot links | 1.8% | 1.4% | Exercise a Series project, nested episodes and generation limits. The reference project is only a navigation example. |
| `Projects/head/Production/Org chart` | linked cards, move and connect | 3.0% | 1.3% | Two roster cards and a connection persisted after Auto layout. Empty positions and custom card titles are missing. |
| `Projects/head/Production/Gallery` | pinned images, playback | 5.9% | 5.3% | The trial has no representative production still sequence. Check image ordering, pin permissions and review controls. |
| `Projects/head/Production/Player` | pinned images, playback | 32.8% | 13.9% | Playback and feedback need a verified media job and a permitted file. A blank player cannot verify them. |
| `Projects/head/Production/Calendar` | Calendar, filters, reschedule, marker | 3.6% | 1.1% | Check project-only filtering, shot events, drag and return from a scheduled call. |
| `Divisions` | DivisionsPage, linked projects | 3.3% | 4.0% | Animation exists in both environments. Check creating and hiding a second division. |
| `Divisions/Animation` | DivisionsPage, linked projects | 8.5% | 9.9% | Check linked projects, access changes and saving panel order within the division. |
| `Divisions/Animation/People` | WorkWeek, shift plans | 2.3% | 9.0% | Verify membership editing and lead ordering with a second team. |
| `Divisions/Animation/Work calendar` | WorkWeek, shift plans | 3.8% | 10.5% | Verify draft and published shift weeks, working hours and private staff notes. |
| `Members` | Members, profile, message shortcut | 3.0% | 6.4% | The trial has a smaller synthetic roster. Verify filtering by role, unavailable people and status. |
| `Members/nt` | Members, profile, message shortcut | 4.7% | 8.4% | One shared task is visible for the member. Check protected metrics and the direct-message shortcut. |
| `Messages` | Messages, Thread, filters, direct channels | 3.6% | 6.0% | Two-session project and direct chat passed. The desktop inbox loaded a direct reply with a mention. Check team channels, long history and recovery. |
| `Notifications` | Alerts, notification list, mark read, follow | 3.6% | 9.1% | Mark all read cleared the unread total. Check individual routing and follow settings. |
| `Calendar` | Calendar, filters, reschedule, marker | 3.3% | 4.3% | A private marker survived reload and was invisible to the member. Verify range changes and rescheduling. |
| `Resources` | resource desk, transfers, revisions | 4.0% | 7.2% | All locations queried authorized project folders and General. A contributor found one text file and two images. Check large directories, search and transfer recovery. |
| `Resources/Library` | ProjectLibrary, comparison, votes | 17.5% | 26.2% | The administrator and contributor have separate libraries. A contributor saved a link after authorization. Check collections and filters. |
| `Resources/Compare` | ProjectLibrary, comparison, votes | 31.4% | 41.0% | The gallery database has no images. In a separate Chrome regression two synthetic PNGs decoded in Compare. A vote and removal both persisted after reload. |
| `Resources/Personal boards` | BoardEdit and CardEdit | 2.1% | 4.7% | The operator created a private board and note. A contributor could not access it. Check connecting, moving and deleting cards. |
| `Resources/Creative files` | StudioCollection, NewModule | 2.9% | 5.8% | Check the creative index, file menu, owner label and return from each editor. |
| `Cutroom` | StudioCollection, NewModule | 1.5% | 0.6% | The protected collection can create Sheets. The full writing tools, Word and Slides remain missing. |
| `Cutroom/General/Files` | StudioCollection, NewModule | 2.2% | 2.9% | A standalone Sheet was shared with a viewer and revoked. Check general folders, groups and file export. |
| `SceneFlow` | StudioCollection, storyboard, animatic | 1.5% | 0.6% | A project storyboard persisted a shot and two panels. Inspect the separate editor pair for the missing toolbars and drawing surface. |
| `SceneFlow/Shared` | StudioCollection, storyboard, animatic | 1.9% | 2.0% | Verify shared access separately from project membership and check loss of access while open. |
| `Canvas` | CanvasList, visual editor, image generation | 2.3% | 2.8% | A project Mood Board note survived reload. General is empty. The original Canvas editor remains incomplete. |
| `Attendance` | Attendance, sync status and corrections | 3.7% | 8.6% | The initial operator has no effective work mode. The walkthrough shows a WFH contributor checking in and out and a separate staff monitor. |
| `Reports` | Reports, NewRequest, RequestDetail | 3.3% | 7.8% | A Leave request passed recipient review, clarification, reply and approval. Test the other request types and private evidence. |
| `Profile` | AccountPage, EditProfile, security | 5.7% | 8.5% | The contributor’s introduction persisted. The comparison shows the operator. Check avatar and contact handling. |
| `Profile/My team` | AccountPage, EditProfile, security | 4.3% | 7.5% | Verify the selected team section, reporting relationships and restricted performance totals. |
| `Settings` | AccountPage, EditProfile, security | 3.0% | 7.3% | Compact mode persisted. Check device revocation, password changes and theme across sign-ins. |
| `Admin/Users` | Admin, UserEdit, TeamEdit, RoleEdit | 3.0% | 2.8% | Added a WFH contributor through reviewed account creation. Check suspension, recovery and staff transfers. |
| `Admin/Departments` | Admin, UserEdit, TeamEdit, RoleEdit | 2.6% | 3.8% | The trial has a single department. Check membership changes and department lifecycle. |
| `Admin/Roles` | Admin, UserEdit, TeamEdit, RoleEdit | 2.2% | 6.3% | Verify customized roles, retirement and protection of the final administrator. |
| `Admin/Access` | RuleEditor, Reporting | 1.7% | 2.1% | Upload permission was confirmed with a password. The contributor then uploaded a file. Check exclusions on nested projects. |
| `Admin/Reporting` | RuleEditor, Reporting | 2.5% | 7.8% | The administrator set the Operations reviewer. Confirm delegation and rerouting with open cases. |
| `Admin/Activity` | Activity, dashboard | 2.4% | 4.8% | The activity list reads real audit events. Check filtering and sensitive field redaction. |
| `Admin/Supervisor` | Activity, dashboard | 3.9% | 5.4% | Check ownership of pending reviews, delivery decisions and handoff when a supervisor leaves. |

## Additional desktop pair

| Screen | Evidence | Remaining difference |
| --- | --- | --- |
| Contributor Projects | Direct Alif grant with denied sibling and child requests. | Different accepted records and counts by design. |

### FE-006 · Original task form

Use a synthetic owner on a project with a second participant. Open a task whose checklist already has one entry and add a task comment. Use Edit task to update the description, check the saved entry, add another row and remove a temporary third row. Submit once. Reopen the task and verify the earlier comment, new text, 1/2 progress and surviving item identity. getTask must show a single version increment.

With a 375-pixel contributor and a desktop operator, keep the same task open in both sessions. Set a due date, ask for two days more and approve with a note. The contributor should see the decision. Submit the first delivery, return with feedback, submit a revision and grant final approval. Reopen the page. Both the approved status and the original deadline response should be present. This case passed with two separate delivery IDs and seven version increments in [the local review](../../backend/tests/original-delivery.mjs). The task phase was not automatically completed.

The second case used the same two users and the original desktop task dialogs. The member withdrew the first extension and the reviewer declined another. The projected deadline stayed at April 9. Submit a different file from the original attachment. The panel and approval must both show Cyan.png v1, while the task reference stays Timing.txt. Mark Completed and reopen to To do. The page must offer Submit revision and retain the prior approval and file under History. All these checks passed.

The service test combines the same PATCH command with assignment, scheduling and movement to an active phase. It also covers duplicate labels, duplicate IDs, an invalid assignee after checklist writes, unauthorized edits, stale versions, retry by request ID, listing history and removal of the last entry. Check the full list after a rejected save.

## Original creative editors · FE-005

### FE-005 · Local acceptance cases

Reopen each file from its route in a new page. The comparison uses 1366 × 820 and 375 × 820. The extra workflow captures are signed-in evidence only. A hidden toolbar or a screenshot by itself cannot establish a saved value.

1. Import a two-scene Fountain file using the existing title menu. Edit a scene number and add a revision. Check numbered headings, revision attribution and color on the immutable snapshot. Duplicate, reopen and verify the original file remains intact.
2. Use Resources to create a reference and treatment. Save a template, reload, create from the template and inspect the summary. Reopen the same script with an embedded Sheet, Slides and web link. Expect 72 in B1, Dawn light on slide 2 and the exact HTTPS address. The test does not visit the address.
3. Create a folder inside Freeform. Add a note, frame and list, edit the list, drag a connector from the note and reload. Verify ownership of the children and the persisted connector. Confirm stale layout writes, cyclic nesting, duplicate links and generator misuse are rejected.
4. On a synthetic 24 fps movie enable View and Review with Comment in People. Publish at the opening frame using Comment, reload and open the Feedback sidebar. Reply and inspect the resulting thread. Select the card and open Turn into tasks. Check the pinned source, frame and proposed title before confirmation.
5. Recheck the same user without Comment access. Upload follows the upload grant. The Review API must remain unavailable to a member missing the required tabs. No external dispatch, hosted generation, real media or production server is needed for this test.

Chrome opened the original Studio and the signed-in editors at both viewport sizes after the header changes. The original host and Portal now each give the editor 1336 CSS pixels at the 1366-pixel desktop width. The native frames opened with no uncaught exceptions or failed requests in this capture. The [asset hashes and comparison figures](original-editor-verification.json) identify this review build. These 14 comparisons supplement the earlier 106 workspace images and one member comparison. The workspace captures are historical FE-003 evidence.

| Route and original control | Desktop | Mobile | Evidence and remaining differences |
| --- | ---: | ---: | --- |
| Module · Script · Studio and Paper | 3.0% | 5.9% | Both documents reopened the italic scene heading. The status and toolbar text occupy slightly different widths. |
| Module · Word · DocumentEditor | 2.4% | 3.9% | Both reopened documents contain the same italic body text. An auxiliary Word memo reopened in the separate Resources check. Complex lists remain open. |
| Module · Slides · StructuredDocument | 2.0% | 3.9% | Both files have two slides and the same opening text. Slide 2 retained its title. Art placement and export remain open. |
| Module · Sheets · StructuredDocument | 3.4% | 7.5% | Both files contain 36 and a formula evaluating to 72. Original toolbar and panel state can differ with stored preferences. |
| Storyboard · Story and StoryCanvas | 6.2% | 11.0% | Both boards reopened with two panels, 30 fps, Timecode and 640 × 360. The signed-in second panel contains an approved test still. The signed-in Script pane restored a Fountain excerpt. The save label includes the sequence. The first panel has a separate thumbnail drawing. |
| SceneFlow · Workspace and inspector | 5.0% | 4.0% | Both timelines reopened a four-second placeholder with scale 115%. The signed-in Activity pane has three history entries. The reference has two entries. The signed-in cut has a related storyboard and displays Animatic. An additional signed-in sample played and retained a 36-frame trim out of 48. The Linux probe and a final delivery still need checks. |
| Moodboard · ProjectMoodBoard | 17.8% | 2.2% | Both boards reopened the same note after a drag of 87 × 46 CSS pixels. The signed-in board also contains a folder. Separate captures show the list, frame, note and connector inside a folder. Generation remains open. |

In Sheets, offline edits synchronized when the test reconnected. Two accounts observed live formula changes. Removing access closed the affected editor and the API denied the next read. The signed-in operator saw a live Storyboard edit and could open the member's shared Animatic link with view-only access. Testing at mobile size verified rendering. It did not establish gesture parity. These percentages include content, toolbar labels and rasterization. They are not completion scores.

Checked all five original SceneFlow modes. With two saved cuts, Edit and Upload both returned to the originating cut after a Storyboard visit. The member created a primary task with review and confirmation, then followed Open task to its project. The walkthrough includes the controls, work preview, committed link, project task and synthetic movie. Its scanner fixture recognizes the generated test bytes only.

The FE-007 local walkthrough has 147 steps. The 16 new frames cover duplicate, revision marks, a bookmark, statistics, rename and its conflict, three downloads and reimports, sorting, hiding and moving columns. Both desktop and narrow editor captures were refreshed from the authenticated session. It records session-to-session changes in Word, Script, Slides, Edit and Mood board and device recovery after fully closing and reopening Chrome. A separate follow-up also verified a Script change between two different accounts and confirmed access removal. The gallery captures the saved content before subsequent test edits, so sequence numbers and Activity counts can change.

For Motion test, a viewer without Comment opened View replies and received an incoming reply without reloading the cut. The viewer had no reply composer or Turn into tasks action. The member opened a frame-zero comment, reviewed the title, owner and project audience, confirmed a related task, followed the link and reloaded the task page. This is a reviewed link to the shot. Review dispatch and permission to assign other users remain separate.

Release is conditional on complete integration and verification. The public site and its data have not been used in this comparison.

## Production planning · FE-008

The comparison adds the task page, blank Production plan, filled Production plan and Change stage proposal at 1366 × 820 and 375 × 820. The reference and authenticated forms measured 484 and 322 pixels respectively at the two widths, with equal scroll and layout widths in each build. The selected task title, type, stage, color, level, hours, BDT estimate, footage, progress and output checkbox match. The owner, phase symbol and underlying project differ. The sample task has pre-existing material. The authenticated sample was newly created. The authenticated proposal lists only eligible recipients and describes its actual notification.

Other trial records supplied separate history and permission evidence. The operator's cost controls and delegated review field were absent for a member. The task history and output frames cover two stage credits, a handoff denial followed by acceptance, and seven review decisions. Review was also tested from My tasks → My week. The check of the actual task tables found 20 versions and 20 history entries on the reviewed task. The comparison task remained at one version. The earlier workspace and editor captures retain their original evidence dates.

## Discussion, delivery and concurrent writing · FE-011

Chrome loaded 129 comparison pairs and decoded all 216 walkthrough frames. The 14 editor comparisons were repeated against the independently served reference at 1366 × 820 and 375 × 820. The planning pairs retain FE-008 captures. The walkthrough adds 23 supervisor and delivery steps, five discussion views and six simultaneous editor views. Both authors saw X before and Z after the original text in all three writing editors. Reload and restoration preceded the new comparison captures. Script and Word retained italics. A linked delivery at version 2, parent task and saved River sequence were visible in the same item-local comment at both widths. The storyboard link opened SceneFlow.

The [verified manifest](original-editor-verification.json) records this build. Counts describe captured states. They do not imply that every original action, account type or queued change has been exercised.

## Production, permissions and file links · FE-018

Chrome decoded 129 original and integrated pairs at their recorded widths and 243 images in the walkthrough. The 14 editor pairs were refreshed from the authenticated server. The 27 new workflow images cover project identity and appearance, Shot list selections, the reviewed task batch, linked progress and scenes, owner-only board history, team lifecycle, multiple access rules and their joint removal, the Gallery, original File details and Player. Navigation to the active take was verified separately. The original source application and authenticated build matched their respective local manifests. Older inventory captures preserve the actual states shown earlier.

The file preview failed on the first run when a project contained a saved screenplay. The updated build uses only the current account's permitted placements. A previously saved 640 × 360 film played in the original Player after a seek. File details linked to the Motion test take, and the Studio route carried its source ID and zero offset. The walkthrough uses a synthetic scanner and fixed metadata for the generated sample. Production probes, worker exports, real camera devices and variable production media remain open.

## Calendar and creative groups · FE-021

Chrome checked 129 pairs and 255 walkthrough images at their recorded sizes. The 14 editor captures are from FE-021. The 12 additional walkthrough images cover two linked movie views, the reminder and project marker, and the original create, collection and open actions in Cutroom and SceneFlow. Earlier route pairs retain their original evidence dates. The measured differences for the editor images range from 2.0% to 10.6%. These include differences in saved content and controls. They are not a pixel parity claim.

## Linked files, Directory, schedules and Org chart · FE-026

Chrome on port 4418 checked 129 pairs and 270 walkthrough images. The signed-in editor captures were refreshed at both viewport sizes with the seven saved files. Differences range from 2.0% to 10.6% and include saved content, state and control visibility. The rest of the pairs retain earlier dates. Fifteen new walkthrough captures cover personal project labels, Editor and Viewer access, a folder note and verified upload, a proposed and approved start and deadline, and the saved manager and restricted charts. All twelve delivered files matched both package manifests. The user journeys ran in stages, with updated chart locators. No fresh uninterrupted restart test is implied.

## Picture and Production · FE-028

A 1366 × 820 and a 375 × 820 comparison now pair the original Head character study with the authenticated Alif Storyboard image. Each uses the embedded PictureEditor route and selects the first marked region. The original shows a linked board and three character details. The signed-in image shows a freehand area, an approved private price and the three task links from the new workflow. The selected area has a different scene and note. The images use different test content, so these two pairs are checked for layout and interaction only.

The seven other editor pairs were refreshed. Chrome decoded all 131 pairs at the intended widths, verified 278 walkthrough images including eight new Picture steps, and verified all twelve FE-028 manifest entries on the served build. This walkthrough used a restart for the offline Sheet. The planner check resumed after the task label was located by its containing button. The remaining screens retain their previous comparison dates.

### FE-029 and FE-030 · Signed-in SceneFlow review

The walkthrough includes Draw, reopened marks, In review and the Returned marker. The temporary note was removed through Feedback options. The test resumed in Edit after a selector expected the Comment control in the wrong mode. The saved drawing and the previous discussion remained intact. All 131 comparison pairs, 282 walkthrough images and twelve asset hashes were checked on 4421. The seven editor comparisons were refreshed at 1366 and 375 pixels. These four extra review captures show the signed-in workflow only.

### FE-031 and FE-032 · Reviewer and feedback menu

Refreshed the seven Studio editor comparisons at both widths. Four signed-in captures show assignment, selection, the existing-task dialog and the exact linked drawing. All 131 comparison pairs, 286 walkthrough images and twelve served hashes passed in the local trial on 4424. The menu still needed the original host button spacing in this capture. The change is included for the next run.

### FE-033 · Version replacement

The V2 dialog and the reopened Versions panel show the 48-frame source in its 36-frame cut. The Gallery link check followed the replacement. Chrome verified the 131 pairs, 288 steps and twelve signed-in asset hashes on 4425. The original context-menu button styling is included in this pass. The tracker records the resumed selectors.

### FE-034 through FE-036 · Motion, delivery and sound

The local review on 4428 has 131 pairs and 291 walkthrough entries. All thirteen signed-in manifest files matched the staged and served copies. The saved motion clip plays 36 trimmed source frames over three seconds. Chrome decoded all three movie choices, inspected the feedback ZIP and reloaded the saved alternate sound at 95%. The slider check resumed after a keyboard fix. The native editor comparisons at both widths use synthetic saved content.

### FE-037 and FE-038 · Title, gap and Blade

Local Chrome on 4430 verified all 131 comparison pairs, 297 steps and 13 asset hashes. Multiline title creation, overlay, revision, blank and split controls passed in one uninterrupted run against FastAPI and PostgreSQL. The saved title and alternate sound survived, and the two halves each referenced the same two original file versions. The Windows verifier used local FFmpeg and ffprobe on the two transparent title movies.

### FE-039 to FE-041 · Timeline layers, Shot Info and Audio

The local review on 4433 passed the layer, Info, camera and independent audio checks. Chrome confirmed 131 pairs, 302 walkthrough steps and all 13 protected build hashes. The run resumed after a Personal board history timing issue. The repeatable test waits for the busy state to clear before using Undo. A muted and repositioned synthetic WAV reopened at 95% before unmuting. This exercise used Windows test media. Production processing on Linux still needs independent verification.

### FE-044 through FE-047 · Editor tasks, corrections and delivery

The full Chrome run on 4441 exercised an individual task and a grouped task preview, the Scene to Shot change, a direct link, scheduling, author cancellation, manual early send, immediate delivery and a return to manual. After switching to a blank edit from a link, reload preserved the blank edit. A separate administrator approved and completed a version. The member delivered a movie and project file, then reopened the recorded delivery. The Mood board task and task list retained live project links alongside a captioned, rotated still and formatted note.

All 131 comparison pairs, 317 walkthrough entries and 13 manifest digests passed browser loading and identity checks. The desktop Mood board had a 16.4% pixel difference after adding the synthetic photo, styled note and project tasks. Compare the saved content separately from editor chrome. Earlier captures in the route inventory retain their individual dates. These comparisons do not establish complete interaction parity.

### FE-042 and FE-043 · Attachments and alternate timelines

The run on 4435 passed attachment selection and exact download, disabled premature delivery, copying an edit with audio, creating an empty edit, reopening it, deleting it and switching back to the original. The gallery now checks whichever movie comes first after a reload and explicitly reselects the prior video by its exact version for the link test. Chrome checked 131 pairs, 306 walkthrough steps and 13 hashes on this build. The two captures of each editor use different synthetic documents and view states.

### FE-048 through FE-053 · Linked work in Cutroom

The local review on 4451 uses the original writer and flow components. Chrome opened all 131 pairs and 333 walkthrough entries. All 13 file hashes matched the signed-in manifest and the local static copy. Scene work, comments and private images, exact board card return, linked storyboard panel, playing scene, saved notes, freelance crew and editable org chart all passed in Chrome. The task title included the heading, so the Breakdown test selected the source row separately and resumed there. The current captures compare the editor shell with different synthetic work at two sizes. Later production metadata changes are outside this reviewed bundle.

### FE-054 · Production items and language versions

On 4454 Chrome opened all 131 comparison pairs, 343 walkthrough steps and matched 13 response bodies to the trial manifest. The walkthrough adds a Mood card’s exact version in Picture, the Bangla translation, a location conversation and cover, a reopened map angle, the pending and confirmed task, an uploaded clip, its saved SceneFlow cut and the inline preview. The seven editor comparisons were refreshed at 1366 and 375. The location and reel evidence is workflow evidence, not additional pixel comparisons. The recordings use a synthetic project.

### FE-055 and FE-056 · Shooting, planning and timecode links

The local review on port 4457 served all 13 files byte for byte against its manifest. Chrome opened the full comparison gallery of 131 pairs, and 357 walkthrough steps. The fourteen additions show the Step board, shooting and take log, linked planning and task confirmation, detached edits and a return to the original storyboard, plus making, opening and inspecting a range link. The project run resumed after the focus and range checks. The View screen intentionally hides its timeline. The saved image of the range in Edit used keyboard navigation. The pointer transition is tracked separately in the next build. These captures establish specific saved states. The fixture text, photos and timestamps differ between Preview and the signed-in project.

### FE-057 through FE-059 · Recorded local review on 4464

Chrome opened 131 comparison pairs and all 371 walkthrough steps. The original front end, authenticated files and local static copies passed their hash checks. The 14 additional images cover the Storyboard cover and audio, picture budgeting and groups, the published and withdrawn panel booking and Lift. This run continued from the same database after the phone upload wait and a check that assumed one sequence number per posted comment. The updated check verifies persisted text, image, reply and resolution directly. Counts cover the evidence files, not a pixel-equivalence claim.

### FE-060 · Panel feedback and independent maps on 4468

The full browser path passed in one run on a new local database. All 131 comparison pairs and 375 walkthrough steps opened. The 13 asset hashes matched the served and packaged files. The four added screenshots show the original sketch, the resolved comment, the chosen Cutroom source and a scene map. After the shared edit, the test updated a scene map and read the linked document again. Its sequence and the content of the location remained unchanged. The active review remains a local synthetic project.
