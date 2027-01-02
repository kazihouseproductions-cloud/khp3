# Registered browser operations

FastAPI registers **314 of 314** cataloged browser HTTP operations. **0** have no public handler.
This report compares operation ID, method and path. A registered route may support only some fields, actions or screens. See [tested behavior and limitations](IMPLEMENTATION-STATUS.md).

The WebSocket, private health probes and two private collector endpoints are outside this count. The collector is absent from the public schema.

| API catalog | Registered | Planned | Remaining |
| --- | ---: | ---: | ---: |
| [ACCESS](API-ACCESS.md) | 64 | 64 | 0 |
| [WORK](API-WORK.md) | 96 | 96 | 0 |
| [STUDIO](API-STUDIO.md) | 60 | 60 | 0 |
| [OFFICE](API-OFFICE.md) | 47 | 47 | 0 |
| [FILES](API-FILES.md) | 47 | 47 | 0 |

Regenerate from the backend directory with `python catalog.py` after updating the catalogs or public schema.

## ACCESS

| Operation | Browser route | Registration |
| --- | --- | --- |
| `getSession` | `GET /api/v1/session` | Registered |
| `signIn` | `POST /api/v1/session/login` | Registered |
| `replaceInitialPassword` | `POST /api/v1/session/initial-password` | Registered |
| `signOut` | `POST /api/v1/session/logout` | Registered |
| `listSessions` | `GET /api/v1/me/sessions` | Registered |
| `openDeviceJournal` | `POST /api/v1/me/device-journal` | Registered |
| `closeSession` | `DELETE /api/v1/me/sessions/{session}` | Registered |
| `closeOtherSessions` | `POST /api/v1/me/sessions/close-others` | Registered |
| `changePassword` | `POST /api/v1/me/password` | Registered |
| `changeUsername` | `POST /api/v1/me/username` | Registered |
| `bootstrap` | `GET /api/v1/bootstrap` | Registered |
| `getHome` | `GET /api/v1/home` | Registered |
| `searchPortal` | `POST /api/v1/search` | Registered |
| `resolveLink` | `POST /api/v1/links/resolve` | Registered |
| `getPreferences` | `GET /api/v1/me/preferences` | Registered |
| `savePreferences` | `PATCH /api/v1/me/preferences` | Registered |
| `getRecents` | `GET /api/v1/me/recents` | Registered |
| `recordRecent` | `POST /api/v1/me/recents` | Registered |
| `getReceipt` | `GET /api/v1/receipts/{request_id}` | Registered |
| `getChanges` | `GET /api/v1/changes` | Registered |
| `createLiveTicket` | `POST /api/v1/live-tickets` | Registered |
| `getProfile` | `GET /api/v1/me` | Registered |
| `editProfile` | `PATCH /api/v1/me` | Registered |
| `listMembers` | `GET /api/v1/members` | Registered |
| `getMember` | `GET /api/v1/members/{person}` | Registered |
| `getMemberWork` | `GET /api/v1/members/{person}/tasks` | Registered |
| `listDivisions` | `GET /api/v1/divisions` | Registered |
| `getDivision` | `GET /api/v1/divisions/{division}` | Registered |
| `getProjectPeople` | `GET /api/v1/projects/{project}/people` | Registered |
| `listAccounts` | `GET /api/v1/admin/accounts` | Registered |
| `getAccount` | `GET /api/v1/admin/accounts/{person}` | Registered |
| `issueTemporaryPassword` | `POST /api/v1/admin/accounts/{person}/temporary-password` | Registered |
| `getOrganization` | `GET /api/v1/admin/organization` | Registered |
| `listRoles` | `GET /api/v1/admin/roles` | Registered |
| `getProjectAccess` | `GET /api/v1/projects/{project}/access` | Registered |
| `previewAccess` | `POST /api/v1/access-reviews` | Registered |
| `confirmAccess` | `POST /api/v1/access-reviews/{review}/confirm` | Registered |
| `listAudit` | `GET /api/v1/admin/audit` | Registered |
| `listProjects` | `GET /api/v1/projects` | Registered |
| `getProject` | `GET /api/v1/projects/{project}` | Registered |
| `previewProject` | `POST /api/v1/project-reviews` | Registered |
| `confirmProject` | `POST /api/v1/project-reviews/{review}/confirm` | Registered |
| `getBrief` | `GET /api/v1/projects/{project}/brief` | Registered |
| `publishBrief` | `POST /api/v1/projects/{project}/brief/versions` | Registered |
| `getWorkflow` | `GET /api/v1/projects/{project}/workflow` | Registered |
| `saveWorkflow` | `PUT /api/v1/projects/{project}/workflow` | Registered |
| `getTools` | `GET /api/v1/projects/{project}/tools` | Registered |
| `listSpaces` | `GET /api/v1/spaces` | Registered |
| `getSpace` | `GET /api/v1/spaces/{space}` | Registered |
| `saveDivisionDetails` | `PUT /api/v1/divisions/{division}/details` | Registered |
| `orderPeople` | `PUT /api/v1/spaces/{space}/people-order` | Registered |
| `listEntries` | `GET /api/v1/spaces/{space}/entries` | Registered |
| `createEntry` | `POST /api/v1/spaces/{space}/entries` | Registered |
| `commentOnEntry` | `POST /api/v1/entries/{entry}/comments` | Registered |
| `editEntry` | `PATCH /api/v1/entries/{entry}` | Registered |
| `moveEntries` | `POST /api/v1/spaces/{space}/entry-moves` | Registered |
| `getLayout` | `GET /api/v1/spaces/{space}/layout` | Registered |
| `saveLayout` | `PUT /api/v1/spaces/{space}/layout` | Registered |
| `getOrgChart` | `GET /api/v1/spaces/{space}/org-chart` | Registered |
| `saveOrgChart` | `PUT /api/v1/spaces/{space}/org-chart` | Registered |
| `listRecycled` | `GET /api/v1/spaces/{space}/recycle-bin` | Registered |
| `listRecycledProjects` | `GET /api/v1/admin/recycled-projects` | Registered |
| `recycleItem` | `POST /api/v1/spaces/{space}/recycle-bin` | Registered |
| `restoreItem` | `POST /api/v1/spaces/{space}/recycle-bin/{item}/restore` | Registered |

