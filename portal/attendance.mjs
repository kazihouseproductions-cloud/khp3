// Stable physical IDs. Never translate these using the legacy cross-labelled source keys.
import { active, allowed, getOrg } from "./organization.mjs";
import { day } from "./business-date.mjs";
import { validDay } from "./task-work.mjs";

export const locations = { ogopogo: "Ogopogo", mayapur: "Mayapur" };
export const syncEvery = 300000,
  staleAfter = 3 * syncEvery;
const pinValid = (x) => typeof x === "string" && /^[0-9]{1,16}$/.test(x);
const ensure = (ok, message) => {
  if (!ok) throw Error(message);
};
export function readerSetup(d, verified = [], enabled = false) {
  const store = (d.readers ??= {
    raw: {},
    assignments: [],
    stations: {},
    history: [],
  });
  for (const key of Object.keys(locations)) {
    const r = (store.stations[key] ??= {});
    r.enabled = enabled;
    r.verified = verified.includes(key);
  }
  return store;
}
export function addReaderExamples(d, now = Date.now()) {
  if (d.deployed || d.readers) return;
  const store = readerSetup(d, ["ogopogo"], true);
  for (const r of Object.values(store.stations)) r.sample = true;
  ingestBatch(
    d,
    {
      reader: "ogopogo",
      readAt: now - 120000,
      complete: true,
      rows: [{ pin: "9101", at: now - 3600000, code: 0 }],
    },
    now,
  );
  ingestBatch(
    d,
    {
      reader: "mayapur",
      readAt: now - 180000,
      complete: true,
      rows: [{ pin: "9201", at: now - 7200000, code: 0 }],
    },
    now,
  );
}
function note(history, x) {
  history.unshift(x);
}
function match(store, row) {
  const date = day(row.at);
  return store.assignments.find(
    (a) =>
      a.reader === row.reader &&
      a.pin === row.pin &&
      a.start <= date &&
      (!a.end || date <= a.end),
  );
}
export function readerJobs(d) {
  return Object.entries(d.readers?.stations || {})
    .filter(([, s]) => s.enabled && !s.sample && s.request)
    .map(([id, s]) => ({ id, request: s.request }));
}
export function ingestBatch(d, batch, now = Date.now()) {
  const { reader, rows = [], readAt, complete, failed, request } = batch;
  const store = d.readers,
    r = store?.stations[reader];
  ensure(
    Object.hasOwn(locations, reader) && r?.enabled,
    "Unknown or inactive reader.",
  );
  ensure(
    Number.isSafeInteger(readAt) && readAt > 0 && readAt <= now + 60000,
    "Invalid reader time.",
  );
  ensure(
    Array.isArray(rows) &&
      rows.length <= 500 &&
      (!failed || (!rows.length && !complete)) &&
      [complete, failed].every(
        (v) => v === undefined || typeof v === "boolean",
      ),
    "Invalid batch.",
  );
  const items = rows.map((row) => {
    const { pin, at, code } = row;
    ensure(
      pinValid(pin) &&
        Number.isSafeInteger(at) &&
        at >= 946684800000 &&
        Number.isInteger(code) &&
        code >= 0 &&
        code <= 255,
      "Invalid punch.",
    );
    const id = [reader, pin, at, code].join("/");
    return {
      id,
      pin,
      reader,
      at,
      code,
      received: now,
      verified: r.verified,
      ref: crypto.randomUUID(),
    };
  });
  let count = 0;
  for (const row of items)
    if (!Object.hasOwn(store.raw, row.id)) {
      store.raw[row.id] = row;
      count++;
    }
  if (
    count ||
    (complete &&
      Object.values(store.raw).some(
        (e) => e.issue === "Clock ahead" && e.at <= now,
      ))
  )
    reconcilePunches(d, now);
  if (failed || complete) {
    if (readAt >= (r.lastAttempt || 0)) {
      r.lastAttempt = readAt;
      r.failed = !!failed;
      if (!failed) r.last = readAt;
    }
    if (r.request && request === r.request) delete r.request;
  }
  if (count || failed || complete) d.rev++;
  return { accepted: count, duplicates: rows.length - count };
}

