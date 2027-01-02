import { useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Plus,
  CheckSquare,
} from "lucide-react";
import { day } from "./business-date.mjs";
import { people, manager, MemberLink } from "./shared";
import {
  typeLabel,
  issueType,
  requestTitle,
  requestTypes,
  openRequest,
  nextActor,
} from "./requests.mjs";
import {
  Btn,
  Avatar,
  Heading,
  Field,
  Empty,
  Badge,
  Select,
  id,
  name,
  use,
  dates,
  time,
  pick,
  since,
  useViewSetting,
  matches,
} from "./shared";
import { taskRoute } from "./task-work.mjs";
const inReview = (r) => nextActor(r) === id;
const stamp = (at) => dates(at) + " · " + time(at);
export function Reports() {
  const { d, pid, open, go } = use();
  const reviewer = d.reviewer;
  const [tab, choose] = useViewSetting(
    "inbox",
    d.reports.some(inReview) ? "Needs me" : "My requests",
  );
  const [kind, set] = useViewSetting("category", ""),
    [state, change] = useViewSetting("reportStatus", ""),
    [query, find] = useViewSetting("reportSearch", "");
  const groups = {
    "Needs me": inReview,
    "My requests": (r) => r.user === id,
    ...(reviewer ? { "Assigned to me": (r) => r.assigned === id } : {}),
    Closed: (r) => !openRequest(r),
  };
  const list = (k) => d.reports.filter(groups[k] || groups["My requests"]);
  const filtered = list(tab)
    .filter(
      (r) =>
        (!kind || r.type === kind) &&
        (!state || r.status === state) &&
        matches(
          [name(r.user), name(r.assigned), r.id, r.type, requestTitle(r)].join(
            " ",
          ),
          query,
        ),
    )
    .sort((a, b) => b.events.at(-1).at - a.events.at(-1).at);
  if (pid) return <RequestDetail key={pid} request={pick(d.reports, pid)} />;
  return (
    <>
      <Heading
        sub="Private to the sender and assigned reviewer"
        actions={
          <Btn
            className="primary"
            icon={Plus}
            onClick={() => open("New request")}
          >
            New request
          </Btn>
        }
      >
        Reports & requests
      </Heading>
      <div className="tabs inboxTabs">
        {Object.keys(groups).map((k) => (
          <button
            key={k}
            className={k === tab ? "active" : ""}
            onClick={() => choose(k)}
          >
            {k} <em>{list(k).length}</em>
          </button>
        ))}
      </div>
      <div className="toolbar filterBar">
        <input
          type="search"
          aria-label="Find a request"
          placeholder="Find a request or person"
          value={query}
          onChange={(e) => find(e.target.value)}
        />
        <Select
          value={kind}
          first="All types"
          label="Filter by type"
          options={requestTypes.map((k) => [k, typeLabel(k)])}
          onChange={set}
        />
        <Select
          value={state}
          first="All statuses"
          label="Filter by status"
          options={[...new Set(d.reports.map((r) => r.status))]}
          onChange={change}
        />
        {(query || kind || state) && (
          <Btn
            className="ghost"
            onClick={() => {
              change("");
              set("");
              find("");
            }}
          >
            Clear filters
          </Btn>
        )}
      </div>
      <div className="reportLayout">
        <section className="panel box">
          {filtered.map((r) => (
            <div key={r.id} className="item requestRow memberActionRow">
              <Avatar link u={r.user} s={27} />
              <span>
                <button className="recordLink" onClick={() => go("Reports", r.id)}><strong>{requestTitle(r)}</strong></button>
                <small>
                  {r.id} · <MemberLink u={r.user} /> · {process.env.KHP_AUTH && !r.date ? "Updated " + stamp(r.at) : dates(r.date)}
                  {r.end && r.end !== r.date ? " – " + dates(r.end) : ""}
                </small>
                <small>
                  {openRequest(r)
                    ? <>Next · <MemberLink u={nextActor(r)} /></>
                    : r.status === "Withdrawn"
                      ? <>Withdrawn by <MemberLink u={r.user} /></>
                      : <>Reviewed by <MemberLink u={r.assigned} /></>}{" "}
                  · {since(r.events.at(-1).at)}
                </small>
              </span>
              <Badge value={r.status} />
              <ChevronRight size={14} />
            </div>
          ))}
          {!filtered.length && (
            <Empty>
              {kind || state || query
                ? "No requests match these filters."
                : tab === "Needs me"
                  ? "You’re caught up."
                  : tab === "My requests"
                    ? "Your submitted requests will appear here."
                    : "No requests in this view."}
            </Empty>
          )}
        </section>
        <section className="panel box">
          <h3>Who receives my requests?</h3>
          {requestTypes.map((k) => (
            <div className="item" key={k}>
              <span>
                {typeLabel(k)}
                <small>
                  {d.reportRoutes[k] ? <><MemberLink u={d.reportRoutes[k].owner} /> · {d.reportRoutes[k].label}</>
                    : "Check the assigned reviewer before sending."}
                </small>
              </span>
            </div>
          ))}
          <p>
            {manager
              ? "Review deliveries and extension requests in My tasks."
              : "For delivery extensions, open the task and request a new deadline."}
          </p>
          <Btn
            className="ghost green"
            icon={ArrowRight}
            onClick={() => (manager ? go("Admin", "Supervisor") : go("My tasks"))}
          >
            {manager ? "Review queue" : "My tasks"}
          </Btn>
        </section>
      </div>
    </>
  );
}
function RequestEvidence({value,select,remaining=10}){
  const {remote,send,busy}=use();
  const [expanded,expand]=useState(value.length>0);
  const [revision,refresh]=useState(0);
  const [files,list]=useState([]);
  const [problem,warn]=useState("");
  useEffect(()=>{
    if(!expanded)return;
    const read=new AbortController();
    remote.availableEvidence(read.signal).then(rows=>{
      if(!read.signal.aborted){list(rows);warn("");}
    }).catch(error=>{if(!read.signal.aborted)warn(remote.problem(error))});
    return ()=>read.abort();
  },[remote,expanded,revision]);
  const upload=async e=>{
    const file=e.target.files[0];
    e.target.value="";
    if(!file || busy || value.length>=remaining)return;
    const saved=await send({op:"uploadEvidence"},"Private file verified",file);
    if(!saved)return;
    const item=saved.lastEvidence;
    list(rows=>[item,...rows.filter(r=>r.version_id!==item.version_id)]);
    select([...new Set([...value,item.version_id])]);
    refresh(n=>n+1);
  };
  return <details open={expanded} onToggle={e=>expand(e.currentTarget.open)}>
    <summary>Attach private evidence{value.length?" ("+value.length+")":""}</summary>
    {expanded && <div className="stack">
      <small>Only you and the assigned reviewer can open attached files. You can attach up to {remaining}.</small>
      <input aria-label="Upload evidence" type="file" onChange={upload} disabled={busy || value.length>=remaining}/>
      <Btn disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh evidence</Btn>
      {files.map(item=>{
        const key=item.version_id, active=value.includes(key);
        return <label key={key} className="row">
          <input type="checkbox" checked={active} disabled={busy || (!active && value.length>=remaining)}
            onChange={()=>select(active?value.filter(id=>id!==key):[...value,key])}/>
          {item.name}
        </label>;
      })}
      {problem && <p role="alert">{problem}</p>}
    </div>}
  </details>;
}

