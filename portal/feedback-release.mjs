import {
  applyFlowTask,
  flowReference,
  qFlowAvailable,
} from "./studio/flow-project.mjs";
import { feedbackDue } from "./module-threads.mjs";

// Update a fresh desk snapshot, never the editor document. Both the browser
// demo and the ordinary frontend use the same source and grouping rules.
export function stageFeedback(
  snapshot,
  source,
  boards,
  project,
  row,
  now = Date.now(),
) {
  if (
    row.scope !== "p/" + project ||
    !row.board ||
    row.by !== snapshot.data.portal?.actor ||
    !row.item?.id ||
    !(now - Number(row.item.created) >= 3600000)
  )
    return false;
  const item = source.items?.find((n) => n.id === row.item.id);
  const { data } = snapshot;
  const sameBoard = (o) =>
    o?.scope === row.scope &&
    o.kind === "flow" &&
    (o.portalBoard === row.board ||
      (!o.portalBoard &&
        boards.filter(
          (b) =>
            b.type === "SceneFlow" && (!b.project || b.project === project),
        ).length === 1));
  const find = (id) =>
    data.tasks.find((t) => sameBoard(t.origin) && t.origin.id === id);
  const same = (r) =>
    r.scope === row.scope &&
    r.board === row.board &&
    r.by === row.by &&
    r.item?.id === row.item.id;
  if (!data.feedbackQueue?.some(same)) return false;
  const clip = source.shots?.find((s) => s.id === item?.clipId);
  if (
    !find(row.item.id) &&
    item?.category === "Feedback" &&
    qFlowAvailable(item) &&
    (!item.clipId || clip) &&
    feedbackDue(item, row.by, "After 1 hour", now)
  ) {
    const root = data.tasks.find((t) => t.id === project);
    function create(i, parent) {
      const owner = data.people.includes(i.owner) ? i.owner : "";
      const team = i.department || root.team;
      const task = {
        id: crypto.randomUUID(),
        parent,
        title: i.name || "Correction",
        owner,
        assignees: owner ? [owner] : [],
        team,
        supervisor: root.supervisor || data.portal.boss,
        status: "In progress",
        start: "",
        due: i.due || "",
        origin: {
          ...flowReference(i),
          kind: "flow",
          scope: row.scope,
          portalBoard: row.board,
        },
      };
      if (i.stage) task.stage = i.stage;
      if (i.length > 0) task.seconds = i.length;
      applyFlowTask(task, i, data.people, (time) => String(time), true);
      data.tasks.push(task);
      return task;
    }
    let parent = root;
    if (clip) {
      const key = "group/Shot/" + clip.id;
      parent =
        find(key) ||
        find(clip.id) ||
        create(
          {
            ...clip,
            id: key,
            link: clip.id,
            category: "Shot",
            owner: item.owner,
            department: item.department,
            name: clip.name || item.shot || "Shot",
          },
          project,
        );
    }
    create(item, parent.id);
  } else if (
    item &&
    qFlowAvailable(item) &&
    !find(item.id) &&
    Number(item.created) > now - 3600000
  )
    return false;
  data.feedbackQueue = data.feedbackQueue.filter((r) => !same(r));
  return true;
}
