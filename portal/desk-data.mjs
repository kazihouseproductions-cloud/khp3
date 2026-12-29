// @ts-check
/** @import {Assignment, LocalPlan, Attempt, Adjustment, ScoreLine, WatchRule, TaskDates} from "./desk-types" */
// Browser projections. Never merge these fields into the API view or action body.
import { addDays, begins, ends } from "./calendar.mjs";
import { pendingExtension } from "./task-work.mjs";

export const stages = {
  Art: ["Concept", "Layout", "Color", "Clean-up", "Final", "Deliver", "Idea"],
  "2D Animation": ["Blocking", "Animation", "Tweaking", "Final"],
  Animation: ["Blocking", "Animation", "Tweaking"],
  "Stop Motion": ["Setup", "Blocking", "Animation", "Final"],
  Maker: ["Design", "Build", "Finish"],
  Costume: ["Design", "Fitting", "Final"],
};

export function safeLink(input) {
  try {
    const url = new URL(input);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export function seconds(value) {
  const text = String(value || "").trim();
  if (!text) return 0;
  const match = /^(\d+):([0-5]?\d(?:\.\d+)?)$/.exec(text);
  const result = match
    ? Number(match[1]) * 60 + Number(match[2])
    : /^\d+(?:\.\d+)?$/.test(text)
      ? Number(text)
      : NaN;
  if (!Number.isFinite(result))
    throw Error("Use seconds or minutes and seconds, such as 1:30.");
  return result;
}

/** @param {Assignment} t @param {Partial<Omit<Assignment,"id"|"project">>} patch */
export function taskAction(t, patch) {
  const {
    id,
    project,
    owner,
    title,
    phase,
    priority,
    department,
    group,
    start,
    due,
    description,
    blocked,
    checks,
    file,
    version,
  } = t;
  return {
    op: "task",
    task: id,
    project,
    owner,
    title,
    phase,
    priority,
    department,
    group,
    start,
    due,
    description,
    blocked,
    checks,
    file,
    version,
    ...patch,
  };
}

/** @param {TaskDates} t @param {string} date */
export function moveRange(t, date) {
  const distance = (Date.parse(date) - Date.parse(begins(t))) / 86400000;
  return {
    start: t.start ? addDays(t.start, distance) : "",
    due: t.due ? addDays(ends(t), distance) : "",
  };
}

// Respect Portal's stricter deadline rules. An extension is a separate operation.
export function datePlan(t, range, manager, today) {
  if (!t.due || range.due === t.due) return "save";
  if (pendingExtension(t)) return "pending";
  if (range.due > t.due)
    return range.due < today ? "past" : manager ? "extend" : "request";
  return manager ? "save" : "restricted";
}

/** @param {Assignment[]} tasks @param {Record<string,LocalPlan> | ((key:string)=>LocalPlan|undefined)} plans @param {Assignment} task @param {string} parent */
export function parentAllowed(tasks, plans, task, parent) {
  if (!parent) return true;
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const seen = new Set([task.id]);
  while (parent) {
    if (seen.has(parent) || byId.get(parent)?.project !== task.project)
      return false;
    seen.add(parent);
    parent = (typeof plans === "function" ? plans(parent) : plans[parent])
      ?.parent;
  }
  return true;
}

/** @param {Assignment[]} tasks @param {Record<string,LocalPlan>} plans @param {{id:string,done:string}[]} projects */
export function taskTree(tasks, plans, projects) {
  const children = new Map(),
    byId = new Map(tasks.map((t) => [t.id, t])),
    done = new Map(projects.map((p) => [p.id, p.done]));
  for (const task of tasks) {
    const parent = plans[task.id]?.parent;
    if (!parent || byId.get(parent)?.project !== task.project) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(task);
  }
  const totals = new Map();
  function total(t, visited = new Set()) {
    if (totals.has(t.id)) return totals.get(t.id);
    if (visited.has(t.id))
      return { progress: 0, hours: 0, cost: 0, seconds: 0 };
    visited.add(t.id);
    const plan = plans[t.id] || {};
    const rows = (children.get(t.id) || []).map((x) => total(x, visited));
    const checks = t.checks || [];
    const progress =
      done.get(t.project) === t.phase
        ? 100
        : rows.length
          ? rows.reduce((s, r) => s + r.progress, 0) / rows.length
          : checks.length
            ? (checks.filter((x) => x[1]).length / checks.length) * 100
            : 0;
    const value = (k, fallback) =>
      plan[k] != null && plan[k] !== "" ? Number(plan[k]) : fallback;
    const sum = (k) => rows.reduce((s, x) => s + x[k], 0);
    const result = {
      progress: value("progress", Math.round(progress)),
      hours: value("hours", sum("hours")),
      cost: value("cost", sum("cost")),
      seconds: value("seconds", sum("seconds")),
    };
    totals.set(t.id, result);
    return result;
  }
  tasks.forEach((t) => total(t));
  return { children, totals };
}

/** @param {Attempt[]} attempts @param {Adjustment} [options] */
export function scoreAttempts(attempts, options = {}) {
  const values = attempts.map((a, i) => {
    const due = options.due && i === attempts.length - 1 ? options.due : a.due;
    const diff = (Date.parse(a.date) - Date.parse(due)) / 86400000;
    const value = Math.max(0, diff < 0 ? 110 : 100 - 10 * diff);
    const excluded = !!options.exclude?.includes(a.id);
    return { ...a, due, value, excluded };
  });
  const included = values.filter((x) => !x.excluded);
  const automatic = included.length
    ? Math.round(included.reduce((n, a) => n + a.value, 0) / included.length)
    : null;
  const final =
    options.override != null && options.override !== ""
      ? Number(options.override)
      : automatic;
  return { values, automatic, final };
}

export function csv(rows) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((value) => {
            const s = String(value ?? "");
            return (
              '"' +
              (/^[\s]*[=+\-@]/.test(s) ? "'" : "") +
              s.replaceAll('"', '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n")
  );
}

export function download(text, filename, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/** @param {{id:string;project:string;author:string;parent?:string;text?:string}[]} posts @param {WatchRule[]} rules */
export function routedPosts(posts, rules) {
  return posts.filter((m) =>
    rules.some(
      (rule) =>
        m.project === rule.source &&
        (!rule.thread || m.id === rule.thread || m.parent === rule.thread) &&
        (m.text || "")
          .toLowerCase()
          .includes(rule.contains.trim().toLowerCase()),
    ),
  );
}

// SpreadsheetML uses typed string cells for user text. Only fixed formulas below are executed.
/** @param {ScoreLine[]} rows */
export function scoreWorkbook(rows) {
  const escape = (v) =>
    String(v)
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const cell = (type, v, formula = "") =>
    "<Cell" +
    (formula ? ' ss:Formula="' + escape(formula) + '"' : "") +
    (type === "DateTime" ? ' ss:StyleID="date"' : "") +
    '><Data ss:Type="' +
    type +
    '">' +
    escape(v) +
    "</Data></Cell>";
  const string = (v) => cell("String", v),
    date = (v) => cell("DateTime", v + "T00:00:00.000");
  const number = (v, formula = "") => cell("Number", v, formula);
  const heading = [
    "Task",
    "Owner",
    "Deadline",
    "Submitted",
    "Attempt (%)",
    "Counted (%)",
    "Override",
    "Final (%)",
  ];
  const body = rows
    .map((row) =>
      row.values
        .map((a, i) => {
          const first = i ? "R[-" + i + "]C[-2]" : "RC[-2]";
          const attempt = number(
            a.value,
            "=IF(RC[-1]<RC[-2],110,MAX(0,100-10*(RC[-1]-RC[-2])))",
          );
          const counted = a.excluded ? "<Cell/>" : number(a.value, "=RC[-1]");
          const manual =
            row.override != null && row.override !== ""
              ? number(+row.override)
              : "<Cell/>";
          const final =
            row.final == null
              ? "<Cell/>"
              : number(
                  row.final,
                  "=IF(ISNUMBER(RC[-1]),RC[-1],ROUND(AVERAGE(" +
                    first +
                    ":RC[-2]),0))",
                );
          return (
            "<Row>" +
            string(row.title) +
            string(row.owner) +
            date(a.due) +
            date(a.date) +
            attempt +
            counted +
            (i === row.values.length - 1 ? manual + final : "") +
            "</Row>"
          );
        })
        .join(""),
    )
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    '<Styles><Style ss:ID="date"><NumberFormat ss:Format="yyyy-mm-dd"/></Style></Styles><Worksheet ss:Name="Delivery"><Table>' +
    heading
      .map((_, i) => '<Column ss:Width="' + (i === 0 ? 210 : 96) + '"/>')
      .join("") +
    "<Row>" +
    heading.map(string).join("") +
    "</Row>" +
    body +
    "</Table></Worksheet></Workbook>"
  );
}