// Rebuild only the physical records. App check-ins remain authoritative for their own spans.
export function reconcilePunches(d, now = Date.now()) {
  const store = d.readers,
    org = getOrg(d);
  if (!store) return;
  const base = d.events.filter((e) => !e.reader);
  const by = new Map();
  function push(user, x) {
    if (!by.has(user)) by.set(user, []);
    by.get(user).push(x);
  }
  for (const e of base) if (!e.issue) push(e.user, e);
  for (const row of Object.values(store.raw)) {
    const assignment = match(store, row);
    const user = assignment?.user;
    const dir =
      row.override ||
      (!row.verified
        ? ""
        : row.code === 0
          ? "IN"
          : row.code === 1
            ? "OUT"
            : "");
    row.user = user || "";
    row.issue =
      row.override === "Ignore"
        ? ""
        : !assignment
          ? "Unassigned PIN"
          : assignment.hold
            ? "On hold"
            : !Object.hasOwn(org.people, user)
              ? "Unknown person"
              : row.at > now
                ? "Clock ahead"
                : !dir
                  ? "Verify direction"
                  : "";
    if (row.override === "Ignore" || row.issue) continue;
    const e = {
      id: row.ref,
      reader: row.reader,
      user,
      dir,
      at: row.at,
      received: row.received,
      source: "Device",
      mode: "Studio",
      workDate: day(row.at),
    };
    push(user, { ...e, raw: row });
  }
  const confirmed = [...base];
  for (const events of by.values()) {
    events.sort((a, b) => a.at - b.at || Number(!!a.raw) - Number(!!b.raw));
    let open = null;
    for (const e of events) {
      if (!e.raw) {
        if (open?.raw) {
          open.raw.issue = "Conflicts with a confirmed shift";
          open = null;
        }
        open = e.dir === "IN" ? e : null;
        continue;
      }
      if (e.dir === "IN") {
        if (open)
          e.raw.issue =
            open.source === "WFH" ? "Conflicts with WFH" : "Unexpected IN";
        else open = e;
      } else if (!open) e.raw.issue = "Missing check-in";
      else if (open.source === "WFH") e.raw.issue = "Conflicts with WFH";
      else if (e.at <= open.at) e.raw.issue = "Check-out precedes check-in";
      else {
        e.workDate = open.workDate || day(open.at);
        open = null;
      }
    }
    for (const { raw, ...e } of events)
      if (raw && !raw.issue) confirmed.push(e);
  }
  d.events = confirmed.sort((a, b) => a.at - b.at);
}
export function changeReader(d, u, a, now) {
  const store = d.readers,
    org = getOrg(d);
  ensure(
    allowed(org, u, "admin") && store && Object.hasOwn(locations, a.reader),
    "Reader administration requires an admin.",
  );
  const r = store.stations[a.reader],
    who = { by: u, at: now, reader: a.reader };
  if (a.action === "sync") {
    ensure(r.enabled, "Collector not enabled.");
    ensure(
      !r.request || now - r.requestedAt > staleAfter,
      "A sync is already queued.",
    );
    if (r.sample) {
      r.last = r.lastAttempt = now;
      r.failed = false;
    } else {
      r.request = crypto.randomUUID();
      r.requestedAt = now;
    }
    note(store.history, {
      ...who,
      action: r.sample ? "Sample check" : "Sync requested",
    });
    return;
  }
  const reason =
    typeof a.reason === "string" ? a.reason.trim().slice(0, 300) : "";
  ensure(reason, "Add a reason for the attendance history.");
  if (a.action === "assign") {
    const { pin, start, end = "", user, hold = false } = a;
    ensure(
      pinValid(pin) &&
        validDay(start) &&
        (!end || (validDay(end) && end >= start)),
      "Check the PIN and effective dates.",
    );
    ensure(
      hold === true ||
        (active(org, user) && org.people[user].mode !== "Remote"),
      "Choose an active employee or put this PIN on hold.",
    );
    const old = store.assignments.find((x) => x.id === a.assignment);
    ensure(
      !a.assignment || (old && old.pin === pin && old.reader === a.reader),
      "Assignment changed.",
    );
    const entry = {
      reader: a.reader,
      pin,
      start,
      end,
      user: hold ? "" : user,
      hold: !!hold,
      id: old?.id || crypto.randomUUID(),
    };
    ensure(
      !store.assignments.some(
        (x) =>
          x.reader === a.reader &&
          x.pin === pin &&
          x !== old &&
          (!end || x.start <= end) &&
          (!x.end || x.end >= start),
      ),
      "PIN dates overlap. End the earlier assignment first.",
    );
    note(store.history, {
      ...who,
      action: hold ? "PIN held" : "PIN assigned",
      reason,
      pin,
      before: old ? { ...old } : null,
      after: { ...entry },
    });
    if (old) Object.assign(old, entry);
    else store.assignments.push(entry);
  } else if (a.action === "resolve") {
    const row = store.raw[a.key];
    ensure(
      row?.reader === a.reader &&
        ["IN", "OUT", "Ignore", "Reset"].includes(a.dir),
      "Select a punch and decision.",
    );
    ensure(
      ["Ignore", "Reset"].includes(a.dir) ||
        (row.user && active(org, row.user)),
      "Assign the PIN before confirming its direction.",
    );
    const before = row.override || "Original";
    row.override = a.dir === "Reset" ? "" : a.dir;
    note(store.history, {
      ...who,
      action: "Punch · " + a.dir,
      pin: row.pin,
      key: row.id,
      punchAt: row.at,
      before,
      reason,
    });
  } else throw Error("Unknown reader action.");
  reconcilePunches(d, now);
}

