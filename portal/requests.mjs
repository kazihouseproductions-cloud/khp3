import {
  getOrg,
  supervisorOf,
  reportsOf,
  requestRoute,
  personKeys,
} from "./organization.mjs";
import { validDay } from "./task-work.mjs";

export const supervisor = (user, org = getOrg()) => supervisorOf(org, user);
export const directReports = (user, org = getOrg()) => reportsOf(org, user);
export const requestTypes = [
  "Leave",
  "Early leave",
  "Attendance correction",
  "Equipment",
  "Bug report",
];
export const issueType = (type) => ["Equipment", "Bug report"].includes(type);
export const typeLabel = (type) =>
  type === "Equipment" ? "Equipment issue" : type;
export const requestTitle = (r) =>
  r.summary ||
  r.equipment ||
  (r.type === "Leave" && r.leaveType
    ? r.leaveType + " leave"
    : typeLabel(r.type));
export const routing = (type, user, org = getOrg()) =>
  requestRoute(org, type, user);
export const openRequest = (r) =>
  ["Pending", "Submitted", "In review", "Needs information"].includes(r.status);
export const nextActor = (r) =>
  !openRequest(r)
    ? null
    : r.status === "Needs information"
      ? r.user
      : r.assigned;
export const reviewerIds = (org = getOrg()) =>
  new Set(
    personKeys(org).flatMap((u) =>
      requestTypes.map((t) => routing(t, u, org).owner),
    ),
  );
export const requestView = (r, org = getOrg()) => {
  const type = r.type === "Correction" ? "Attendance correction" : r.type;
  const issue = issueType(type);
  const status = issue && r.status === "Pending" ? "Submitted" : r.status;
  const assigned = r.assigned || r.reviewer || routing(type, r.user, org).owner;
  const events = r.events || [
    { status: issue ? "Submitted" : "Pending", by: r.user, at: r.at },
    ...(r.decided
      ? [{ status, by: r.reviewer, at: r.decided, note: r.note }]
      : []),
  ];
  return { ...r, type, assigned, status, events };
};
const requireValue = (
  test,
  msg = "Only the assigned reviewer or requester can take this action.",
) => {
  if (!test) throw Error(msg);
};
const clean = (value) => (typeof value === "string" ? value.trim() : "");
export function fileRequest(d, u, a, now, visible) {
  const type = a.type === "Correction" ? "Attendance correction" : a.type;
  requireValue(requestTypes.includes(type), "Choose a request type.");
  const reason = clean(a.reason);
  requireValue(reason, "Add details before submitting.");
  requireValue(validDay(a.date), "Choose a valid date.");
  const assigned = routing(type, u, getOrg(d)).owner;
  requireValue(assigned && assigned !== u);
  const extra = {};
  if (type === "Leave") {
    requireValue(
      ["Casual", "Sick", "Unpaid"].includes(a.leaveType),
      "Choose a leave type.",
    );
    requireValue(validDay(a.end) && a.end >= a.date, "Check the leave dates.");
    Object.assign(extra, { leaveType: a.leaveType, end: a.end });
  }
  if (type === "Early leave") {
    requireValue(
      /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time),
      "Choose a departure time.",
    );
    extra.time = a.time;
  }
  if (type === "Bug report") {
    requireValue(
      clean(a.system) && clean(a.summary),
      "Enter the app or device and a short summary.",
    );
    Object.assign(extra, {
      system: clean(a.system),
      summary: clean(a.summary),
    });
  }
  if (type === "Equipment") {
    requireValue(clean(a.equipment), "Name the affected equipment.");
    extra.equipment = clean(a.equipment);
  }
  if (issueType(type) && a.task) {
    const task = visible.tasks.find((t) => t.id === a.task);
    requireValue(
      task && visible.projects.some((p) => p.id === task.project),
      "Task unavailable.",
    );
    extra.task = task.id;
  }
  const status = issueType(type) ? "Submitted" : "Pending";
  d.reports.unshift({
    id: "REQ-" + (1001 + d.reports.length),
    type,
    user: u,
    at: now,
    date: a.date,
    receipt: a.request,
    reason,
    status,
    assigned,
    ...extra,
    events: [{ by: u, at: now, status, assigned }],
  });
}
export function actOnRequest(d, u, a, now) {
  const original = d.reports.find((x) => x.id === a.id);
  requireValue(original);
  const r = requestView(original, getOrg(d));
  requireValue(u === r.user || u === r.assigned);
  const author = u === r.user;
  const text = clean(a.note);
  const issue = issueType(r.type);
  const want = a.status;
  const current = r.status;
  if (a.expected != null)
    requireValue(
      a.expected === r.events.length,
      "This request has changed. Check its latest status.",
    );
  let status = want,
    assigned = r.assigned;
  if (author) {
    if (want === "Withdrawn")
      requireValue(
        ["Pending", "Needs information", "Submitted"].includes(current),
      );
    else if (want === "Resubmitted") {
      requireValue(
        current === "Needs information" && text,
        "Reply to the reviewer first.",
      );
      status = r.resume;
    } else {
      requireValue(
        issue && current === "Resolved" && want === "Reopened" && text,
        "Describe what still needs fixing.",
      );
      status = "Submitted";
      assigned = routing(r.type, r.user, getOrg(d)).owner;
    }
  } else {
    requireValue(u === nextActor(r) && u !== r.user);
    if (want === "Escalated") {
      const to = routing(r.type, r.user, getOrg(d)).escalation;
      requireValue(
        to && to !== r.assigned && text,
        "Include a reason for escalating this to studio operations.",
      );
      assigned = to;
      status = current;
    } else if (want === "Needs information") {
      requireValue(text, "Write a question for the requester.");
      r.resume = current;
    } else if (issue) {
      requireValue(
        (current === "Submitted" && want === "In review") ||
          (current === "In review" && want === "Resolved"),
      );
      if (want === "Resolved") requireValue(text, "Describe the resolution.");
    } else {
      requireValue(
        current === "Pending" && ["Approved", "Declined"].includes(want),
      );
      if (want === "Declined") requireValue(text, "Explain the decision.");
    }
  }
  const event = { by: u, at: now, status: want, note: text, assigned };
  Object.assign(original, {
    ...r,
    status,
    assigned,
    events: [...r.events, event],
  });
  if (["Resolved", "Declined", "Approved"].includes(status))
    Object.assign(original, { reviewer: u, decided: now, note: text });
}
