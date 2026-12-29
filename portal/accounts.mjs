import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { people } from "./seed.mjs";

// The demo server runs on loopback. It has no access to studio accounts.
const token = () => randomBytes(32).toString("hex");
const derive = (text, salt) =>
  scryptSync(text, salt, 64, {
    N: 32768,
    r: 8,
    p: 2,
    maxmem: 64 * 1024 * 1024,
  });
const day = 86400000;
export function localAccounts(dir, port, directory = () => people) {
  const file = dir + "/accounts.json",
    sessions = new Map();
  const accounts = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : {};
  const key = (u) => "khp_" + port + "_" + u;
  const read = (req, u) =>
    req.headers.cookie
      ?.split(/;\s*/)
      .find((item) => item.startsWith(key(u) + "="))
      ?.slice(key(u).length + 1);
  const cookie = (res, u, value, age = 86400) =>
    res.setHeader(
      "Set-Cookie",
      key(u) +
        "=" +
        value +
        "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
        age,
    );
  function signedIn(req, u) {
    const sid = read(req, u),
      session = sessions.get(sid);
    if (session?.expires <= Date.now()) sessions.delete(sid);
    return sessions.get(sid)?.user === u && Object.hasOwn(directory(), u);
  }
  function revoke(u, keep) {
    for (const [sid, s] of sessions)
      if (s.user === u && sid !== keep) sessions.delete(sid);
  }
  function login(res, u) {
    const sid = token();
    sessions.set(sid, { user: u, expires: Date.now() + day });
    cookie(res, u, sid);
  }
  async function account(req, res, u, fail) {
    res.setHeader("Content-Type", "application/json");
    const choices = directory();
    if (!Object.hasOwn(choices, u)) {
      if (req.method === "GET")
        return res.end(
          JSON.stringify({ signedIn: false, unavailable: true, choices }),
        );
      return fail("This preview account is unavailable.", 401);
    }
    const result = (ok) =>
      res.end(
        JSON.stringify({ signedIn: ok, protected: !!accounts[u], choices }),
      );
    if (req.method === "GET") {
      if (signedIn(req, u)) return result(true);
      if (read(req, u) === "out" || accounts[u]) return result(false);
      login(res, u);
      return result(true);
    }
    if (req.method !== "POST" || req.headers["x-khp-account"] !== "1")
      return fail("Invalid request.", 400);
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) return fail("Request is too large.");
    }
    const { action, password, current } = JSON.parse(body);
    if (!Object.hasOwn(directory(), u))
      return fail("Account unavailable.", 401);
    const known = accounts[u];
    const correct = (v) =>
      !known ||
      (typeof v === "string" &&
        timingSafeEqual(derive(v, known.salt), Buffer.from(known.hash, "hex")));
    if (action === "login") {
      if (!correct(password))
        return fail("Check your local password and try again.", 401);
      login(res, u);
      return result(true);
    }
    if (!signedIn(req, u)) return fail("Sign in again.", 401);
    const sid = read(req, u);
    if (action === "logout") {
      sessions.delete(sid);
      cookie(res, u, "out", 31536000);
      return result(false);
    }
    if (action === "others") {
      revoke(u, sid);
      return result(true);
    }
    if (action !== "password") return fail("Unknown account action.");
    if (!correct(current)) return fail("Current password is incorrect.");
    if (
      typeof password !== "string" ||
      password.trim().length < 10 ||
      password.length > 200
    )
      return fail("Use 10 to 200 characters.");
    if (known && current === password)
      return fail("Use a different new password.");
    const salt = token(),
      hash = derive(password, salt).toString("hex");
    writeFileSync(
      file + ".tmp",
      JSON.stringify({ ...accounts, [u]: { salt, hash } }),
      { mode: 0o600 },
    );
    renameSync(file + ".tmp", file);
    accounts[u] = { salt, hash };
    revoke(u);
    login(res, u);
    return result(true);
  }
  return { account, signedIn, revoke };
}