## WORK

| Operation | Browser route | Registration |
| --- | --- | --- |
| `listTasks` | `GET /api/v1/tasks` | Registered |
| `getTask` | `GET /api/v1/tasks/{task}` | Registered |
| `getTaskOptions` | `GET /api/v1/spaces/{space}/task-options` | Registered |
| `createTask` | `POST /api/v1/spaces/{space}/tasks` | Registered |
| `saveTaskPlan` | `PUT /api/v1/tasks/{task}/production-plan` | Registered |
| `editTask` | `PATCH /api/v1/tasks/{task}` | Registered |
| `getTaskHistory` | `GET /api/v1/tasks/{task}/history` | Registered |
| `setAssignment` | `PUT /api/v1/tasks/{task}/assignment` | Registered |
| `setTaskLinks` | `PUT /api/v1/tasks/{task}/relationships` | Registered |
| `setTaskReferences` | `PUT /api/v1/tasks/{task}/references` | Registered |
| `moveTask` | `POST /api/v1/tasks/{task}/moves` | Registered |
| `addChecklistItem` | `POST /api/v1/tasks/{task}/checklist` | Registered |
| `editChecklistItem` | `PATCH /api/v1/tasks/{task}/checklist/{item}` | Registered |
| `orderChecklist` | `PUT /api/v1/tasks/{task}/checklist-order` | Registered |
| `removeChecklistItem` | `DELETE /api/v1/tasks/{task}/checklist/{item}` | Registered |
| `listDrafts` | `GET /api/v1/drafts` | Registered |
| `createDraft` | `POST /api/v1/drafts` | Registered |
| `editDraft` | `PATCH /api/v1/drafts/{draft}` | Registered |
| `shareDraft` | `POST /api/v1/drafts/{draft}/triage` | Registered |
| `consumeDraft` | `POST /api/v1/drafts/{draft}/tasks` | Registered |
| `discardDraft` | `DELETE /api/v1/drafts/{draft}` | Registered |
| `getReviewQueue` | `GET /api/v1/reviews` | Registered |
| `createHandoff` | `POST /api/v1/tasks/{task}/handoffs` | Registered |
| `decideHandoff` | `POST /api/v1/handoffs/{handoff}/decision` | Registered |
| `requestReview` | `POST /api/v1/tasks/{task}/reviews` | Registered |
| `decideReview` | `POST /api/v1/reviews/{review}/decision` | Registered |
| `listDelegations` | `GET /api/v1/projects/{project}/delegations` | Registered |
| `createDelegation` | `POST /api/v1/projects/{project}/delegations` | Registered |
| `endDelegation` | `POST /api/v1/delegations/{delegation}/end` | Registered |
| `requestExtension` | `POST /api/v1/tasks/{task}/extensions` | Registered |
| `withdrawExtension` | `POST /api/v1/extensions/{extension}/withdraw` | Registered |
| `decideExtension` | `POST /api/v1/extensions/{extension}/decision` | Registered |
| `listDeliveries` | `GET /api/v1/tasks/{task}/deliveries` | Registered |
| `submitDelivery` | `POST /api/v1/tasks/{task}/deliveries` | Registered |
| `decideDelivery` | `POST /api/v1/deliveries/{round}/decision` | Registered |
| `completeTask` | `POST /api/v1/tasks/{task}/complete` | Registered |
| `reopenTask` | `POST /api/v1/tasks/{task}/reopen` | Registered |
| `listPlans` | `GET /api/v1/spaces/{space}/plans` | Registered |
| `createPlan` | `POST /api/v1/spaces/{space}/plans` | Registered |
| `getPlan` | `GET /api/v1/plans/{plan}` | Registered |
| `editPlan` | `PATCH /api/v1/plans/{plan}` | Registered |
| `reviewPlan` | `POST /api/v1/plans/{plan}/reviews` | Registered |
| `publishPlan` | `POST /api/v1/plans/{plan}/publish` | Registered |
| `getMyDesk` | `GET /api/v1/me/dashboard` | Registered |
| `getSupervision` | `GET /api/v1/supervision` | Registered |
| `getProduction` | `GET /api/v1/spaces/{space}/production` | Registered |
| `getGallery` | `GET /api/v1/projects/{project}/gallery` | Registered |
| `addGalleryItem` | `POST /api/v1/projects/{project}/gallery` | Registered |
| `editGalleryItem` | `PATCH /api/v1/projects/{project}/gallery/{item}` | Registered |
| `listCredits` | `GET /api/v1/projects/{project}/credits` | Registered |
| `saveCredits` | `PUT /api/v1/projects/{project}/credits` | Registered |
| `getCalendar` | `GET /api/v1/calendar` | Registered |
| `listPersonalMarkers` | `GET /api/v1/me/markers` | Registered |
| `listCalendars` | `GET /api/v1/calendars` | Registered |
| `createCalendar` | `POST /api/v1/spaces/{space}/calendars` | Registered |
| `editCalendar` | `PATCH /api/v1/calendars/{calendar}` | Registered |
| `createMarker` | `POST /api/v1/calendars/{calendar}/markers` | Registered |
| `createPersonalMarker` | `POST /api/v1/spaces/{space}/markers` | Registered |
| `editMarker` | `PATCH /api/v1/markers/{marker}` | Registered |
| `removeMarker` | `DELETE /api/v1/markers/{marker}` | Registered |
| `setReminderState` | `PUT /api/v1/markers/{marker}/reminder` | Registered |
| `rescheduleTask` | `POST /api/v1/tasks/{task}/schedule` | Registered |
| `listShootCalls` | `GET /api/v1/documents/{document}/shoot-calls` | Registered |
| `saveShootCall` | `PUT /api/v1/documents/{document}/shoot-calls/{subject}` | Registered |
| `cancelShootCall` | `DELETE /api/v1/documents/{document}/shoot-calls/{subject}` | Registered |
| `listBoards` | `GET /api/v1/me/boards` | Registered |
| `createBoard` | `POST /api/v1/me/boards` | Registered |
| `getBoard` | `GET /api/v1/me/boards/{board}` | Registered |
| `editBoard` | `PATCH /api/v1/me/boards/{board}` | Registered |
| `listConversations` | `GET /api/v1/conversations` | Registered |
| `getOrCreateDirect` | `POST /api/v1/conversations/direct` | Registered |
| `getConversation` | `GET /api/v1/conversations/{conversation}` | Registered |
| `listMessages` | `GET /api/v1/conversations/{conversation}/messages` | Registered |
| `sendMessage` | `POST /api/v1/conversations/{conversation}/messages` | Registered |
| `editMessage` | `PATCH /api/v1/messages/{message}` | Registered |
| `retractMessage` | `POST /api/v1/messages/{message}/retract` | Registered |
| `readMessages` | `POST /api/v1/conversations/{conversation}/read` | Registered |
| `convertMessage` | `POST /api/v1/messages/{message}/tasks` | Registered |
| `reactToMessage` | `PUT /api/v1/messages/{message}/reaction` | Registered |
| `listConversationFiles` | `GET /api/v1/conversations/{conversation}/files` | Registered |
| `getSavedItems` | `GET /api/v1/me/saved-items` | Registered |
| `setSavedItem` | `PUT /api/v1/me/saved-items/{kind}/{item}` | Registered |
| `getSubscriptions` | `GET /api/v1/me/subscriptions` | Registered |
| `createProjectRoute` | `PUT /api/v1/project-routes/{route}` | Registered |
| `removeProjectRoute` | `DELETE /api/v1/project-routes/{route}` | Registered |
| `saveSubscription` | `PUT /api/v1/me/subscriptions/{subscription}` | Registered |
| `removeSubscription` | `DELETE /api/v1/me/subscriptions/{subscription}` | Registered |
| `getDiscussion` | `GET /api/v1/discussions/{discussion}` | Registered |
| `startDiscussion` | `POST /api/v1/discussions` | Registered |
| `addComment` | `POST /api/v1/discussions/{discussion}/comments` | Registered |
| `resolveComment` | `POST /api/v1/comments/{comment}/resolution` | Registered |
| `publishComment` | `POST /api/v1/comments/{comment}/deliveries` | Registered |
| `listNotifications` | `GET /api/v1/notifications` | Registered |
| `markNotifications` | `POST /api/v1/notifications/read` | Registered |
| `dismissNotification` | `POST /api/v1/notifications/{notification}/dismiss` | Registered |
| `saveAlertSettings` | `PUT /api/v1/me/alert-settings` | Registered |

