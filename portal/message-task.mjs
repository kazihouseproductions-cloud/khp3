// A project post and its tasks have the same audience. Keep the post ID in
// the existing opaque creation key so assignment and retries retain the link.
// Private channels use a random key and a separate, creator-only desk row.
import { audience } from "./model.mjs";
import { messageTitle } from "./message-preview.mjs";

const prefix = "message-task/";
export const messageTaskKey = (post, nonce = crypto.randomUUID()) =>
  post ? prefix + nonce + "/" + post : nonce;

function projectPost(key) {
  if (typeof key !== "string" || !key.startsWith(prefix)) return;
  const split = key.indexOf("/", prefix.length);
  if (split > prefix.length) return key.slice(split + 1);
}

function context(d, id) {
  const post = d.posts.find((x) => x.id === id);
  if (!post || post.restricted || !post.project) return;
  const root = post.parent ? d.posts.find((x) => x.id === post.parent) : post;
  if (!root || root.parent || root.restricted || root.project !== post.project)
    return;
  const channel = /^(dm|team):/.test(post.project);
  if (!channel && !d.projects.some((p) => p.id === post.project)) return;
  const members = audience(d.projects, post.project, d.teams);
  if (!members.includes(d.user)) return;
  if (
    post.project.startsWith("dm:") &&
    (members.length !== 2 ||
      !members.every(Boolean) ||
      members[0] === members[1])
  )
    return;
  const task = post.taskId || root.taskId;
  const parentTask =
    !channel &&
    task &&
    d.tasks.find((t) => t.id === task && t.project === post.project)?.id;
  return { post, channel, parentTask: parentTask || undefined };
}

function title(post, selection = "") {
  const text = messageTitle(post).trim();
  const selected = typeof selection === "string" && selection.trim();
  const value = selected && text.includes(selected) ? selected : text;
  return Array.from(value).slice(0, 160).join("");
}

export function messageTaskFields(d, id) {
  const source = context(d, id);
  if (!source || source.channel) return null;
  const { post, parentTask } = source;
  return {
    sourcePost: post.id,
    project: post.project,
    title: title(post),
    description: messageTitle(post).trim(),
    parentTask,
  };
}

export function messageTaskDraft(
  d,
  id,
  selection = "",
  nonce = crypto.randomUUID(),
) {
  const source = context(d, id);
  if (!source) return null;
  const { post, channel } = source;
  const key = messageTaskKey(channel ? null : id, nonce);
  const draft = {
    id: key,
    title: title(post, selection),
    description: "",
    ...(channel ? { privateMessage: true } : { project: post.project }),
  };
  const changes = [["drafts", key, draft]];
  if (channel)
    changes.push([
      "messageSources",
      key,
      { post: post.id, room: post.project },
    ]);
  return changes;
}

export function sourceMessage(d, local, key, project) {
  const privateSource = local.messageSources?.[key];
  const id = privateSource?.post || projectPost(key);
  if (!id) return;
  const source = context(d, id);
  if (!source) return;
  if (source.channel) {
    if (privateSource?.room !== source.post.project) return;
  } else if (privateSource || source.post.project !== project) return;
  return source.post;
}

export function draftTaskFields(d, local, draft) {
  const source = sourceMessage(d, local, draft.id, draft.project);
  const fields = source && messageTaskFields(d, source.id);
  return {
    draftId: draft.id,
    sourcePost: projectPost(draft.id),
    parentTask: fields?.parentTask,
    // Never prefill a public task with the text of a DM or team message.
    title: draft.privateMessage ? "" : draft.title,
    description: draft.privateMessage ? "" : draft.description,
    start: draft.start,
    date: draft.due,
    project: draft.project || d.projects.find((p) => p.phases.length)?.id,
  };
}

// The projection and the desk snapshot are immutable between writes.
// Build a single reverse index for the entire conversation and its filters.
const indices = new WeakMap();
export function messageWork(d, local, post) {
  let index = indices.get(local);
  if (index?.data !== d) {
    const posts = new Map();
    const assigned = new Set();
    const add = (key, project, item) => {
      const source = sourceMessage(d, local, key, project);
      if (!source) return;
      if (!posts.has(source.id))
        posts.set(source.id, { room: source.project, items: [] });
      posts.get(source.id).items.push(item);
    };
    for (const task of d.tasks) {
      if (!task.requestKey) continue;
      assigned.add(task.requestKey);
      add(task.requestKey, task.project, { task });
    }
    for (const draft of Object.values(local.drafts || {})) {
      if (!assigned.has(draft.id)) add(draft.id, draft.project, { draft });
    }
    index = { data: d, posts };
    indices.set(local, index);
  }
  const match = index.posts.get(post.id);
  return match && match.room === post.project ? match.items : [];
}

// Send only the labels and routing IDs needed by this project's editor.
// Private drafts and personal links must never reach the shared Studio desk.
export function projectMessageWork(d, local, project) {
  if (!d.projects.some((p) => p.id === project)) return [];
  return d.posts
    .filter((post) => post.project === project && !post.restricted)
    .flatMap((post) =>
      messageWork(d, local, post).map(({ task, draft }) => ({
        post: post.id,
        id: (task || draft).id,
        title: (task || draft).title,
        phase: task?.phase || "",
        draft: !!draft,
      })),
    );
}
