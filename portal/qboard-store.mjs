// @ts-check
// Each transaction reads the last committed revision. Pass only a notification to peer tabs.
export function openWorkspace(namespace, onRemote) {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open(namespace, 1);
    db.onupgradeneeded = () => db.result.createObjectStore("workspace");
    db.onerror = () => reject(db.error);
    db.onblocked = () =>
      reject(Error("Close older workspace tabs and reload."));
    db.onsuccess = () => {
      const store = db.result;
      const channel =
        typeof BroadcastChannel === "undefined"
          ? null
          : new BroadcastChannel(namespace);
      if (channel) channel.onmessage = onRemote;
      store.onversionchange = () => store.close();
      function transact(reduce = null) {
        return new Promise((ok, fail) => {
          const tx = store.transaction(
            "workspace",
            reduce ? "readwrite" : "readonly",
          );
          const table = tx.objectStore("workspace");
          const req = table.get("production");
          let result, problem;
          req.onsuccess = () => {
            try {
              const current = req.result || { rows: {}, history: [], redo: [] };
              result = reduce ? reduce(current) : current;
              if (reduce && result !== current) table.put(result, "production");
            } catch (err) {
              problem = err;
              tx.abort();
            }
          };
          tx.onabort = () =>
            fail(
              problem || tx.error || Error("Workspace write was interrupted."),
            );
          tx.oncomplete = () => {
            if (reduce) channel?.postMessage("refresh");
            ok(result);
          };
        });
      }
      function close() {
        store.close();
        channel?.close();
      }
      resolve({ transact, close });
    };
  });
}
