import { useState } from "react";
import type { Edit, Project } from "../project/types";
import {
  feedbackDepartmentDefinitions,
  feedbackDepartmentStyle,
  setFeedbackDepartmentDefinition,
  type FeedbackDepartmentDefinition,
} from "./feedbackDepartments";

export default function DepartmentSettings({
  project,
  edit,
  notify,
}: {
  project: Project;
  edit: Edit;
  notify: (message: string) => void;
}) {
  const [name, setName] = useState("Animation");
  const selected = feedbackDepartmentStyle(name, project);
  function save(field: keyof FeedbackDepartmentDefinition, value: string) {
    if (selected[field] === value) return;
    try {
      edit(
        "Department updated",
        `Updated ${selected.name} feedback settings`,
        (draft) =>
          setFeedbackDepartmentDefinition(draft, {
            ...selected,
            [field]: value,
          }),
      );
    } catch (cause) {
      notify(
        cause instanceof Error
          ? cause.message
          : "Could not update this department.",
      );
    }
  }
  return (
    <details className="rv-department-settings">
      <summary>Department colors and shortcuts</summary>
      <label>
        Department
        <select
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Department to configure"
        >
          {feedbackDepartmentDefinitions(project).map((department) => (
            <option key={department.name}>{department.name}</option>
          ))}
        </select>
      </label>
      <div>
        <label>
          Code
          <input
            key={selected.name + selected.code}
            defaultValue={selected.code}
            maxLength={4}
            aria-label="Department code"
            onBlur={(event) => save("code", event.target.value)}
          />
        </label>
        <label>
          Color
          <input
            type="color"
            value={selected.color}
            aria-label="Department color"
            onChange={(event) => save("color", event.target.value)}
          />
        </label>
        <label>
          Key
          <input
            key={selected.name + selected.shortcut}
            defaultValue={selected.shortcut}
            maxLength={1}
            placeholder="None"
            aria-label="Department review shortcut"
            onBlur={(event) => save("shortcut", event.target.value)}
          />
        </label>
      </div>
      <small>
        Review shortcuts open a note for that department. Editing shortcuts stay
        with the edit tools.
      </small>
    </details>
  );
}
