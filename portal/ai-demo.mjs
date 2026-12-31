// Static demo only. Deterministic answers from the same user projection as
// Portal. No question or proposed change is written to the workspace.
import { day, offset } from "./seed.mjs";
import { savedInputs } from "./studio/ai-image.mjs";
import { view } from "./model.mjs";
import { active } from "./organization.mjs";
import { browserWorkspace, browserAction } from "./browser-integration.mjs";
import { withReportingAccess } from "./demo-members.mjs";
import { taskAction } from "./desk-data.mjs";
import { validDay, pendingExtension } from "./task-work.mjs";
import {
  source,
  imagePolicy,
  capabilities,
  canLead,
  eligible,
  reference,
} from "./ai-model.mjs";

const pending = new Map(),
  privateMemory = new Map();
const uid = () => crypto.randomUUID();
function requireValue(
  ok,
  message = "Choose an available record.",
  status = 400,
) {
  if (!ok) throw Object.assign(Error(message), { status });
}
const forbidden = "Access to this record has changed.";
const clean = (value) =>
  typeof value === "string" ? value.trim().slice(0, 2000) : "";
function personal(user) {
  const key = "khp/ai/demo/" + user;
  // Never place personal data in IndexedDB, localStorage, workspace exports
  // or the project model. Demo preferences only survive in the current tab.
  const value = globalThis.sessionStorage?.getItem(key);
  return value
    ? JSON.parse(value)
    : privateMemory.get(key) || { enabled: true, entries: [] };
}
function savePersonal(user, data) {
  const key = "khp/ai/demo/" + user;
  if (globalThis.sessionStorage)
    globalThis.sessionStorage.setItem(key, JSON.stringify(data));
  else privateMemory.set(key, data);
}
function memoryList(state, d, project) {
  if (!project) return personal(d.user);
  const p = d.projects.find((p) => p.id === project);
  requireValue(p, forbidden, 403);
  return {
    enabled: true,
    entries: (state.aiDecisions || []).filter(
      (e) => e.project === project && source(d, project, e.source),
    ),
  };
}
function answers(state, d, b) {
  const { projects } = capabilities(d);
  const scope = projects.filter((p) => b.project === "*" || p.id === b.project);
  requireValue(scope.length, forbidden, 403);
  const selected = b.selection && source(d, b.project, b.selection);
  if (b.selection) requireValue(selected, forbidden, 403);
  const question = clean(b.question).toLowerCase();
  requireValue(question, "Ask a question.");
  const time = {
    checkedAt: Date.now(),
    partial:
      b.project === "*" ||
      !d.rights.includes("all") ||
      d.people[d.user]?.restricted === true,
  };
  const brief =
    /\b(brief|overview|summary|summarize|project description)\b/.test(question);
  const briefRefs = scope.map((p) => ({
    kind: "brief",
    project: p.id,
    id: p.id,
  }));
  if (brief && !selected?.task) {
    const summaries = scope.map(
      (p) =>
        p.path +
        " · " +
        (d.spaces["p:" + p.id]?.settings?.description ||
          "No brief has been saved."),
    );
    return { ...time, answer: summaries.join("\n"), sources: briefRefs };
  }
  const memories = personal(d.user);
  if (
    /\b(salary|salaries|payroll|finance|costs?|expense|attendance|inbox|messages?|email|personal|vacancies|chats?)\b/.test(
      question,
    )
  )
    return { state: "empty" };
  if (/\b(memory|preferences?|decisions?|remembered)\b/.test(question)) {
    const entries = scope.flatMap((p) => memoryList(state, d, p.id).entries);
    if (memories.enabled) entries.push(...memories.entries);
    if (!entries.length) return { state: "empty" };
    return {
      ...time,
      answer: entries
        .map(
          (e) => (e.project ? "Project decision" : "Only me") + " · " + e.text,
        )
        .join("\n"),
      sources: entries.map((e) => e.source).filter(Boolean),
    };
  }
  let tasks = d.tasks.filter((t) => scope.some((p) => p.id === t.project));
  if (selected?.task) tasks = [selected.task];
  else {
    if (selected && b.selection.kind !== "brief") {
      const r = b.selection;
      tasks = tasks.filter((t) =>
        (d.taskReferences[t.id] || []).some(
          (x) =>
            x.id === r.id &&
            (!r.clip || x.clip === r.clip) &&
            (!r.card || x.card === r.card || x.image === r.card),
        ),
      );
    }
    const people = Array.from(
      new Set(scope.flatMap((p) => p.participants)),
    ).filter((k) =>
      d.people[k]?.name
        .toLowerCase()
        .split(/\s+/)
        .some((n) => n.length >= 3 && question.split(/\W+/).includes(n)),
    );
    if (people.length > 1 && !b.person)
      return { choices: people.map((person) => ({ person })) };
    const person =
      b.person ||
      people[0] ||
      (/\b(my|mine|me)\b/.test(question) ? d.user : null);
    if (person)
      tasks = tasks.filter(
        (t) => t.owner === person || t.studioAssignees?.includes(person),
      );
    const words = question
      .split(/\W+/)
      .filter(
        (w) =>
          w.length > 2 &&
          !/^(the|for|are|list|show|who|and|has|our|what|which|this|that|about|with|does|when|how|many|please|tasks?|assigned|owns?|owner|project|work|status|open|active|ongoing|completed|done|overdue|blocked|due|deadlines?|dates?|have|all|there|can|you|mine|any|their|they|progress|today|tomorrow|high|priority|count|give|unassigned|doing|what's)$/.test(
            w,
          ) &&
          !people.some((k) => d.people[k].name.toLowerCase().includes(w)),
      );
    if (words.length)
      tasks = tasks.filter((t) =>
        words.some((w) => t.title.toLowerCase().includes(w)),
      );
    if (/\b(open|active|ongoing|overdue|completed|done)\b/.test(question))
      tasks = tasks.filter(
        (t) =>
          (scope.find((p) => p.id === t.project).done === t.phase) ===
          /\b(completed|done)\b/.test(question),
      );
    if (/\boverdue\b/.test(question))
      tasks = tasks.filter((t) => t.due && t.due < day());
    if (/\btoday\b/.test(question))
      tasks = tasks.filter((t) => t.due === day());
    if (/\btomorrow\b/.test(question))
      tasks = tasks.filter((t) => t.due === offset(1));
    if (/\bblocked\b/.test(question)) tasks = tasks.filter((t) => t.blocked);
    if (/\bhigh\b/.test(question))
      tasks = tasks.filter((t) => t.priority === "High");
    if (/\bunassigned\b/.test(question)) return { state: "empty" };
    if (
      (words.length || /\b(this|owns|owner)\b/.test(question)) &&
      tasks.length > 1 &&
      !/\b(count|many|list|all)\b/.test(question)
    )
      return {
        choices: tasks.map((t) => ({ selection: reference("task", t) })),
      };
  }
  if (!tasks.length) return { state: "empty" };
  const sorted =
    memories.enabled &&
    memories.entries.some((e) =>
      /overdue.*first|deadline|due date/i.test(e.text),
    );
  if (sorted) tasks.sort((a, b) => (a.due || "z").localeCompare(b.due || "z"));
  const shown = tasks.slice(0, 12);
  const lines = shown.map((t) =>
    [
      t.title,
      t.phase,
      d.people[t.owner]?.name || "Owner unavailable",
      t.due ? "Due " + t.due : "No deadline",
    ].join(" · "),
  );
  return {
    ...time,
    answer:
      tasks.length +
      " matching " +
      (tasks.length === 1 ? "task" : "tasks") +
      (shown.length < tasks.length ? " · First 12" : "") +
      "\n" +
      lines.join("\n"),
    sources: shown.map((t) => reference("task", t)),
  };
}
function review(state, d, b) {
  requireValue(
    ["create", "assign", "memory", "forget", "switch"].includes(b.intent),
    "This action is unavailable.",
  );
  const p = d.projects.find((p) => p.id === b.project);
  const { intent, owner } = b;
  const selection = b.selection;
  if (selection) requireValue(source(d, b.project, selection), forbidden, 403);
  if (["memory", "forget", "switch"].includes(intent)) {
    const shared = b.audience === "project";
    if (shared) requireValue(canLead(d, p), forbidden, 403);
    const project = shared ? p.id : "";
    const memory = memoryList(state, d, project);
    if (intent === "switch") {
      requireValue(!shared && typeof b.enabled === "boolean");
      return { intent, enabled: b.enabled, project };
    }
    const old = memory.entries.find((e) => e.id === b.entry);
    if (b.entry || intent === "forget") requireValue(old, forbidden, 403);
    const text = clean(b.text);
    if (intent !== "forget")
      requireValue(text, "Enter a preference or decision.");
    const ref = old?.source || (shared ? selection : null);
    if (shared) requireValue(ref, "Select a project source first.");
    else if (intent !== "forget")
      requireValue(memory.enabled, "Enable personal memory before saving.");
    return {
      intent,
      project,
      text: intent === "forget" ? old.text : text,
      old: old?.text,
      entry: old?.id,
      source: ref,
      changed: old?.changed,
    };
  }
  requireValue(
    p && ["create", "assign"].includes(intent),
    "Choose a single project.",
  );
  requireValue(
    eligible(d, p).includes(owner),
    "Choose an eligible owner.",
    403,
  );
  if (intent === "assign") {
    const t = d.tasks.find((t) => t.project === p.id && t.id === b.task);
    requireValue(
      t && d.rights.includes("manage") && t.phase !== p.done,
      forbidden,
      403,
    );
    requireValue(t.owner !== owner, "Select a different owner.");
    if (t.group)
      requireValue(
        d.spaces["p:" + p.id].groups
          .find((g) => g.id === t.group)
          ?.members.includes(owner),
        "Choose a member of the assigned team.",
      );
    return {
      intent,
      project: p.id,
      task: t.id,
      title: t.title,
      oldOwner: t.owner,
      owner,
      due: t.due,
      closesExtension: !!pendingExtension(t),
    };
  }
  const title = clean(b.title),
    start = clean(b.start),
    due = clean(b.due);
  requireValue(
    title &&
      p.phases.includes(b.phase) &&
      b.phase !== p.done &&
      ["Normal", "Low", "High", "Urgent"].includes(b.priority),
    "Check task title, priority and phase.",
  );
  requireValue(
    (!start || validDay(start)) &&
      (!due || validDay(due)) &&
      (!start || !due || start <= due),
    "Check start and due dates.",
  );
  return {
    intent,
    project: p.id,
    title,
    start,
    due,
    owner,
    phase: b.phase,
    priority: b.priority,
    source: selection,
  };
}

