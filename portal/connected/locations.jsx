import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { usePortalSession } from "../session-ui";
import { useReview } from "./roles";
import { SchedulePanel } from "./planning";
import { useCommand } from "./tasks";

export function Divisions({ rows, version, refresh }) {
  const [name, setName] = useState("");
  const [kind, choose] = useState("department");
  const { confirmation, propose, busy, error } = useReview(refresh, version);
  return (
    <>
      <h1>Divisions</h1>
      {rows.length === 0 && <p>No divisions available.</p>}
      <div className="connectedList">
        {rows.map((row) => (
          <a href={"#/Divisions/" + row.division_id} key={row.id}>
            <strong>{row.name}</strong>
            <span>{row.division_kind}</span>
          </a>
        ))}
      </div>
      {version &&
        (confirmation || (
          <details>
            <summary>New division</summary>
            <div className="stack">
              <Field label="Division name">
                <input
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field label="Division type">
                <select value={kind} onChange={(e) => choose(e.target.value)}>
                  <option value="department">Department</option>
                  <option value="group">Group</option>
                </select>
              </Field>
              <Btn
                disabled={busy || !name.trim()}
                onClick={() =>
                  propose({
                    kind: "team.save",
                    name: name.trim(),
                    team_kind: kind,
                  })
                }
              >
                Review division
              </Btn>
              {error && <p role="alert">{error}</p>}
            </div>
          </details>
        ))}
    </>
  );
}

function PeopleOrder({ space, refresh }) {
  const { client } = usePortalSession();
  const [people, order] = useState(space.people);
  const { blocked, submit, notice } = useCommand(refresh);
  const canMove = space.can_order && people.length > 1;
  function move(index, offset) {
    const next = [...people];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    order(next);
  }
  const changed = people.some((p, i) => p.id !== space.people[i].id);
  return (
    <div className="stack">
      <h2>People</h2>
      {!people.length && <p>No members yet.</p>}
      {people.map((person, i) => (
        <div className="row wrap" key={person.id}>
          <a href={"#/Members/" + person.id}>{person.display_name}</a>
          {person.division_lead && <span>Division lead</span>}
          {person.title && <span>{person.title}</span>}
          {canMove && (
            <>
              <Btn
                aria-label={"Move " + person.display_name + " up"}
                disabled={blocked || !i}
                onClick={() => move(i, -1)}
              >
                Up
              </Btn>
              <Btn
                aria-label={"Move " + person.display_name + " down"}
                disabled={blocked || i === people.length - 1}
                onClick={() => move(i, 1)}
              >
                Down
              </Btn>
            </>
          )}
        </div>
      ))}
      {changed && (
        <div className="row wrap">
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((opts) =>
                client.orderPeople(
                  space.id,
                  {
                    base_version: space.people_version,
                    person_ids: people.map((p) => p.id),
                  },
                  opts,
                ),
              )
            }
          >
            Save people order
          </Btn>
          <Btn disabled={blocked} onClick={() => order(space.people)}>
            Reset order
          </Btn>
        </div>
      )}
      {notice}
    </div>
  );
}

export function WorkspacePeople({ space, refresh, choices, projects, day }) {
  const { confirmation, propose, busy, error } = useReview(
    refresh,
    space.policy_version,
  );
  const [person, select] = useState("");
  const [position, setPosition] = useState("member");
  const [project, pick] = useState("");
  const existing = space.people.find((p) => p.id === person);
  const current = existing
    ? existing.division_lead
      ? "lead"
      : "member"
    : "none";
  const listed = space.projects.some((p) => p.id === project);
  if (confirmation) return confirmation;
  return (
    <>
      <a
        href={
          space.division_id ? "#/Divisions" : "#/Projects/" + space.project_id
        }
      >
        {space.division_id ? "Divisions" : "Back to project"}
      </a>
      <h1>{space.name}</h1>
      {space.conversation_id && (
        <a href={"#/Messages/" + space.conversation_id}>Open conversation</a>
      )}
      <PeopleOrder space={space} refresh={refresh} />
      {space.can_plan_shifts && <SchedulePanel space={space} day={day} />}
      {choices && (
        <details>
          <summary>Change membership</summary>
          <div className="stack">
            <Field label="Division member">
              <select value={person} onChange={(e) => select(e.target.value)}>
                <option value="">Choose a person</option>
                {choices.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.display_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Division position">
              <select
                value={position}
                onChange={(e) => setPosition(e.target.value)}
              >
                <option value="member">Member</option>
                <option value="lead">Lead</option>
                <option value="none">Remove membership</option>
              </select>
            </Field>
            <Btn
              disabled={!person || busy || current === position}
              onClick={() =>
                propose({
                  kind: "team.save",
                  membership: {
                    team_id: space.division_id,
                    person_id: person,
                    position,
                  },
                })
              }
            >
              Review membership
            </Btn>
          </div>
        </details>
      )}
      {space.division_id && (
        <>
          <h2>Listed projects</h2>
          {!space.projects.length && <p>No project links available.</p>}
          {space.projects.map((p) => (
            <div key={p.id} className="row wrap">
              <a href={"#/Projects/" + p.id}>{p.path}</a>
              <a href={"#/Expenses/" + p.id}>Expenses for {p.name}</a>
            </div>
          ))}
          {space.can_list_projects && (
            <div className="stack">
              <p>Only members with project access can see each link.</p>
              <Field label="Project listing">
                <select value={project} onChange={(e) => pick(e.target.value)}>
                  <option value="">Choose a project</option>
                  {projects.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.path}
                    </option>
                  ))}
                </select>
              </Field>
              <Btn
                disabled={!project || busy}
                onClick={() =>
                  propose({
                    kind: "division.listings",
                    division_id: space.division_id,
                    project_id: project,
                    listed: !listed,
                  })
                }
              >
                {listed ? "Review removal" : "Review listing"}
              </Btn>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
