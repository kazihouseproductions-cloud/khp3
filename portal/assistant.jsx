import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useImperativeHandle,
} from "react";
import {
  ArrowUpRight,
  MessageCircleQuestion,
  Send,
  X,
  Ellipsis,
  Trash2,
  BookOpen,
  Plus,
} from "lucide-react";
import { use, Btn, dates, time, endpoint, Field, Toggle } from "./shared";
import { TaskPicker } from "./task-picker";
import { TaskSymbol } from "./task-symbol";
import { boardRoute } from "./space-directory";
import { savedTool } from "./module-model.mjs";
import {
  capabilities,
  canLead,
  source,
  eligible,
  reference,
} from "./ai-model.mjs";
import { aiRequest, requestKey } from "./ai-client.mjs";

const checkedAt = (t) => dates(t) + " · " + time(t);
const name = (d, k) => d.people[k]?.name || "Owner unavailable";

export function AskButton({ task = undefined, mobile = false }) {
  const { assistant, d } = use();
  const c = capabilities(d);
  if (!c.ask || (task && !c.projects.some((p) => p.id === task.project)))
    return null;
  return (
    <Btn
      icon={MessageCircleQuestion}
      className={mobile ? "askMore ghost" : task ? "" : "askTop ghost"}
      onClick={() =>
        assistant.current?.show(
          task ? { selection: reference("task", task) } : {},
        )
      }
    >
      {task ? "Ask about this task" : "Ask QBoard"}
    </Btn>
  );
}
export function MemorySettings() {
  const { d, assistant } = use();
  if (!capabilities(d).memory) return null;
  return (
    <section className="panel box">
      <div className="between">
        <h2>AI memory</h2>
        <Btn onClick={() => assistant.current?.show({ memory: "personal" })}>
          Manage memory
        </Btn>
      </div>
      <p className="aiHint">
        Review, edit or forget personal preferences. Open project decisions from
        Ask QBoard.
      </p>
    </section>
  );
}
export function Assistant({ control }) {
  const { d, p, tab, sub, page, modal } = use();
  const c = capabilities(d);
  const box = useRef(null),
    opener = useRef(null),
    back = useRef(null),
    record = useRef(null);
  const [active, setActive] = useState(false);
  const [scope, choose] = useState(""),
    [selection, select] = useState(null),
    [memory, setMemory] = useState("");
  const [serial, restart] = useState(0);
  const origin = useRef(null),
    awaiting = useRef(false);
  const current = source(d, scope, selection);
  function close() {
    box.current?.close();
    setActive(false);
    const el = opener.current;
    if (el?.isConnected) el.focus({ preventScroll: true });
    else
      document
        .querySelector("nav")
        ?.querySelectorAll("button")
        .item(4)
        ?.focus({ preventScroll: true });
  }
  function change(project, r = null) {
    if (scope !== project) restart((n) => n + 1);
    choose(project);
    select(r);
    setMemory("");
  }
  function show(options = {}) {
    const project = options.selection?.project || options.project || p?.id;
    const target = c.projects.some((x) => x.id === project) ? project : "";
    const r =
      options.selection ||
      (page === "Projects" && tab === "Task"
        ? { kind: "task", id: sub, project }
        : null);
    if (!c.ask || (options.selection && !source(d, target, r))) return;
    opener.current = document.activeElement;
    back.current = null;
    if (!awaiting.current) {
      if (
        origin.current !== location.hash ||
        options.selection ||
        options.memory
      )
        change(target, source(d, target, r) ? r : null);
      origin.current = location.hash;
      setMemory(options.memory || "");
    }
    setActive(true);
  }
  useImperativeHandle(control, () => ({
    show,
    isCitation: (id) => record.current === id,
  }));
  const route = location.hash;
  useEffect(() => {
    const dest = back.current;
    if (!dest) return;
    if (route !== dest.hash || modal) dest.left = true;
    else if (dest.left) {
      back.current = null;
      record.current = null;
      setActive(true);
    }
  }, [route, modal]);
  useLayoutEffect(() => {
    if (!active || !box.current) return;
    box.current.showModal();
    box.current
      .querySelector(scope ? "textarea, .aiMemory button" : "select")
      ?.focus({ preventScroll: true });
  }, [active, scope, memory]);
  useEffect(() => {
    if (selection && !current) change(scope);
  }, [selection, current]);
  if (!c.ask) return null;
  return (
    <dialog
      className="aiPanel"
      ref={box}
      aria-labelledby="ai-heading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === box.current) close();
      }}
    >
      <div className="aiLayout">
        <div className="aiHead">
          <MessageCircleQuestion size={19} />
          <h2 id="ai-heading">Ask QBoard</h2>
          <Btn
            className="ghost"
            icon={X}
            label="Close assistant"
            onClick={close}
          />
        </div>
        <React.Fragment key={serial}>
          <Conversation
            {...{
              scope,
              selection: current ? selection : null,
              select,
              memory,
              setMemory,
              change,
              active,
              close,
              awaiting,
            }}
            reset={() => restart((n) => n + 1)}
            follow={(dest, open) => {
              back.current = { hash: location.hash, left: false };
              record.current = dest.task?.id;
              close();
              open();
            }}
          />
        </React.Fragment>
      </div>
    </dialog>
  );
}
function SourceLink({ scope, item, follow }) {
  const { d, go, open } = use();
  const dest = source(d, scope, item);
  const [preview, set] = useState(false);
  if (!dest) return null;
  const visit = () =>
    follow(dest, () => {
      if (dest.file)
        return open("File details", { file: dest.file, v: dest.v });
      go(
        ...(dest.board
          ? boardRoute(dest.board, savedTool(d, dest.board))
          : dest.route),
      );
    });
  const message = item.kind === "message";
  return (
    <div className="aiSource">
      <button onClick={message ? () => set(!preview) : visit}>
        {dest.task && <TaskSymbol task={dest.task} small decorative />}
        <span>
          <small>
            {dest.kind} · {dest.project}
          </small>
          {dest.title}
        </span>
        <ArrowUpRight size={15} />
      </button>
      {message && preview && (
        <div>
          <p>{dest.preview}</p>
          <Btn onClick={visit}>Open conversation</Btn>
        </div>
      )}
    </div>
  );
}
function Conversation({
  scope,
  selection,
  select,
  memory,
  setMemory,
  change,
  active,
  reset,
  follow,
  close,
  awaiting,
}) {
  const { d, open, update, desk, offline } = use();
  const c = capabilities(d),
    actor = c.demo ? d.user : undefined;
  const p = c.projects.find((x) => x.id === scope),
    selected = source(d, scope, selection);
  const [conversation] = useState(requestKey);
  const [log, setLog] = useState([]),
    [question, write] = useState(""),
    [busy, status] = useState(""),
    [error, fail] = useState("");
  const [draft, edit] = useState(null),
    [proposal, review] = useState(null),
    [uncertain, check] = useState(null);
  const [entries, list] = useState(null),
    [version, refresh] = useState(0),
    [menu, toggle] = useState(false);
  const [confirmDelete, warn] = useState(false);
  const lock = useRef(false),
    alive = useRef(true),
    scroll = useRef(null),
    composer = useRef(null);
  const request = (path, body = undefined, signal = undefined) =>
    aiRequest(actor, path, body, signal);
  const locked = !!busy || !!uncertain;
  useLayoutEffect(() => {
    awaiting.current = !!uncertain || !!proposal;
    return () => {
      awaiting.current = false;
    };
  }, [uncertain, proposal]);
  const personal = memory === "personal";
  const tail = log.at(-1);
  const append = (entry) => setLog((old) => [...old, entry]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active || !memory) {
      list(null);
      return;
    }
    const controller = new AbortController();
    list(null);
    fail("");
    request(
      "memories" + (personal ? "" : "?project=" + encodeURIComponent(scope)),
      undefined,
      controller.signal,
    )
      .then((r) => {
        if (!controller.signal.aborted) list(r);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      });
    return () => controller.abort();
  }, [active, memory, version, scope, d.contentRev]);
  useLayoutEffect(() => {
    if (!active || !scroll.current) return;
    const el = scroll.current;
    if (draft && !error)
      el.querySelector(".aiReview")?.scrollIntoView({ block: "start" });
    else if (tail && !busy && !error)
      el.querySelectorAll(".aiEntry")
        .item(log.length - 1)
        ?.scrollIntoView({ block: "start" });
    else el.scrollTop = el.scrollHeight;
  }, [log, draft?.intent, proposal, busy, error]);
  // A removed source invalidates its answer, including any prose quoting it.
  const hidden = log.some(
    (row) =>
      row.sources?.some((r) => !source(d, scope, r)) ||
      (row.receipt?.task &&
        !d.tasks.some(
          (t) => t.id === row.receipt.task && t.project === row.receipt.project,
        ) &&
        !busy),
  );
  useEffect(() => {
    if (hidden) reset();
  }, [hidden]);
  async function run(label, operation) {
    if (lock.current) return;
    lock.current = true;
    status(label);
    fail("");
    toggle(false);
    try {
      await operation();
    } catch (e) {
      if (alive.current)
        fail(e.status && e.status < 500 ? e.message : "Assistant unavailable");
    } finally {
      lock.current = false;
      if (alive.current) status("");
    }
  }
  async function reload() {
    const r = await fetch(endpoint, { cache: "no-store" });
    if (!r.ok) throw Error();
    const data = await r.json();
    if (data.user !== d.user) throw Error();
    if (alive.current) {
      update(data);
      desk.acceptProjection(data);
    }
  }
  function form(intent, extra = {}) {
    fail("");
    review(null);
    toggle(false);
    edit({
      intent,
      owner: p && eligible(d, p).includes(d.user) ? d.user : "",
      phase: p?.phases.find((x) => x !== p.done),
      priority: "Normal",
      task: selected?.task?.id || "",
      title: "",
      start: "",
      due: "",
      text: "",
      audience: memory === "project" ? "project" : "personal",
      ...extra,
    });
  }
  function ask(text, choice = {}) {
    const q = text.trim();
    if (!q || !scope || locked) return;
    if (offline && !c.demo) return fail("Assistant unavailable");
    write("");
    toggle(false);
    const remember = q.match(/^remember(?: that)?\s+(.+)/i);
    if (remember && c.memory) return form("memory", { text: remember[1] });
    const create = q.match(
      /^(?:create|add|new)(?: a)? task(?: called| named|:)?\s*(.*)/i,
    );
    const assign = q.match(/^(?:re)?assign\s+(.+?)\s+to\s+(.+)/i);
    if ((create || assign) && c.actions) {
      if (!p) {
        write(q);
        return fail("Choose one project for task changes.");
      }
      const who = assign?.[2] || create[1].match(/\s+to\s+(.+)$/i)?.[1];
      const matches = who
        ? eligible(d, p).filter((k) =>
            name(d, k).toLowerCase().includes(who.toLowerCase()),
          )
        : [];
      const tasks = assign
        ? d.tasks.filter(
            (t) =>
              t.project === scope &&
              t.title.toLowerCase().includes(assign[1].toLowerCase()),
          )
        : [];
      return form(assign ? "assign" : "create", {
        title: create?.[1]?.replace(/\s+to\s+(.+)$/i, "") || "",
        owner: matches.length === 1 ? matches[0] : who ? "" : d.user,
        task:
          tasks.length === 1
            ? tasks[0].id
            : assign && /^(this|this task|it)$/i.test(assign[1])
              ? selected?.task?.id || ""
              : "",
        hint: who && matches.length !== 1 ? "Choose the intended member." : "",
      });
    }
    if (choice.selection && source(d, scope, choice.selection))
      select(choice.selection);
    run("Searching tasks and project briefs", async () => {
      const r = await request("turns", {
        conversation,
        project: scope,
        question: q,
        selection,
        ...choice,
        requestId: requestKey(),
      });
      if (!alive.current) return;
      const valid = r.sources?.every((item) => source(d, scope, item));
      if (r.answer && !valid) return fail("No supporting source found");
      append({
        question: q,
        answer: r.answer,
        choices: r.choices,
        checkedAt: r.checkedAt,
        partial: r.partial,
        state: r.state,
        sources: r.sources,
      });
      composer.current?.focus({ preventScroll: true });
    });
  }
  function preview(value = draft) {
    run("Preparing review", async () => {
      const personalChange =
        ["memory", "forget", "switch"].includes(value.intent) &&
        value.audience !== "project";
      const linked = personalChange
        ? null
        : value.source ||
          selection ||
          (p ? { kind: "brief", id: p.id, project: p.id } : null);
      const payload = {
        ...value,
        project: personalChange ? "" : scope,
        selection: value.intent === "create" ? selection : linked,
        requestId: requestKey(),
        conversation,
      };
      const { proposal: v } = await request("turns", payload);
      if (
        !v ||
        v.requestId !== payload.requestId ||
        v.intent !== value.intent ||
        v.project !== payload.project ||
        !v.id ||
        (v.source && !source(d, scope, v.source))
      )
        throw Error();
      review(v);
      edit(value);
    });
  }
  function cancel(keep = false) {
    if (proposal)
      void request(
        "proposals/" + encodeURIComponent(proposal.id) + "/decision",
        { decision: "cancel", requestId: proposal.requestId },
      ).catch(() => {});
    fail("");
    review(null);
    if (!keep) edit(null);
  }
  async function accept(v, r) {
    const x = r?.receipt;
    if (
      !x ||
      x.requestId !== v.requestId ||
      x.proposal !== v.id ||
      x.intent !== v.intent ||
      x.project !== v.project
    )
      throw Error();
    if (!alive.current) return;
    check(null);
    review(null);
    edit(null);
    if (x.task) {
      append({
        answer: x.intent === "assign" ? "Assignment updated" : "Task created",
        receipt: x,
      });
      try {
        await reload();
      } catch {
        fail("Task saved. Waiting for the latest workspace.");
      }
    } else {
      setLog([]);
      if (!memory) setMemory(x.project ? "project" : "personal");
      refresh((n) => n + 1);
    }
  }
  async function recover(v) {
    status("Checking result");
    check(v);
    try {
      await accept(
        v,
        await request("receipts/" + encodeURIComponent(v.requestId)),
      );
    } catch {
      fail(
        "No confirmed result yet. Check this request again before making another change.",
      );
    }
  }
  function confirm() {
    const v = proposal;
    run("Saving reviewed change", async () => {
      try {
        const result = await request(
          "proposals/" + encodeURIComponent(v.id) + "/decision",
          { decision: "confirm", requestId: v.requestId },
        );
        await accept(v, result);
      } catch (e) {
        if (!e.status || e.status >= 500 || e.status === 408) return recover(v);
        review(null);
        if ([403, 409].includes(e.status)) {
          if (e.status === 403) edit(null);
          await reload();
        }
        throw e;
      }
    });
  }
  function ordinary() {
    close();
    requestAnimationFrame(() =>
      document.querySelector(".lookup")?.querySelector("input")?.focus(),
    );
  }
  const switchView = (value) => {
    setMemory(value);
    toggle(false);
    warn(false);
    fail("");
    list(null);
  };
  if (hidden) return null;
  return (
    <>
      <div className="aiContext">
        <div className="aiRow">
          {memory ? (
            <>
              <Btn
                className="ghost"
                disabled={locked || !!draft}
                onClick={() => switchView("")}
              >
                Back to chat
              </Btn>
              <strong>{personal ? "AI memory" : "Project memory"}</strong>
            </>
          ) : (
            <>
              <select
                aria-label="Assistant project"
                disabled={!!proposal || !!draft || !!uncertain}
                value={scope}
                onChange={(e) => change(e.target.value)}
              >
                <option value="">Choose project</option>
                <option value="*">All accessible projects</option>
                {c.projects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.path}
                  </option>
                ))}
              </select>
              <Btn
                icon={Ellipsis}
                className="ghost"
                label="Assistant options"
                aria-expanded={menu}
                disabled={locked || !!draft}
                onClick={() => toggle(!menu)}
              />
            </>
          )}
        </div>
        {menu && (
          <div className="aiActions">
            {c.memory && (
              <>
                <Btn
                  icon={BookOpen}
                  className="ghost"
                  onClick={() => switchView("personal")}
                >
                  AI memory
                </Btn>
                {p && (
                  <Btn className="ghost" onClick={() => switchView("project")}>
                    Project memory
                  </Btn>
                )}
              </>
            )}
            <Btn
              icon={Trash2}
              className="ghost"
              onClick={() => {
                toggle(false);
                warn(true);
              }}
            >
              Delete chat
            </Btn>
          </div>
        )}
        {confirmDelete && (
          <div>
            <p>
              Delete this conversation? Saved memory stays until you forget it.
            </p>
            <div className="aiActions">
              <Btn disabled={locked} onClick={() => warn(false)}>
                Cancel
              </Btn>
              <Btn
                disabled={locked}
                onClick={() =>
                  run("Deleting chat", async () => {
                    await request(
                      "conversations/" + conversation + "/delete",
                      {},
                    );
                    reset();
                  })
                }
              >
                Delete chat
              </Btn>
            </div>
          </div>
        )}
        {selected && !memory && (
          <div className="aiRow aiSelection">
            <span>
              {selected.kind} · {selected.title}
            </span>
            <Btn
              disabled={locked || !!draft}
              icon={X}
              className="ghost"
              label="Remove selection"
              onClick={() => select(null)}
            />
          </div>
        )}
        {!memory && (
          <p className="aiHint">
            Searching tasks and project briefs · {c.projects.length} enabled
            projects
            <br />
            {c.demo
              ? "Demo answers use sample records. Nothing is sent to OpenAI."
              : "Selected project content and your question may be sent to OpenAI."}{" "}
            Browser-only work and private messages are excluded.
          </p>
        )}
      </div>
      <div ref={scroll} className="aiScroll">
        {memory && !draft ? (
          <div className="aiMemory">
            <p>{personal ? "Only you can use these preferences." : p?.path}</p>
            <p className="aiHint">
              Deleting chat clears history. Forget removes a saved entry.
              Current task details take precedence.
              {personal && c.demo
                ? " Demo preferences last in this tab only."
                : ""}
            </p>
            {entries ? (
              <>
                {personal && (
                  <div className="aiRow">
                    <Toggle
                      label="Use personal memory"
                      on={entries.enabled}
                      toggle={() =>
                        preview({
                          intent: "switch",
                          audience: "personal",
                          enabled: !entries.enabled,
                        })
                      }
                    />
                  </div>
                )}
                {(personal ? entries.enabled : canLead(d, p)) && (
                  <Btn icon={Plus} onClick={() => form("memory")}>
                    {personal ? "Add preference" : "Add decision"}
                  </Btn>
                )}
                {!entries.entries.length && (
                  <p className="aiHint">No saved entries.</p>
                )}
                {entries.entries.map((e) => {
                  if (e.source && !source(d, scope, e.source)) return null;
                  const opts = {
                    entry: e.id,
                    text: e.text,
                    source: e.source,
                    audience: personal ? "personal" : "project",
                  };
                  return (
                    <div className="aiEntry" key={e.id}>
                      <p>{e.text}</p>
                      <small>
                        {personal ? "Only me · Your instruction" : p.path} ·
                        Changed {checkedAt(e.changed)}
                        {e.expires ? " · Expires " + checkedAt(e.expires) : ""}
                      </small>
                      {e.source && (
                        <SourceLink
                          scope={scope}
                          item={e.source}
                          follow={follow}
                        />
                      )}
                      {(personal || canLead(d, p)) && (
                        <div className="aiActions">
                          <Btn
                            disabled={locked || !entries.enabled}
                            onClick={() => form("memory", opts)}
                          >
                            Edit
                          </Btn>
                          <Btn
                            disabled={locked}
                            onClick={() =>
                              preview({ ...opts, intent: "forget" })
                            }
                          >
                            Forget
                          </Btn>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            ) : (
              !error && <p role="status">Loading memory…</p>
            )}
          </div>
        ) : (
          !memory && (
            <>
              {!scope ? (
                <p>Choose a project to start a private conversation.</p>
              ) : (
                !log.length &&
                !draft && (
                  <div className="aiSuggestions">
                    <h3>
                      {selected?.task
                        ? "Ask about this task"
                        : "What would you like to check?"}
                    </h3>
                    {(selected?.task
                      ? ["Who owns this task?", "When is it due?"]
                      : [
                          "Show my active tasks",
                          "What is overdue?",
                          "Show the project brief",
                        ]
                    ).map((q) => (
                      <button key={q} disabled={locked} onClick={() => ask(q)}>
                        {q}
                        <ArrowUpRight size={15} />
                      </button>
                    ))}
                  </div>
                )
              )}
              {log.map((row, i) => (
                <div className="aiEntry" key={i}>
                  {row.question && <h3>{row.question}</h3>}
                  {row.answer && <p>{row.answer}</p>}
                  {row.checkedAt && (
                    <small>Checked at {checkedAt(row.checkedAt)}</small>
                  )}
                  {row.partial && (
                    <p className="aiHint">
                      Partial coverage · Only records you can access in enabled
                      projects are counted.
                    </p>
                  )}
                  {row.choices ? (
                    <>
                      <strong>Which one did you mean?</strong>
                      {row.choices.map((x, k) => {
                        const dest = source(d, scope, x.selection);
                        if (!dest && !d.people[x.person]) return null;
                        return (
                          <Btn
                            key={k}
                            disabled={locked || row !== tail || !!draft}
                            onClick={() =>
                              ask(
                                row.question,
                                dest
                                  ? { selection: x.selection }
                                  : { person: x.person },
                              )
                            }
                          >
                            {dest
                              ? dest.project + " · " + dest.title
                              : name(d, x.person) +
                                " · " +
                                d.people[x.person].team}
                          </Btn>
                        );
                      })}
                    </>
                  ) : (
                    !row.answer && (
                      <p>
                        {row.state === "indexing"
                          ? "Search is catching up"
                          : row.state === "unavailable"
                            ? "Assistant unavailable"
                            : "No supporting source found"}
                      </p>
                    )
                  )}
                  {!row.answer && !row.choices && (
                    <div className="aiActions">
                      <Btn onClick={ordinary}>Search Portal</Btn>
                      {p && (
                        <Btn
                          onClick={() => {
                            close();
                            open("New task", { project: p.id });
                          }}
                        >
                          Open task form
                        </Btn>
                      )}
                    </div>
                  )}
                  {!!row.sources?.length && (
                    <>
                      <strong>Sources</strong>
                      {row.sources.map((item, k) => (
                        <React.Fragment key={k}>
                          <SourceLink {...{ scope, item, follow }} />
                        </React.Fragment>
                      ))}
                    </>
                  )}
                  {row.receipt &&
                    source(d, scope, {
                      kind: "task",
                      project: scope,
                      id: row.receipt.task,
                    }) && (
                      <Btn
                        onClick={() => {
                          const dest = source(d, scope, {
                            kind: "task",
                            project: scope,
                            id: row.receipt.task,
                          });
                          follow(dest, () =>
                            open("Task details", { task: dest.task.id }),
                          );
                        }}
                      >
                        Open task
                      </Btn>
                    )}
                </div>
              ))}
            </>
          )
        )}
        {draft && (
          <TaskReview
            {...{
              draft,
              edit,
              proposal,
              confirm,
              cancel,
              locked,
              p,
              preview,
              selection,
            }}
          />
        )}
        {error && (
          <div role="alert" className="aiError">
            {error}
            {uncertain ? (
              <Btn
                disabled={!!busy}
                onClick={() => run("Checking result", () => recover(uncertain))}
              >
                Check result
              </Btn>
            ) : (
              !draft && <Btn onClick={ordinary}>Search Portal</Btn>
            )}
          </div>
        )}
        <div role="status">{busy}</div>
      </div>
      {!draft && !memory && (
        <form
          className="aiCompose"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          {p && c.actions && (
            <div className="aiActions">
              <Btn disabled={locked} onClick={() => form("create")}>
                Create task
              </Btn>
              {d.rights.includes("manage") && (
                <Btn
                  disabled={locked}
                  onClick={() => form("assign", { owner: "" })}
                >
                  Reassign task
                </Btn>
              )}
            </div>
          )}
          <div className="aiRow">
            <textarea
              rows={2}
              ref={composer}
              disabled={!scope}
              maxLength={2000}
              placeholder={scope ? "Ask a question…" : "Choose project first"}
              aria-label="Ask a question"
              value={question}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  ask(question);
                }
              }}
            />
            <Btn
              className="primary"
              icon={Send}
              type="submit"
              label="Send question"
              disabled={!scope || locked || !question.trim()}
            />
          </div>
        </form>
      )}
    </>
  );
}
function TaskReview({
  draft,
  edit,
  proposal,
  confirm,
  cancel,
  locked,
  p,
  preview,
  selection,
}) {
  const { d } = use();
  const v = proposal || draft;
  const { intent, owner } = v;
  const assign = intent === "assign",
    task = assign || intent === "create";
  const t =
    assign && d.tasks.find((t) => t.id === v.task && t.project === p?.id);
  const patch = (key, value) => edit({ ...draft, [key]: value });
  const field = (key, label, type = "text") => (
    <Field label={label}>
      <input
        type={type}
        value={v[key] || ""}
        onChange={(e) => patch(key, e.target.value)}
        required={key === "title"}
      />
    </Field>
  );
  const options = (key, label, rows) => (
    <Field label={label}>
      <select value={v[key]} onChange={(e) => patch(key, e.target.value)}>
        {rows.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </Field>
  );
  const ref = proposal ? v.source : selection;
  const linked = ref && source(d, p?.id, ref);
  const shared = proposal ? !!proposal.project : v.audience === "project";
  const button = assign
    ? "Confirm assignment"
    : task
      ? "Create task"
      : intent === "forget"
        ? "Forget"
        : "Save";
  if (proposal?.source && !linked)
    return (
      <p>
        Source no longer available. <Btn onClick={() => cancel()}>Dismiss</Btn>
      </p>
    );
  return (
    <form
      className="aiReview"
      onSubmit={(e) => {
        e.preventDefault();
        if (!locked) {
          if (proposal) confirm();
          else preview();
        }
      }}
    >
      <h3>
        {assign
          ? "Review assignment"
          : task
            ? "Review new task"
            : intent === "forget"
              ? "Forget this entry?"
              : intent === "switch"
                ? "Change personal memory"
                : "Review memory"}
      </h3>
      {(task || shared) && <p>{p?.path}</p>}
      {task ? (
        <>
          {assign ? (
            <>
              {!proposal && (
                <Field label="Task">
                  <TaskPicker
                    label="Task"
                    placeholder="Search tasks"
                    options={d.tasks
                      .filter((t) => t.project === p.id && t.phase !== p.done)
                      .map((t) => [
                        t.id,
                        t.title,
                        t.phase + " · " + name(d, t.owner),
                      ])}
                    value={v.task}
                    onChange={(k) => patch("task", k)}
                  />
                </Field>
              )}
              {t && (
                <p>
                  {proposal ? v.title : t.title} · {t.phase}
                  <br />
                  Owner · {name(d, proposal ? v.oldOwner : t.owner)}
                  {proposal ? " → " + name(d, owner) : ""}
                  <br />
                  Deadline · {dates(proposal ? v.due : t.due)} (unchanged)
                </p>
              )}
              {v.closesExtension && (
                <p>The pending deadline extension will close.</p>
              )}
            </>
          ) : proposal ? (
            <>
              <h3>{v.title}</h3>
              <p>
                Owner · {name(d, owner)}
                <br />
                Phase · {v.phase}
                <br />
                Priority · {v.priority}
                <br />
                Start · {dates(v.start)}
                <br />
                Deadline · {dates(v.due)}
              </p>
            </>
          ) : (
            field("title", "Title")
          )}
          {!proposal && (
            <>
              {v.hint && <p>{v.hint}</p>}
              <Field label="Assignee">
                <TaskPicker
                  people
                  label="Assignee"
                  placeholder="Search members"
                  options={eligible(d, p)
                    .filter((k) => k !== t?.owner)
                    .map((k) => [k, name(d, k), d.people[k]?.team])}
                  value={owner}
                  onChange={(k) => patch("owner", k)}
                />
              </Field>
              {!assign && (
                <>
                  <div className="aiPair">
                    {options(
                      "phase",
                      "Phase",
                      p.phases.filter((x) => x !== p.done),
                    )}
                    {options("priority", "Priority", [
                      "Low",
                      "Normal",
                      "High",
                      "Urgent",
                    ])}
                  </div>
                  <div className="aiPair">
                    {field("start", "Start", "date")}
                    {field("due", "Deadline", "date")}
                  </div>
                </>
              )}
            </>
          )}
        </>
      ) : intent === "switch" ? (
        <p>
          {v.enabled ? "Enable" : "Disable"} personal memory? Saved entries are
          kept until you forget them.
        </p>
      ) : proposal ? (
        <>
          <p>{v.project ? "Shared project decision" : "Only me"}</p>
          <div className="aiPair">
            {v.old && intent !== "forget" && (
              <div>
                <small>Previous</small>
                <p>{v.old}</p>
              </div>
            )}
            <div>
              <small>{intent === "forget" ? "Remove" : "Proposed"}</small>
              <p>{v.text}</p>
            </div>
          </div>
        </>
      ) : (
        <>
          <Field label="Wording">
            <textarea
              aria-label="Wording"
              required
              maxLength={2000}
              rows={3}
              value={v.text}
              onChange={(e) => patch("text", e.target.value)}
            />
          </Field>
          <Field label="Audience">
            <select
              disabled={!!v.entry}
              value={v.audience}
              onChange={(e) => patch("audience", e.target.value)}
            >
              <option value="personal">Only me</option>
              {canLead(d, p) && <option value="project">{p.path}</option>}
            </select>
          </Field>
        </>
      )}
      {linked && (!task ? shared : !assign) && (
        <small>Source · {linked.title}</small>
      )}
      <div className="aiActions">
        {proposal && ["assign", "create", "memory"].includes(intent) && (
          <Btn disabled={locked} onClick={() => cancel(true)}>
            Edit
          </Btn>
        )}
        <Btn disabled={locked} onClick={() => cancel()}>
          {task ? "Cancel" : "Dismiss"}
        </Btn>
        <Btn
          className="primary"
          type="submit"
          disabled={locked || (task && (!owner || (assign && !t)))}
        >
          {proposal ? button : "Review"}
        </Btn>
      </div>
    </form>
  );
}
