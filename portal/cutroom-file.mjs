// @ts-check
/** @import {ImportItem} from "./desk-types" */
import * as Y from "yjs";
import { validDay } from "./task-work.mjs";

// Decode only the user-selected file. Preserve unknown maps and envelope fields on export.
function unpack(text) {
  const file = JSON.parse(text);
  if (file?.format !== "cutroom-project" || typeof file.update !== "string")
    throw Error("Choose a Cutroom project with a saved update.");
  const doc = new Y.Doc();
  Y.applyUpdate(
    doc,
    Uint8Array.from(atob(file.update), (c) => c.charCodeAt(0)),
  );
  return { file, doc };
}
/** @param {string} text @returns {{title:string,tasks:ImportItem[],documentId:string}} */
export function readTasks(text) {
  const { file, doc } = unpack(text),
    done = doc.getMap("conversationTaskCompletion");
  const tasks = [...doc.getMap("conversationTasks")].flatMap(([key, t]) => {
    if (
      !t ||
      !key ||
      key.length > 300 ||
      ["__proto__", "constructor", "prototype"].includes(key) ||
      key !== t.id ||
      typeof t.title !== "string" ||
      !t.title.trim()
    )
      return [];
    return [
      {
        key,
        title: t.title.trim(),
        owner: String(t.assignee?.name || t.assignee?.id || ""),
        due: validDay(t.dueDate) ? t.dueDate : "",
        done: done.get(key) === true,
      },
    ];
  });
  const title = String(doc.getMap("meta").get("title") || "Cutroom project");
  const source = file.projectId || doc.getMap("meta").get("id") || file.id;
  const documentId = typeof source === "string" ? source.slice(0, 240) : "";
  doc.destroy();
  return { title, tasks, documentId };
}
/** @param {string} text @param {ImportItem[]} rows */
export function writeTasks(text, rows) {
  const { file, doc } = unpack(text),
    tasks = doc.getMap("conversationTasks"),
    done = doc.getMap("conversationTaskCompletion");
  for (const r of rows) {
    const current = tasks.get(r.key);
    if (!current) continue;
    const assignee =
      current.assignee?.name === r.owner
        ? current.assignee
        : { ...current.assignee, id: r.owner, name: r.owner };
    tasks.set(r.key, { ...current, title: r.title, dueDate: r.due, assignee });
    if (r.done) done.set(r.key, true);
    else done.delete(r.key);
  }
  const bytes = Y.encodeStateAsUpdate(doc),
    chunks = [];
  for (let i = 0; i < bytes.length; i += 16384)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
  doc.destroy();
  return JSON.stringify({ ...file, update: btoa(chunks.join("")) });
}

// Portal exposes the task request key in every authorized task projection.
// Native conversation IDs survive a rename and a Yjs export/reimport.
export function cutroomKey(project, row, docId = "") {
  return "cutroom/" + JSON.stringify([project, docId, row.key]);
}
