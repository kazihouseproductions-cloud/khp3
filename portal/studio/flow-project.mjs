// SceneFlow owns the source snapshot. Portal owns review decisions, custom
// titles and plans. Keep reply bodies in the document and the chosen thread.
export function flowReference(item) {
  const ref = { ...item };
  delete ref.replies;
  return ref;
}

export function qFlowAvailable(item) {
  if (!item?.id || item.unavailable || item.status === "draft") return false;
  // Unanchored project notes are valid. A dangling take isn't a project note.
  return (
    item.category !== "Feedback" ||
    !!item.clipId ||
    (!item.version && item.anchor !== "clip" && item.anchor?.kind !== "clip")
  );
}

export function flowQueueMatches(row, scope, board, visibleIds) {
  if (row.scope !== scope) return false;
  const target = row.board ?? row.item?.portalBoard;
  // Legacy rows had no board. Only migrate one if its feedback still exists.
  return target != null ? target === board : visibleIds.has(row.item?.id);
}

const statusMap = {
  pending: "In progress",
  done: "Submitted",
  approved: "Approved",
  complete: "Complete",
};

// These fields can also be explicitly cleared, e.g. unassigning a note or
// removing the previous take. Do not keep stale values by merging sparse data.
const sourceFields = [
  "name",
  "owner",
  "status",
  "author",
  "authorId",
  "created",
  "department",
  "url",
  "filename",
  "scene",
  "shot",
  "shotCode",
  "stage",
  "level",
  "version",
  "clipId",
  "time",
  "sourceTime",
  "capturedTime",
  "start",
  "offset",
  "speed",
  "length",
  "sequenceId",
];

export function flowChanged(task, item) {
  const o = task.origin;
  return (
    o.unavailable ||
    o.replies != null ||
    o.mappedStatus !== item.status ||
    (o.requestedStatus && o.requestedStatus === task.status) ||
    sourceFields.some((k) => (o[k] ?? null) !== (item[k] ?? null))
  );
}

export function flowCaption(item, format) {
  return [
    "SceneFlow",
    item.category,
    item.shot,
    item.time != null ? format(item.time) : "",
    item.author,
  ]
    .filter(Boolean)
    .join(" · ");
}

function generatedCaption(caption, origin, format) {
  if (!caption || caption === flowCaption(origin, format)) return true;
  // Older edits refreshed origin.time but left the generated caption behind.
  if (origin.time == null) return false;
  const pattern = flowCaption(origin, () => "{time}");
  return caption.replace(/\d+:\d{2}\.\d{2}/, "{time}") === pattern;
}

export function applyFlowTask(task, item, people, format, initial = false) {
  const o = task.origin;
  const prior = o.requestedStatus;
  const request = statusMap[item.status];
  if (request && (initial || item.status !== o.mappedStatus)) {
    delete o.requestedStatus;
    if (task.status !== request) {
      if (task.status === "In progress" && request === "Submitted") {
        task.status = request;
      } else {
        // Approval, finalization and reopening go through Portal review.
        o.requestedStatus = request;
      }
    }
  }
  if (o.requestedStatus === task.status) delete o.requestedStatus;
  o.mappedStatus = item.status;
  if (task.title === o.name) task.title = item.name;
  if (generatedCaption(task.caption, o, format)) {
    task.caption = flowCaption({ ...item, category: o.category }, format);
  }
  if (
    item.department &&
    o.department !== item.department &&
    (!task.team || task.team === (o.department || o.defaultTeam))
  )
    task.team = item.department;
  const sameOwner = (task.owner || "") === (o.owner || "") &&
    (!!item.owner || !task.assignees?.some((name) => name !== task.owner));
  if (
    sameOwner &&
    item.owner !== o.owner &&
    (!item.owner || people.includes(item.owner))
  ) {
    task.owner = item.owner || "";
    task.assignees = item.owner ? [item.owner] : [];
  }
  if (initial || task.level == null || String(task.level) === String(o.level)) {
    if (item.level != null) task.level = String(item.level);
    else if (o.level != null) delete task.level;
  }
  if (item.scene || o.scene) task.scene = item.scene || "";
  if (item.shotCode || o.shotCode || item.shot || o.shot)
    task.shot = item.shotCode || item.shot || "";
  if (item.category === "Shots") {
    o.link = item.id;
    if (
      item.length > 0 &&
      task.status !== "Complete" &&
      (!task.seconds || task.seconds === +Number(o.length).toFixed(3))
    )
      task.seconds = +item.length.toFixed(3);
  }
  for (const key of sourceFields) {
    if (item[key] == null) delete o[key];
    else o[key] = item[key];
  }
  delete o.unavailable;
  delete o.replies;
  return o.requestedStatus && prior !== o.requestedStatus;
}

export function parseFlowMoment(params, shot, duration) {
  const value = (key) =>
    params.get(key)?.trim() ? Number(params.get(key)) : NaN;
  const at = value("at");
  if (
    !Number.isFinite(shot?.start) ||
    !Number.isFinite(shot.length) ||
    !Number.isFinite(at) ||
    at < 0 ||
    at < shot.start ||
    at >= shot.start + shot.length
  )
    return null;
  const start = value("from");
  const end = value("to");
  const moment = {
    at,
    sourceTime: (shot.offset || 0) + (at - shot.start) * (shot.speed || 1),
  };
  if (!Number.isFinite(moment.sourceTime)) return null;
  if (start >= 0 && end > start && end <= duration)
    Object.assign(moment, { rangeStart: start, rangeEnd: end });
  return moment;
}
