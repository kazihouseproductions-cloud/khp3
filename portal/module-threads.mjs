// Browser adapters for the existing Portal and Studio Desk message formats.
import { taskMarks, taskStatus } from "./task-status.mjs";

// Only the signed-in user's projected rows are used, never the full roster.
export function visibleJobs(d, today) {
  const projects = new Map(d.projects.map((p) => [p.id, p]));
  const teams = d.teams.filter((t) => t.type === "Department");
  return d.tasks.flatMap((task) => {
    const project = projects.get(task.project);
    if (!project || task.restricted) return [];
    const status = taskStatus(task, project.done, today);
    const departments = teams
      .filter((t) => t.members.includes(task.owner))
      .map((t) => t.name);
    return [
      {
        id: task.id,
        job: task.studioId || task.id,
        title: task.title,
        project: project.path || project.name,
        mine: task.owner === d.user || !!task.studioAssignees?.includes(d.user),
        owner: d.people[task.owner]?.name || "",
        team: departments[0] || "",
        departments,
        dueDate: task.due,
        due: task.due,
        status,
        symbol: taskMarks[status].symbol,
        progress: status === "Complete" ? 100 : 0,
      },
    ];
  });
}
// Incoming team rows stay out of the shared document and desk save payload.
export function teamInbox(d) {
  const channels = new Map(
    d.teams.map((t) => ["team:" + t.id, { id: t.id, name: t.name, posts: [] }]),
  );
  for (const p of d.posts) {
    const channel = channels.get(p.project);
    if (!channel || p.restricted) continue;
    channel.posts.push({
      id: p.id,
      by: d.people[p.author]?.name || "Former member",
      text: p.text || "Shared a reference",
      channel: channel.name,
    });
  }
  return Array.from(channels.values());
}

export function projectPosts(d, project) {
  return d.posts
    .filter((p) => p.project === project && !p.restricted)
    .map(
      ({ id, at, author, text, parent, links, studioCard, studioSource }) => ({
        id,
        project,
        at,
        by: d.people[author]?.name || "Former member",
        text,
        parent,
        links,
        ...(studioCard ? { studioCard } : {}),
        ...(studioSource ? { studioSource } : {}),
      }),
    );
}

export function threadTopics(message) {
  if (message.direct) return [];
  return [
    ...new Set(
      (message.postChannels || [message.channel]).filter(
        (name) =>
          typeof name === "string" &&
          name &&
          name !== "Item only" &&
          !name.startsWith("Project · "),
      ),
    ),
  ];
}

export function threadMatches(post, kind) {
  return !kind || (post.links || []).some((link) => link.kind === kind);
}

