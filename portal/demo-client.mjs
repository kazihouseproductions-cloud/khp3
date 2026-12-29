// esbuild injects this binding only in the static demo. It never patches window.fetch.
import { createDemo, demoRequest } from "./browser-demo.mjs";
import { openWorkspace } from "./qboard-store.mjs";

const db = openWorkspace("khp/browser-demo/v1", () => {}).catch(() => null);
const sizes = globalThis
  .fetch("/demo-assets.json")
  .then((r) => r.json())
  .catch(() => ({}));
let temporary;
let connected = false;

export async function fetch(path, options = {}) {
  const url = new URL(path instanceof Request ? path.url : path, location.href);
  if (
    url.origin !== location.origin ||
    (!url.pathname.startsWith("/studio-api/") &&
      !["/api", "/account", "/canvas", "/reader-review"].includes(url.pathname))
  )
    return globalThis.fetch(path, options);
  const [store, files] = await Promise.all([db, sizes]);
  options.signal?.throwIfAborted();
  let response;
  const run = (current) => {
    const write = options.method && options.method !== "GET";
    const state = current.browserDemo
      ? write
        ? structuredClone(current)
        : current
      : createDemo();
    response = demoRequest(state, url, options, files);
    if (!response.ok) return current;
    return state;
  };
  if (store && !temporary) {
    try {
      await store.transact(run);
      connected = true;
      return response;
    } catch {
      // Never replace previously saved work with a new fixture after a write fails.
      if (connected || options.method === "POST" || options.method === "PUT")
        return Response.json(
          { error: "Browser storage is full or unavailable." },
          { status: 507 },
        );
    }
  }
  temporary = run(temporary || { ...createDemo(), temporary: true });
  return response;
}
