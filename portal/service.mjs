// Single-writer NAS service. Identity records are never part of a project snapshot.
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { active, allowed, defaults } from "./organization.mjs";
import { readerSetup, ingestBatch, readerJobs } from "./attendance.mjs";
import { createServer } from "node:http";

const key = () => randomBytes(32).toString("base64url");
const digest = (x) => createHash("sha256").update(x).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
const KDF = promisify(scrypt);
const derive = (pass, salt) =>
  KDF(pass, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 180 * 1024 ** 2 });
const minutes = 60000;
const day = 1440 * minutes;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function database(dir, initial = false) {
  if (!dir || !isAbsolute(dir) || existsSync(join(dir, "portal.json")))
    throw Error(
      "Use a separate absolute PORTAL_STORE for the protected service.",
    );
  const file = join(dir, "portal.sqlite");
  if (!initial && !existsSync(file))
    throw Error("Run provision.mjs init on a new protected store first.");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;",
  );
  if (initial)
    db.exec(`
    CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS login(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT, hash BLOB, invitation BLOB, expires INTEGER);
    CREATE TABLE IF NOT EXISTS security(at INTEGER NOT NULL,actor TEXT,subject TEXT,action TEXT NOT NULL);
  `);
  const load = () =>
    JSON.parse(
      db.prepare("SELECT body FROM workspace WHERE id=1").get()?.body || "null",
    );
  const audit = (by, subject, action) =>
    db
      .prepare("INSERT INTO security VALUES(?,?,?,?)")
      .run(Date.now(), by, subject, action);
  function save(d, revision) {
    if (
      !d.deployed ||
      d.rev <= revision ||
      db
        .prepare(
          "UPDATE workspace SET revision=?,body=? WHERE id=1 AND revision=?",
        )
        .run(d.rev, JSON.stringify(d), revision).changes !== 1
    )
      throw Error(
        "Workspace changed. Restart the single service before writing.",
      );
  }
  function issue(d, id, actor = "", reset = false) {
    if (!active(d.organization, id)) throw Error("Choose an active person.");
    const existing = db
      .prepare("SELECT email,hash FROM login WHERE id=?")
      .get(id);
    if (existing?.hash && !reset)
      throw Error("This account has already been activated.");
    const email =
      existing?.email || d.organization.people[id].email?.toLowerCase();
    if (
      !EMAIL.test(email || "") ||
      db.prepare("SELECT id FROM login WHERE email=? AND id<>?").get(email, id)
    )
      throw Error("Save a unique contact email first.");
    const code = key(),
      expires = Date.now() + day;
    db.prepare(
      "INSERT INTO login VALUES(?,?,NULL,NULL,?,?) ON CONFLICT(id) DO UPDATE SET salt=NULL,hash=NULL,invitation=excluded.invitation,expires=excluded.expires",
    ).run(id, email, digest(code), expires);
    audit(actor, id, reset ? "Recovery issued" : "Invitation issued");
    return { email, code, expires };
  }
  function init(roster) {
    if (load()) throw Error("Already initialized.");
    const people = {},
      org = {
        version: 1,
        people,
        roles: structuredClone(defaults),
        teams: [],
        history: [],
      };
    const d = {
      deployed: true,
      rev: 1,
      contentRev: 1,
      organization: org,
      projects: [],
      tasks: [],
      events: [],
      boards: [],
      files: [],
      reports: [],
      changes: {},
      read: {},
      prefs: {},
      posts: [],
      refs: [],
      delayed: false,
    };
    readerSetup(d);
    db.exec("BEGIN IMMEDIATE");
    try {
      const invites = [];
      for (const [index, person] of roster.entries()) {
        const id = randomUUID(),
          name = person.name?.trim(),
          email = person.email?.trim()?.toLowerCase();
        if (email?.endsWith(".invalid"))
          throw Error(
            "Replace the example sign-in emails before provisioning.",
          );
        if (
          !name ||
          name.length > 80 ||
          /[\x00-\x1F@]/.test(name) ||
          Object.values(people).some(
            (p) => p.name.toLowerCase() === name.toLowerCase(),
          )
        )
          throw Error("Each starting account needs a distinct display name.");
        const roleId = ["admin", "supervisor", "staff"][index];
        if (index === 0) org.operations = id;
        if (index === 1) org.delegate = id;
        if (person.finance === true) {
          if (d.financeOwner)
            throw Error("Only one finance owner can be designated.");
          d.financeOwner = id;
        }
        people[id] = {
          name,
          email,
          active: true,
          mode: "Studio",
          title: person.title?.trim().slice(0, 80) || "",
          roleId,
          department: "",
          supervisor: index ? org.operations : "",
        };
        invites.push({ id, ...issue(d, id) });
      }
      if (![2, 3].includes(roster.length))
        throw Error(
          "Provide an administrator, independent reviewer and optional finance owner.",
        );
      db.prepare("INSERT INTO workspace VALUES(1,1,?)").run(JSON.stringify(d));
      db.exec("COMMIT");
      return invites;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return { db, save, init, load, issue, audit };
}
async function input(req, limit = 4096) {
  const chunks = [];
  let n = 0;
  for await (const b of req) {
    if ((n += b.length) > limit) throw Error("Request too large.");
    chunks.push(b);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw Error("Invalid request.");
  }
}
export function serviceAccounts(store, get, secure) {
  const { db, audit } = store;
  const cookie = secure ? "__Host-portal" : "portalTest",
    sessions = new Map(),
    attempts = new Map();
  const token = (req) =>
    req.headers.cookie
      ?.split(";")
      .find((p) => p.trim().startsWith(cookie + "="))
      ?.split("=")[1];
  const session = (req) => {
    const sid = token(req),
      s = sessions.get(sid);
    if (
      !s ||
      s.expires <= Date.now() ||
      s.last + 60 * minutes <= Date.now() ||
      !active(get().organization, s.id)
    ) {
      sessions.delete(sid);
      return;
    }
    s.last = Date.now();
    return s.id;
  };
  const signedIn = (req, u) => !!u && session(req) === u;
  function revoke(id, except) {
    for (const [k, v] of sessions)
      if (v.id === id && k !== except) sessions.delete(k);
  }
  function setSession(req, res, id) {
    sessions.delete(token(req));
    const sid = id ? key() : "";
    if (id)
      sessions.set(sid, {
        id,
        last: Date.now(),
        expires: Date.now() + 12 * 60 * minutes,
      });
    res.setHeader(
      "Set-Cookie",
      cookie +
        "=" +
        sid +
        "; Path=/; SameSite=Strict; HttpOnly; Max-Age=" +
        (id ? 43200 : 0) +
        (secure ? "; Secure" : ""),
    );
  }
  function limited(name, limit) {
    const now = Date.now();
    let x = attempts.get(name);
    if (!x || x.until <= now) {
      x = { until: now + 5 * minutes, n: 0 };
      attempts.set(name, x);
    }
    return ++x.n > limit;
  }
  setInterval(() => {
    const now = Date.now();
    for (const [k, s] of sessions)
      if (now >= s.expires || now - s.last > 60 * minutes) sessions.delete(k);
    for (const [k, x] of attempts) if (x.until < now) attempts.delete(k);
  }, minutes).unref();
  let hashing = 0;
  async function password(pass, salt) {
    if (hashing >= 2) throw Error("Sign-in is busy. Try again shortly.");
    hashing++;
    try {
      return await derive(pass, salt);
    } finally {
      hashing--;
    }
  }
  async function account(req, res, expected, fail) {
    res.setHeader("Content-Type", "application/json");
    const reply = (o) => res.end(JSON.stringify(o));
    const info = () =>
      reply({
        signedIn: !!session(req),
        protected: true,
        deployed: true,
        user: session(req) || null,
      });
    if (req.method === "GET") return info();
    if (req.method !== "POST" || req.headers["x-khp-account"] !== "1")
      return fail("Unknown account request.", 403);
    const {
      action,
      email,
      code,
      password: pass,
      current,
      person,
    } = await input(req);
    const actor = session(req);
    if (
      !["login", "activate"].includes(action) &&
      (!actor || actor !== expected)
    )
      return fail("Sign in again.", 401);
    if (action === "invite") {
      if (
        !allowed(get().organization, actor, "admin") ||
        person === get().financeOwner ||
        person === actor
      )
        return fail("Use the offline recovery command.", 403);
      return reply(store.issue(get(), person, actor));
    }
    if (action === "logout") {
      setSession(req, res, null);
      return info();
    }
    if (action === "others") {
      revoke(actor, token(req));
      return info();
    }
    if (!["login", "activate", "password"].includes(action))
      return fail("Unknown account action.");
    const handle =
      action === "password"
        ? actor
        : String(email || "")
            .trim()
            .toLowerCase();
    const deny = () =>
      fail("Check your sign-in details or request a fresh invitation.", 401);
    if (
      !handle ||
      handle.length > 180 ||
      typeof pass !== "string" ||
      pass.length > 200
    )
      return deny();
    if (limited("global", 120) || limited("account:" + handle, 10))
      return fail("Try signing in again in five minutes.", 429);
    const lookup = () =>
      db
        .prepare(
          "SELECT * FROM login WHERE " +
            (action === "password" ? "id" : "email") +
            "=?",
        )
        .get(handle);
    const record = lookup();
    if (action === "activate") {
      if (
        !record?.invitation ||
        record.expires < Date.now() ||
        typeof code !== "string" ||
        !timingSafeEqual(record.invitation, digest(code))
      )
        return deny();
    } else {
      const found = await password(
        action === "login" ? pass : String(current || ""),
        record?.salt || key(),
      );
      if (
        !record?.hash ||
        !timingSafeEqual(record.hash, found) ||
        !lookup()?.hash ||
        record.salt !== lookup().salt
      )
        return deny();
    }
    const id = record.id;
    if (!active(get().organization, id)) return deny();
    if (action !== "login") {
      if (pass.trim().length < 15 || pass === current || pass === code)
        return fail("Choose a new password of 15 to 200 characters.");
      const salt = key(),
        hash = await password(pass, salt);
      if (
        !active(get().organization, id) ||
        (action === "password" && !signedIn(req, id))
      )
        return deny();
      const ok = db
        .prepare(
          "UPDATE login SET salt=?,hash=?,invitation=NULL,expires=NULL WHERE id=? AND " +
            (action === "activate" ? "invitation=? AND expires>?" : "salt=?"),
        )
        .run(
          salt,
          hash,
          id,
          ...(action === "activate"
            ? [record.invitation, Date.now()]
            : [record.salt]),
        );
      if (!ok.changes) return deny();
      revoke(id);
    }
    audit(id, id, action);
    attempts.delete("account:" + handle);
    setSession(req, res, id);
    return reply({ user: id, signedIn: true, protected: true, deployed: true });
  }
  const directory = () =>
    Object.fromEntries(
      db
        .prepare("SELECT id,email,hash IS NOT NULL AS ready,expires FROM login")
        .all()
        .map(({ id, ...v }) => [id, v]),
    );
  return { account, signedIn, session, revoke, directory };
}
export function collectorApi(get, commit, env, bind) {
  if (!env.PORTAL_COLLECTOR_TOKEN_FILE) return;
  const secret = readFileSync(env.PORTAL_COLLECTOR_TOKEN_FILE, "utf8").trim();
  if (secret.length < 32) throw Error("Invalid collector credential.");
  const server = createServer(async (req, res) => {
    const send = (code, o) => {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(o));
    };
    if (!same(req.headers.authorization || "", "Bearer " + secret))
      return send(403, { error: "Unauthorized" });
    if (req.method === "GET" && req.url === "/jobs")
      return send(200, readerJobs(get()));
    if (req.method !== "POST" || req.url !== "/sync") return send(404, {});
    try {
      const batch = await input(req, 128 * 1024),
        next = structuredClone(get());
      const receipt = ingestBatch(next, batch);
      if (next.rev !== get().rev) commit(next);
      return send(200, receipt);
    } catch {
      return send(400, { error: "Unable to record reader batch." });
    }
  });
  server.listen(Number(env.PORTAL_COLLECTOR_PORT || 4319), bind);
  return server;
}
