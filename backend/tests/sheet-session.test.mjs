import test from "node:test";
import assert from "node:assert/strict";
import { sheetSession } from "../../portal/connected/sheet-session.mjs";
import { awareness } from "../../portal/connected/awareness.mjs";
import {
  fitsPreview,
  previewMemory,
} from "../../portal/connected/preview-memory.mjs";
import { validatedQueue } from "../../portal/connected/sheet-journal.mjs";
import {
  bufferedSeconds,
  canStart,
  prefetch,
} from "../../portal/connected/buffering.mjs";

test("a late grant is released and a refused gesture preserves only its proposal", () => {
  const sent = [],
    saved = [];
  const peers = awareness(
    { sendSheet: (frame) => !!sent.push(frame) },
    { generation: 3 },
    () => "one",
    () => {},
    (command) => !!saved.push(command),
  );
  const target = { kind: "panel", id: "p" };
  const edit = { operation: "panel.retime", id: "p", previous: 12, frames: 23 };
  try {
    let cleaned = 0;
    const cancelled = peers.begin(target, "timing", 4);
    cancelled.cleanup(() => cleaned++);
    const grant = {
      type: "reserved",
      gesture: sent.at(-1).gesture,
      reservation: "stale",
    };
    cancelled.cancel();
    peers.receive(grant);
    assert.equal(cleaned, 1);
    assert.equal(sent.at(-1).type, "release");
    assert.equal(sent.at(-1).reservation, "stale");
    assert.equal(saved.length, 0);
    const refused = peers.begin(target, "timing", 4);
    refused.preview(edit);
    peers.receive({ type: "busy", gesture: sent.at(-1).gesture });
    refused.drop(edit);
    assert.equal(saved.length, 0);
    assert.deepEqual(peers.state.proposal, edit);
    peers.dismiss();
    assert.equal(peers.state.proposal, null);
    const move = peers.begin(target, "timing", 5);
    const gesture = sent.at(-1).gesture;
    move.drop(edit);
    assert.equal(saved.length, 0);
    peers.receive({ type: "reserved", gesture, reservation: "secret" });
    assert.deepEqual(saved, [
      { baseSequence: 5, changeId: gesture, reservation: "secret", edit },
    ]);
    peers.blocked(saved[0]);
    assert.equal(sent.at(-1).type, "release");
    assert.deepEqual(peers.state.proposal, edit);
    assert(!JSON.stringify(peers.state).includes("secret"));
    peers.receive({ type: "presence", peers: [{ name: "second" }] });
    peers.reset();
    assert.equal(peers.state.peers.length, 0);
    assert.equal(peers.state.proposal, null);
  } finally {
    peers.close();
  }
});

test("playback respects gaps, stall recovery, data saver and tab memory", () => {
  const ranges = { length: 2, start: (i) => [0, 3][i], end: (i) => [1, 5][i] };
  assert.equal(bufferedSeconds(ranges, 0.5, 4), 0.5);
  assert.equal(bufferedSeconds(ranges, 2, 4), 0);
  assert.equal(bufferedSeconds(ranges, 3, 4), 1);
  assert(canStart(2, 4, 0));
  assert(!canStart(2, 4, 1));
  assert(canStart(1, 1, 3));
  const part = (first) => ({
    state: "ready",
    byte_count: 12 << 20,
    first,
    end: first + 96,
  });
  const parts = [part(96), part(192)],
    options = { online: true };
  assert.deepEqual(prefetch(parts, part(0), options), [parts[0]]);
  for (const state of [
    { online: false },
    { saveData: true },
    { constrained: true },
    { stalled: true },
    { hidden: true },
  ])
    assert.deepEqual(prefetch(parts, part(0), { ...options, ...state }), []);
  assert.deepEqual(prefetch([part(192)], part(0), options), []);
});

test("prepare ahead counts every interval and reserves space for active decoders", () => {
  const row = {
    state: "ready",
    id: "one",
    first: 0,
    end: 96,
    byte_count: 6 << 20,
  };
  const last = { ...row, id: "last", first: 96, end: 120 };
  const ok = { online: true, deviceMemory: 4 };
  assert(fitsPreview([row, last], 120, ok));
  assert(!fitsPreview([row, last], 120, { ...ok, deviceMemory: 2 }));
  for (const action of [
    { online: false },
    { saveData: true },
    { hidden: true },
  ])
    assert(!fitsPreview([row], 96, { ...ok, ...action }));
  for (const patch of [
    { first: 97 },
    { id: row.id },
    { state: "waiting" },
    { byte_count: 0 },
    { byte_count: 13 << 20 },
    { end: 119 },
  ])
    assert(!fitsPreview([row, { ...last, ...patch }], 120, ok));
});