export function readerView(d, u, now = Date.now()) {
  const store = d.readers;
  if (!store) return {};
  const org = getOrg(d),
    admin = allowed(org, u, "admin"),
    monitor = admin || allowed(org, u, "attendance");
  const stations = Object.entries(store.stations).map(([id, s]) => {
    const stale =
      s.enabled && !s.sample && (!s.last || now - s.last >= staleAfter);
    return {
      id,
      name: locations[id],
      enabled: s.enabled,
      verified: s.verified,
      sample: !!s.sample,
      last: s.last,
      failed: s.failed,
      queued: !!s.request,
      requestedAt: s.requestedAt,
      stale,
    };
  });
  const live = stations.filter((s) => s.enabled && !s.sample);
  const health = {
    delayed: !!(stations.some((s) => s.stale || s.failed) || d.delayed),
    syncEnabled: !!live.length,
    syncDue: live.length
      ? Math.min(...live.map((s) => (s.last || 0) + staleAfter))
      : null,
  };
  if (!monitor) return health;
  const rows = Object.values(store.raw);
  for (const s of stations)
    s.pending = rows.filter((x) => x.reader === s.id && x.issue).length;
  const detail = admin && !d.deployed;
  const pending = detail
    ? rows.filter((x) => x.issue).sort((a, b) => b.at - a.at)
    : [];
  return {
    ...health,
    monitor: {
      stations,
      ...(admin
        ? {
            pending,
            assignments: store.assignments,
            history: store.history.slice(0, 300),
            reviewed: detail
              ? rows
                  .filter((x) => !x.issue)
                  .sort((a, b) => b.at - a.at)
                  .slice(0, 500)
              : [],
            eligible: Object.keys(org.people).filter(
              (k) => active(org, k) && org.people[k].mode !== "Remote",
            ),
          }
        : {}),
    },
  };
}

// Query the full punch ledger only while an admin is actually reviewing it.
// Search terms stay out of reverse proxy URLs.
export function readerPage(d, u, { state, office = "", term = "", page = 0 }) {
  const org = getOrg(d);
  ensure(allowed(org, u, "admin"), "Reader administration requires an admin.");
  ensure(
    d.readers &&
      ["Review", "Resolved"].includes(state) &&
      (!office || Object.hasOwn(locations, office)) &&
      Number.isSafeInteger(page) &&
      page >= 0 &&
      page < 100000 &&
      typeof term === "string" &&
      term.length <= 180,
    "Invalid review filter.",
  );
  const q = term.trim().toLowerCase();
  const matches = Object.values(d.readers.raw)
    .filter(
      (r) =>
        !!r.issue === (state === "Review") &&
        (!office || r.reader === office) &&
        (!q ||
          [
            r.pin,
            locations[r.reader],
            org.people[r.user]?.name,
            r.issue,
            r.override,
            day(r.at),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    )
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  return {
    total: matches.length,
    rows: matches.slice(page * 50, page * 50 + 50),
  };
}
