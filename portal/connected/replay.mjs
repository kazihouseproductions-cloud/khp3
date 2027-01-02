// Socket notices are hints. Advance the private cursor only after all active
// consumers have replaced their state with authorized snapshots.
export function liveReplay(
  client,
  bootstrap,
  listeners,
  signal,
  invalidate,
  connected,
) {
  let cursor = bootstrap.event_cursor;
  let policy = bootstrap.policy_version;
  let requested = false,
    busy = false,
    online = false,
    failed = false,
    next;
  let delay = 1000;
  const seen = new Set();

  async function apply(kind) {
    await Promise.all(Array.from(listeners, (listener) => listener(kind)));
  }

  async function read() {
    let page;
    try {
      page = await client.getChanges(
        { cursor, streams: "messages,alerts" },
        { signal },
      );
    } catch (error) {
      if (error.status !== 410) throw error;
      const fresh = await client.bootstrap({ signal });
      signal.throwIfAborted();
      if (
        fresh.viewer.id !== bootstrap.viewer.id ||
        fresh.policy_version !== policy
      )
        throw Object.assign(new Error("Workspace changed"), { status: 409 });
      await apply("reset");
      cursor = fresh.event_cursor;
      seen.clear();
      return true;
    }
    signal.throwIfAborted();
    const fresh = page.events.filter((entry) => !seen.has(entry.id));
    if (fresh.length) {
      await apply(
        fresh.every((entry) => entry.kind === "conversation.read")
          ? "conversation.read"
          : "changed",
      );
      for (const { id } of fresh) seen.add(id);
      while (seen.size > 512) seen.delete(seen.values().next().value);
    }
    cursor = page.event_cursor;
    policy = page.policy_version;
    return page.more;
  }

  async function drain() {
    if (signal.aborted || failed) return;
    requested = true;
    if (busy) return;
    busy = true;
    clearTimeout(next);
    let retry = false;
    try {
      while (requested && !signal.aborted) {
        requested = false;
        if (await read()) requested = true;
      }
      if (!signal.aborted) connected(true);
      delay = 1000;
    } catch (error) {
      if (signal.aborted) return;
      if ([401, 403, 409].includes(error.status)) {
        failed = true;
        invalidate();
        return;
      }
      if (!online) connected(false);
      retry = true;
      delay = Math.min(30000, delay * 2);
    } finally {
      busy = false;
      if (!signal.aborted && !failed && (!online || retry))
        next = setTimeout(drain, retry ? delay : 3000);
    }
  }
  next = setTimeout(drain, 5000);
  signal.addEventListener("abort", () => clearTimeout(next), { once: true });
  return {
    policy: () => policy,
    notify: drain,
    ready() {
      online = true;
      return drain();
    },
    disconnected() {
      online = false;
      return drain();
    },
  };
}