test("compressed section reuse needs the same pin, a fresh permitted HEAD and the original validator", async () => {
  let validator = '"version1"',
    rejected = false,
    state;
  const calls = [];
  const memory = previewMemory(
    (x) => (state = x),
    async (url, options) => {
      assert.equal(options.cache, "no-store");
      calls.push([url, options.method]);
      return rejected
        ? new Response(null, { status: 403 })
        : new Response(
            options.method === "GET" ? new Uint8Array([9, 8, 7]) : null,
            {
              headers: {
                "Content-Type": "video/mp4",
                "Content-Length": "3",
                ETag: validator,
              },
            },
          );
    },
  );
  const p = {
    id: "old",
    document_id: "cut",
    revision_id: "saved",
    sequence_id: "one",
    profile: "aac",
    frames: 120,
  };
  const again = { ...p, id: "new" };
  const section = {
    id: "first",
    first: 0,
    end: 96,
    byte_count: 3,
    state: "ready",
  };
  const tail = { ...section, id: "last", first: 96, end: 120 };
  const begin = () =>
    memory.prepare(p, async () => [section, tail], 95, { online: true });
  const read = (plan) =>
    memory.read(plan, section, new AbortController().signal);
  await begin();
  assert.equal(state.message, "Entire sequence in memory");
  assert.equal(await read({ ...again, revision_id: "changed" }), undefined);
  assert.equal(calls.length, 2);
  const bytes = await read(again);
  assert.deepEqual([...new Uint8Array(await bytes.arrayBuffer())], [9, 8, 7]);
  assert.deepEqual(calls.at(-1), [
    "/api/v1/playback-plans/new/sections/first/content",
    "HEAD",
  ]);
  validator = '"new-output"';
  assert.equal(await read(again), undefined);
  assert.equal(state.retained, false);
  await begin();
  rejected = true;
  await assert.rejects(read(again), { status: 403 });
  memory.clear();
  assert.equal(await read(again), undefined);
});

test("clearing an interrupted prepare cannot resurrect a late copy", async () => {
  let accept, state;
  const wait = new Promise((resolve) => {
    accept = resolve;
  });
  const memory = previewMemory(
    (x) => (state = x),
    () => wait,
  );
  const part = { id: "first", first: 0, end: 1, byte_count: 1, state: "ready" };
  const job = memory.prepare({ id: "plan", frames: 1 }, async () => [part], 0, {
    online: true,
  });
  await Promise.resolve();
  memory.clear();
  accept(
    new Response("x", {
      headers: {
        "Content-Length": "1",
        "Content-Type": "video/mp4",
        ETag: '"one"',
      },
    }),
  );
  await job;
  assert.equal(state.retained, false);
  assert.equal(
    await memory.read({ id: "plan" }, part, new AbortController().signal),
    undefined,
  );
});

test("creative recovery is editor-specific and cannot replay device actions or drag proofs", () => {
  const id = crypto.randomUUID(),
    changeId = crypto.randomUUID();
  const run = (format, edit) =>
    validatedQueue(
      {
        generation: 1,
        changes: [
          {
            changeId,
            baseSequence: 5,
            edit: { id, ...edit },
            reservation: "expired",
          },
        ],
      },
      1,
      6,
      { format },
    );
  for (const [format, edit] of [
    ["mood/1", { operation: "mood.text", text: "New" }],
    ["cut/1", { operation: "clip.move", track: 1, start: 100, version: 2 }],
    ["story/1", { operation: "panel.caption", value: "Title" }],
  ]) {
    assert.deepEqual(run(format, edit), [
      { changeId, baseSequence: 5, edit: { id, ...edit } },
    ]);
    for (const other of ["story/1", "mood/1", "cut/1"].filter(
      (x) => x !== format,
    ))
      assert.throws(() => run(other, edit));
  }
  for (const [format, edit] of [
    ["mood/1", { operation: "mood.image" }],
    ["cut/1", { operation: "take.append" }],
    ["cut/1", { operation: "clip.move", start: 1, track: 8, version: 1 }],
    ["story/1", { operation: "panel.image" }],
  ])
    assert.throws(() => run(format, edit));
});

