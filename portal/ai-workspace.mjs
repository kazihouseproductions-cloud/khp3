// Local lookups and review forms operate only on the current Portal projection.
// Transport, storage and authorization stay with the calling application.
import { day, offset } from "./business-date.mjs";
import { taskAction } from "./desk-data.mjs";
import { validDay, pendingExtension } from "./task-work.mjs";
import {
  source,
  capabilities,
  canLead,
  eligible,
  reference,
} from "./ai-model.mjs";

export function requireValue(
  ok,
  message = "Choose an available record.",
  status = 400,
) {
  if (!ok) throw Object.assign(Error(message), { status });
}
export const forbidden = "Access to this record has changed.";
const clean = (value) =>
  typeof value === "string" ? value.trim().slice(0, 2000) : "";

export function workspaceAnswer(d, b, memoryList) {
  const { projects } = capabilities(d);
  const scope = projects.filter((p) => b.project === "*" || p.id === b.project);
  requireValue(scope.length, forbidden, 403);
  const selected = b.selection && source(d, b.project, b.selection);
  if (b.selection) requireValue(selected, forbidden, 403);
  let question = clean(b.question).toLowerCase();
  requireValue(question, "Ask a question.");
  if (scope.length === 1) question = withoutProject(question, scope[0]);
  const time = {
    checkedAt: Date.now(),
    partial:
      b.project === "*" ||
      (!d.rights.includes("all") && !d.rights.includes("admin")) ||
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
  const memories = memoryList("");
  if (
    /\b(salary|salaries|payroll|finance|costs?|expense|attendance|inbox|messages?|email|personal|vacancies|chats?)\b/.test(
      question,
    )
  )
    return { state: "empty" };
  if (/\b(memory|preferences?|decisions?|remembered)\b/.test(question)) {
    const entries = scope.flatMap((p) => memoryList(p.id).entries);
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
          !/^(the|for|are|from|within|list|show|who|and|has|our|what|which|this|that|about|with|does|when|how|many|please|tasks?|assigned|owns?|owner|project|work|status|open|active|ongoing|completed|done|overdue|blocked|due|deadlines?|dates?|have|all|there|can|you|mine|any|their|they|progress|today|tomorrow|high|priority|count|give|unassigned|doing|what's)$/.test(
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
export function reviewChange(d, b, memoryList) {
  requireValue(
    ["create", "assign", "memory", "forget", "switch"].includes(b.intent),
    "This action is unavailable.",
  );
  const p = capabilities(d).projects.find((p) => p.id === b.project);
  const { intent, owner } = b;
  const selection = b.selection;
  if (selection) requireValue(source(d, b.project, selection), forbidden, 403);
  if (["memory", "forget", "switch"].includes(intent)) {
    const shared = b.audience === "project";
    if (shared) requireValue(canLead(d, p), forbidden, 403);
    const project = shared ? p.id : "";
    const memory = memoryList(project);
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

export function taskChange(d, v, key) {
  const { intent, project, owner } = v;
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

  return action;
}

export function changeMemory(data, v) {
  if (v.intent === "switch") return { ...data, enabled: v.enabled };
  const entries = data.entries.filter((e) => e.id !== v.entry);
  if (v.intent !== "forget")
    entries.unshift({
      id: v.entry || crypto.randomUUID(),
      text: v.text,
      changed: Date.now(),
      project: v.project,
      source: v.source,
    });
  return { ...data, entries };
}

// Strip the resolved name only from local search terms and typed task commands.
// Keep the original question intact for the conversation and service.
export function withoutProject(text, p) {
  if (!p) return text;
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const names = [p.path, p.name].filter(Boolean).map((name) =>
    escape(name)
      .replace(/\s*\/\s*/g, "\\s*/\\s*")
      .replace(/\s+/g, "\\s+"),
  );
  const pattern = new RegExp(
    "(?<![\\p{L}\\p{M}\\p{N}_])(?:(?:in|for|on|from)\\s+)?(?:the\\s+)?(?:project\\s+)?(?:" +
      names.join("|") +
      ")(?![\\p{L}\\p{M}\\p{N}_])(?:['’]s)?",
    "giu",
  );
  return text.replace(pattern, " ").replace(/\s+/g, " ").trim();
}