## STUDIO

| Operation | Browser route | Registration |
| --- | --- | --- |
| `listDocuments` | `GET /api/v1/documents` | Registered |
| `listGroups` | `GET /api/v1/spaces/{space}/document-groups` | Registered |
| `createGroup` | `POST /api/v1/spaces/{space}/document-groups` | Registered |
| `getGroup` | `GET /api/v1/document-groups/{group}` | Registered |
| `editGroup` | `PATCH /api/v1/document-groups/{group}` | Registered |
| `createDocument` | `POST /api/v1/spaces/{space}/documents` | Registered |
| `getDocument` | `GET /api/v1/documents/{document}` | Registered |
| `getDocumentContent` | `GET /api/v1/documents/{document_id}/content` | Registered |
| `getCheckpoint` | `GET /api/v1/documents/{document}/checkpoints/{checkpoint}` | Registered |
| `listRevisions` | `GET /api/v1/documents/{document}/revisions` | Registered |
| `getRevision` | `GET /api/v1/documents/{document}/revisions/{revision}` | Registered |
| `getValueHistory` | `GET /api/v1/documents/{document}/history` | Registered |
| `saveRevision` | `POST /api/v1/documents/{document}/revisions` | Registered |
| `publishRevision` | `POST /api/v1/documents/{document}/publications` | Registered |
| `withdrawPublication` | `POST /api/v1/publications/{publication}/withdraw` | Registered |
| `copyDocument` | `POST /api/v1/documents/{document}/copies` | Registered |
| `setDocumentProject` | `PUT /api/v1/documents/{document}/project` | Registered |
| `editDocumentInfo` | `PATCH /api/v1/documents/{document}` | Registered |
| `listPictureSources` | `GET /api/v1/projects/{project}/picture-sources` | Registered |
| `listPictureBreakdowns` | `GET /api/v1/projects/{project}/picture-breakdowns` | Registered |
| `savePictureBreakdown` | `PUT /api/v1/files/{file}/versions/{version}/breakdown` | Registered |
| `listSources` | `GET /api/v1/documents/{document}/sources` | Registered |
| `getSource` | `GET /api/v1/documents/{document}/sources/{source}` | Registered |
| `createSelection` | `POST /api/v1/documents/{document}/selections` | Registered |
| `getSelection` | `GET /api/v1/selections/{selection}` | Registered |
| `listConnectionSources` | `GET /api/v1/projects/{project}/connection-sources` | Registered |
| `listConnections` | `GET /api/v1/projects/{project}/connections` | Registered |
| `createConnection` | `POST /api/v1/projects/{project}/connections` | Registered |
| `editConnection` | `PATCH /api/v1/connections/{connection}` | Registered |
| `removeConnection` | `DELETE /api/v1/connections/{connection}` | Registered |
| `listBindings` | `GET /api/v1/documents/{document}/media` | Registered |
| `bindMedia` | `POST /api/v1/documents/{document}/media-bindings` | Registered |
| `createTake` | `POST /api/v1/documents/{document}/clips/{clip}/takes` | Registered |
| `listSourceWork` | `GET /api/v1/documents/{document}/work-links` | Registered |
| `previewSourceWork` | `POST /api/v1/documents/{document}/work-reviews` | Registered |
| `previewProductionWork` | `POST /api/v1/production/work-reviews` | Registered |
| `undoPictureWork` | `POST /api/v1/production/work-reviews/{review}/undo` | Registered |
| `commitProductionWork` | `POST /api/v1/production/work-reviews/{review}/confirm` | Registered |
| `commitSourceWork` | `POST /api/v1/work-reviews/{review}/confirm` | Registered |
| `checkMediaExport` | `POST /api/v1/documents/{document}/media-export-check` | Registered |
| `listFeedback` | `GET /api/v1/documents/{document}/feedback` | Registered |
| `createFeedback` | `POST /api/v1/documents/{document}/feedback` | Registered |
| `editFeedback` | `PATCH /api/v1/feedback/{feedback}` | Registered |
| `setFeedbackStatus` | `POST /api/v1/feedback/{feedback}/status` | Registered |
| `removeFeedback` | `POST /api/v1/feedback/{feedback}/remove` | Registered |
| `replyFeedback` | `POST /api/v1/feedback/{feedback}/replies` | Registered |
| `setDispatchPolicy` | `PUT /api/v1/documents/{document}/dispatch-policy` | Registered |
| `publishFeedback` | `POST /api/v1/feedback/{feedback}/publish` | Registered |
| `dispatchFeedback` | `POST /api/v1/feedback/{feedback}/dispatch` | Registered |
| `cancelDispatch` | `POST /api/v1/feedback/{feedback}/cancel-dispatch` | Registered |
| `listPendingCorrections` | `GET /api/v1/documents/{document}/pending-corrections` | Registered |
| `getDispatch` | `GET /api/v1/feedback/{feedback}/dispatch` | Registered |
| `getAiCapabilities` | `GET /api/v1/ai/capabilities` | Registered |
| `askAssistant` | `POST /api/v1/ai/ask` | Registered |
| `askGeneralChat` | `POST /api/v1/ai/chat` | Registered |
| `previewAiAction` | `POST /api/v1/ai/proposals` | Registered |
| `confirmAiAction` | `POST /api/v1/ai/proposals/{id}/confirm` | Registered |
| `getAiPreferences` | `GET /api/v1/ai/preferences` | Registered |
| `generateImage` | `POST /api/v1/ai/boards/{board}/nodes/{node}/generations` | Registered |
| `getGeneration` | `GET /api/v1/ai/generations/{id}` | Registered |

