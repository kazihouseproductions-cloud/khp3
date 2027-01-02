# KHP PORTAL · How to verify this handoff

For the connected FastAPI client use the [backend verification commands](backend/README.md#local-verification) and [Docker rehearsal](deploy/khp3/README.md#rehearse-locally). The tests use synthetic identities, an isolated PostgreSQL cluster and a separate opt-in HTTPS browser check. See the [evidence and remaining checks](docs/backend/IMPLEMENTATION-STATUS.md) before assessing readiness. The historical checksum check already reported a changed `.gitignore` before backend implementation. Do not regenerate the reference manifest to make a modified checkout pass.

Run the separate [search and journal rehearsal](deploy/khp3/README.md#integrated-search-and-key-recovery) and [physical database recovery check](deploy/khp3/README.md#physical-database-recovery) with disposable Linux containers. These checks have no NAS mounts or real model dependencies.

For current work, see [KHP3 frontend checks](docs/context/TESTING.md#khp3-frontend-checks) and [screen coverage](docs/qa/frontend-readiness.md). Run `npm run preview:access` and `node portal/frontend-tests/access.e2e.mjs` for the isolated KHP3 screens. The original package manifest and protected Node invitation tests below describe the reference handoff.

Run from the extracted folder beside the root package.json. The verification command compares packaged files to SHA256SUMS.txt. Run it before making changes. It ignores additional files such as a newly created store.

| Command | Expected behavior |
| --- | --- |
| `node scripts/verify-handoff.mjs` | All original files match the manifest. |
| `node scripts/portal-smoke.mjs --preview` | The bundled server and editors work before installing dependencies. |
| `npm run setup` | Install the two locked dependency trees. |
| `npm run build` | Compile the Portal UI, Moodboard, SceneFlow, Storyboard and Cutroom bundles without opening a data store. |
| `npm run lint` | Check the Portal shell, modals, local editor bridges, services and tests for undeclared variables. |
| `npm test` | Run the Portal domain suite on new fixtures. |
| `npm run test:http` | Start a fresh source server, exercise five HTTP groups and stop. |
| `node scripts/portal-service-smoke.mjs` | Exercise invitations, session isolation, onboarding, revisions, reader ingestion, WFH, private finance and a restored store. |
| `python -B deploy/collector/test_collector.py` | Exercise a fake reader, Dhaka time, incomplete reads and queue replay. No device is contacted. |
| `node scripts/portal-service-smoke.mjs --worker` | Send a synthetic Python punch pair through the private HTTP interface and verify both the server and queue. The Python executable must be on PATH. |
| `python -B scripts/portal-runtime-check.py` | Launch the protected service from just the files specified by the Dockerfile. |
| `npm run sample -- lk` | Print Lina's scoped view from fixtures. |
| `npm start` | Rebuild the UI and serve on this computer. Stop with Ctrl+C. |

The two smoke runs each use a new temporary folder, random port and separate cookie jars. They cover Studio documents, linked media and access, sessions and unchanged polling, upload replay and stale revisions, mentions and editor conflicts, and administrative review with revocation. These are local checks. A staging environment needs independent integration, browser, concurrency and recovery tests.

## Manual walkthrough

1. Open Projects as Tariq. Expand a branch, inspect its indicators, open all notifications and return. Collapse the navigation and confirm the Projects icon stays centered.
2. Open Head, customize a panel and save. Check the Directory and Breakdown views. Link a task to an image area. Return to that version from task detail.
3. Open the same project as Nadia. Follow a Moodboard reference, then edit a test scene in Cutroom. Open a Storyboard panel and the SceneFlow timeline. Check that a shared selection reopens at the intended item after refresh.
4. Submit a file revision, request changes as a manager, submit the next version and approve it. Check that the earlier delivery still opens its own bytes and that the task appears once in Calendar.
5. Compare Lina’s project tree, file access, search and division rosters with Tariq’s. Confirm a link to Head discloses no Head material to Lina.
6. Open a division calendar and change a scheduled shift in the demo. Verify that a schedule creates no punch. A check-in from the app creates WFH. The simulated device starts a Studio shift.
7. Open a project conversation after scrolling the chat list. Switch conversations and confirm the list keeps its place. Attach a file in a shared project and follow it back from the post.
8. Review a private report with its assigned reviewer. Check that the department thread, unrelated supervisors and shared boards do not disclose the report text.

9. Add an artist to Animation, choose a supervisor, then change their name, position and access role independently. Check the review and the saved person under Division → People. A department listing alone grants no private project.
10. Compare Profile → My team with a contributor view. Confirm that an unrated employee has no score and that an exempt freelancer sees their own delivery rating. An unrelated colleague should see neither private metric.
11. On the admin sample, assign Mayapur PIN 9201 to an eligible test user. Confirm the unresolved direction, review it, enter a reason and check History. Undo it through Resolved. Verify a WFH check-in and check-out from Samiul's sample.
12. As Towsif, add an expense of BDT 1,200.50. Confirm the filtered net, download a CSV if desired, then void the test entry with a reason. Check that an admin opening the same route gets no records.
13. In Project → People → Manage members search by name and position. Verify a miss shows a helpful message. Clear it, check a member, save and reopen. In a disposable test tree, restore a deleted root from Projects → Trash. Check that the restore dialog is independent of the roster.
14. Test the protected service separately. An empty admin account starts at Projects with setup guidance. Verify an activated account cannot switch identity by changing the URL. Sign out and check that a saved media URL no longer opens.

## Review evidence for 4.2

On Windows with Node 24.7, the original 4.1 manifest matched 822 files. Its 93 tests formed the baseline. The revised suite has 107 Node tests and four Python worker tests. In Chrome, 24 destinations were exercised at 390 × 844 and 1280 × 800 with no page-level horizontal overflow. The revised six-phase project wizard, profile rename, Admin create and edit, department roster, manual direction confirmation, audit trail, WFH pair, cashbook access, and four editor return paths were checked using disposable data. A direct Storyboard selection opened the second panel. A separate synthetic queue of 16,053 unresolved punches returned only 50 per review page.

The hardware, Docker daemon, Synology reverse proxy, DNS, TLS, enrollment of real staff, Mac launcher and production load remain for site acceptance. The runtime check exercises the copied application files. It does not build or start containers.

Use the [PRD release gates](docs/product-requirements/KHP-PORTAL-PRD.md#9-release-acceptance-and-decisions) and [API checks](docs/backend/API-FRONTEND.md#acceptance-checks) for production acceptance.
