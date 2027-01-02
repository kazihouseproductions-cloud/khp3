import { retainHistory } from "./history.mjs";
import { setupGate, setupPage, setupScript } from "./setup.mjs";
import { byteRange, publicOrigin } from "./http-media.mjs";
import { storeRevision } from "./revisions.mjs";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import {
  readFileSync,
  copyFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  existsSync,
  statSync,
  createReadStream,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { addReaderExamples, readerPage } from "./attendance.mjs";
import { addStaffExamples } from "./staff.mjs";
import { seed } from "./seed.mjs";
import {
  initialOrganization,
  allowed,
  personKeys,
  profile,
  active,
} from "./organization.mjs";
import { apply, view } from "./model.mjs";
import { addCreativeExamples } from "./creative-links.mjs";
import { addProductionExamples } from "./production-examples.mjs";
import { addPictureExamples } from "./picture.mjs";
import { addExamples } from "./examples.mjs";
import { localAccounts } from "./accounts.mjs";
import { studioRoute } from "./studio/routes.mjs";
import { studioHttp } from "./studio/http.mjs";
import { mediaTable } from "./studio/records.mjs";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const mode = process.env.PORTAL_MODE || "preview";
if (!["preview", "staging", "production"].includes(mode))
  throw Error("Unknown PORTAL_MODE.");
const deployed = mode !== "preview",
  secure = mode === "production";
const port = Number(process.env.PORTAL_PORT || 4317);
const bind =
  secure && process.env.PORTAL_CONTAINER === "1" ? "0.0.0.0" : "127.0.0.1";
const origin = secure
  ? publicOrigin(process.env.PORTAL_ORIGIN)
  : "http://127.0.0.1:" + port;
const dir = process.env.PORTAL_STORE || (deployed ? "" : "data");
if (!dir) throw Error("Set PORTAL_STORE.");
if (!deployed && existsSync(dir + "/portal.sqlite"))
  throw Error("Protected store. Preview requires a separate folder.");
mkdirSync(dir, { recursive: true });
const dist = process.env.PORTAL_BUILD || (deployed ? "prebuilt" : "dist");
let state, accounts, store, setup;
function commit(next) {
  if (deployed) {
    if (next.rev === state.rev) next.rev++;
    retainHistory(state, next);
    store.save(next, state.rev);
  } else save(next);
  state = next;
}
const save = (d) => {
  writeFileSync(dir + "/temp.json", JSON.stringify(d));
  renameSync(dir + "/temp.json", dir + "/portal.json");
};
if (deployed) {
  const { database, serviceAccounts, collectorApi } = await import(
    "./service.mjs"
  );
  const { readerSetup } = await import("./attendance.mjs");
  setup = secure ? setupGate(process.env) : null;
  store = database(dir, !!setup);
  state = store.load();
  if ((!state?.deployed && !(setup && !state)) || !existsSync(dist + "/main.js"))
    throw Error(
      "Initialize the protected store and build the UI before serving.",
    );
  if (state) setup = null;
  const verified = (process.env.PORTAL_VERIFIED_READERS || "")
    .split(",")
    .filter(Boolean);
  if (verified.some((id) => !["ogopogo", "mayapur"].includes(id)))
    throw Error("Unknown reader.");
  if (state) {
    const configured = structuredClone(state);
    readerSetup(configured, verified, !!process.env.PORTAL_COLLECTOR_TOKEN_FILE);
    if (
      JSON.stringify(configured.readers.stations) !==
      JSON.stringify(state.readers.stations)
    )
      commit(configured);
  } else if (verified.length || process.env.PORTAL_COLLECTOR_TOKEN_FILE)
    throw Error("Set up the workspace before configuring a reader.");
  accounts = serviceAccounts(store, () => state, secure);
  collectorApi(() => state, commit, process.env, bind);
} else {
  state = existsSync(dir + "/portal.json")
    ? JSON.parse(readFileSync(dir + "/portal.json"))
    : seed();
  if (!state.examples?.productionWeek) {
    const backup = dir + "/before-production-week.json";
    if (existsSync(dir + "/portal.json") && !existsSync(backup))
      copyFileSync(dir + "/portal.json", backup);
    addExamples(state);
  }
  if (!state.examples?.creativeLinks) {
    const backup = dir + "/before-creative-links.json";
    if (existsSync(dir + "/portal.json") && !existsSync(backup))
      copyFileSync(dir + "/portal.json", backup);
    addCreativeExamples(state);
  }
  if (!state.examples?.productionLinks) {
    const backup = dir + "/before-production-links.json";
    if (existsSync(dir + "/portal.json") && !existsSync(backup))
      copyFileSync(dir + "/portal.json", backup);
    addProductionExamples(state);
  }
  if (!state.organization) {
    const before = dir + "/before-organization.json";
    if (existsSync(dir + "/portal.json") && !existsSync(before))
      copyFileSync(dir + "/portal.json", before);
    state.organization = initialOrganization(state.teams);
  }
  if (!state.examples?.pictureAreas) {
    const backup = dir + "/before-picture-areas.json";
    if (existsSync(dir + "/portal.json") && !existsSync(backup))
      copyFileSync(dir + "/portal.json", backup);
    addPictureExamples(state);
  }
  addStaffExamples(state);
  addReaderExamples(state);
  accounts = localAccounts(dir, port, () =>
    Object.fromEntries(
      personKeys(state.organization).map((k) => {
        const { name, role } = profile(state.organization, k);
        return [k, { name, role }];
      }),
    ),
  );
  save(state);
}
// The portable preview already includes the UI and editor bundles.
if (!deployed && process.env.PORTAL_PREBUILT !== "1")
  await import("./build.mjs");
const types = {
  ttf: "font/ttf",
  mjs: "text/javascript",
  m4a: "audio/mp4",
  css: "text/css",
  js: "text/javascript",
  html: "text/html",
  jpg: "image/jpeg",
  woff2: "font/woff2",
  mp4: "video/mp4",
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
  jpeg: "image/jpeg",
  gif: "image/gif",
};
// Preview and confirmation may allocate different IDs for the same new record.
// Bind approval to the reviewed command and outcomes, independent of read receipts.
function reviewToken(user, a, impact) {
  const { key, ...changes } = impact;
  return createHash("sha256")
    .update(
      JSON.stringify([
        user,
        a.version,
        a.kind,
        a.id,
        a.value,
        a.transfer || user,
        changes,
      ]),
    )
    .digest("hex");
}
createServer(async (req, res) => {
  const fail = (error, status = 400) => {
    res.statusCode = status;
    res.end(JSON.stringify({ error }));
  };
  try {
    if (deployed) {
      if (
        (req.headers.host !== new URL(origin).host &&
          !(secure && req.headers.host === new URL(origin).host + ":443")) ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.method !== "GET" &&
          req.method !== "HEAD" &&
          req.headers.origin !== origin)
      )
        return fail("Invalid origin", 403);
      if (secure)
        res.setHeader("Strict-Transport-Security", "max-age=31536000");
      res.setHeader("Referrer-Policy", "same-origin");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      if (!["GET", "HEAD", "POST"].includes(req.method))
        return fail("Unknown method.", 405);
    } else {
      if (
        !["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host)
      )
        return fail("Local only", 403);
      if (
        req.headers.origin &&
        req.headers.origin !== "http://" + req.headers.host
      )
        return fail("Local only", 403);
    }
    const url = new URL(req.url, "http://localhost");
    let route = url.pathname;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (setup) {
      res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
      if (route === "/health") return res.end("setup");
      if (route === "/" || route === "/setup.js") {
        res.setHeader("Content-Type", (route === "/" ? "text/html" : "text/javascript") + "; charset=utf-8");
        return res.end(route === "/" ? setupPage : setupScript);
      }
      if (route !== "/setup") return fail("Setup required.", 401);
      res.setHeader("Content-Type", "application/json");
      const invitations = await setup(req, (people) => {
        const invites = store.init(people);
        state = store.load();
        setup = null;
        return invites;
      });
      return res.end(JSON.stringify(invitations));
    }
    let mediaView;
    if (route === "/open-studio") {
      res.writeHead(302, {
        Location: "/#/" + studioRoute(url.searchParams).join("/"),
        "Cache-Control": "no-store",
      });
      return res.end();
    }
    // Native canvas assets keep their original URLs. Resolve them against
    // the authenticated editor's project on every request, including ranges.
    if (/^\/media\/[0-9a-f-]{36}$/.test(route)) {
      const ref = new URL(req.headers.referer || "about:blank");
      const actor = deployed
          ? accounts.session(req)
          : ref.searchParams.get("as"),
        project = ref.searchParams.get("project");
      if (
        ref.origin !== (deployed ? origin : "http://" + req.headers.host) ||
        !actor ||
        (deployed &&
          ref.searchParams.has("as") &&
          ref.searchParams.get("as") !== actor) ||
        !accounts.signedIn(req, actor)
      )
        return fail("Sign in again.", 401);
      mediaView = view(state, actor);
      const file = mediaTable(
        mediaView.files.filter((f) => f.project === project),
      ).get(route);
      if (!file) return fail("File unavailable", 404);
      url.search = new URLSearchParams({
        as: actor,
        id: file.id,
        v: file.version,
      }).toString();
      route = "/media";
    }
    const expected = url.searchParams.get("as");
    const u = deployed ? accounts.session(req) : expected || "th";
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
    );
    if (deployed && route === "/health") return res.end("ready");
    if (route === "/account")
      return await accounts.account(req, res, deployed ? expected : u, fail);
    if (deployed && route === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(
        readFileSync("index.html", "utf8").replace(
          "<head>",
          '<head><meta name="portal-user" content="' + (u || "") + '">',
        ),
      );
    }
    const studio =
      ["/studio", "/writer", "/flow"].includes(route) ||
      route.startsWith("/studio-api/");
    const needsSession =
      studio ||
      ["/canvas", "/editor", "/api", "/media", "/reader-review"].includes(
        route,
      );
    if (
      needsSession &&
      (!accounts.signedIn(req, u) || (deployed && expected && expected !== u))
    )
      return fail("Sign in again.", 401);
    if (route === "/reader-review") {
      if (
        req.method !== "POST" ||
        req.headers["x-portal-review"] !== "1" ||
        !allowed(state.organization, u, "admin")
      )
        return fail("Reader administrator required.", 403);
      let raw = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        raw += part;
        if (raw.length > 2048) return fail("Invalid review filter.", 400);
      }
      if (!accounts.signedIn(req, u)) return fail("Sign in again.", 401);
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify(readerPage(state, u, JSON.parse(raw))));
    }
    if (studio)
      return await studioHttp({
        url,
        u,
        req,
        res,
        accounts,
        dir,
        get: () => state,
        commit,
        fail,
      });
    if (route === "/canvas" || route === "/editor") {
      const id = url.searchParams.get("board");
      const board = view(state, u).boards.find((b) => b.id === id);
      if (!board || board.type === "Cutroom") return fail("Unavailable", 404);
      if (route === "/canvas") {
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify({ board, doc: state.documents?.[id] || null }),
        );
      }
      const editor = board.type === "Moodboard" ? "mood" : "scene";
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(
        `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/${editor}-base.css"><link rel="stylesheet" href="/${editor}.css"><title>${board.type}</title></head><body><div id="editor"></div><script type="module" src="/${editor}.js"></script></body></html>`,
      );
    }
    if (route === "/api") {
      res.setHeader("Content-Type", "application/json");
      if (req.method === "POST") {
        if (!req.headers["x-portal-action"]) return fail("Missing action");
        const action = JSON.parse(
          decodeURIComponent(req.headers["x-portal-action"]),
        );
        const parts = [];
        let bytes = 0;
        for await (const part of req) {
          bytes += part.length;
          if (bytes > (action.op === "upload" ? 100 : 4) * 1024 * 1024)
            return fail(
              action.op === "upload"
                ? "Upload limit is 100 MB."
                : "Command exceeds 4 MB.",
              413,
            );
          parts.push(part);
        }
        if (!accounts.signedIn(req, u)) return fail("Sign in again.", 401);
        const a =
          action.op === "upload"
            ? { ...action, blob: crypto.randomUUID(), size: bytes }
            : JSON.parse(Buffer.concat(parts));
        if (a.op !== action.op && (a.op === "upload" || action.op === "upload"))
          return fail("Invalid upload.");
        if (a.op === "upload" && !(bytes && action.op === "upload"))
          return fail("Choose a nonempty file.");
        if (typeof action.request !== "string" || !action.request)
          return fail("Missing request identifier");
        const key = u + ":" + action.request;
        const hash = createHash("sha256");
        if (action.op === "upload") {
          const { rev, request, ...meta } = action;
          hash.update(JSON.stringify(meta)).update("\n");
        }
        for (const chunk of parts) hash.update(chunk);
        const digest = hash.digest("hex");
        const prior = state.changes[key];
        if (prior?.digest && prior.digest !== digest)
          return fail("This request was already used for a different change.", 409);
        if (!Object.hasOwn(state.changes, key)) {
          if (
            action.rev !== (state.contentRev || 1) &&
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
            ].includes(a.op)
          )
            return fail(
              "A newer version was saved. Reopen this item before saving.",
              409,
            );
          const next = structuredClone(state);
          const result = apply(next, u, a);
          if (a.op === "organization") {
            const reviewed = reviewToken(u, a, result);
            if (a.preview)
              return res.end(
                JSON.stringify({
                  impact: result,
                  revision: state.contentRev || 1,
                  reviewed,
                }),
              );
            if (a.reviewed !== reviewed)
              return fail(
                "The impact has changed. Review it again before saving.",
                409,
              );
          }
          next.changes[key] = { rev: next.rev, digest };
          if (a.op === "upload")
            storeRevision(dir, next, a.blob, Buffer.concat(parts));
          const previous = state;
          commit(next);
          if (a.op === "organization")
            for (const key of personKeys(previous.organization))
              if (!active(next.organization, key)) {
                accounts.revoke(key);
                if (deployed)
                  store.db
                    .prepare(
                      "UPDATE login SET invitation=NULL,expires=NULL WHERE id=?",
                    )
                    .run(key);
              }
        }
      } else if (+url.searchParams.get("rev") === state.rev) {
        res.writeHead(204);
        return res.end();
      }
      const out = view(state, u);
      if (deployed && out.admin) out.logins = accounts.directory();
      for (const file of out.files)
        for (const v of file.versions)
          if (!v.size) v.size = statSync("media/" + v.src).size;
      out.library = out.library.map((a) => ({
        ...a,
        size: statSync("media/" + a.src).size,
      }));
      return res.end(JSON.stringify(out));
    }
    let path = {
      "/": "index.html",
      "/main.js": dist + "/main.js",
      "/main.css": dist + "/main.css",
      "/inter.woff2": "media/files/inter-latin-wght-normal.woff2",
    }[route];
    if (
      !deployed &&
      /^\/(alif|mayapur|stage|cover|study|portrait|sheet)\.jpg$/.test(route)
    )
      path = "media" + route;
    if (/^\/(scene|mood)(-base)?\.(js|css)$/.test(route)) path = dist + route;
    if (/^\/(studio|flow|writer)\.(js|css)$/.test(route)) path = dist + route;
    if (route === "/pdf-reader/thumbnail.mjs") path = "studio/thumbnail.mjs";
    if (route === "/fonts/InterVariable.woff2")
      path = "media/files/inter-latin-wght-normal.woff2";
    if (route === "/studio-theme.css") path = "studio/theme.css";
    if (/^\/type\/[a-z-]+\.ttf$/.test(route))
      path = "studio/source/modules" + route;
    if (/^\/pdf(\.worker)?\.min\.mjs$/.test(route))
      path = "studio/source/src/pdf" + route;
    if (/^\/design\/[a-zA-Z0-9_-]+\.(svg|png)$/.test(route))
      path = "creative" + route;
    let ext = path?.split(".").pop();
    if (route === "/media") {
      const v = mediaView || view(state, u),
        file = v.files.find((f) => f.id === url.searchParams.get("id")),
        a = v.library.find((f) => f.id === url.searchParams.get("id"));
      const src =
        file?.versions[Number(url.searchParams.get("v")) - 1]?.src || a?.src;
      if (!src) return fail("File unavailable", 404);
      const name = (file || a).name;
      const size = url.searchParams.get("width");
      path = src.includes(".") ? "media/" + src : dir + "/" + src;
      if (a && a.type === "Image" && ["360", "720"].includes(size))
        path = path.replace(".jpg", size + ".jpg");
      ext = name.split(".").at(-1).toLowerCase();
      if (
        url.searchParams.has("download") ||
        !types[ext] ||
        ["html", "svg", "css", "js", "mjs"].includes(ext)
      )
        res.setHeader(
          "Content-Disposition",
          "attachment; filename*=UTF-8''" + encodeURIComponent(name),
        );
      if (!src.includes("."))
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    }
    if (!path || !existsSync(path)) return fail("Unavailable", 404);
    const size = statSync(path).size;
    res.setHeader("Content-Type", types[ext] || "application/octet-stream");
    res.setHeader("Accept-Ranges", "bytes");
    if (route !== "/media" && req.method !== "POST") {
      const tag = 'W/"' + size + "-" + statSync(path).mtimeMs + '"';
      res.setHeader("Cache-Control", "private, no-cache");
      res.setHeader("ETag", tag);
      if (req.headers["if-none-match"] === tag) {
        res.statusCode = 304;
        return res.end();
      }
    }
    const { status, range, start, end } = byteRange(
      req.method === "GET" && !req.headers["if-range"] ? req.headers.range : undefined, size,
    );
    res.statusCode = status;
    if (range) res.setHeader("Content-Range", range);
    if (status === 416) return res.end();
    res.setHeader("Content-Length", end - start + 1);
    if (req.method === "HEAD" || !size) return res.end();
    const stream = createReadStream(path, { start, end });
    res.once("close", () => stream.destroy());
    stream.on("error", () => res.destroy()).pipe(res);
  } catch (e) {
    if (
      deployed &&
      (e.code || e instanceof TypeError || e instanceof SyntaxError)
    )
      return fail("Unable to process the request.", e.code ? 503 : 400);
    fail(e.message, Number.isInteger(e.status) ? e.status : 400);
  }
}).listen(port, bind, () => console.log("KHP Portal " + mode + " " + origin));
