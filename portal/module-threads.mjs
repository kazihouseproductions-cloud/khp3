// Browser adapters for the existing Portal and Studio Desk message formats.
export function projectPosts(d, project) {
  return d.posts.filter(p => p.project === project && !p.restricted)
    .map(({ id, at, author, text, parent, links }) => ({
      id, project, at, by: d.people[author]?.name || "Former member", text, parent, links,
    }));
}

export function threadTopics(message) {
  if (message.direct) return [];
  return [...new Set((message.postChannels || [message.channel])
    .filter(name => typeof name === "string" && name && name !== "Item only" && !name.startsWith("Project · ")))];
}

export function threadMatches(post, kind) {
  return !kind || (post.links || []).some(link => link.kind === kind);
}

// Both views return project posts in creation order. An editor post can have
// a different ID in Portal. Refuse to correlate mismatched snapshots by text.
export function connectThreads(data, posts) {
  const project = data.tasks.find(t => !t.parent);
  const byPost = new Map();
  if (!project) return byPost;
  const channel = "Project · " + project.title;
  const publicRows = data.messages.filter(m => !m.direct);
  // One view may already contain a newly posted reply. The existing thread
  // is still known when the shorter view is an exact prefix of the other.
  const shared = Math.min(publicRows.length, posts.length);
  const byId = new Map(data.messages.map(m => [m.id, m]));
  const aligned = posts.slice(0, shared).every((p, i) =>
    p.project === project.id && p.at === Date.parse(publicRows[i].time) &&
    p.by === publicRows[i].by && p.text === publicRows[i].text &&
    (!byId.has(p.id) || byId.get(p.id) === publicRows[i]));
  posts.forEach((p, i) => {
    if (p.project !== project.id) return;
    const m = aligned ? publicRows[i] : byId.get(p.id);
    if (!m || m.direct) return;
    byPost.set(p.id, m);
    const card = cardSource(p);
    if (card) m.portalCard = card;
    const link = p.links?.find(l => ["Cutroom", "SceneFlow"].includes(l.kind));
    if (link && !m.reference) {
      m.reference = {
        kind: link.kind === "Cutroom" ? "writer" : "flow",
        scope: "p/" + project.id, portalBoard: link.id,
        id: link.scene ? "scene/" + link.scene : link.feedback || link.clip || "",
        anchor: link.scene, at: link.at, name: link.kind,
      };
    }
    if (m.reference && link && !m.reference.portalBoard) m.reference.portalBoard = link.id;
    const root = byPost.get(p.parent);
    if (root && root !== m) m.reply = root.id;
  });
  for (const m of data.messages) {
    const root = byId.get(m.reply || m.parent || m.replyTo);
    if (root && ((!root.direct && !m.direct) ||
      (root.direct?.length === 2 && m.direct?.length === 2 && root.direct.every(n => m.direct.includes(n))))) {
      m.reply = root.id;
      m.channel = root.channel;
      m.postChannels = root.postChannels;
    }
    if (!m.direct && (!m.channel || m.channel === project.title)) m.channel = channel;
  }
  return byPost;
}

export function canShareDiscussion(names) {
  return names.some(name => name && name !== "Item only");
}

// The timer is checked by the open SceneFlow editor. An explicit batch uses
// its own confirmation, so manual delivery never becomes due here.
export function feedbackDue(item, actor, mode, now = Date.now()) {
  if (!actor || (item.authorId || item.author) !== actor ||
      item.status === "draft" || !item.created) return false;
  return mode === "Immediately" ||
    (mode === "After 1 hour" && now - item.created >= 3600000);
}

export function prepareMessage(message, messages) {
  const m = { ...message };
  if (m.reply) {
    const root = messages.find(x => x.id === m.reply);
    if (!root) throw Error("This thread is unavailable. Reopen Messages.");
    m.parent = root.id;
    m.task = root.task;
    m.channel = root.channel;
    m.postChannels = root.postChannels;
    m.direct = root.direct;
  }
  if (!m.direct && (m.channel === "Item only" ||
      (m.postChannels && !canShareDiscussion(m.postChannels))))
    throw Error("Keep this comment in the item discussion or choose a project thread.");
  return m;
}

// The existing post action retains board links but drops card IDs. Keep a
// readable relative permalink with the root so it works across preview profiles.
export function cardPost(board, card, body, parent) {
  if (![board.id, board.project, card].every(id => typeof id === "string" && /^[\w-]+$/.test(id)))
    throw Error("This comment is unavailable.");
  if (!body.trim()) throw Error("Write a comment first.");
  return {
    op: "post", project: board.project, parent,
    text: parent ? body.trim() : body.trim() + "\n\n#/Moodboard/" + board.project + "/" + board.id + "/" + card,
    links: parent ? [] : [{ kind: "Moodboard", id: board.id }],
  };
}

export function cardSource(post) {
  if (!post || post.parent || post.restricted) return null;
  const match = /\n\n#\/Moodboard\/([\w-]+)\/([\w-]+)\/([\w-]+)$/.exec(post.text);
  if (!match || match[1] !== post.project ||
      !post.links?.some(l => l.kind === "Moodboard" && l.id === match[2])) return null;
  return { board: match[2], card: match[3], text: post.text.slice(0, match.index) };
}

export function cardThreads(d, board) {
  const result = Object.create(null);
  const roots = new Map();
  for (const m of d.posts) {
    if (m.project !== board.project || m.restricted) continue;
    const link = cardSource(m);
    if (link?.board === board.id) roots.set(m.id, link.card);
    const card = roots.get(m.parent || m.id);
    if (!card) continue;
    (result[card] ??= []).push({
      id: m.id, author: d.people[m.author]?.name || "Former member",
      authorId: m.author, text: link?.text ?? (m.text || "Shared a reference"),
      createdAt: m.at, projectPost: true,
    });
  }
  return result;
}
