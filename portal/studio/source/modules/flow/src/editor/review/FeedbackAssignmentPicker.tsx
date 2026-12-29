import { Search, X, Check } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { feedbackDepartments, type FeedbackDefaults } from "./feedbackDefaults";
import { initials, reviewAuthorColor } from "./reviewCommon";
import {
  feedbackDepartmentDefinitions,
  feedbackDepartmentStyle,
  departmentTextColor,
} from "./feedbackDepartments";
import type { Project } from "../project/types";

export default function FeedbackAssignmentPicker({
  value,
  directory,
  change,
  close,
  title = "Assign feedback",
  project,
  configuration,
}: {
  value: FeedbackDefaults;
  directory: readonly { id: string; name: string }[];
  change: (value: FeedbackDefaults) => void;
  close: () => void;
  title?: string;
  project?: Project;
  configuration?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const node=host.current;
    if(node){
      const r=node.parentElement!.getBoundingClientRect(),w=Math.min(310,window.innerWidth-20);
      const top=Math.max(8,Math.min(r.bottom+4,window.innerHeight-310));
      Object.assign(node.style,{position:"fixed",top:top+"px",bottom:"auto",left:Math.max(8,Math.min(r.left,window.innerWidth-w-8))+"px",right:"auto",width:w+"px",maxHeight:(window.innerHeight-top-10)+"px",overflow:"auto",zIndex:4000});
    }
    input.current?.focus({ preventScroll: true });
    function pointer(event: PointerEvent) {
      if (!host.current?.contains(event.target as Node)) closeRef.current();
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current();
      }
    }
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, []);
  const search = query.trim().toLocaleLowerCase();
  const departments = [
    ...new Set([
      ...feedbackDepartmentDefinitions(project).map((entry) => entry.name),
      ...(value.department ? [value.department] : []),
    ]),
  ].filter((entry) => entry.toLocaleLowerCase().includes(search));
  const people = directory.filter((person) =>
    person.name.toLocaleLowerCase().includes(search),
  );
  return (
    <div
      className="rv-assignment-popover"
      ref={host}
      role="dialog"
      aria-label={title}
    >
      <header>
        <strong>{title}</strong>
        <button
          type="button"
          className="rv-icon"
          aria-label="Close assignment"
          onClick={close}
        >
          <X size={14} />
        </button>
      </header>
      <label className="rv-assignment-search">
        <Search size={13} />
        <input
          ref={input}
          aria-label="Search people or departments"
          placeholder="Find person or department"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="rv-assignment-results">
        <span className="rv-assignment-label">Department</span>
        <button
          type="button"
          aria-pressed={!value.department}
          onClick={() => change({ ...value, department: undefined })}
        >
          No department {!value.department && <Check size={12} />}
        </button>
        {departments.map((department) => (
          <button
            type="button"
            key={department}
            aria-pressed={value.department === department}
            onClick={() => change({ ...value, department })}
          >
            <span
              className="rv-department"
              style={{
                backgroundColor: feedbackDepartmentStyle(department, project)
                  .color,
                color: departmentTextColor(
                  feedbackDepartmentStyle(department, project).color,
                ),
              }}
            >
              {feedbackDepartmentStyle(department, project).code}
            </span>
            {department}
            {value.department === department && <Check size={12} />}
          </button>
        ))}
        {query.trim() &&
          !feedbackDepartments.some(
            (entry) => entry.toLocaleLowerCase() === search,
          ) && (
            <button
              type="button"
              onClick={() =>
                change({ ...value, department: query.trim().slice(0, 36) })
              }
            >
              Use department “{query.trim().slice(0, 36)}”
            </button>
          )}
        <span className="rv-assignment-label">Person</span>
        <button
          type="button"
          aria-pressed={!value.assigneeId}
          onClick={() => change({ ...value, assigneeId: undefined })}
        >
          {value.department ? "Department only" : "Unassigned"}{" "}
          {!value.assigneeId && <Check size={12} />}
        </button>
        {people.map((person) => (
          <button
            type="button"
            key={person.id}
            aria-pressed={value.assigneeId === person.id}
            onClick={() => change({ ...value, assigneeId: person.id })}
          >
            <span
              className="rv-person-circle"
              style={{ background: reviewAuthorColor(person.name) }}
            >
              {initials(person.name)}
            </span>
            {person.name}
            {value.assigneeId === person.id && <Check size={12} />}
          </button>
        ))}
        {!people.length && <small>No matching people</small>}
      </div>
      {configuration}
      <button type="button" className="rv-assignment-done" onClick={close}>
        Done
      </button>
    </div>
  );
}
