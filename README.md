# KHP PORTAL · Developer handoff

**Connected KHP3 development build** · Follow the [FastAPI setup and tests](backend/README.md), [implementation tracker](docs/backend/IMPLEMENTATION-STATUS.md) and [isolated Docker rehearsal](deploy/khp3/README.md). The connected build uses PostgreSQL, generated types and the existing React session and creation screens. It covers selected workflows and is not approved for production. The reference instructions below still apply to the older preview.

**28 December 2026** · UI v0.1alpha · PRD 4.2 · Intended production URL **https://portal.synology.me/**

This folder contains the current Portal client, editor sources, sample media, portable preview, protected Node service, collector, NAS deployment files and tests. Extract the entire **KHP-PORTAL** folder before starting. Use **Node.js 24** for both paths below.

**KHP3 frontend handoff · 31 December 2026.** Start at [coordination](docs/COORDINATION.md), [implementation status](docs/backend/IMPLEMENTATION-STATUS.md) and [frontend readiness](docs/qa/frontend-readiness.md). The [FastAPI decisions](docs/backend/README.md) govern production. The Node preview, invitation service and 4.2 deployment guide below are historical reference implementations.

Use **Projects → New project** for Name, Inside, optional Description and eligible people or departments. Production settings remain under project options. For an offline walkthrough of username sign-in, password replacement, device controls, Admin recovery and reviewed project creation, run `npm run preview:access` after setup and open the printed file. Use synthetic values only. The [KHP3 React entry](portal/khp3.jsx) is also wired to the [protected workspace](portal/connected/main.jsx) in the separate FastAPI build.

## KHP Chatbot and Mood boards

The [AI plan and implementation status](docs/context/QBOARD-AI-PLAN.md) covers **KHP Chatbot** in the standard local app. Search accessible tasks and project briefs, review task changes, manage temporary preferences and prepare image prompts on project Mood boards. Generated answers, persistent memory and image generation require backend services. See [verification steps](docs/context/TESTING.md#assistant-and-moodboard-verification).

## Open the preview first

Run this from the folder containing this README. The included build runs without installing npm packages.

```sh
node portal/preview.mjs
```

Windows users can also run **Preview Windows.cmd**. On macOS use Terminal or **Preview Mac.command**. When the local URL appears, open [Projects](http://127.0.0.1:4317/#/Projects). Keep that terminal open. Press Ctrl+C to stop. If port 4317 is busy, set `PORTAL_PORT` to a free port before starting. On PowerShell use `$env:PORTAL_PORT = '4325'`. On macOS or Linux use `export PORTAL_PORT=4325`. Use that port in each local link.

Try [Tariq, admin](http://127.0.0.1:4317/?as=th#/Projects), [Nadia, artist](http://127.0.0.1:4317/?as=nt#/Projects) and [Lina, freelancer](http://127.0.0.1:4317/?as=lk#/Projects) in separate tabs. Compare Projects, Divisions and files. Open **Head → Creative** as Tariq or Nadia. Try the link from a task to a versioned reference, then follow the same record from its editor.

Try [Samiul’s WFH attendance](http://127.0.0.1:4317/?as=si#/Attendance), [Tariq’s team](http://127.0.0.1:4317/?as=th#/Profile) and [Towsif’s sample Accounts screen](http://127.0.0.1:4317/?as=tw#/Accounts). Open Attendance → Sync status as Tariq to work through the synthetic reader exceptions. Every name, amount and PIN here is demo data.

## Develop from source

Stop the portable preview first. Run the following commands from this folder. On Windows, use `npm.cmd` if PowerShell restricts npm scripts.

```sh
node scripts/verify-handoff.mjs
npm run setup
npm run check
npm start
```

Setup installs both pinned dependency trees. It uses the npm registry or an existing local cache. The checks cover domain rules plus source, preview and protected HTTP tests with temporary stores. Run `python -B deploy/collector/test_collector.py` for offline worker tests and `python -B scripts/portal-runtime-check.py` to rehearse the Dockerfile contents without installing Docker. `npm start` builds the editable source and starts the local server. Restart after edits. `npm run build` compiles the web bundles alone. `npm run build:preview` refreshes the standalone server and its web bundles. `npm run preview` serves that snapshot. The integrity check is for an untouched extraction.

## Backend reading order

1. Read [KHP3 decisions](docs/backend/README.md), [API contracts](docs/backend/API.md) and [frontend mapping](docs/backend/API-FRONTEND.md) before the [product workflows](docs/product-requirements/KHP-PORTAL-PRD.md).
2. [Architecture context](docs/product-requirements/KHP-PORTAL-Architecture-Context.md) maps the current HTTP requests, local persistence and proposed production services.
3. Follow the [KHP3 prelaunch checks](docs/backend/PRELAUNCH.md). The [4.2 pilot runbook](docs/product-requirements/KHP-PORTAL-Deployment.md) covers the original Node package only.
4. [Project and division walkthrough](portal/PROJECTS-AND-DIVISIONS.md) and [creative editors](portal/studio/README.md) explain project setup, permissions, scheduling, shared work and the editor bridge.
5. [Administration](docs/product-requirements/KHP-Portal-Administration.md), [tasks and reports](docs/product-requirements/KHP-Portal-Task-and-Request-Workflows.md), [demo accounts](portal/README.md) and [test guide](CHECKS.md) describe repeatable acceptance scenarios.

**Compare project reads.** Use `node scripts/portal-sample.mjs lk` and `node scripts/portal-sample.mjs nt` to compare fresh scoped JSON responses. Check [the access projection](portal/model.mjs) and [the HTTP tests](scripts/portal-smoke.mjs). The freelancer sees Paint and Finish samples. Verify the same boundaries with an isolated staging roster and your own test projects.

## Data boundary

- Both loopback preview paths share `portal/data/` in this extraction. Stop one before starting the other. An empty `PORTAL_STORE` directory creates fresh examples. Keep real passwords, files and staff records out of the demo.
- The ZIP excludes working databases, user uploads, saved accounts, private settings, authentication material and the separate legacy services. The protected service starts with an empty tree. It uses a single SQLite writer and private file objects. The optional worker is disabled until deliberately configured. Existing NAS folders and legacy identities require a separate migration. Do not proxy either preview server to the public URL.
- The code in `portal/art/` is optional sample artwork tooling. The preview includes the finished assets. Reproducing the example renders separately uses Blender, sharp 0.35.4 and ffmpeg-static 5.3.0. Use a disposable copy since these scripts regenerate media.
- Retain bundled notices in `licenses/`, the Inter license in `portal/media/`, and the font and PDF licenses inside `portal/studio/source/`. The delivery includes the Studio Desk v72 editor source used by Portal. See the editor guide for its provenance and limits.
"# khp3" 
