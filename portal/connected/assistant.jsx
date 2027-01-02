import { useEffect, useRef, useState } from "react";
import { Bot } from "lucide-react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";

const styles = {
  first: { label: "Show first", values: ["status", "deadline", "owner"] },
  length: { label: "Answer length", values: ["detailed", "concise"] },
};

export function Preferences({ caps, signal, review, setReview, warn, opened=false }) {
  const { client } = usePortalSession();
  const [data, show] = useState(null);
  const [busy, wait] = useState(false);
  async function load() {
    try {
      show(await client.getAiPreferences({ signal }));
    } catch (e) {
      if (!signal.aborted) warn(accessProblem(e));
    }
  }
  const { blocked, notice, submit } = useCommand(() => {
    setReview(null);
    if (!signal.aborted) load();
  });
  useEffect(()=>{if(opened)void load();},[opened]);
  async function preview(setting, action, previous, value) {
    wait(true);
    warn("");
    try {
      const result = await client.previewAiAction(
        {
          panel_id: caps.panel_id,
          setting,
          action,
          value,
          preference_id: previous?.id,
          base_version: previous?.version,
        },
        { signal },
      );
      if (!signal.aborted) setReview(result);
    } catch (e) {
      if (!signal.aborted) warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  async function cancel() {
    wait(true);
    setReview(null);
    try {
      await client.askAssistant(
        { panel_id: caps.panel_id, action: "cancel_review" },
        { signal },
      );
    } catch (e) {
      if (!signal.aborted) warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  if (!data) return <Btn onClick={load}>Response preferences</Btn>;
  const describe = (p) =>
    p ? p.value + (p.enabled ? "" : " (disabled)") : "No setting";
  return (
    <section className="stack">
      <h3>Response preferences</h3>
      <p>
        Only you can see these settings. They change how task facts are
        displayed.
      </p>
      {review ? (
        <div className="stack">
          <strong>
            {styles[(review.before || review.after).setting].label} ·{" "}
            {review.action}
          </strong>
          <p>
            {describe(review.before)} → {describe(review.after)}
          </p>
          <div className="row wrap">
            <Btn
              disabled={blocked || busy}
              onClick={() =>
                submit((o) =>
                  client.confirmAiAction(
                    review.id,
                    {
                      panel_id: caps.panel_id,
                      base_version: review.before?.version || null,
                    },
                    { ...o, signal },
                  ),
                )
              }
            >
              Confirm preference
            </Btn>
            <Btn disabled={blocked || busy} onClick={cancel}>
              Cancel review
            </Btn>
          </div>
        </div>
      ) : (
        Object.entries(styles).map(([key, style]) => {
          const saved = data.find((p) => p.setting === key);
          return (
            <form
              className="row wrap"
              key={key + (saved?.version || "")}
              onSubmit={(e) => {
                e.preventDefault();
                preview(
                  key,
                  saved ? "edit" : "save",
                  saved,
                  new FormData(e.currentTarget).get("value"),
                );
              }}
            >
              <Field label={style.label}>
                <select name="value" defaultValue={saved?.value}>
                  {style.values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
              <span>{describe(saved)}</span>
              <Btn
                type="submit"
                disabled={busy || blocked}
                label={"Review " + style.label}
              >
                Review
              </Btn>
              {saved?.enabled && (
                <Btn
                  disabled={busy || blocked}
                  onClick={() => preview(key, "disable", saved)}
                >
                  Disable
                </Btn>
              )}
              {saved && (
                <Btn
                  disabled={busy || blocked}
                  onClick={() => preview(key, "forget", saved)}
                >
                  Forget
                </Btn>
              )}
            </form>
          );
        })
      )}
      {notice}
    </section>
  );
}

export function DraftChat({ caps, signal, reset, disabled }) {
  const { client } = usePortalSession();
  const [model, select] = useState(caps.chat_models[0]);
  const [draft, write] = useState("");
  const [answer, show] = useState(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const external = model === "openai";
  const [consent, authorize] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy || disabled || !draft.trim() || (external && !consent)) return;
    authorize(false);
    wait(true);
    warn("");
    show(null);
    try {
      const response = await client.askGeneralChat(
        {
          panel_id: caps.panel_id,
          provider: model,
          prompt: draft.trim(),
          external_consent: external && consent,
        },
        { signal },
      );
      if (signal.aborted) return;
      show({ question: draft, ...response });
      write("");
    } catch (e) {
      if (signal.aborted) return;
      if ([401, 403, 404, 410].includes(e.status)) return reset();
      warn(
        e.code === "sensitive_query"
          ? "Use a short prompt without names, credentials, links or private information."
          : e.status === 429
            ? "This model is busy or has reached its request limit. Try later."
            : e.status === 422
              ? "Shorten your prompt and try again."
              : "No reply received. Check the selected service before sending again.",
      );
    } finally {
      if (!signal.aborted) wait(false);
    }
  }
  return (
    <section className="stack" aria-label="Drafting assistant">
      <h3>Draft an idea</h3>
      <form className="stack" onSubmit={submit} autoComplete="off">
        <Field label="Model">
          <select
            value={model}
            disabled={busy || disabled}
            onChange={(e) => {
              select(e.target.value);
              authorize(false);
              write("");
              show(null);
              warn("");
            }}
          >
            {caps.chat_models.map((name) => (
              <option value={name} key={name}>
                {name === "openai"
                  ? "OpenAI · GPT-4.1 mini (external)"
                  : "Qwen3 · 1.7B (local)"}
              </option>
            ))}
          </select>
        </Field>
        <p>
          {external
            ? "Sending shares this prompt with OpenAI and uses paid API credits. Use fictional details only."
            : "Qwen runs locally. A reply can take up to 90 seconds."}{" "}
          Each prompt stands alone. Project data and previous replies stay out
          of the request.
        </p>
        <Field label={external ? "Prompt for OpenAI" : "Local prompt"}>
          <textarea
            value={draft}
            disabled={busy || disabled}
            onChange={(e) => { authorize(false); write(e.target.value); }}
            required
            rows={3}
            maxLength={1000}
            placeholder="Suggest three titles for a short film about a cloud."
          />
        </Field>
        {external && <label className="row">
          <input type="checkbox" checked={consent} required disabled={busy || disabled || !draft.trim()}
            onChange={e => authorize(e.target.checked)} />
          Send only this prompt to OpenAI using paid API credits
        </label>}
        <div className="row wrap">
          <Btn type="submit" disabled={busy || disabled || !draft.trim() || (external && !consent)}>
            {external ? "Send to OpenAI" : "Ask Qwen locally"}
          </Btn>
          {answer && <Btn onClick={() => show(null)}>Clear reply</Btn>}
        </div>
        {busy && (
          <p role="status">
            {external ? "Waiting for OpenAI…" : "Running Qwen locally…"}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {answer && (
          <article aria-live="polite">
            <strong>{answer.question}</strong>
            <p className="messageBody">{answer.answer}</p>
            <small>
              {external ? "OpenAI" : "Local Qwen"} · AI draft. Check details
              before use.
            </small>
          </article>
        )}
      </form>
    </section>
  );
}

export function Panel({ task, project, switchProject, close, embedded = false }) {
  const { client } = usePortalSession();
  const [caps, ready] = useState(null);
  const [error, warn] = useState("");
  const [turns, setTurns] = useState([]);
  const [question, write] = useState("");
  const [busy, wait] = useState(false);
  const [review, setReview] = useState(null);
  const controller = useRef(null);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    const signal = abort.signal;
    let panel;
    const end = () => {
      if (panel)
        client
          .askAssistant({ panel_id: panel, action: "close" })
          .catch(() => {});
    };
    client
      .getAiCapabilities(
        { task_id: task?.id, project_id: project || undefined },
        { signal },
      )
      .then((data) => {
        panel = data.panel_id;
        if (signal.aborted) return end();
        if (data.version !== 1) throw new Error();
        ready(data);
      })
      .catch(() => {
        if (!signal.aborted)
          warn("Project lookup is unavailable. Close and reopen to retry.");
      });
    return () => {
      abort.abort();
      end();
    };
  }, [client, project, task?.id]);
  async function ask(text, source) {
    const signal = controller.current.signal;
    if (busy || review || !caps || !text.trim()) return;
    wait(true);
    warn("");
    try {
      const answer = await client.askAssistant(
        {
          panel_id: caps.panel_id,
          question: text,
          task_id: source?.task_id,
          task_version: source?.version,
        },
        { signal },
      );
      if (signal.aborted) return;
      setTurns((old) => [...old.slice(-4), { question: text, answer }]);
      write("");
    } catch (e) {
      if (signal.aborted) return;
      if ([403, 404, 410].includes(e.status)) {
        setTurns([]);
        ready(null);
      }
      warn(
        e.code === "sensitive_query"
          ? "Leave private information out of questions."
          : accessProblem(e),
      );
    } finally {
      if (!signal.aborted) wait(false);
    }
  }
  return (
    <section className="stack" aria-label="Project assistant">
      {!embedded && <div className="connectedHead">
        <h2>Project assistant</h2>
        <Btn onClick={close}>Close assistant</Btn>
      </div>}
      {error && <p role="alert">{error}</p>}
      {caps && (
        <>
          {!!caps.chat_models?.length && (
            <DraftChat
              caps={caps}
              signal={controller.current.signal}
              reset={close}
              disabled={!!review}
            />
          )}
          <h3>Project facts</h3>
          <p>
            Live project tasks and checklist totals stay local.{" "}
            {caps.semantic === "task_titles"
              ? "Related titles can appear when exact lookup misses. "
              : ""}
            Keep private information out of questions.
          </p>
          {!task && caps.exact && (
            <Field label="Search scope">
              <select
                value={project}
                onChange={(e) => switchProject(e.target.value)}
              >
                <option value="">All accessible projects</option>
                {caps.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.path}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {task && (
            <strong>
              {caps.projects.find((p) => p.id === caps.project_id)?.path} ·{" "}
              {task.title}
            </strong>
          )}
          {!caps.exact ? (
            <p>No accessible projects yet.</p>
          ) : (
            <>
              <div className="stack" aria-live="polite">
                {turns.map(({ question, answer }) => (
                  <article key={answer.request_id}>
                    <strong>{question}</strong>
                    <p className="messageBody">{answer.text}</p>
                    {answer.citations?.map((c) => (
                      <div key={c.task_id} className="row wrap">
                        <a href={process.env.KHP_AUTH ? "#/Projects/" + c.project_id + "/Task/" + c.task_id : "#/Tasks/" + c.task_id}>
                          {c.project} · {c.title} · v{c.version}
                        </a>
                        {["clarify", "sources"].includes(answer.kind) && (
                          <Btn
                            disabled={busy || !!review}
                            onClick={() => ask(question, c)}
                          >
                            Use this task
                          </Btn>
                        )}
                      </div>
                    ))}
                    {answer.more && (
                      <p>
                        Showing the first five matches. Narrow the search to one
                        project.
                      </p>
                    )}
                    <small>{new Date(answer.as_of).toLocaleString()}</small>
                  </article>
                ))}
              </div>
              <form
                className="stack"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(question);
                }}
              >
                <Field label="Ask about project work">
                  <input
                    required
                    value={question}
                    onChange={(e) => write(e.target.value)}
                    maxLength={1200}
                    disabled={busy || !!review}
                    placeholder={
                      task ? "When is it due?" : "Who owns Shot 020?"
                    }
                  />
                </Field>
                <div className="row wrap">
                  <Btn type="submit" disabled={busy || !!review}>
                    Ask
                  </Btn>
                  <Btn
                    disabled={busy || !!review}
                    onClick={() =>
                      ask(task ? "Checklist status" : "How many open tasks?")
                    }
                  >
                    {task ? "Checklist status" : "Count open tasks"}
                  </Btn>
                </div>
              </form>
              {busy && (
                <p role="status">
                  Checking current project access and task details…
                </p>
              )}
            </>
          )}
          <Preferences
            caps={caps}
            signal={controller.current.signal}
            review={review}
            setReview={setReview}
            warn={warn}
          />
        </>
      )}
    </section>
  );
}

export function Assistant({ task }) {
  const [project, choose] = useState(null);
  useEffect(() => {
    function hide() {
      if (document.hidden) setHidden();
    }
    function setHidden() {
      choose(null);
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", setHidden);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", setHidden);
    };
  }, []);
  return project === null ? (
    <Btn icon={Bot} onClick={() => choose("")}>
      {task ? "Ask about this task" : "Project assistant"}
    </Btn>
  ) : (
    <Panel
      key={project + ":" + task?.id}
      project={project}
      task={task}
      switchProject={choose}
      close={() => choose(null)}
    />
  );
}