## OFFICE

| Operation | Browser route | Registration |
| --- | --- | --- |
| `listPlannedShifts` | `GET /api/v1/planned-shifts` | Registered |
| `saveShiftPlan` | `PUT /api/v1/divisions/{division}/shift-plans/{week}` | Registered |
| `getShiftChanges` | `GET /api/v1/divisions/{division}/members/{person}/shift-changes` | Registered |
| `listStaffNotes` | `GET /api/v1/divisions/{division}/members/{person}/notes` | Registered |
| `addStaffNote` | `POST /api/v1/divisions/{division}/members/{person}/notes` | Registered |
| `getRequestRoutes` | `GET /api/v1/me/request-routes` | Registered |
| `listCases` | `GET /api/v1/cases` | Registered |
| `previewCase` | `POST /api/v1/case-reviews` | Registered |
| `submitCase` | `POST /api/v1/case-reviews/{review}/confirm` | Registered |
| `getCase` | `GET /api/v1/cases/{case}` | Registered |
| `replyToCase` | `POST /api/v1/cases/{case}/replies` | Registered |
| `transitionCase` | `POST /api/v1/cases/{case}/transitions` | Registered |
| `getPerformance` | `GET /api/v1/performance/{person}` | Registered |
| `comparePerformance` | `POST /api/v1/performance/comparisons` | Registered |
| `recordRating` | `POST /api/v1/performance/{person}/ratings` | Registered |
| `adjustFinalScore` | `POST /api/v1/tasks/{task}/final-score` | Registered |
| `adjustScore` | `POST /api/v1/tasks/{task}/score-adjustments` | Registered |
| `getMyAttendance` | `GET /api/v1/me/attendance` | Registered |
| `recordWfh` | `POST /api/v1/me/attendance/wfh` | Registered |
| `getAttendanceSummary` | `GET /api/v1/attendance/summaries/{person}` | Registered |
| `monitorAttendance` | `GET /api/v1/attendance/shifts` | Registered |
| `getReaderRecords` | `GET /api/v1/admin/attendance/reader-records` | Registered |
| `getReaderHealth` | `GET /api/v1/attendance/readers` | Registered |
| `queueReaderSync` | `POST /api/v1/admin/readers/{reader}/sync-requests` | Registered |
| `searchReaderEvidence` | `POST /api/v1/admin/attendance/review` | Registered |
| `listReaderRuns` | `GET /api/v1/admin/readers/{reader}/runs` | Registered |
| `previewAttendanceChange` | `POST /api/v1/admin/attendance/reviews` | Registered |
| `confirmAttendanceChange` | `POST /api/v1/admin/attendance/reviews/{review}/confirm` | Registered |
| `getCostSummary` | `GET /api/v1/projects/{project}/cost-summary` | Registered |
| `getProjectLedger` | `GET /api/v1/projects/{project}/ledger` | Registered |
| `listOwnClaims` | `GET /api/v1/me/expense-claims` | Registered |
| `submitClaim` | `POST /api/v1/projects/{project}/claims` | Registered |
| `getClaim` | `GET /api/v1/claims/{claim}` | Registered |
| `decideClaim` | `POST /api/v1/claims/{claim}/decision` | Registered |
| `setBudget` | `PUT /api/v1/projects/{project}/budget` | Registered |
| `requestBudget` | `POST /api/v1/projects/{project}/budget-requests` | Registered |
| `listBudgetRequests` | `GET /api/v1/projects/{project}/budget-requests` | Registered |
| `decideBudget` | `POST /api/v1/budget-requests/{request}/decision` | Registered |
| `setEstimate` | `PUT /api/v1/projects/{project}/estimates/{subject}` | Registered |
| `getLaborRates` | `GET /api/v1/projects/{project}/rates` | Registered |
| `addLaborRate` | `POST /api/v1/projects/{project}/rates` | Registered |
| `postLabor` | `POST /api/v1/projects/{project}/labor` | Registered |
| `reverseLedgerEntry` | `POST /api/v1/projects/{project}/ledger/{entry}/reversals` | Registered |
| `getCashbook` | `GET /api/v1/cashbook` | Registered |
| `postCashEntry` | `POST /api/v1/cashbook/entries` | Registered |
| `voidCashEntry` | `POST /api/v1/cashbook/entries/{entry}/void` | Registered |
| `exportCashbook` | `POST /api/v1/cashbook/exports` | Registered |

