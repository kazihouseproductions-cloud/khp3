// @ts-check
// Pin the first audience on retry so a direct reply can never fan out.
export async function deliveryId(...parts) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const sum = await crypto.subtle.digest("SHA-256", bytes);
  return (
    "desk-" +
    Array.from(new Uint8Array(sum), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("")
  );
}

export function replyDestination(item, task, actor, lead, people) {
  if (task?.id)
    return { task: task.id, channel: task.team || item.department || "Studio" };
  if (lead && item.owner && item.owner !== actor) {
    // A removed or ambiguous recipient cannot be silently replaced by a room.
    if (people.filter((name) => name === item.owner).length !== 1) return null;
    return { direct: [actor, item.owner] };
  }
  return { channel: item.department || "Studio" };
}

// Legacy documents only have timestamps. Preserve the first delivery ID and
// distinguish simultaneous replies in their original order.
function keyedReplies(item) {
  const counts = new Map();
  return (item.replies || []).map((reply) => {
    if (reply.id) return [reply.id, reply];
    const key = JSON.stringify([
      reply.authorId || reply.author,
      reply.createdAt,
    ]);
    const index = counts.get(key) || 0;
    counts.set(key, index + 1);
    return [index ? [reply.createdAt, index] : reply.createdAt, reply];
  });
}

export async function feedbackReplies(
  items,
  prior,
  actor,
  opened,
  scope,
  board,
) {
  const sent = new Map(
    (prior || []).map((i) => [
      i.id,
      new Set(
        keyedReplies(i)
          .filter(([, r]) => (r.authorId || r.author) === actor)
          .map(([key]) => JSON.stringify(key)),
      ),
    ]),
  );
  const result = [];
  for (const i of items) {
    if (!i.id || i.status === "draft" || i.unavailable) continue;
    if (!sent.has(i.id)) sent.set(i.id, new Set());
    for (const [key, r] of keyedReplies(i)) {
      if (
        !actor ||
        r.status === "draft" ||
        r.draft ||
        (r.authorId || r.author) !== actor ||
        !Number.isFinite(r.createdAt) ||
        r.createdAt < opened ||
        !r.text?.trim() ||
        sent.get(i.id)?.has(JSON.stringify(key))
      )
        continue;
      sent.get(i.id).add(JSON.stringify(key));
      const id = await deliveryId("reply", scope, board, i.id, actor, key);
      result.push({ i, r, id });
    }
  }
  return result;
}

// An explicit share and a document edit have separate outcomes. Serialize
// sends, retain failures in this editor tab and reuse their IDs on retry.
export function discussionQueue(changed) {
  const waiting = new Map();
  const inFlight = new Map();
  let tail = Promise.resolve();
  function send(key, deliver) {
    if (inFlight.has(key)) return inFlight.get(key);
    const job = tail.then(async () => {
      try {
        await deliver();
        waiting.delete(key);
      } catch {
        waiting.set(key, deliver);
      } finally {
        inFlight.delete(key);
        changed(waiting.size);
      }
    });
    inFlight.set(key, job);
    tail = job;
    return job;
  }
  return {
    send,
    retry: () =>
      Promise.all([...waiting].map(([id, deliver]) => send(id, deliver))),
    settle: () => tail,
    pending: () => waiting.size + inFlight.size,
  };
}
