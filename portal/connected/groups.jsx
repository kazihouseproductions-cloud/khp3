import { useState, useEffect } from "react";
import { Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";
import { allPages } from "./client.mjs";

const labels = { writer: "Cutroom", flow: "SceneFlow" };
const documentPath = {
  mood: "#/Documents/",
  cut: "#/Cuts/",
  story: "#/Stories/",
  sheet: "#/Sheets/",
};
const names = {
  cut: "Cut",
  story: "Storyboard",
  sheet: "Sheet",
  mood: "Mood Board",
};

function NewDocument({ space, group, tools }) {
  const { client } = usePortalSession();
  const [kind, choose] = useState(
    group ? (group.kind === "flow" ? "story" : "sheet") : "writer",
  );
  const supported = tools.tabs.filter(
    (t) => t.create_module && t.level === "edit",
  );
  const canSheet = supported.some((t) => t.tab === "writer/sheets");
  const canMood = supported.some((t) => t.tab === "writer/mood");
  const canStory = supported.some((t) => t.tab === "flow/story");
  const canCut = supported.some((t) => t.tab === "flow/edit");
  const types = [
    ...Object.keys(labels).filter((k) =>
      supported.some((t) => t.tab.startsWith(k + "/")),
    ),
    ...(canSheet ? ["sheet"] : []),
    ...(canMood ? ["mood"] : []),
    ...(canStory ? ["story"] : []),
    ...(canCut ? ["cut"] : []),
  ].filter(
    (k) =>
      !group ||
      ((group.kind === "flow" ? ["story", "cut"] : ["sheet", "mood"]).includes(
        k,
      ) &&
        !group.documents.some((d) => d.kind === k)),
  );
  const active = types.includes(kind) ? kind : types[0];
  const { submit, notice, blocked } = useCommand((saved) => {
    location.hash = (documentPath[active] || "#/Groups/") + saved.id;
  });
  if (!types.length) return null;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget),
          title = values.get("name");
        if (documentPath[active])
          submit((options) =>
            client.createDocument(
              space,
              { title, kind: active, group_id: group?.id || null },
              options,
            ),
          );
        else
          submit((options) =>
            client.createGroup(
              space,
              {
                title,
                kind: active,
                slots: ["sheets", "story", "edit", "mood"].filter((s) =>
                  values.has(s),
                ),
              },
              options,
            ),
          );
      }}
    >
      <fieldset className="stack" disabled={blocked}>
        {(!group || types.length > 1) && (
          <Field label="Creative file type">
            <select
              aria-label="Creative file type"
              value={active}
              onChange={(e) => choose(e.target.value)}
            >
              {types.map((k) => (
                <option key={k} value={k}>
                  {k === "mood"
                    ? "Individual Mood Board"
                    : k === "cut"
                      ? "Video cut"
                      : k === "story"
                        ? "Individual storyboard"
                        : k === "sheet"
                          ? "Individual sheet"
                          : labels[k] + " group"}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Creative file name">
          <input name="name" required maxLength={120} />
        </Field>
        {active === "writer" && canSheet && (
          <label className="connectedCheck">
            <input name="sheets" type="checkbox" defaultChecked /> Include a
            sheet
          </label>
        )}
        {active === "writer" && canMood && (
          <label className="connectedCheck">
            <input name="mood" type="checkbox" defaultChecked={!canSheet} />{" "}
            Include a Mood Board
          </label>
        )}
        {active === "flow" && canStory && (
          <label className="connectedCheck">
            <input type="checkbox" name="story" defaultChecked /> Include a
            storyboard
          </label>
        )}
        {active === "flow" && canCut && (
          <label className="connectedCheck">
            <input type="checkbox" name="edit" defaultChecked={!canStory} />{" "}
            Include a video cut
          </label>
        )}
        <button type="submit">
          {active === "mood"
            ? "Create Mood Board"
            : active === "cut"
              ? "Create cut"
              : active === "story"
                ? "Create storyboard"
                : active === "sheet"
                  ? "Create project sheet"
                  : "Create group"}
        </button>
      </fieldset>
      {notice}
    </form>
  );
}

export async function loadGroup(client, id, signal) {
  const group = await client.getGroup(id, {}, { signal });
  const tools = await client.getTools(group.project_id, {}, { signal });
  return { group, tools };
}
export function CreativeGroup({ group, tools, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <>
      <a href={"#/Projects/" + group.project_id}>Back to project</a>
      <h1>{group.title}</h1>
      <p>
        {labels[group.kind]} · {group.id.slice(0, 8)}
      </p>
      {group.can_edit && (
        <details>
          <summary>Rename group</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const title = new FormData(e.currentTarget).get("title");
              submit((opts) =>
                client.editGroup(
                  group.id,
                  { title, base_version: group.version },
                  opts,
                ),
              );
            }}
          >
            <Field label="Group title">
              <input
                required
                name="title"
                defaultValue={group.title}
                maxLength={120}
              />
            </Field>
            <button type="submit" disabled={blocked}>
              Save group title
            </button>
          </form>
          {notice}
        </details>
      )}
      {!group.documents.length && <p>No documents available in this group.</p>}
      <div className="connectedList">
        {group.documents.map((d) => (
          <a key={d.id} href={documentPath[d.kind] + d.id}>
            {d.title} · {d.can_edit ? "Edit" : "View"}{" "}
            {names[d.kind].toLowerCase()}
          </a>
        ))}
      </div>
      <NewDocument group={group} space={group.space_id} tools={tools} />
    </>
  );
}
export function GroupList({ project }) {
  const { client } = usePortalSession();
  const [open, show] = useState(false),
    [data, set] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController(),
      signal = ac.signal;
    set(null);
    warn("");
    Promise.all([
      allPages(client.listGroups.bind(null, project.space_id), {}, signal),
      allPages(
        client.listDocuments,
        { space_id: project.space_id, standalone: true },
        signal,
      ),
      client.getTools(project.id, {}, { signal }),
    ])
      .then(([groups, docs, tools]) => {
        if (!signal.aborted) set({ groups, docs, tools });
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, open, project]);
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Creative files</summary>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <NewDocument space={project.space_id} tools={data.tools} />
          <div className="connectedList">
            {data.groups.map((g) => (
              <a key={g.id} href={"#/Groups/" + g.id}>
                {g.title} · {labels[g.kind]} · {g.id.slice(0, 8)}
              </a>
            ))}
            {data.docs.map((d) => (
              <a key={d.id} href={documentPath[d.kind] + d.id}>
                {d.title} · {names[d.kind]}
              </a>
            ))}
          </div>
          {!data.groups.length && !data.docs.length && (
            <p>No available creative files.</p>
          )}
        </>
      )}
    </details>
  );
}
