// Scope pending work to the same account, project and document. Store only
// reply identities for Flow. Re-read the saved source before making tasks.
export function retryJournal(identity, storage, warn = () => {}) {
  const key = "khp/studio-pending/1/" + JSON.stringify(identity);
  const read = () => {
    try {
      return JSON.parse(storage.getItem(key)) || {};
    } catch {
      return {};
    }
  };
  function patch(fn) {
    const next = read();
    fn(next);
    try {
      if (Object.keys(next).length) storage.setItem(key, JSON.stringify(next));
      else storage.removeItem(key);
    } catch {
      warn("Recovery storage unavailable. Keep the editor open and retry.");
    }
  }
  let ticket;
  return {
    read,
    start(old, opened, media) {
      ticket = crypto.randomUUID();
      patch((data) => {
        const first = data.tasks;
        const items = media
          ? (old?.items || []).map(({ id, replies }) => ({
              id,
              replies: replies?.map(({ id, authorId, author, createdAt }) => ({
                id,
                authorId,
                author,
                createdAt,
              })),
            }))
          : undefined;
        data.tasks = { ...(first || { opened, items, media }), ticket };
      });
    },
    pin(routes) {
      patch((data) => {
        if (data.tasks?.ticket === ticket) data.tasks.routes = [...routes];
      });
    },
    done() {
      patch((data) => {
        if (data.tasks?.ticket === ticket) delete data.tasks;
      });
    },
    calendar(pending) {
      patch((data) => {
        if (pending) data.calendar = true;
        else delete data.calendar;
      });
    },
    share(key, args) {
      patch((data) => {
        const entries = new Map(data.shares);
        if (args) entries.set(key, args);
        else entries.delete(key);
        if (entries.size) data.shares = [...entries];
        else delete data.shares;
      });
    },
  };
}
