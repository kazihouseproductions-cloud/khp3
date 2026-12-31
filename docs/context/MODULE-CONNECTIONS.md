# QBoard and module connections

**Canvas.** A standalone project canvas uses the original KHP editor. Use Tasks to create or link project work. Place a project task to open it from a card. Use Messages for the project inbox. Board only keeps a comment on Canvas. Project Messages publishes the selected text with its card ID and receives replies on that card. The existing Cutroom Mood board and Writer project boards retain their own behavior.

**Current group behavior.** Cutroom and SceneFlow have separate project lists. Switching between them retains the current location. Every new Cutroom or SceneFlow group has its own document ID. Tools inside the group share that ID, access and location. Starting another group creates a separate document, including in the same project. See [the current editor map](FRONTEND_ARCHITECTURE.md#module-navigation-and-editors) and [the storyboard storage limitation](BACKEND_ARCHITECTURE.md#module-storage-boundary).

> **30 December 2026** · The [current frontend rules and test record](QBOARD-PRD-PARITY.md) follow the supplied NAS 70.1 PRD for delayed release, unlinked replies, item-only messages, progress and module switches. The v72 observations below are historical.

29 December 2026 · Studio Desk v72 and KHP Portal 4.2 · Frontend review

> **30 December update** · This page describes the earlier build. See [the frontend implementation and QA report](../qa/portal-frontend-integrations.md) for explicit team delivery, task and message links, status readback, card routing and retries. The [reference audit](../qa/module-integration-spec.md) records the original gaps and the future backend contract.

A shared editor message should appear once in QBoard. Its replies should follow the same conversation back to the original item. A page note, a new task and a shooting call have different destinations.

On the active site, I matched three existing project posts between Cutroom Messages and QBoard Chat. I followed a SceneFlow link from Chat to its shot and inspected the embedded Mood board’s discussion and live task controls. All new posts and replies used isolated sample accounts. No project content was published on the active site.

## From action to result

**Cutroom.** Post a note from a linked asset or card → One project post appears in Messages → A reply returns to the item. Open the source to review it. Clearing Post to stops future shares. Receive from only changes what the item shows.

**SceneFlow.** Share a shot, frame or range → Messages keeps the selected source → The reviewer opens the shot at the saved time. Sending feedback as work creates or updates a task. Copying a link alone leaves Messages unchanged.

**Mood board.** Open Cutroom for a project, choose Individual files and open a Mood board. On a card, select Project Messages → One project conversation opens the same card → Replies appear alongside the board notes. Board only is the default on open. Sharing a new comment leaves earlier notes on the board. General files stay on the device.

**QBoard.** Open Messages and Conversation tools → Filter by Linked creative file or Editor thread → Follow the source link under your own account. Thread names organize project posts. Project members remain the audience even if the label is a department. Newer messages is the default across conversations. Use Sort by to switch to Group by type. The editor’s All conversations button opens this same inbox.

## Action comparison

The reference column distinguishes **Live** observations in the interface from **Client** behavior traced in the published browser code. **Adaptation** identifies a Portal-specific equivalent. The final column ties each action to the feature inventory and product requirements.

**Browser** means a local sample interaction was exercised. **Tests** means relevant behavior has automated coverage. **Code** means the path was traced in source. **Partial** marks a known limit. **Separate** marks an intentional boundary. These labels describe the specific behavior in the row.

### Cutroom

| Action | Active v72 | Portal behavior and change | Evidence | Feature rows and PRD |
| --- | --- | --- | --- | --- |
| Send from Messages | Live · The editor dock and QBoard Chat show the same project conversation. Three existing posts matched in the live views. | The Portal bridge already wrote posts. Project names and reply IDs differed. The dock now shows the project feed, links the focused source and opens a working reply composer. | Browser | 34–35, 51 · MSG-01–02 |
| Post an item discussion | Client · A linked asset can inherit an item, category or department thread. A free card can select one or more destinations. One post can appear in several thread views. | The editor shows the audience. Selected threads identify one project post. The QBoard reviewer can reply, and the author sees the response on the item and can reply there. | Browser | 34, 51 · MSG-04 |
| Clear Post to | Client · Clearing the routes on a board card leaves the discussion on the item. Receive from is a separate choice. | The adapter previously risked treating an empty route as a project post. Empty destinations now prevent a new share. Clearing a route stops later inline replies from sharing. Earlier posts remain. | Browser | 34, 51 · MSG-04 |
| Use Receive from | Client · Incoming threads are independent of outgoing destinations. | Project thread subscriptions and item replies remain available. Receive from team shows the selected channel’s visible posts only to the current account. The selection is local and does not publish notes. | Browser | 35–36, 51 · MSG-04 |
| Comment on the page | Live · Page comments have their own reply and resolve controls. A document discussion without a posting route is distinct from the Messages dock. | Screenplay annotations, document groups and private drafts stay in the editor unless separately shared. Resolving an annotation does not close a task. | Separate | 34, 43 · CRE-03 |
| Assign a scene or asset | Client · Create or link a task from an item. Eligible changes to the item can update the linked work. The inspector exposes the related tasks. | The existing editor maps origins to Portal tasks and links back to the scene or item. Assignment and reference round trips are tested. All possible artwork and planning field changes still need a production check. | Tests | 33, 43, 51 · CRE-05 |
| Publish a shooting schedule | Client · A selected calendar receives scheduled shots and panel calls. Their shooting order can differ from the story order. | The existing Calendar reads saved calls with stable project, shot and panel identities. A checked call appears once, opens the storyboard and disappears when publication is cleared. | Tests | 48 · CRE-03–04 |

### SceneFlow

| Action | Active v72 | Portal behavior and change | Evidence | Feature rows and PRD |
| --- | --- | --- | --- | --- |
| Send a shot or frame | Live · The live chat showed a shared SceneFlow selection with timing. Opening it reached the intended shot. The editor can attach the current shot. | The message now preserves editor context. In the sample project, another account opened shot 01_010 at time zero. Tests also cover clip, file revision and frame references after a recut. | Browser | 35, 49–50 · MSG-02, CRE-05 |
| Share a range or animatic | Client · A selection carries mode, shot, panel and in/out times. The moment tool can copy a link or send to a recognized thread. An invalid thread should give an error. | Existing links preserve the selection and use the recipient’s account. Tests exercise an animatic from 1 to 4 seconds. A copied link alone creates no project message. | Tests | 46–47 · MSG-02, CRE-04 |
| Send feedback as work | Client · Clip feedback can be sent immediately, after one hour by default, or manually. A selected batch can be grouped by shot, scene or individual item. | Kept the dispatch controls. Added draft checks for unlinked feedback and reply synchronization. Timing tests cover the cutoff, author and manual mode. Closed-browser processing is unverified. | Tests | 50–51 · CRE-07 |
| Reply on feedback | Client · A recent author reply can reach linked work or the assigned owner. | Explicit recipient checks select the linked task or an eligible private pair. When neither exists, the reply stays in the editor. Draft replies and previously seen IDs are skipped. Repeated deliveries use the same Studio message ID. | Tests | 34–35, 50 · MSG-04, CRE-07 |
| Change a linked shot | Client · A linked shot can update task status, owner, name and duration. The editor maps pending, done, approved and complete to work states. | Existing planning and review rules still decide which changes can be saved. Editor status alone cannot grant an approval. No full lifecycle test was performed on the active project. | Code | 49–51 · CRE-05 |

### Moodboard

| Action | Active v72 | Portal behavior and change | Evidence | Feature rows and PRD |
| --- | --- | --- | --- | --- |
| Discuss a Cutroom board card | Client · The writer’s Mood board has card discussions and sharing controls. Post to and Receive from govern different directions. | The existing discussion now carries a precise card and board link. A QBoard reply appeared inside the card, and an inline reply appeared under the same project post. The item-only note stayed off the feed. | Browser | 44, 51–52 · MSG-04 |
| Use a live task list | Live · The board supports My tasks, Studio and department lists. | The actor’s visible Portal tasks feed these lists, including other accessible projects. The list uses Portal status symbols and opens the authorized task. Hidden work is excluded. | Tests | 19, 44, 52 · CRE-05 |
| Post from a project Mood board | Adaptation · Older Portal boards now open in the same Writer Freeform editor as the Cutroom Mood board. | A card starts with Board only. Selecting Project Messages shares that comment. A tested lost response and retry left one project post. A second account replied in Messages. The author reopened the card and replied to the same root. | Browser | 34, 52 · MSG-04, CRE-01 |
| Link a reference image | Client · The embedded board can share a selected image or item as context for a discussion or task. | Portal already offers Make task, Link to task and project discussion for eligible references. Tests cover linked images, reciprocal project records and access boundaries. The editor keeps the project board ID, card ID and file version. The previous canvas is no longer mounted. | Tests | 51–53 · CRE-01, CRE-05 |

### QBoard

| Action | Active v72 | Portal behavior and change | Evidence | Feature rows and PRD |
| --- | --- | --- | --- | --- |
| Find a module conversation | Live · Chat distinguishes project, team and direct conversations. A thread can include an editor source, replies and references. | Use Linked creative file and Editor thread in Conversation tools. Both inboxes default to Newer messages and keep the account’s chosen sort. Open board is a labeled icon in project conversations. A linked reply keeps its root in the search results. Opening the source uses the current account. | Browser | 34–37 · MSG-01–04 |
| Post to several channels | Client · The client distinguishes threads and channels. | Editor labels still identify one project post. Under More → Send to teams, the author explicitly selects eligible team channels. The entire team must have access to the source project. Each confirmed copy gets a separate conversation. Retry targets unsent channels. | Browser | 34, 36, 51 · MSG-04 |
| Use a direct message | Client · Direct conversations are separate from project feeds. | The editor’s direct picker opens the Portal conversation for the verified pair. All conversations also exposes existing inbox-only messages and replies. Direct history is never added to project state. | Browser | 34 · MSG-01, MSG-03 |
| Watch, mention or react | Client · Messages have unread markers, mentions, reactions and replies. | All conversations uses Portal’s existing watch, reaction, bookmark, mention, attachment and read controls. Red counts follow unread messages and Portal updates. Workspace alerts have independent dismissal. Browser-only preferences and reactions retain their existing storage limits. | Code | 35–37 · MSG-01, MSG-04 |
| Open a General document | Live · The live Modules directory distinguishes General, project and department locations. | General and browser-only department documents keep their own data. Listing a local document under a project does not upload it, publish its comments or create shared task records. | Separate | 19 · MSG-03 |
| Link a saved file or delivery | Client · A discussion can carry a media reference. The linked work retains context for review. | Existing Portal actions attach a permitted file revision to a task, discussion or submission. Tests cover pinned takes and revoked access. New uploads and physical media playback were outside the sample run. | Tests | 35, 53 · FILE-01–02, CRE-05 |

## Remaining limits

**Channel audience.** Project labels are filters. Team copies are explicit and limited to the author’s eligible project posts. There is no automatic forwarding. Team feeds and live task lists can show only what the current account can read. A hidden record must stay hidden even if someone knows its ID.

**Private conversations.** All conversations opens the signed-in account’s inbox. The Studio project feed remains separate from private history. Read, watch and reaction behavior follows the existing Portal controls. Shared edit and deletion history, synchronized personal preferences and independent delivery receipts need backend support.

**Links and retries.** Exact IDs take priority. When the two views expose different IDs, the adapter checks aligned history or an unambiguous time, author and text match. Conflicting rows remain ungrouped. Raw exports may include the relative card link. A deleted card can leave a historical post. The older board document keeps original fields, but flattened notes, lists and comments do not reproduce every legacy layout, rotation, connector or editing control.

**Delivery guarantees.** A document save and a project share remain separate. Failed shares can be retried in the same open editor tab. The local fixture verified a dropped response after acceptance and a retry without duplication. A durable outbox, dispatch with all browsers closed, delivery across separate devices and production concurrency remain unverified. Local General files stay in browser storage.

## Acceptance checks

Use two sample accounts, A and B, with access to one disposable project. Keep an unrelated project and a third account for negative checks.

1. **Cutroom dock.** Send as A. Reply in project Messages as B. Open the thread as A, respond again and refresh. Expect one root, ordered replies and the original task or source.

2. **Cutroom card.** Write an item-only note. Select a destination and write a second note. B must see only the second in Messages. Follow its link, reply on both sides, then clear Post to. Confirm a further reply stays on the item and the two earlier replies remain in QBoard.

3. **SceneFlow.** Share a shot from the timeline. Open it as B and verify shot, take, timestamp and account. Separately check a nonzero range, a copied-only moment, an invalid channel, a changed take and a missing file.

4. **Feedback.** Exclude drafts and other authors from automatic clip dispatch. Check one millisecond before the hour and at the hour. Exercise immediate and manual delivery, grouped selection, reconnect and an already linked item. Verify one task per intended item.

5. **Project Mood board.** Open an existing card in a project Mood board under Cutroom → Individual files. Post a board-only note and then share a second note. Follow the source, reply in Messages, reopen the card and choose Project Messages to respond. Expect one root, the correct card, replies in both directions and Board only on each fresh open. Simulate a lost response and verify that Retry sharing keeps one root.

6. **Visibility.** Filter by each linked module and editor thread. Verify the root stays with a matching reply. Confirm a third account outside the project cannot see its posts. Test private conversations separately from project messages. Never substitute a project post when a private target is unavailable.

7. **Production links.** Link an item to an existing task, open its source, change a permitted assignment, and verify the original task ID. Publish, move and clear a shot or panel call. Confirm exactly one current call until it is removed. Repeat with a saved file revision after a newer take exists.

## Evidence and scope

**Active reference.** The active [Studio Desk website](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/) reported v72. The deployment revision was 48bd4a5363b7707997f75566ee70b0cfcbed3d90, also identified in portal/studio/README.md. The [published client](https://kazi-house-studio-desk.kazihouse123.chatgpt.site/app.js?v=72.0) shows channel matching and routing near lines 2000–2011, feedback timing near 3064–3071 and 3260–3298, editor posting and item history near 3444–3455 and 3608–3855, and task and shot changes near 4056–4099.

**Portal comparison.** The starting inventory in docs/context/FEATURES.md compares NAS 70.1 with the KHP Portal 4.2 handoff. Its 58 present groups and three backend-only groups are broad workflow counts. The active v72 check asks what happens after each action. The original PRD covered conversations, linked work and exact creative sources. MSG-04 and CRE-07 now specify the missing interaction rules.

**Local implementation.** See portal/module-threads.mjs, portal/conversation-list.mjs, portal/message-tools.jsx, portal/studio/pages.jsx, portal/studio/host.js, portal/studio/mood-file.mjs, portal/studio/delivery.mjs, portal/studio/source/src/connected.js, portal/studio/source/src/suite.js and the writer’s ItemDiscussion.tsx. The existing service mappings in portal/studio/records.mjs are unchanged.

**Verification.** The browser checks used two sample identities on one isolated origin. The active site was inspected without posting or editing content. Automated coverage includes portal/frontend-tests/desk.e2e.mjs, portal/module-integration.test.mjs, portal/conversation-list.test.mjs, portal/module-threads.test.mjs, portal/studio.test.mjs, portal/creative-links.test.mjs, portal/production.test.mjs and portal/notifications.test.mjs. The acceptance list also includes follow-up cases. It is not a record of live production tests.
