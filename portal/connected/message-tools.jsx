import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

function Download({ file }) {
  return (
    <a
      download
      href={
        "/api/v1/files/" +
        file.file_id +
        "/versions/" +
        file.version_id +
        "/content"
      }
    >
      {file.name} · v{file.number}
    </a>
  );
}

export function SavedItems({ rows, channels, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <details className="stack">
      <summary>Saved items · {rows.length}</summary>
      {rows.map((r) => (
        <div className="row wrap" key={r.id}>
          <a
            href={
              r.kind === "task"
                ? "#/Tasks/" + r.item_id
                : "#/Messages/" +
                  r.conversation_id +
                  (r.kind === "message" ? "/" + r.item_id : "")
            }
          >
            {r.title ||
              channels.find((c) => c.id === r.conversation_id)?.name ||
              "Conversation"}
          </a>
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((o) =>
                client.setSavedItem(r.kind, r.item_id, { saved: false }, o),
              )
            }
          >
            Remove bookmark
          </Btn>
        </div>
      ))}
      {notice}
    </details>
  );
}

export function RoomTools({ channel, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [files, show] = useState(null);
  const [error, warn] = useState("");
  async function list() {
    try {
      show(
        await allPages(
          (q, o) => client.listConversationFiles(channel.id, q, o),
          {},
        ),
      );
      warn("");
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    }
  }
  return (
    <>
      <div className="row wrap">
        <Btn
          disabled={blocked}
          onClick={() =>
            submit((o) =>
              client.setSavedItem(
                "conversation",
                channel.id,
                { saved: !channel.favorite },
                o,
              ),
            )
          }
        >
          {channel.favorite ? "Unstar conversation" : "Star conversation"}
        </Btn>
        <Btn onClick={list}>Shared files</Btn>
      </div>
      {notice}
      {error && <p role="alert">{error}</p>}
      {files && (
        <section className="stack">
          <h2>Shared files</h2>
          {!files.length && <p>No shared files.</p>}
          {files.map((f) => (
            <div key={f.id} className="row wrap">
              <Download file={f} />
              <a href={"#/Messages/" + channel.id + "/" + f.message_id}>
                Source message
              </a>
            </div>
          ))}
          <Btn onClick={() => show(null)}>Close files</Btn>
        </section>
      )}
    </>
  );
}

function Convert({ post, names, close }) {
  const { client, session } = usePortalSession();
  const { submit, notice, blocked } = useCommand((t) => {
    location.hash = "#/Tasks/" + t.id;
  });
  const [projects, show] = useState([]);
  const [space, select] = useState("");
  const [options, load] = useState(null);
  const [error, warn] = useState("");
  const [proposal, review] = useState(null);
  useEffect(() => {
    const ac = new AbortController();
    const { signal } = ac;
    Promise.all([
      client.bootstrap({ signal }),
      allPages(client.listProjects, {}, signal),
    ])
      .then(([home, rows]) => {
        if (!signal.aborted) {
          show([
            { space_id: home.general_space_id, path: "General · only me" },
            ...rows,
          ]);
          select(home.general_space_id);
        }
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client]);
  useEffect(() => {
    if (!space) return;
    const ac = new AbortController();
    client
      .getTaskOptions(space, {}, { signal: ac.signal })
      .then((opts) => {
        if (!ac.signal.aborted) {
          load(opts);
          warn("");
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, space]);
  function prepare(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    review({
      space_id: space,
      base_version: post.version,
      audience: options.audience,
      task: {
        title: f.get("title"),
        brief: f.get("brief"),
        owner_id: f.get("owner"),
      },
    });
  }
  return (
    <section className="stack">
      <h3>Turn message into a task</h3>
      <p>
        Only the text you enter below goes into the task. The source stays in
        this conversation.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice}
      <form className="stack" onSubmit={prepare}>
        <fieldset className="stack" disabled={blocked || !!proposal}>
          <Field label="Task destination">
            <select
              value={space}
              onChange={(e) => {
                load(null);
                select(e.target.value);
              }}
            >
              {projects.map((p) => (
                <option key={p.space_id} value={p.space_id}>
                  {p.path}
                </option>
              ))}
            </select>
          </Field>
          <Field label="New task title">
            <input name="title" required maxLength={240} />
          </Field>
          <Field label="Instructions for assignee">
            <textarea name="brief" maxLength={8000} />
          </Field>
          {options && (
            <>
              <Field label="Assign to">
                <select name="owner" defaultValue={session.person_id}>
                  {options.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </Field>
              <button className="btn">Review assignment</button>
            </>
          )}
        </fieldset>
      </form>
      {proposal && (
        <>
          <strong>
            Task visible to{" "}
            {proposal.audience.map((p) => names.get(p) || "Member").join(", ")}
          </strong>
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((o) => client.convertMessage(post.id, proposal, o))
            }
          >
            Confirm assignment
          </Btn>
          <Btn disabled={blocked} onClick={() => review(null)}>
            Edit assignment
          </Btn>
        </>
      )}
      <Btn disabled={blocked} onClick={close}>
        Cancel assignment
      </Btn>
    </section>
  );
}

export function PostActions({ post, names, refresh, frozen }) {
  const { client } = usePortalSession();
  const [creating, open] = useState(false);
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <>
      {post.mentions.length > 0 && (
        <span>
          {post.mentions
            .map((p) => "@" + (names.get(p) || "Former member"))
            .join(" ")}
        </span>
      )}
      {post.files.map((file) => (
        <Download key={file.id} file={file} />
      ))}
      {post.task_ids.map((id) => (
        <a key={id} href={"#/Tasks/" + id}>
          Linked task
        </a>
      ))}
      {!!Object.keys(post.reactions).length && (
        <span>
          {Object.entries(post.reactions)
            .map(([key, n]) => key + " · " + n)
            .join(" / ")}
        </span>
      )}
      <details className="stack">
        <summary>Message actions</summary>
        <fieldset className="stack" disabled={blocked || frozen}>
          <Field label="Reaction">
            <select
              value={post.reaction || ""}
              onChange={(e) => {
                const choice = e.target.value || null;
                submit((o) => client.reactToMessage(post.id, { choice }, o));
              }}
            >
              <option value="">No reaction</option>
              {["like", "love", "celebrate", "thanks", "question"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Btn
            onClick={() =>
              submit((o) =>
                client.setSavedItem(
                  "message",
                  post.id,
                  { saved: !post.saved },
                  o,
                ),
              )
            }
          >
            {post.saved ? "Unsave message" : "Save message"}
          </Btn>
          {!creating && (
            <Btn onClick={() => open(true)}>Create task from message</Btn>
          )}
        </fieldset>
        {notice}
        {creating && (
          <Convert post={post} names={names} close={() => open(false)} />
        )}
      </details>
    </>
  );
}

export function Attach({ channel, names, links, attach }) {
  const { client, session } = usePortalSession();
  const [open, expand] = useState(false);
  const [projects, show] = useState([]);
  const [project, select] = useState("");
  const [file, pick] = useState("");
  const [versions, list] = useState([]);
  const [data, load] = useState(null);
  const [error, warn] = useState("");
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    allPages(client.listProjects, {}, ac.signal)
      .then((rows) => {
        if (!ac.signal.aborted) show(rows);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, open]);
  useEffect(() => {
    if (!project) return;
    const ac = new AbortController(),
      { signal } = ac;
    const space_id = projects.find((p) => p.id === project)?.space_id;
    if (!space_id) return;
    Promise.all([
      client.getTaskOptions(space_id, {}, { signal }),
      allPages(client.listResources, { space_id }, signal),
      allPages(client.listTasks, { space_id }, signal),
    ])
      .then(([options, files, tasks]) => {
        if (!signal.aborted) {
          load({ options, files, tasks });
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, project, projects]);
  useEffect(() => {
    if (!file) return;
    const ac = new AbortController();
    allPages((q, o) => client.listFileVersions(file, q, o), {}, ac.signal)
      .then((rows) => {
        if (!ac.signal.aborted) list(rows);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, file]);
  return (
    <details className="stack" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Mentions, tasks and files</summary>
      <p>
        Message recipients ·{" "}
        {channel.audience.map((p) => names.get(p)).join(", ")}
      </p>
      <Field label="Mention">
        <select
          value={links.mentions?.[0] || ""}
          onChange={(e) =>
            attach({
              ...links,
              mentions: e.target.value ? [e.target.value] : [],
            })
          }
        >
          <option value="">No mention</option>
          {channel.audience
            .filter((p) => p !== session.person_id)
            .map((p) => (
              <option key={p} value={p}>
                {names.get(p)}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Source project">
        <select
          value={project}
          onChange={(e) => {
            select(e.target.value);
            pick("");
            load(null);
            list([]);
            attach({ mentions: links.mentions });
          }}
        >
          <option value="">No project links</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.path}
            </option>
          ))}
        </select>
      </Field>
      {data &&
        (channel.audience.every((p) => data.options.audience.includes(p)) ? (
          <>
            <p>
              Project files and tasks are visible to{" "}
              {data.options.audience.map((p) => names.get(p)).join(", ")}.
            </p>
            <Field label="Shared task">
              <select
                value={links.task_ids?.[0] || ""}
                onChange={(e) =>
                  attach({
                    ...links,
                    task_ids: e.target.value ? [e.target.value] : [],
                  })
                }
              >
                <option value="">No task</option>
                {data.tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Shared file">
              <select
                value={file}
                onChange={(e) => {
                  pick(e.target.value);
                  list([]);
                  attach({ ...links, files: [] });
                }}
              >
                <option value="">No attachment</option>
                {data.files.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
            {file && (
              <Field label="Shared version">
                <select
                  required
                  value={links.files?.[0]?.version_id || ""}
                  onChange={(e) =>
                    attach({
                      ...links,
                      files: e.target.value
                        ? [
                            {
                              file_id: file,
                              version_id: e.target.value,
                              storage_audience: data.options.audience,
                            },
                          ]
                        : [],
                    })
                  }
                >
                  <option value="">Choose a revision</option>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      Version {v.number}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </>
        ) : (
          <p>Choose a project every recipient can open.</p>
        ))}
      {error && <p role="alert">{error}</p>}
      <p>Private message drafts save text and reply context only.</p>
    </details>
  );
}
