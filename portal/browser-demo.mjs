// This model only runs against synthetic records in the static demo.
import { seed } from "./seed.mjs";
import { addExamples } from "./examples.mjs";
import { addCreativeExamples } from "./creative-links.mjs";
import { addProductionExamples } from "./production-examples.mjs";
import {
  active,
  allowed,
  initialOrganization,
  personKeys,
  profile,
} from "./organization.mjs";
import { addPictureExamples } from "./picture.mjs";
import { addStaffExamples } from "./staff.mjs";
import { addReaderExamples, readerPage } from "./attendance.mjs";
import { view } from "./model.mjs";
import { demoDirectory, reportingImpact, withReportingAccess } from "./demo-members.mjs";
import { studioContext } from "./studio/records.mjs";
import { browserAction, browserStudio, checkPostRetry, browserWorkspace, releaseProjectFeedback } from "./browser-integration.mjs";

export function createDemo() {
  const d = seed();
  addExamples(d);
  addCreativeExamples(d);
  addProductionExamples(d);
  d.organization = initialOrganization(d.teams);
  addPictureExamples(d);
  addStaffExamples(d);
  addReaderExamples(d);
  return { ...d, browserDemo: true, blobs: {} };
}

const fail = (error, status = 400) => Response.json({ error }, { status });
const urls = new Map();
function media(state, version, sizes) {
  const src = version.src;
  const blob = state.blobs[src];
  if (blob && !urls.has(src)) urls.set(src, URL.createObjectURL(blob));
  return {
    ...version,
    size: version.size || sizes[src],
    demoUrl: blob
      ? urls.get(src) + "#local"
      : "/" + encodeURIComponent(src) + "?sample",
  };
}

// Run synchronously so a browser transaction can commit the state and files together.
export function demoRequest(state, path, options = {}, sizes = {}) {
  if (state.deployed || !state.browserDemo) return fail("Demo data only.", 403);
  const { pathname, searchParams } = new URL(path, "https://demo.invalid");
  const u = searchParams.get("as") || "th";
  const write = options.method && options.method !== "GET";
  const org = state.organization;
  if (pathname === "/account") {
    if (write) return fail("Studio accounts are unavailable in this demo.");
    const choices = Object.fromEntries(
      personKeys(org).map((key) => [key, profile(org, key)]),
    );
    return Response.json({
      browserDemo: true,
      signedIn: active(org, u),
      choices,
      unavailable: !active(org, u),
      protected: false,
    });
  }
  if (!active(org, u)) return fail("Choose an available demo profile.", 401);
  try {
    if (!write && (pathname==="/api" || pathname==="/studio-api/state"))
      withReportingAccess(state, (scoped) => releaseProjectFeedback(scoped, u));
    if (pathname === "/reader-review" && write && allowed(org, u, "admin"))
      return Response.json(readerPage(state, u, JSON.parse(options.body)));
    if (pathname.startsWith("/studio-api/")) {
      const q = Object.fromEntries(searchParams);

      const action = pathname.slice("/studio-api/".length);
      if (action === "media")
        return fail("Use the included project media in this demo.");
      const payload = write ? JSON.parse(options.body) : null;
      return Response.json(
        withReportingAccess(state, (scoped) =>
          browserStudio(studioContext(scoped, u, q), action, q, write, payload),
        ),
      );
    }
    if (pathname === "/canvas") {
      const board = withReportingAccess(state, scoped => view(scoped, u)).boards.find(
        (b) => b.id === searchParams.get("board"),
      );
      if (!board || board.type !== "Moodboard")
        return fail("Board unavailable.", 404);
      return Response.json({ board, doc: state.documents?.[board.id] || null });
    }
    if (pathname !== "/api") return fail("Unavailable in this demo.", 404);
    if (write) {
      const headers = new Headers(options.headers);
      const header = JSON.parse(
        decodeURIComponent(headers.get("X-Portal-Action")),
      );
      if (!header?.request) return fail("Missing request identifier.");
      const key = u + ":" + header.request;
      if (Object.hasOwn(state.changes, key)) {
        if (header.op !== "upload") checkPostRetry(state, key, JSON.parse(options.body));
      } else {
        const upload = header.op === "upload";
        if (upload && (!(options.body instanceof Blob) || !options.body.size))
          return fail("Choose a nonempty file.");
        if (upload && options.body.size > 100 * 1024 * 1024)
          return fail("Upload limit is 100 MB.", 413);
        const action = upload
          ? { ...header, blob: crypto.randomUUID(), size: options.body.size }
          : JSON.parse(options.body);
        if (!upload && action.op === "upload") return fail("Choose a file.");
        if (
          header.rev !== (state.contentRev || 1) &&
          ![
            "read",
            "prefs",
            "layout",
            "device",
            "wfh",
            "post",
            "report",
            "decision",
            "ref",
            "creative",
          ].includes(action.op)
        )
          return fail(
            "A newer version was saved. Reopen this item before saving.",
            409,
          );
        if (
          action.op === "organization" &&
          !action.preview &&
          action.reviewed !== String(state.contentRev || 1)
        )
          return fail("Review the updated changes before saving.", 409);
        let impact;
        if (action.op === "organization") {
          // Run the complete change on a disposable preview so the calculated
          // reporting lines match the reviewed result without saving anything.
          const before = action.preview ? state : structuredClone(state);
          const after = action.preview ? structuredClone(state) : state;
          const changes = browserAction(after, u, { ...action, preview: false }, key);
          impact = reportingImpact(before, after, changes);
        } else if (action.op === "members") {
          // Edit the original roster, never the temporary supervisory rules.
          browserAction(state, u, action, key);
        } else {
          withReportingAccess(state, (scoped) => browserAction(scoped, u, action, key));
        }
        if (action.op === "organization" && action.preview) {
          const revision = state.contentRev || 1;
          return Response.json({
            impact,
            revision,
            reviewed: String(revision),
          });
        }
        if (upload) state.blobs[action.blob] = options.body;
        state.changes[key] = state.rev;
      }
    } else if (Number(searchParams.get("rev")) === state.rev) {
      return new Response(null, { status: 204 });
    }
    const workspace = withReportingAccess(state, (scoped) =>
      browserWorkspace(scoped, view(scoped, u)),
    );
    const out = demoDirectory(state, workspace);
    out.browserDemo = true;
    if (state.temporary) out.temporaryDemo = true;
    out.files = out.files.map((f) => ({
      ...f,
      versions: f.versions.map((v) => media(state, v, sizes)),
    }));
    out.library = out.library.map((item) => media(state, item, sizes));
    return Response.json(out);
  } catch (err) {
    return fail(err.message, err.status || 400);
  }
}
