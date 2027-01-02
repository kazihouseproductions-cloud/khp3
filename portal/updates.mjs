import { day } from "./business-date.mjs";
import { messageLinks } from "./model.mjs";
import { messageTitle } from "./message-preview.mjs";
import {
  commentIsForMe,
  mentionedUsers,
  pendingExtension,
} from "./task-work.mjs";
import { nextActor, typeLabel } from "./requests.mjs";

export function alertSection(r) {
  return r.file ? "Files" : r.task ? "Tasks" : r.post ? "Thread" : "";
}

// Recompute from the viewer's currently authorized records. A read receipt never grants access.
export function notificationHistory(d, today = day()) {
  const id = d.user;
  const read = new Set(d.read);
  const projects = new Map(d.projects.map((p) => [p.id, p]));
  const feed = [];
  const tasks = new Map(d.tasks.map((t) => [t.id, t]));
  const posts = new Map(d.posts.map((m) => [m.id, m]));
  for (const m of d.posts) {
    if (m.author === id || !commentIsForMe(d, m)) continue;
    const task = tasks.get(m.taskId);
    const mentioned = (
      m.mentions ?? mentionedUsers(m.text, [id], d.people)
    ).includes(id);
    const reply =
      m.parent &&
      (posts.get(m.replyTo)?.author === id ||
        posts.get(m.parent)?.author === id);
    feed.push({
      id: m.id,
      at: m.at,
      project: m.project,
      by: m.author,
      kind: mentioned
        ? "Mention"
        : m.parent
          ? "Reply"
          : task
            ? "Task comment"
            : m.project.startsWith("dm:")
              ? "Direct message"
              : "Message",
      text: messageTitle(m),
      post: task ? undefined : m.parent || m.id,
      task: task?.id,
      comment: task ? m.id : undefined,
      context: task?.title,
      personal: !!reply || mentioned || task?.owner === id,
    });
  }
  for (const r of d.reports) {
    const last = r.events.at(-1);
    const mine = nextActor(r) === id;
    if (!mine && last.by === id) continue;
    feed.push({
      id: "report/" + r.id + "/" + r.events.length,
      request: r.id,
      kind: mine
        ? r.user === id
          ? "Information needed"
          : "Request to review"
        : last.status,
      text: typeLabel(r.type) + " · " + r.id,
      by: last.by,
      at: last.at,
      context: "Reports",
      action: mine ? "Request" : "",
    });
  }
  for (const t of d.tasks) {
    const extension = pendingExtension(t) || t.extensions?.at(-1);
    if (extension) {
      const pending =
        extension.status === "Pending" &&
        d.rights.includes("manage") &&
        extension.by !== id;
      const pairedRevision =
        t.review === "Changes requested" &&
        t.deliveries?.at(-1)?.decision?.at === extension.decision?.at;
      if (
        pending ||
        (!pairedRevision &&
          t.owner === id &&
          extension.decision &&
          extension.decision.by !== id)
      ) {
        feed.push({
          id: "deadline/" + extension.id + "/" + extension.status,
          task: t.id,
          anchor: "deadline",
          project: t.project,
          at: extension.decision?.at ?? extension.at,
          by: extension.decision?.by ?? extension.by,
          kind: pending
            ? "Extension"
            : "Extension " + extension.status.toLowerCase(),
          action: pending ? "Extension" : "",
          text: t.title,
          personal: true,
        });
      }
    }
    const h = t.history[0],
      mine = t.owner === id;
    const decision =
      t.review &&
      t.history.find((x) => x.kind === t.review || x.text.startsWith(t.review));
    const assigned = t.history.find(
      (x) => x.kind === "Assigned work" || x.text === "Created task",
    );
    const pending = d.rights.includes("manage") && t.review === "Submitted";
    const revision = mine && t.review === "Changes requested";
    const approved = mine && t.review === "Approved";
    const due =
      mine &&
      !t.review &&
      t.phase !== projects.get(t.project).done &&
      t.due &&
      t.due <= today;
    const action = pending
      ? "Review"
      : revision
        ? "Revision"
        : due
          ? t.due === today
            ? "Due today"
            : "Overdue"
          : "";
    const event =
      pending || revision || approved ? decision : due ? assigned : h;
    if (
      !action &&
      (!mine ||
        !event ||
        event.by === id ||
        event.kind?.startsWith("Extension "))
    )
      continue;
    const kind =
      action ||
      (approved
        ? "Approved"
        : h === assigned
          ? "Assigned work"
          : "Task updated");
    const key = ["task", t.id, kind, event?.at || 0, due ? t.due : ""].join(
      "/",
    );
    feed.push({
      id: key,
      kind,
      at: event?.at || 0,
      task: t.id,
      by: event?.by,
      project: t.project,
      text: t.title,
      anchor: pending || revision || approved ? "delivery" : undefined,
      action,
      assigned:
        !!assigned &&
        assigned === h &&
        mine &&
        assigned.by !== id &&
        !read.has(key),
    });
  }
  // One conversation update covers files uploaded with it. People outside
  // a private conversation still receive the ordinary project file update.
  const posted = new Set();
  for (const m of d.posts)
    for (const link of messageLinks(m)) {
      if (link.kind !== "File") continue;
      const version = d.files.find((f) => f.id === link.id)?.versions[
        link.version - 1
      ];
      if (
        version?.owner === m.author &&
        m.at >= version.at &&
        m.at - version.at < 600000
      )
        posted.add(version.notice || version.src);
    }
  for (const t of d.tasks)
    for (const round of t.deliveries || []) {
      const v = d.files.find((f) => f.id === round.file)?.versions[
        round.version - 1
      ];
      if (v?.owner === round.by && round.at === v.at)
        posted.add(v.notice || v.src);
    }
  for (const f of d.files) {
    for (const [index, v] of f.versions.entries()) {
      if (!d.deployed && index !== f.versions.length - 1) continue;
      if (
        (v.notice || !v.src.includes(".")) &&
        v.owner !== id &&
        !posted.has(v.notice || v.src)
      )
        feed.push({
          id: v.notice || v.src,
          by: v.owner,
          version: index + 1,
          kind: index > 0 ? "Revision uploaded" : "New file",
          at: v.at,
          file: f.id,
          project: f.project,
          text: f.name,
          earlier: index !== f.versions.length - 1,
        });
    }
  }
  if (d.earlierUpdates?.length) {
    const current = new Set(feed.map((x) => x.id));
    const cases = new Map(d.reports.map((r) => [r.id, r]));
    for (const old of d.earlierUpdates) {
      if (current.has(old.id)) continue;
      const task = tasks.get(old.task),
        r = cases.get(old.request);
      if (!task && !r) continue;
      feed.push({
        ...old,
        project: task?.project,
        text: task?.title || typeLabel(r.type) + " · " + r.id,
        earlier: true,
      });
    }
  }
  return feed
    .filter((a) => {
      if (a.action) return true;
      if (
        a.personal ||
        !a.project ||
        a.kind === "Direct message" ||
        (!d.prefs.directOnly && !d.prefs.quiet?.includes(a.project))
      )
        return true;
      return (
        ["Mention", "Assigned work", "Approved"].includes(a.kind) ||
        (a.kind === "Reply" &&
          d.posts.find((m) => m.id === a.post)?.author === id)
      );
    })
    .sort((a, b) => b.at - a.at);
}

