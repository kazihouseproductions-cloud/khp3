// @ts-check
// Only the stable key is carried across retries. A reply is always sent
// to its linked task or to its intended recipient, never to a default room.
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
  if (
    !lead ||
    !item.owner ||
    item.owner === actor ||
    !people.includes(item.owner)
  )
    return null;
  return { direct: [actor, item.owner] };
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
      new Set((i.replies || []).map((r) => r.id || r.createdAt)),
    ]),
  );
  const result = [];
  for (const i of items) {
    if (i.status === "draft") continue;
    for (const r of i.replies || []) {
      if (
        !actor ||
        r.status === "draft" ||
        r.draft ||
        (r.authorId || r.author) !== actor ||
        !(r.createdAt >= opened) ||
        sent.get(i.id)?.has(r.id || r.createdAt)
      )
        continue;
      const id = await deliveryId(
        "reply",
        scope,
        board,
        i.id,
        actor,
        r.id || r.createdAt,
      );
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
