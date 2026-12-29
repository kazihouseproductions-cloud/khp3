import { useState, useMemo, useEffect } from "react";
import { feedbackDepartmentDefinitions } from "../review/feedbackDepartments";
import type { Project } from "../project/types";
export function useReviewKeys(project: Project, store: string) {
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState("");
  const [conflict, setConflict] = useState<{
    id: string;
    key: string;
    old: string;
  } | null>(null);
  useEffect(() => {
    try {
      setChanges(JSON.parse(localStorage.getItem(store) || "{}") ?? {});
    } catch {
      setChanges({});
    }
  }, [store]);
  const bindings = useMemo(() => {
    const list = [
      { id: "text", name: "Text", key: "T" },
      { id: "voice", name: "Voice", key: "V" },
      { id: "draw", name: "Draw", key: "D" },
      ...feedbackDepartmentDefinitions(project)

        .map((d) => ({ id: "dept/" + d.name, name: d.name, key: d.shortcut||"" })),
    ];
    const used = new Set<string>();
    return list.map((b) => {
      const key = changes[b.id] ?? b.key;
      if (used.has(key)) return { ...b, key: "" };
      used.add(key);
      return { ...b, key };
    });
  }, [changes, project]);
  function assign(id: string, key: string, old?: string) {
    const next = { ...changes, [id]: key };
    if (old) next[old] = "";
    setChanges(next);
    setConflict(null);
    setEditing("");
    try {
      localStorage.setItem(store, JSON.stringify(next));
    } catch {}
  }
  function keyButton(id: string) {
    const b = bindings.find((x) => x.id === id)!;
    return (
      <button
        className="sf-bind"
        type="button"
        title={"Change shortcut for " + b.name}
        aria-label={"Change shortcut for " + b.name}
        aria-pressed={editing === id}
        onClick={(e) => {
          e.currentTarget.focus();
          setEditing(id);
        }}
        onBlur={() => setEditing("")}
        onKeyDown={(e) => {
          if (editing !== id || e.key === "Tab") return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") {
            setEditing("");
            return;
          }
          const key = e.key.toUpperCase();
          if (!/^[A-Z]$/.test(key) || e.ctrlKey || e.altKey || e.metaKey)
            return;
          const old = bindings.find((x) => x.key === key && x.id !== id);
          if (old) setConflict({ id, key, old: old.id });
          else assign(id, key);
        }}
      >
        <kbd>{editing === id ? "…" : b.key || "+"}</kbd>
      </button>
    );
  }
  const legend = (
    <>
      <details className="deskKeys"><summary>Keys</summary><small className="sf-key-legend">
        {bindings.map((b) => (
          <span key={b.id}>
            {keyButton(b.id)} {b.name}
          </span>
        ))}
      </small></details>
      {conflict && (
        <div
          className="sf-replace-key"
          role="alertdialog"
          aria-modal="true"
          aria-label="Replace shortcut"
          onKeyDown={(e) => {
            if (e.key === "Escape") setConflict(null);
          }}
        >
          Move {conflict.key} from{" "}
          {bindings.find((b) => b.id === conflict.old)?.name} to{" "}
          {bindings.find((b) => b.id === conflict.id)?.name}?
          <button type="button" autoFocus onClick={() => setConflict(null)}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => assign(conflict.id, conflict.key, conflict.old)}
          >
            Replace
          </button>
        </div>
      )}
    </>
  );
  return { bindings, keyButton, legend };
}