test("sheet recovery keeps dependencies and rejects stale or invalid local edits", () => {
  const row = crypto.randomUUID(),
    column = crypto.randomUUID();
  const base = { rows: [], columns: [column] };
  const append = {
    baseSequence: 1,
    changeId: crypto.randomUUID(),
    edit: { operation: "row.append", id: row },
  };
  const cell = {
    baseSequence: 2,
    changeId: crypto.randomUUID(),
    edit: { operation: "cell.set", row, column, value: "Sample" },
  };
  const heading = {
    baseSequence: 2,
    changeId: crypto.randomUUID(),
    edit: { operation: "heading.set", column, value: "Timing" },
  };
  const decode = (changes, generation = 1) =>
    validatedQueue({ generation, changes }, 1, 2, base);
  assert.deepEqual(decode([append, { ...cell, room: "outside" }, heading]), [
    append,
    cell,
    heading,
  ]);
  assert.deepEqual(base.rows, []);
  assert.throws(() => decode([append], 2));
  assert.throws(() => decode([cell, append]));
  assert.throws(() => decode([append, append]));
  assert.throws(() => decode([append, { ...cell, baseSequence: 3 }]));
  assert.throws(() => decode([append, { ...cell, baseSequence: 0 }]));
  assert.throws(() =>
    decode([
      append,
      { ...cell, edit: { ...cell.edit, operation: "clip.move" } },
    ]),
  );
  assert.throws(() =>
    decode([{ ...heading, edit: { ...heading.edit, value: "x".repeat(121) } }]),
  );
  assert.throws(() => decode(Array(129).fill(heading)));
});

test("guard navigation until all sheet edits have contiguous receipts", () => {
  const previous = globalThis.window;
  globalThis.window = new EventTarget();
  const sent = [];
  let receive,
    guard,
    state,
    closed = 0;
  const client = {
    sendSheet(message) {
      sent.push(message);
      return true;
    },
    subscribeSheet(listener, canNavigate) {
      receive = listener;
      guard = canNavigate;
      return () => {};
    },
  };
  const doc = { id: "one", generation: 1 };
  const snapshot = {
    sequence: 0,
    content: { rows: ["row"], columns: ["column"], values: {} },
  };
  const editor = sheetSession(client, doc, snapshot, (value) => {
    state = value;
  });
  const next = () => {
    closed++;
  };
  const event = (type, fields = {}) =>
    receive({ type, generation: 1, document: "one", room: "first", ...fields });
  const edit = (value) =>
    editor.change({
      operation: "cell.set",
      row: "row",
      column: "column",
      value,
    });
  const warn = () =>
    !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  try {
    event("connected");
    event("ready", { head: 0, edit: true });
    assert.equal(guard(next), true);
    edit("12");
    assert.equal(guard(next), false);
    assert.equal(state.leaving, true);
    assert.equal(warn(), true);
    editor.stay();
    assert.equal(state.leaving, false);
    const first = sent.at(-1);
    assert.equal(guard(next), false);
    editor.syncAndClose();
    edit("23");
    assert.equal(state.pending, 2);
    event("accepted", { sequence: 1, changeId: first.changeId });
    assert.equal(closed, 0);
    event("applied", {
      sequence: 1,
      changeId: first.changeId,
      target: "cell/row/column",
      value: "12",
    });
    assert.equal(state.pending, 1);
    assert.equal(state.content.values["cell/row/column"].value, "23");
    const second = sent.at(-1);
    event("disconnected");
    assert.equal(closed, 0);
    event("connected");
    assert.equal(sent.at(-1).sequence, 1);
    event("ready", { room: "next", head: 1, edit: true });
    assert.equal(sent.at(-1).changeId, second.changeId);
    assert.equal(sent.at(-1).room, "next");
    assert.equal(closed, 0);
    event("applied", {
      room: "next",
      sequence: 2,
      changeId: second.changeId,
      target: "cell/row/column",
      value: "23",
    });
    assert.equal(closed, 1);
    assert.equal(state.pending, 0);
    assert.equal(warn(), false);
    assert.equal(guard(next), true);
  } finally {
    editor.close();
    globalThis.window = previous;
  }
});
