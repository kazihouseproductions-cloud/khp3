import { day } from "./business-date.mjs";
import { people as initialPeople } from "./seed.mjs";

function check(
  value,
  message = "This action is unavailable for your account.",
) {
  if (!value) throw Error(message);
}
function note(value) {
  return typeof value === "string" ? value.trim() : "";
}
export function validDay(date) {
  return (
    typeof date === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date)
  );
}
export const pendingExtension = (t) =>
  t?.extensions?.find((x) => x.status === "Pending");
export const awaitingDecision = (t) =>
  t.review === "Submitted" || !!pendingExtension(t);
export const taskRoute = (t, anchor) => [
  "Projects",
  t.project,
  "Task",
  t.id,
  ...(anchor ? [anchor] : []),
];
// Older local previews only stored a review label and a task history.
// Preserve the current pin without attributing unknown decisions to anyone.
export function deliveries(t) {
  if (t.deliveries) return t.deliveries;
  if (!t.review) return [];
  const submitted = t.history.find((h) => h.kind === "Submitted");
  const decision =
    t.review !== "Submitted" && t.history.find((h) => h.kind === t.review);
  return [
    {
      id: "initial",
      status: t.review,
      file: t.file,
      version: t.version,
      by: submitted?.by,
      at: submitted?.at,
      due: t.due,
      decision: decision
        ? { ...decision, note: decision.text.split(" — ").slice(1).join(" — ") }
        : undefined,
    },
  ];
}
export function preserveReview(t) {
  const rounds = deliveries(t);
  if (t.review === "Submitted")
    check(false, "Finish the pending review before changing its file.");
  if (rounds.length) t.deliveries = rounds;
  // A new working file is not a new submission. Keep any requested changes visible.
  if (t.review === "Approved") t.review = "";
}
function extensionDate(t, date, now) {
  check(
    t.due && validDay(date) && date > t.due && date >= day(now),
    "Choose a later deadline, today or in the future.",
  );
}
function record(t, by, at, text, kind) {
  t.history.unshift({ by, at, text, kind });
}
function resolve(t, x, status, by, at, reason) {
  check(
    x && x.status === "Pending" && x.from === t.due,
    "This extension is no longer pending.",
  );
  x.status = status;
  x.decision = { by, at, note: reason };
  if (status === "Approved") t.due = x.to;
  record(
    t,
    by,
    at,
    "Extension " +
      status.toLowerCase() +
      " · " +
      x.from +
      " → " +
      x.to +
      (reason ? " — " + reason : ""),
    "Extension " + status.toLowerCase(),
  );
}
export function closeExtension(t, by, at, reason) {
  const x = pendingExtension(t);
  if (x) resolve(t, x, "Closed", by, at, reason);
}
export function extendDelivery(t, p, action, user, isLead, now) {
  const x = pendingExtension(t);
  const { status, to } = action;
  const reason = note(action.reason);
  if (status === "Requested" || status === "Extended") {
    check(status === "Requested" ? t.owner === user : isLead);
    check(!x, "A deadline request is already pending.");
    check(
      (!p || t.phase !== p.done) && t.review !== "Approved",
      "This task is already complete.",
    );
    check(reason, "Give a reason for the extension.");
    extensionDate(t, to, now);
    const entry = {
      id: crypto.randomUUID(),
      status: "Pending",
      from: t.due,
      to,
      reason,
      by: user,
      at: now,
    };
    (t.extensions ??= []).push(entry);
    if (status === "Extended") resolve(t, entry, "Approved", user, now, reason);
    else
      record(
        t,
        user,
        now,
        "Requested extension · " + t.due + " → " + to + " — " + reason,
        "Extension requested",
      );
    return;
  }
  check(x && action.requestId === x.id, "This extension is no longer pending.");
  if (status === "Withdrawn") check(user === x.by);
  else {
    check(isLead && user !== x.by && ["Approved", "Declined"].includes(status));
    if (status === "Declined")
      check(reason, "Explain why the extension was declined.");
    if (status === "Approved") extensionDate(t, x.to, now);
  }
  resolve(t, x, status, user, now, reason);
}

export function reviewTask(t, files, action, user, isLead, isAdmin, now) {
  const { status } = action;
  const text = note(action.note);
  const rounds = deliveries(t);
  if (status === "Submitted") {
    check(
      (isLead || t.owner === user) &&
        !["Submitted", "Approved"].includes(t.review),
    );
    const file = action.file ?? t.file ?? "";
    const f = files.find((x) => x.project === t.project && x.id === file);
    const version = file
      ? (action.version ?? (file === t.file ? t.version : f?.versions.length))
      : null;
    check(
      !file || (f && Number.isInteger(version) && f.versions[version - 1]),
      "Choose a saved file version from this project.",
    );
    check(file || text, "Attach a file or describe what you’re delivering.");
    const round = {
      id: crypto.randomUUID(),
      status,
      by: user,
      at: now,
      file,
      version,
      note: text,
      due: t.due,
    };
    rounds.push(round);
    t.file = file;
    t.version = version;
  } else {
    const round = rounds.at(-1);
    check(
      t.review === "Submitted" &&
        round?.status === "Submitted" &&
        (status === "Approved"
          ? isAdmin
          : status === "Changes requested" && isLead),
    );
    check(
      !action.round || action.round === round.id,
      "A different submission is now under review.",
    );
    if (status === "Changes requested") {
      check(text, "Explain what needs changing.");
      if (action.due && action.due !== t.due) {
        extendDelivery(
          t,
          null,
          { status: "Extended", to: action.due, reason: text },
          user,
          isLead,
          now,
        );
      }
    } else closeExtension(t, user, now, "Delivery approved");
    round.status = status;
    round.decision = { by: user, at: now, note: text, due: t.due };
  }
  t.deliveries = rounds;
  t.review = status;
  const version = t.file ? " · v" + t.version : "";
  record(
    t,
    user,
    now,
    status +
      " · Delivery " +
      rounds.length +
      version +
      (text ? " — " + text : ""),
    status,
  );
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function mentionTokens(text, members, people = process.env.KHP_AUTH ? {} : initialPeople) {
  const names = members
    .filter((u) => people[u])
    .sort((a, b) => people[b].name.length - people[a].name.length);
  if (!names.length || !text) return [text || ""];
  const byName = new Map(names.map((k) => [people[k].name.toLowerCase(), k]));
  const re = new RegExp(
    "(?<![\\p{L}\\p{N}_.@])@(" +
      names.map((k) => escape(people[k].name)).join("|") +
      ")(?![\\p{L}\\p{N}_])",
    "giu",
  );
  const parts = [];
  let i = 0;
  for (const match of text.matchAll(re)) {
    parts.push(text.slice(i, match.index), {
      id: byName.get(match[1].toLowerCase()),
      label: match[0],
    });
    i = match.index + match[0].length;
  }
  parts.push(text.slice(i));
  return parts;
}
export const mentionedUsers = (text, members, people = process.env.KHP_AUTH ? {} : initialPeople) => [
  ...new Set(
    mentionTokens(text, members, people).flatMap((x) => (x?.id ? [x.id] : [])),
  ),
];
export function commentIsForMe(d, m) {
  if (!m.taskId) return true;
  const t = d.tasks.find((x) => x.id === m.taskId);
  return (
    t &&
    (t.owner === d.user ||
      m.mentions?.includes(d.user) ||
      (m.parent &&
        d.posts.some(
          (x) =>
            (x.id === m.parent || x.id === m.replyTo) && x.author === d.user,
        )))
  );
}
