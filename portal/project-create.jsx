import { useRef, useState } from "react";
import { use, unique } from "./shared";
import { ProjectCreateForm } from "./project-create-form";
import { archived } from "./space-shared";
import { useChanges } from "./admin";
import { accessSource, allowed } from "./organization.mjs";
import { simple } from "./seed.mjs";

// Reference Portal only. FastAPI confirms the project and initial grants atomically.
export function NewProject() {
  const { d, modal, busy, send, go, open, say } = use();
  const { review } = useChanges();
  const attempt = useRef(null);
  const [parent, setParent] = useState(modal.project || "");
  const child = { parent, members: [] };
  const parents = d.projects
    .filter((p) => !archived(d, p))
    .map((p) => [p.id, p.path]);
  const choices =
    d.admin || d.rights.includes("share")
      ? d.contacts
          .filter(
            (id) =>
              id !== d.user &&
              d.people[id]?.active &&
              !(
                d.admin &&
                (allowed(d.admin, id, "admin") ||
                  accessSource(d.admin, d.projects, child, id).why.startsWith(
                    "Excluded",
                  ))
              ),
          )
          .map((id) => ["user:" + id, d.people[id].name, d.people[id].role])
      : [];
  if (d.admin)
    for (const team of d.admin.teams)
      if (team.type === "Department")
        choices.push(["team:" + team.id, team.name, "Department"]);

  async function create({
    name,
    parent_id,
    description,
    person_ids,
    department_ids,
  }) {
    const parent = parent_id || "";
    const source = d.spaces["p:" + parent]?.settings;
    const structure =
      (parent && parent === modal.project && modal.structure) ||
      { Series: "Season", Season: "Episode", Episode: "Shot" }[
        source?.structure
      ] ||
      "Project";
    const action = {
      op: "project",
      name,
      project: parent,
      phases: simple,
      setup: {
        description,
        structure,
        type: source?.type,
        departments: source?.departments,
        season: source?.season,
        runtime: source?.runtime,
      },
    };
    const fingerprint = JSON.stringify(action);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, id: crypto.randomUUID() };
    const result = await send(action, "", undefined, attempt.current.id);
    if (!result) return;
    const project = result.projects.find(
      (p) => p.parent === parent && p.name === name,
    );
    if (!project)
      return say(
        "Check Projects before retrying. The saved project is unavailable.",
      );
    const draft = {
      type: "Edit access",
      project: project.id,
      created: true,
      revision: result.contentRev,
    };
    if (result.admin && (person_ids.length || department_ids.length)) {
      const rules = Object.fromEntries([
        ...person_ids.map((id) => ["user:" + id, "allow"]),
        ...department_ids.map((id) => ["team:" + id, "allow"]),
      ]);
      draft.rules = rules;
      if (
        !(await review("projectAccess", project.id, { rules }, draft, result))
      )
        open("Edit access", draft);
      return;
    }
    if (
      department_ids.length ||
      (person_ids.length &&
        !(result.rights.includes("share") && project.parent))
    ) {
      go("Projects", project.id);
      say(
        "Project created. Your permissions changed before access could be saved.",
      );
      return;
    }
    if (
      person_ids.length &&
      result.rights.includes("share") &&
      project.parent
    ) {
      const added = person_ids.filter(
        (id) => !project.participants.includes(id),
      );
      if (added.length) {
        const eligible = added.filter(
          (id) => result.contacts.includes(id) && !project.fixed[id],
        );
        draft.members = unique([...project.members, ...eligible]);
        if (
          eligible.length !== added.length ||
          !(await send(
            { op: "members", project: project.id, members: draft.members },
            "",
            undefined,
            undefined,
            undefined,
            result.contentRev,
          ))
        ) {
          open("Edit access", draft);
          return;
        }
      }
    }
    go("Projects", project.id);
    say("Project created");
  }
  return (
    <ProjectCreateForm
      parents={parents}
      root={!!d.admin}
      initialParent={modal.project || ""}
      onParent={setParent}
      choices={choices}
      departments={!!d.admin}
      busy={busy}
      onCreate={create}
    />
  );
}