## FILES

| Operation | Browser route | Registration |
| --- | --- | --- |
| `startUpload` | `POST /api/v1/uploads` | Registered |
| `getUploadOptions` | `OPTIONS /api/v1/uploads/{id}/content` | Registered |
| `headUpload` | `HEAD /api/v1/uploads/{id}/content` | Registered |
| `appendUpload` | `PATCH /api/v1/uploads/{id}/content` | Registered |
| `getUpload` | `GET /api/v1/uploads/{id}` | Registered |
| `completeUpload` | `POST /api/v1/uploads/{id}/complete` | Registered |
| `cancelUpload` | `DELETE /api/v1/uploads/{id}` | Registered |
| `listTransfers` | `GET /api/v1/me/transfers` | Registered |
| `getFile` | `GET /api/v1/files/{file}` | Registered |
| `listFileVersions` | `GET /api/v1/files/{file}/versions` | Registered |
| `listFilePlacements` | `GET /api/v1/files/{file}/versions/{version}/placements` | Registered |
| `getFileVersion` | `GET /api/v1/files/{file}/versions/{version}` | Registered |
| `headFileContent` | `HEAD /api/v1/files/{file}/versions/{version}/content` | Registered |
| `readFileContent` | `GET /api/v1/files/{file}/versions/{version}/content` | Registered |
| `createImageSequence` | `POST /api/v1/spaces/{space}/image-sequences` | Registered |
| `listResources` | `GET /api/v1/resources` | Registered |
| `listLibrary` | `GET /api/v1/library` | Registered |
| `createLibraryItem` | `POST /api/v1/spaces/{space}/library-items` | Registered |
| `editLibraryItem` | `PATCH /api/v1/library-items/{item}` | Registered |
| `linkResource` | `POST /api/v1/spaces/{space}/resource-links` | Registered |
| `listCollections` | `GET /api/v1/spaces/{space}/collections` | Registered |
| `createCollection` | `POST /api/v1/spaces/{space}/collections` | Registered |
| `updateCollection` | `PUT /api/v1/collections/{collection}` | Registered |
| `setFileVote` | `PUT /api/v1/files/{file}/versions/{version}/vote` | Registered |
| `getWorkingChanges` | `GET /api/v1/admin/working-folders/{folder}/changes` | Registered |
| `resolveWorkingChange` | `POST /api/v1/admin/working-changes/{change}/resolution` | Registered |
| `createPlaybackPlan` | `POST /api/v1/documents/{document}/playback-plans` | Registered |
| `getPlaybackManifest` | `GET /api/v1/playback-plans/{plan}/manifest` | Registered |
| `getPlaybackSection` | `GET /api/v1/playback-plans/{plan}/sections/{section}/content` | Registered |
| `headPlaybackSection` | `HEAD /api/v1/playback-plans/{plan}/sections/{section}/content` | Registered |
| `prepareSequence` | `POST /api/v1/playback-plans/{plan}/preparations` | Registered |
| `getPreparation` | `GET /api/v1/preparations/{preparation}` | Registered |
| `cancelPreparation` | `DELETE /api/v1/preparations/{preparation}` | Registered |
| `previewBatch` | `POST /api/v1/batches` | Registered |
| `getBatch` | `GET /api/v1/batches/{batch}` | Registered |
| `correctBatch` | `PATCH /api/v1/batches/{batch}` | Registered |
| `commitBatch` | `POST /api/v1/batches/{batch}/confirm` | Registered |
| `discardBatch` | `DELETE /api/v1/batches/{batch}` | Registered |
| `previewUndo` | `POST /api/v1/undo-reviews` | Registered |
| `confirmUndo` | `POST /api/v1/undo-reviews/{review}/confirm` | Registered |
| `previewExport` | `POST /api/v1/export-reviews` | Registered |
| `createExport` | `POST /api/v1/export-reviews/{review}/confirm` | Registered |
| `getExport` | `GET /api/v1/exports/{export}` | Registered |
| `getJob` | `GET /api/v1/jobs/{job}` | Registered |
| `getServiceStatus` | `GET /api/v1/admin/status` | Registered |
| `listFailedJobs` | `GET /api/v1/admin/jobs` | Registered |
| `retryJob` | `POST /api/v1/admin/jobs/{job}/retry` | Registered |
