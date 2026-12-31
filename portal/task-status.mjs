// @ts-check
// QBoard NAS 70.1, src/app.js (st) and src/supervision.js (statusName).
// Portal can have custom phase names, a separate review decision and a custom finish phase.
/** @param {Pick<import("./desk-types").Assignment,"phase"|"review"|"owner"|"start"|"due">} task
 * @param {string|undefined} done @param {string} today */
export function taskStatus(task, done, today) {
  if (done && task.phase === done) return "Complete";
  if (!task.review && "studioReview" in task && task.studioReview === "Submitted")
    return "In review";
  // A recorded delivery takes precedence over an old planning phase.
  if (
    "deliveries" in task && Array.isArray(task.deliveries) &&
    task.deliveries.length && task.review
  ) {
    if (task.review === "Changes requested") return "Needs revision";
    if (task.review === "Submitted") return "In review";
    if (task.review === "Approved") return "Approved";
  }
  // Portal preserves existing dates and reviews across moves. Explicit planning
  // and active phases determine their own icon before schedule inference.
  const phase = (task.phase || "").trim().toLowerCase();
  if (phase === "in progress") return "In progress";
  if (["assigned", "to do", "backlog"].includes(phase))
    return task.due && task.owner ? "Assigned" : "To plan";
  if (["to plan", "unplanned"].includes(phase)) return "To plan";
  const state = (task.review || phase).trim().toLowerCase();
  if (state === "approved") return "Approved";
  if (["submitted", "in review", "review", "awaiting review"].includes(state))
    return "In review";
  if (
    ["returned", "needs revision", "changes requested", "revision"].includes(
      state,
    )
  )
    return "Needs revision";
  if (!task.due || !task.owner) return "To plan";
  if (task.start && task.start > today) return "Assigned";
  return "In progress";
}

// Original QBoard path data from src/app.js. Assigned adds a center dot and
// revisions use the source return mark so the distinction survives without color.
const diamond = "M12 3l8 9-8 9-8-9z";
export const taskMarks = {
  "To plan": { symbol: "diamond", path: diamond },
  Assigned: { symbol: "diamond", path: diamond },
  "In progress": { symbol: "circle", path: "M12 3a9 9 0 1 0 .1 0" },
  "Needs revision": { symbol: "revert", path: "M4 6v6h6M4 12a8 8 0 1 1 3 7" },
  "In review": { symbol: "check", path: "m4 12 5 5L20 6" },
  Approved: {
    symbol: "thumb",
    path: "M3 10h4v11H3zm6 10V10l5-8q3 0 1 7h5q2 0 1 3l-2 8z",
  },
  Complete: {
    symbol: "star",
    path: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  },
};
