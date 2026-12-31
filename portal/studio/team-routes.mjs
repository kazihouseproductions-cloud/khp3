// The ID distinguishes an explicit recipient from an existing project topic.
// Never reinterpret a stale team destination as a public project channel.
import { destinations } from "../model.mjs";
import { teamInbox, cardSource } from "../module-threads.mjs";

export const isTeamRoute = (s) =>
  typeof s === "string" && s.startsWith("Team · ");
export const teamRoute = (t) => "Team · " + t.name + " [" + t.id + "]";

export function studioTeams(d, project) {
  const jobs = new Map(
    d.tasks
      .filter((t) => t.project === project)
      .map((t) => [t.id, t.studioId || t.id]),
  );
  const posts = new Map(
    d.posts.filter((p) => !p.restricted).map((p) => [p.id, p]),
  );
  return teamInbox(d).map((t) => {
    const eligible = destinations(d.projects, "team:" + t.id, d.teams).some(
      (p) => p.id === project,
    );
    const channel = teamRoute(t);
    const rows = t.posts.map((row) => {
      const p = posts.get(row.id);
      const root = p.parent ? posts.get(p.parent) : p;
      if (root?.project !== p.project || root.folder !== project) return row;
      return {
        ...row,
        project,
        parent: p.parent,
        channel,
        time: new Date(p.at).toISOString(),
        tasks: (root.links || [])
          .filter((l) => l.kind === "Task")
          .map((l) => jobs.get(l.id))
          .filter(Boolean),
        sourceDiscussion:
          root.studioDiscussion?.thread || root.studioCard?.discussion,
        itemKey: root.studioDiscussion?.key,
        portalBoard: root.studioDiscussion?.board || root.studioCard?.board,
        card: root.studioCard?.card,
        text: cardSource(p)?.text ?? row.text,
      };
    });
    return { ...t, posts: rows, eligible, channel };
  });
}

export function splitRoutes(names, teams) {
  const recipients = [],
    topics = [];
  for (const name of new Set(names)) {
    if (!name || name === "Item only") continue;
    if (!isTeamRoute(name)) {
      topics.push(name);
      continue;
    }
    const team = teams.find((t) => t.eligible && t.channel === name);
    if (!team)
      throw Error(
        "Team unavailable. Check membership and shared project access.",
      );
    recipients.push(team);
  }
  if (!topics.length && !recipients.length)
    throw Error("Choose a destination or keep this comment on the item.");
  return { recipients, topics };
}

// A team post always carries a project link. This also lets the ordinary
// Portal composer enforce its existing all-participants access check.
export function teamPost(snapshot, project, team, message, resources) {
  const {
    reference: ref,
    task,
    text,
    sourceDiscussion: thread,
    itemKey: key,
  } = message;
  const links = [];
  if (task && task !== project) {
    const job = snapshot.tasks.find(
      (t) => t.project === project && (t.studioId || t.id) === task,
    );
    if (!job) throw Error("This task is unavailable.");
    links.push({ kind: "Task", id: job.id });
  }
  if (ref?.portalBoard) {
    const board = snapshot.boards.find(
      (b) => b.id === ref.portalBoard && b.project === project,
    );
    if (!board) throw Error("Source board unavailable.");
    const link = { kind: board.type, id: board.id };
    if (board.type === "Cutroom") {
      const scene =
        ref.anchor || ref.anchors?.[0] || ref.id?.replace(/^scene\//, "");
      if (board.scenes?.some((s) => s.id === scene)) link.scene = scene;
    } else if (board.type === "SceneFlow") {
      const shot = board.shots?.find(
        (s) => s.clip === (ref.clipId || ref.link || ref.id),
      );
      if (board.notes?.some((n) => n.feedback === ref.id))
        link.feedback = ref.id;
      else if (shot)
        Object.assign(link, {
          clip: shot.clip,
          at: ref.at ?? ref.time ?? shot.start,
        });
    }
    links.push(link);
  }
  const urls = new Set(
    [message.media, ...(message.photos || [])]
      .filter(Boolean)
      .map((f) => f.url),
  );
  for (const url of urls) {
    const file = resources.find((r) => r.url === url);
    if (!file) throw Error("Attachment unavailable.");
    const [id, version] = file.id.split(":");
    links.push({ kind: "File", id, version: Number(version) });
  }
  if (!links.length && !message.parent) throw Error("Choose a project source.");
  return {
    op: "post",
    project: "team:" + team.id,
    folder: project,
    text,
    links,
    parent: message.parent,
    studioDiscussion: { thread, key, board: ref?.portalBoard },
    ...(ref?.portalBoard ? { studioReference: ref } : {}),
  };
}