function commit(state, d, v, key) {
  const { intent, project, owner } = v;
  if (intent === "create" || intent === "assign") {
    let action;
    if (intent === "create") {
      const { title, start, due, priority, phase, source: ref } = v;
      action = {
        op: "task",
        project,
        title,
        start,
        due,
        priority,
        phase,
        owner,
        checks: [],
        description: "",
        blocked: "",
        requestKey: key,
      };
      if (ref?.kind === "file") {
        action.file = ref.id;
        action.version = ref.version;
      }
      if (["board", "shot", "card"].includes(ref?.kind)) {
        const b = d.boards.find((b) => b.id === ref.id);
        const shot = b.shots?.find((s) => s.clip === ref.clip);
        action.references = [
          {
            kind: b.type,
            id: b.id,
            ...(shot
              ? { at: shot.start, clip: shot.clip }
              : ref.card
                ? { image: ref.card }
                : {}),
          },
        ];
      }
    } else {
      const t = d.tasks.find((t) => t.id === v.task);
      action = taskAction(t, {
        owner,
        studioAssignees: t.studioAssignees?.filter((k) => k !== t.owner),
      });
    }
    withReportingAccess(state, (s) => browserAction(s, d.user, action, key));
    // Task-to-task links have their own reference type in the browser demo.
    if (intent === "create" && v.source?.kind === "task")
      state.tasks[0].demoSourceTask = v.source.id;
    state.changes[key] = state.rev;
    return { intent, project, task: v.task || state.tasks[0].id };
  }
  const data = personal(d.user);
  if (intent === "switch") data.enabled = v.enabled;
  else {
    const entries = (project ? state.aiDecisions || [] : data.entries).filter(
      (e) => !v.entry || e.id !== v.entry,
    );
    if (intent !== "forget")
      entries.unshift({
        id: v.entry || uid(),
        text: v.text,
        changed: Date.now(),
        project,
        source: v.source,
      });
    if (project) state.aiDecisions = entries;
    else data.entries = entries;
  }
  if (!project) savePersonal(d.user, data);
  return { intent, project };
}
function demoImage(state, d, id, body, write) {
  const key = write ? body.requestId : id;
  requireValue(/^[a-zA-Z0-9-]{12,80}$/.test(key));
  const existing = state.aiJobs?.[key];
  const { project, board, node } = existing || body;
  if (!existing && !write)
    requireValue(false, "No saved generation was found.", 404);
  requireValue(imagePolicy(d, project, board), forbidden, 403);
  if (existing) {
    requireValue(existing.user === d.user, forbidden, 403);
    if (write)
      requireValue(
        body.project === project &&
          body.board === board &&
          body.node === node &&
          body.preview === existing.preview,
        "This request belongs to a different image preview.",
        409,
      );
    const elapsed = Date.now() - existing.created;
    const phase =
      elapsed < 650 ? "Queued" : elapsed < 2000 ? "Generating" : "Ready";
    return {
      id: key,
      phase,
      preview: existing.preview,
      ...(phase === "Ready" ? { result: existing.result } : {}),
    };
  }
  // Resolve the exact saved record again inside the demo transaction. A
  // Cutroom has its own script revision, independent of project board files.
  const target = state.boards.find(
    (b) => b.project === project && b.id === board,
  );
  const record =
    target?.type === "Cutroom"
      ? { writer: state.studio?.scripts?.[board], revision: target.revision }
      : state.documents?.[board];
  const current = savedInputs(record, node);
  requireValue(
    current &&
      !current.error &&
      current.requestId === key &&
      current.revision === body.revision &&
      current.stamp === body.preview,
    "Inputs changed. Review the saved notes.",
    409,
  );
  const prior = Object.values(state.aiJobs || {}).find(
    (j) => j.node === node && j.board === board && j.project === project,
  );
  const file = d.files.find(
    (f) => f.project === project && f.id === prior?.result.file,
  );
  const label = file?.name || "Mood study " + key.slice(0, 8) + ".jpg";
  // Static fixtures only. Run the normal project file/version update once.
  const upload = {
    op: "upload",
    project,
    name: label,
    file: file?.id,
    blob: ["alif.jpg", "stage.jpg", "mayapur.jpg"][
      (file?.versions.length || 0) % 3
    ],
  };
  withReportingAccess(state, (s) => browserAction(s, d.user, upload, key));
  const saved = state.files.find(
    (f) => f.project === project && f.name === label,
  );
  const result = { file: saved.id, version: saved.versions.length };
  (state.aiJobs ??= {})[key] = {
    user: d.user,
    project,
    board,
    node,
    created: Date.now(),
    preview: current.stamp,
    result,
  };
  return { id: key, phase: "Queued", preview: current.stamp };
}
function handle(state, url, options) {
  const u = new Headers(options.headers).get("X-Demo-User");
  requireValue(
    state.browserDemo && !state.deployed && active(state.organization, u),
    forbidden,
    403,
  );
  const d = withReportingAccess(state, (s) => browserWorkspace(s, view(s, u)));
  d.browserDemo = true;
  const [, , route, id, op] = url.pathname.split("/");
  const body = options.body ? JSON.parse(options.body) : {};
  const write = options.method === "POST";
  if (route === "image-jobs") return demoImage(state, d, id, body, write);
  const now = Date.now();
  for (const [id, data] of pending) if (data.expires <= now) pending.delete(id);
  const key = u + "/" + (route === "receipts" ? id : body.requestId);
  const receipt = state.aiReceipts?.[key];
  if (route === "memories" && !write)
    return memoryList(state, d, url.searchParams.get("project"));
  if (route === "conversations" && write && op === "delete") {
    for (const [id, data] of pending) if (data.user === u) pending.delete(id);
    return { deleted: true };
  }
  if (route === "receipts" || (route === "proposals" && receipt)) {
    requireValue(
      receipt &&
        (!receipt.project ||
          d.projects.some((p) => p.id === receipt.project)) &&
        (!receipt.task || d.tasks.some((t) => t.id === receipt.task)),
      "No receipt found.",
      404,
    );
    if (route === "proposals") requireValue(receipt.proposal === id);
    return { receipt };
  }
  requireValue(write && /^[\w-]{12,80}$/.test(body.requestId));
  if (route === "turns") {
    if (!body.intent) return answers(state, d, body);
    const preview = review(state, d, body);
    const id = uid();
    pending.set(id, {
      body,
      preview,
      user: u,
      rev: state.contentRev,
      expires: now + 600000,
    });
    return { proposal: { ...preview, id, requestId: body.requestId } };
  }
  requireValue(route === "proposals" && op === "decision");
  const item = pending.get(id);
  requireValue(
    item && item.user === u && item.body.requestId === body.requestId,
    "Preview unavailable. Review again.",
    409,
  );
  if (body.decision === "cancel") {
    pending.delete(id);
    return { cancelled: true };
  }
  requireValue(body.decision === "confirm");
  const v = item.preview;
  if (
    item.rev !== state.contentRev ||
    JSON.stringify(review(state, d, item.body)) !== JSON.stringify(v)
  ) {
    pending.delete(id);
    throw Object.assign(
      Error("The record changed. Check the latest values and review again."),
      { status: 409, latest: v.task },
    );
  }
  const saved = {
    ...commit(state, d, v, key),
    proposal: id,
    requestId: body.requestId,
  };
  (state.aiReceipts ??= {})[key] = saved;
  pending.delete(id);
  return { receipt: saved };
}
export function demoAI(state, url, options) {
  try {
    return Response.json(handle(state, url, options));
  } catch (error) {
    return Response.json(
      { error: error.message, latest: error.latest },
      { status: error.status || 400 },
    );
  }
}