// An acknowledged decision stays in the action queue until someone acts.
export function updates(d, today = day()) {
  const read = new Set(d.read);
  return notificationHistory(d, today)
    .filter((a) => !a.earlier && (a.action || !read.has(a.id)))
    .sort(
      (a, b) =>
        Number(read.has(a.id)) - Number(read.has(b.id)) ||
        Number(!!b.action) - Number(!!a.action),
    );
}

export function notificationGroup(row) {
  if (row.request) return "Reports";
  if (row.file) return "Files";
  if (row.task) return "Tasks";
  return "Messages";
}
export function filterNotifications(rows, read, tab, group) {
  return rows.filter(
    (r) =>
      (!group || notificationGroup(r) === group) &&
      (tab === "Unread"
        ? !r.earlier && !read.has(r.id)
        : tab === "Needs action"
          ? !!r.action
          : true),
  );
}

export function suggestions(d, feed) {
  const projects = new Map(d.projects.map((p) => [p.id, p]));
  const roots = d.projects.filter((p) => !projects.has(p.parent));
  const direct = feed
    .filter(
      (r) =>
        r.assigned ||
        r.kind === "Revision" ||
        r.kind === "Extension" ||
        (r.comment && r.personal) ||
        r.kind === "Mention" ||
        (r.kind === "Review" && r.at),
    )
    .sort((a, b) => b.at - a.at)
    .map((r) => r.project);
  const owned = d.tasks
    .filter(
      (t) =>
        t.owner === d.user &&
        t.phase !== projects.get(t.project).done &&
        !["Submitted", "Approved"].includes(t.review),
    )
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"))
    .map((t) => t.project);
  const order = [
    ...direct.slice(0, 1),
    ...(d.prefs.recent || []).slice(0, 1),
    ...direct,
    ...(d.prefs.recent || []),
    ...feed.filter((r) => r.action && r.at).map((r) => r.project),
    ...(d.prefs.stars || []),
    ...owned,
    ...roots.map((p) => p.id),
  ];
  return [...new Set(order)]
    .map((k) => projects.get(k))
    .filter(Boolean)
    .slice(0, 3);
}