// Both views return project posts in creation order. An editor post can have
// a different ID in Portal. Refuse to correlate mismatched snapshots by text.
export function connectThreads(data, posts) {
  const project = data.tasks.find((t) => !t.parent);
  const byPost = new Map();
  if (!project) return byPost;
  const channel = "Project · " + project.title;
  const publicRows = data.messages.filter((m) => !m.direct && m.channel !== "Item only");
  // One view may already contain a newly posted reply. The existing thread
  // is still known when the shorter view is an exact prefix of the other.
  const shared = Math.min(publicRows.length, posts.length);
  const byId = new Map(data.messages.map((m) => [m.id, m]));
  const byPortalId = new Map(
    publicRows.filter((m) => m.portalPostId).map((m) => [m.portalPostId, m]),
  );
  const signature = (by, at, text) => JSON.stringify([by, at, text]);
  const unique = new Map();
  const counts = new Map();
  const ids = new Set(posts.map((p) => p.id));
  for (const m of publicRows) {
    const key = signature(m.by, Date.parse(m.time), m.text);
    unique.set(key, unique.has(key) ? null : m);
  }
  for (const p of posts) {
    const key = signature(p.by, p.at, p.text);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const aligned = posts
    .slice(0, shared)
    .every(
      (p, i) =>
        p.project === project.id &&
        p.at === Date.parse(publicRows[i].time) &&
        p.by === publicRows[i].by &&
        p.text === publicRows[i].text &&
        (!byId.has(p.id) || byId.get(p.id) === publicRows[i]),
    );
  posts.forEach((p, i) => {
    if (p.project !== project.id) return;
    const key = signature(p.by, p.at, p.text);
    const candidate = counts.get(key) === 1 && unique.get(key);
    const m =
      byPortalId.get(p.id) ||
      byId.get(p.id) ||
      (aligned
        ? publicRows[i]
        : candidate && !ids.has(candidate.id) && candidate);
    if (!m || m.direct || (m.portalPostId && m.portalPostId !== p.id)) return;
    byPost.set(p.id, m);
    const card = cardSource(p);
    if (card) {
      m.portalCard = card;
      if (card.discussion) m.sourceDiscussion = card.discussion;
      const id = "boardCard/" + card.card;
      m.itemKey = JSON.stringify(["p/" + project.id, "writer", card.board, id]);
      m.reference = {
        kind: "writer",
        scope: "p/" + project.id,
        portalBoard: card.board,
        id,
        card: card.card,
        imageId: card.imageId,
        board: card.tab,
        folder: card.folder,
        boardMode: card.boardMode,
      };
    } else if (!p.parent && p.studioSource?.route?.[0] === "Moodboard") {
      // Sharing a tab or folder deliberately has no placement or discussion.
      const [, projectId, board, target] = p.studioSource.route;
      if (
        projectId === project.id &&
        board === p.studioSource.board &&
        p.links?.some((l) => l.kind === "Moodboard" && l.id === board)
      ) {
        const [placement, query] = String(target || "").split("?");
        const params = new URLSearchParams(query);
        m.reference = {
          kind: "writer",
          scope: "p/" + project.id,
          portalBoard: board,
          shared36: true,
          moodboard: true,
          name: p.studioSource.title || "Moodboard",
          card: placement,
          board: params.get("board"),
          folder: params.get("folder"),
          boardMode: params.get("boardMode"),
        };
      }
    }
    const link = p.links?.find((l) =>
      ["Cutroom", "SceneFlow"].includes(l.kind),
    );
    if (link && !m.reference) {
      m.reference = {
        kind: link.kind === "Cutroom" ? "writer" : "flow",
        scope: "p/" + project.id,
        portalBoard: link.id,
        id: link.scene
          ? "scene/" + link.scene
          : link.feedback || link.clip || "",
        anchor: link.scene,
        at: link.at,
        name: link.kind,
      };
    }
    if (m.reference && link && !m.reference.portalBoard)
      m.reference.portalBoard = link.id;
  });
  // A reply can arrive before its root when the editor and Portal refresh
  // independently. Correlate IDs only after both projections have been read.
  for (const p of posts) {
    const m = byPost.get(p.id);
    const root = byPost.get(p.parent);
    if (m && root && root !== m) m.reply = root.id;
  }
  for (const m of data.messages) {
    const root = byId.get(m.reply || m.parent || m.replyTo);
    if (
      root &&
      ((!root.direct && !m.direct) ||
        (root.direct?.length === 2 &&
          m.direct?.length === 2 &&
          root.direct.every((n) => m.direct.includes(n))))
    ) {
      m.reply = root.id;
      m.channel = root.channel;
      m.postChannels = root.postChannels;
    }
    if (!m.direct) {
      // The immutable project is already selected by the scoped projection.
      // A rename should only change the label, even with duplicate titles.
      if (
        !m.channel ||
        m.channel === project.title ||
        m.channel.startsWith("Project · ")
      )
        m.channel = channel;
      if (m.postChannels)
        m.postChannels = [
          ...new Set(
            m.postChannels.map((n) =>
              n.startsWith("Project · ") ? channel : n,
            ),
          ),
        ];
    }
  }
  return byPost;
}

export function canShareDiscussion(names) {
  return names.some((name) => name && name !== "Item only");
}

// The timer is checked by the open SceneFlow editor. An explicit batch uses
// its own confirmation, so manual delivery never becomes due here.
export function feedbackDue(item, actor, mode, now = Date.now()) {
  if (
    !actor ||
    (item.authorId || item.author) !== actor ||
    item.status === "draft" ||
    !item.created
  )
    return false;
  return (
    mode === "Immediately" ||
    (mode === "After 1 hour" && now - item.created >= 3600000)
  );
}

export function prepareMessage(message, messages, tasks) {
  const m = { ...message };
  const parent = m.reply || m.parent || m.replyTo;
  if (m.task && tasks && !tasks.some((t) => t.id === m.task))
    throw Error("This task is unavailable. Reopen Messages.");
  if (parent) {
    const lookup = (id) =>
      messages.find((x) => x.id === id || x.portalPostId === id);
    const target = lookup(parent);
    const root =
      target &&
      (target.reply || target.parent || target.replyTo
        ? lookup(target.reply || target.parent || target.replyTo)
        : target);
    if (
      !root ||
      root.reply ||
      root.parent ||
      root.replyTo ||
      [m.parent, m.reply, m.replyTo].some(
        (id) => id && lookup(id) !== target && lookup(id) !== root,
      ) ||
      (m.task && root.task && m.task !== root.task) ||
      (m.direct &&
        (!root.direct ||
          m.direct.length !== root.direct.length ||
          !m.direct.every((n) => root.direct.includes(n)))) ||
      (root.task && tasks && !tasks.some((t) => t.id === root.task))
    )
      throw Error("This thread is unavailable. Reopen Messages.");
    if (m.replyTo) m.replyTo = root.id;
    m.reply = root.id;
    m.parent = root.id;
    m.task = root.task;
    m.channel = root.channel;
    m.postChannels = root.postChannels;
    m.direct = root.direct;
  }
  if (m.channel === "Item only" && !m.direct && m.itemKey && m.sourceDiscussion &&
      m.reference?.kind === "writer" && m.reference.assetKey &&
      Array.isArray(m.postChannels) && !m.postChannels.length && !m.sharedChannels?.length)
    return m;
  if (
    !m.direct &&
    (m.channel === "Item only" ||
      (m.postChannels && !canShareDiscussion(m.postChannels)))
  )
    throw Error(
      "Keep this comment in the item discussion or choose a project thread.",
    );
  return m;
}

// Keep a readable permalink for older clients that retain only board links.
// A gallery image can have several placements, each with its own card ID.
export function cardSelection(card) {
  const params = new URLSearchParams();
  if (card.tab) params.set("board", card.tab);
  for (const name of ["folder", "boardMode"])
    if (card[name]) params.set(name, card[name]);
  return card.card + (params.size ? "?" + params : "");
}
// Hash segments are joined by the Portal and read with decodeURI. Encode
// the parameter values only, so the selection remains distinct from the ID.
export function cardMessageRoute(project, card) {
  const selection = cardSelection(card);
  const separator = selection.includes("?") ? "&" : "?";
  return [
    "Moodboard",
    project,
    card.board,
    selection +
      separator +
      "discussion=" +
      encodeURIComponent(card.discussion || "open"),
  ];
}

export function cardPost(
  board,
  card,
  body,
  parent,
  discussion,
  selection = {},
) {
  if (
    ![board.id, board.project, card].every(
      (id) => typeof id === "string" && /^[\w-]+$/.test(id),
    )
  )
    throw Error("This comment is unavailable.");
  if (!body.trim()) throw Error("Write a comment first.");
  const studioCard = { project: board.project, board: board.id, card };
  if (/^[\w:-]+$/.test(discussion || "")) studioCard.discussion = discussion;
  if (selection.board) studioCard.tab = selection.board;
  for (const key of ["folder", "boardMode", "imageId"])
    if (typeof selection[key] === "string" && selection[key])
      studioCard[key] = selection[key];
  return {
    op: "post",
    project: board.project,
    parent,
    ...(!parent ? { studioCard } : {}),
    text: parent
      ? body.trim()
      : body.trim() +
        "\n\n#/Moodboard/" +
        board.project +
        "/" +
        board.id +
        "/" +
        card +
        (studioCard.discussion ? "?discussion=" + studioCard.discussion : ""),
    links: parent ? [] : [{ kind: "Moodboard", id: board.id }],
  };
}

export function cardSource(post) {
  if (!post || post.parent || post.restricted) return null;
  const project = post.project?.startsWith("team:")
    ? post.folder
    : post.project;
  const match =
    /\n\n#\/Moodboard\/([\w-]+)\/([\w-]+)\/([\w-]+)(?:\?discussion=([\w:-]+))?$/.exec(
      post.text,
    );
  const source =
    post.studioCard ??
    (match && {
      project: match[1],
      board: match[2],
      card: match[3],
      discussion: match[4],
    });
  if (
    !source ||
    (source.project && source.project !== project) ||
    ![project, source.board, source.card].every(
      (id) => typeof id === "string" && /^[\w-]+$/.test(id),
    ) ||
    !post.links?.some((l) => l.kind === "Moodboard" && l.id === source.board)
  )
    return null;
  const same =
    match &&
    match[1] === project &&
    match[2] === source.board &&
    match[3] === source.card;
  const result = {
    board: source.board,
    card: source.card,
    text: same ? post.text.slice(0, match.index) : post.text || "",
  };
  if (/^[\w:-]+$/.test(source.discussion || ""))
    result.discussion = source.discussion;
  for (const key of ["tab", "folder", "boardMode", "imageId"])
    if (typeof source[key] === "string" && source[key])
      result[key] = source[key];
  return result;
}

export function cardThreads(d, board) {
  const result = Object.create(null);
  const roots = new Map();
  for (const m of d.posts) {
    if (m.project !== board.project || m.restricted) continue;
    const link = cardSource(m);
    if (link?.board === board.id) roots.set(m.id, link.card);
  }
  for (const m of d.posts) {
    if (m.project !== board.project || m.restricted) continue;
    const card = roots.get(m.parent || m.id);
    if (!card) continue;
    const link = cardSource(m);
    (result[card] ??= []).push({
      id: m.id,
      author: d.people[m.author]?.name || "Former member",
      authorId: m.author,
      text: link?.text ?? (m.text || "Shared a reference"),
      createdAt: m.at,
      projectPost: true,
    });
  }
  return result;
}
