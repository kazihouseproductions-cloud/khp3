// Only sealed edits and opaque identifiers are durable. Keep key handles in this tab.
const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validId = (value) => typeof value === "string" && UUID.test(value);

async function transact(mode, run) {
  const db = await new Promise((resolve, reject) => {
    const opening = indexedDB.open("khp3-pending", 1);
    let stopped = false;
    function stop() {
      stopped = true;
      clearTimeout(deadline);
      reject(new Error("Device storage unavailable"));
    }
    const deadline = setTimeout(stop, 5000);
    opening.onupgradeneeded = () => {
      const edit = opening.result.createObjectStore("edits", { keyPath: "id" });
      edit.createIndex("locator", "locator");
    };
    opening.onerror = opening.onblocked = stop;
    opening.onsuccess = () => {
      clearTimeout(deadline);
      if (stopped) opening.result.close();
      else resolve(opening.result);
    };
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("edits", mode);
      const request = run(tx.objectStore("edits"));
      const deadline = setTimeout(() => {
        try {
          tx.abort();
        } catch {
          // The transaction may have just finished. Its completion event decides.
        }
      }, 5000);
      tx.oncomplete = () => {
        clearTimeout(deadline);
        resolve(request.result);
      };
      tx.onabort = () => {
        clearTimeout(deadline);
        reject(tx.error || new Error("Draft changed"));
      };
    });
  } finally {
    db.close();
  }
}

export function removeEntry(row) {
  return transact("readwrite", (store) => {
    const req = store.get(row.id);
    req.onsuccess = () => {
      if (
        req.result?.revision === row.revision &&
        req.result.locator === row.locator
      )
        store.delete(row.id);
    };
    return req;
  });
}

function params(row) {
  return {
    name: "AES-GCM",
    iv: row.iv,
    additionalData: encoder.encode(
      JSON.stringify([row.locator, row.id, row.revision]),
    ),
  };
}

async function keyFor(client, scope, id, wrapped, signal) {
  const { data_key, ...info } = await client.openDeviceJournal(
    { ...scope, instance_id: id, wrapped },
    { signal },
  );
  const bytes = Uint8Array.from(data_key.match(/../g), (pair) =>
    parseInt(pair, 16),
  );
  try {
    return {
      ...info,
      key: await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
        "encrypt",
        "decrypt",
      ]),
    };
  } finally {
    bytes.fill(0);
  }
}

// This writer never touches entries produced by other editing instances.
export async function deviceWriter(client, scope, signal) {
  const id = crypto.randomUUID();
  const { key, locator, wrapped } = await keyFor(
    client,
    scope,
    id,
    undefined,
    signal,
  );
  const entries = await transact("readonly", (store) =>
    store.index("locator").getAll(locator, 10),
  );
  let previous,
    queue = Promise.resolve();
  return {
    entries,
    save(content, requestId) {
      queue = queue
        .catch(() => {})
        .then(async () => {
          if (content === null) {
            if (previous) await removeEntry(previous);
            previous = undefined;
            return;
          }
          const row = {
            id,
            locator,
            wrapped,
            revision: crypto.randomUUID(),
            iv: crypto.getRandomValues(new Uint8Array(12)),
          };
          const raw = encoder.encode(
            JSON.stringify({
              requestId: requestId || crypto.randomUUID(),
              content,
            }),
          );
          try {
            const ciphertext = await crypto.subtle.encrypt(
              params(row),
              key,
              raw,
            );
            await transact("readwrite", (store) =>
              store.put({ ...row, ciphertext }),
            );
            previous = row;
          } finally {
            raw.fill(0);
          }
        });
      return queue;
    },
  };
}

export function verifiedDraft(kind, value) {
  if (!validId(value?.requestId)) throw new Error("Request ID missing");
  const input = value.content;
  if (kind === "task") {
    if (
      typeof input?.base_version !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(input.base_version)
    )
      throw new Error("Invalid version");
    const fields = Object.entries(input.changes);
    if (
      !fields.length ||
      fields.some(
        ([name, v]) =>
          typeof v !== "string" ||
          !(
            (name === "title" && v.length <= 240 && v.trim()) ||
            (name === "brief" && v.length <= 8000) ||
            (name === "priority" &&
              ["low", "normal", "high", "urgent"].includes(v))
          ),
      )
    )
      throw new Error("Invalid edit");
    return {
      base_version: input.base_version,
      changes: Object.fromEntries(fields),
    };
  }
  if (
    kind !== "message" ||
    typeof input?.text !== "string" ||
    !input.text.trim() ||
    input.text.length > 8000 ||
    !Array.isArray(input.audience) ||
    !input.audience.length ||
    input.audience.length > 1000 ||
    !input.audience.every(validId) ||
    new Set(input.audience).size !== input.audience.length
  )
    throw new Error("Invalid message");
  return { text: input.text, audience: input.audience };
}

export async function unsealEntry(client, scope, row, signal) {
  if (
    !validId(row?.id) ||
    !validId(row.revision) ||
    typeof row.wrapped !== "string" ||
    !/^[0-9a-f]{120}$/.test(row.wrapped) ||
    !(row.iv instanceof Uint8Array) ||
    row.iv.length !== 12 ||
    !(row.ciphertext instanceof ArrayBuffer) ||
    row.ciphertext.byteLength > (scope.generation ? 1800000 : 120000)
  )
    throw new Error("Invalid draft");
  const { key, locator, task_version, audience } = await keyFor(
    client,
    scope,
    row.id,
    row.wrapped,
    signal,
  );
  if (locator !== row.locator) throw new Error("Draft identity changed");
  const raw = await crypto.subtle.decrypt(params(row), key, row.ciphertext);
  let value;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } finally {
    new Uint8Array(raw).fill(0);
  }
  const current = await transact("readonly", (store) => store.get(row.id));
  if (current?.revision !== row.revision) throw new Error("Draft changed");
  signal.throwIfAborted();
  return { value, task_version, audience };
}

export async function reviewEntry(client, scope, row, signal) {
  const { value, task_version, audience } = await unsealEntry(
    client,
    scope,
    row,
    signal,
  );
  const body = verifiedDraft(scope.kind, value);
  const { requestId } = value;
  try {
    const saved = await client.getReceipt(requestId, { signal });
    if (
      scope.kind === "task"
        ? saved.task_id !== scope.target_id
        : saved.conversation_id !== scope.target_id || !saved.message_id
    )
      throw new Error("Unexpected receipt");
    return { committed: true };
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  if (
    scope.kind === "message" &&
    JSON.stringify(audience) !== JSON.stringify(body.audience)
  )
    throw new Error("Audience changed");
  const current = await transact("readonly", (store) => store.get(row.id));
  if (current?.revision !== row.revision) throw new Error("Draft changed");
  return { body, requestId, task_version };
}