const drafts = new Map();
export function NewRequest() {
  const { modal: m, go, d, say, send, busy, remote } = use();
  const [review, preview] = useState(null);
  const [evidence,select]=useState([]);
  const [kind, set] = useState(m.kind || "Leave");
  const key = (k) => [id, m.task, m.date, k].join("/");
  const init = (k) =>
    (!process.env.KHP_AUTH && drafts.get(key(k))) || {
      date: m.date || day(),
      leaveType: "Casual",
      request: crypto.randomUUID(),
    };
  const [form, edit] = useState(() => init(kind));
  const put = (change) => {
    const next = { ...form, ...change };
    if (!process.env.KHP_AUTH) drafts.set(key(kind), next);
    edit(next);
  };
  const route = d.reportRoutes[kind],
    task = pick(d.tasks, m.task);
  function field(label, k, type = "text", extra = {}) {
    return (
      <Field label={label}>
        <input
          required
          type={type}
          value={form[k] || ""}
          onChange={(e) => put({ [k]: e.target.value })}
          {...extra}
        />
      </Field>
    );
  }
  async function submit(e) {
    e.preventDefault();
    if (process.env.KHP_AUTH) {
      const plan = await send({ ...form, type: kind, op:"reportPreview", evidence,
        task:issueType(kind)?task?.id:undefined });
      if (plan) preview(plan.caseReview);
      return;
    }
    const data = await send(
      {
        ...form,
        op: "report",
        type: kind,
        task: issueType(kind) ? task?.id : undefined,
      },
      null,
      null,
      form.request,
    );
    if (data) {
      drafts.delete(key(kind));
      const saved = data.reports.find(
        (x) => x.user === id && x.receipt === form.request,
      );
      if (saved) {
        go("Reports", saved.id);
        say(saved.id + " sent to " + name(saved.assigned));
      }
    }
  }
  if (process.env.KHP_AUTH && review)
    return <remote.CaseReview review={review} back={() => preview(null)} />;
  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Request type">
        <Select
          disabled={busy}
          value={kind}
          options={requestTypes.map((k) => [k, typeLabel(k)])}
          onChange={(k) => {
            set(k);
            select([]);
            edit(init(k));
          }}
        />
      </Field>
      {route ? <div className="row assignedTo">
        <Avatar link u={route.owner} s={29} />
        <div>
          <strong>Goes to <MemberLink u={route.owner} /></strong>
          <small>{route.label} · Only you and the assigned reviewer</small>
        </div>
      </div> : <p>Review the recipient before sending your private request.</p>}
      {kind === "Leave" && (
        <Field label="Leave type">
          <Select
            value={form.leaveType}
            options={["Casual", "Sick", "Unpaid"]}
            onChange={(v) => put({ leaveType: v })}
          />
        </Field>
      )}
      {kind === "Equipment" && field("Equipment or device", "equipment")}
      {kind === "Bug report" && (
        <>
          {field("App or device", "system")}
          {field("Short summary", "summary")}
        </>
      )}
      {task && issueType(kind) && <small>Linked task · {task.title}</small>}
      <div className={kind.includes("eave") ? "fields" : ""}>
        {field(kind === "Leave" ? "From" : "Date", "date", "date")}
        {kind === "Leave" &&
          field("Through", "end", "date", { min: form.date })}
        {kind === "Early leave" && field("Departure · Dhaka", "time", "time")}
      </div>
      <Field label={issueType(kind) ? "Issue details" : "Reason"}>
        <textarea
          required
          rows={4}
          placeholder={
            kind === "Attendance correction"
              ? "Which entry needs correction, and why?"
              : issueType(kind)
                ? "What happened? What were you trying to do?"
                : "Add details for your reviewer"
          }
          value={form.reason || ""}
          onChange={(e) => put({ reason: e.target.value })}
        />
      </Field>
      {process.env.KHP_AUTH && <RequestEvidence key={kind} value={evidence} select={select} />}
      {!issueType(kind) && (
        <small>
          Approval records a decision. Attendance entries remain unchanged.
        </small>
      )}
      <button disabled={busy} className="btn primary">
        {busy ? "Sending…" : process.env.KHP_AUTH ? "Review request" : "Submit request"}
      </button>
    </form>
  );
}
function RequestDetail({ request: r }) {
  const { d, go, send, busy, feed, offline } = use();
  const [note, write] = useState("");
  const [evidence,select]=useState([]);
  const back = () =>
    history.state?.recordOrigin ? history.back() : go("Reports");
  const update = r && feed.find((f) => f.request === r.id);
  useEffect(() => {
    if (update && !d.read.includes(update.id) && !busy)
      send({ op: "read", ids: [update.id] });
  }, [update?.id, busy]);
  if (!r)
    return (
      <>
        <Btn icon={ArrowLeft} onClick={() => go("Reports")}>
          Reports
        </Btn>
        <Empty>This request is unavailable.</Empty>
      </>
    );
  const author = r.user === id,
    issue = issueType(r.type),
    dest = r,
    next = nextActor(r);
  const escalation = process.env.KHP_AUTH ? r.record.actions.includes("escalate") :
    dest.escalation && dest.escalation !== r.assigned;
  async function act(status) {
    if (
      await send(
        { op: "decision", id: r.id, status, note, evidence, expected: r.events.length },
        "Request updated",
      )
    ){
      write("");
      select([]);
      if(process.env.KHP_AUTH && status==="Escalated")go("Reports");
    }
  }
  function button(status, label, primary = false, required = false) {
    return (
      <Btn
        className={primary ? "primary" : ""}
        disabled={busy || offline || (required && !note.trim())}
        onClick={() => act(status)}
      >
        {label}
      </Btn>
    );
  }
  const linked=r.record?.linked_task;
  const task = linked ? {...linked,project:linked.project_id} : pick(d.tasks, r.task);
  return (
    <div className="requestDetail">
      <div className="between">
        <Btn className="ghost" icon={ArrowLeft} onClick={back}>
          {history.state?.recordOrigin || "Reports"}
        </Btn>
        <Btn
          icon={ClipboardList}
          className="ghost green"
          onClick={() => go("Reports")}
        >
          All requests
        </Btn>
      </div>
      <Heading
        sub={r.id + " · " + typeLabel(r.type) + " · " + stamp(r.at)}
        actions={<Badge value={r.status} />}
      >
        {requestTitle(r)}
      </Heading>
      <div className="reportLayout">
        <div className="stack">
          <section className="panel box stack">
            <div className="row">
              <Avatar link u={r.user} s={30} />
              <strong><MemberLink u={r.user} /></strong>
              <small>{people[r.user].team}</small>
            </div>
            <strong>
              {dates(r.date, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
              {r.end && r.end !== r.date
                ? " to " +
                  dates(r.end, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })
                : ""}
              {r.time ? " · " + r.time + " Dhaka" : ""}
              {r.system ? " · " + r.system : ""}
            </strong>
            <p className="prose">{r.reason}</p>
            {r.record?.evidence?.map(file=>(
              <a key={file.version_id} className="recordLink" download={file.name}
                href={"/api/v1/files/"+file.file_id+"/versions/"+file.version_id+"/content"}>
                {file.name}
              </a>
            ))}
            {task && (
              <div>
                <Btn icon={CheckSquare} onClick={() => go(...taskRoute(task))}>
                  {task.title}
                </Btn>
              </div>
            )}
          </section>
          <section className="panel box">
            <h2>Request history</h2>
            {r.events.map((x, i) => (
              <div className="item historyEvent" key={i}>
                <Avatar link={!!x.by} u={x.by || x.actorName} s={22} />
                <span>
                  <strong>
                    {i ? x.status : <>Sent to {x.reviewerName && !x.assigned ? x.reviewerName : <MemberLink u={x.assigned || r.assigned} />}</>}
                  </strong>
                  {x.status === "Escalated" ? <> · {x.assigned ? <MemberLink u={x.assigned}/> : x.reviewerName}</> : ""}
                  <small>
                    {x.by ? <MemberLink u={x.by} /> : x.actorName} · {stamp(x.at)}
                  </small>
                  {x.note && <p className="prose">{x.note}</p>}
                </span>
              </div>
            ))}
          </section>
        </div>
        <section className="panel box stack">
          <h2>
            {next === id ? "Your turn" : next ? "Awaiting action" : "Closed"}
          </h2>
          <div className="row">
            <Avatar link u={r.assigned} />
            <div>
              <strong><MemberLink u={r.assigned} /></strong>
              <small>Assigned reviewer · {people[r.assigned].role}</small>
            </div>
          </div>
          {next && (
            <small>
              {r.status === "Needs information"
                ? <>Waiting for details from <MemberLink u={r.user}/></>
                : <>Next step · <MemberLink u={next}/></>}
            </small>
          )}
          {(next === id || (author && r.status === "Resolved")) && (
            <Field label={author ? "Your response" : "Reviewer note"}>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => write(e.target.value)}
                placeholder={
                  author
                    ? "Add context for the reviewer"
                    : "Add a note for the sender"
                }
              />
            </Field>
          )}
          {process.env.KHP_AUTH && author && r.status==="Needs information" && r.record.evidence.length<10 &&
            <RequestEvidence value={evidence} select={select} remaining={10-r.record.evidence.length}/>}
          {next === id && !author && (
            <>
              {issue ? (
                r.status === "Submitted" ? (
                  button("In review", "Start review", true)
                ) : (
                  button("Resolved", "Resolve issue", true, true)
                )
              ) : (
                <div className="row wrap">
                  {button("Approved", "Approve", true)}
                  {button("Declined", "Decline", false, true)}
                </div>
              )}
              {button("Needs information", "Ask for information", false, true)}
              {escalation &&
                button(
                  "Escalated",
                  process.env.KHP_AUTH ? "Escalate to Operations" : "Escalate to " + name(dest.escalation),
                  false,
                  true,
                )}
              <small>
                Explain any decline, handoff, question or resolution. The sender
                will see your note.
              </small>
            </>
          )}
          {author &&
            r.status === "Needs information" &&
            button("Resubmitted", "Send response", true, true)}
          {author &&
            ["Pending", "Submitted", "Needs information"].includes(r.status) &&
            button("Withdrawn", "Withdraw request")}
          {author &&
            r.status === "Resolved" &&
            button("Reopened", "Reopen issue", false, true)}
          <small>
            {issue
              ? "Private updates stay in Reports."
              : "Attendance records stay unchanged."}
          </small>
        </section>
      </div>
    </div>
  );
}
