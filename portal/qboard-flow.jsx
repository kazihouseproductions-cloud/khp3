// @ts-check
import { useEffect, useState } from "react";
import {
  use,
  id,
  name,
  Btn,
  Field,
  Select,
  dates,
  pick,
  Empty,
  MemberLink,
  MemberNames,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import {
  handoffDecision,
  planningLead,
  reviewChanges,
  planRequests,
  responsible,
} from "./qboard-model.mjs";
import { taskRoute } from "./task-work.mjs";
import { taskTree } from "./desk-data.mjs";

export function StageDecision({ task, plan }) {
  const { d, desk, show, say } = use();
  const [next, set] = useState(plan.nextStage || "");
  const [reason, explain] = useState("");
  if (plan.handoff !== id) return null;
  async function decide(accept) {
    try {
      if (desk.decide) {
        if (await desk.decide(task.id,task.record.ticket.id,accept,reason)) {
          show(null);
          say(accept ? "Stage accepted" : "Handoff declined");
        }
        return;
      }
      const result = handoffDecision(d, task, plan, accept, next);
      if (await desk.put("plans", task.id, result, "handoff decision", true)) {
        show(null);
        say(accept ? "Stage accepted" : "Handoff declined");
      }
    } catch (err) {
      say(err.message);
    }
  }
  return (
    <section className="stack qbInset">
      <h3><MemberLink u={plan.requestedBy || task.owner} /> handed this stage to you</h3>
      <Field label="Next stage">
        <input
          placeholder={plan.stage || "Keep current stage"}
          value={next}
          readOnly={!!desk.decide}
          maxLength={50}
          onChange={(e) => set(e.target.value)}
        />
      </Field>
      {desk.decide && <>
        <p>{plan.handoffNote}</p>
        <Field label="Decision note">
          <textarea maxLength={1500} value={reason} onChange={e=>explain(e.target.value)}
            placeholder="Required to decline"/>
        </Field>
      </>}
      <div className="row wrap">
        <Btn
          className="primary"
          onClick={() => decide(true)}
          disabled={desk.pending}
        >
          Accept handoff
        </Btn>
        <Btn onClick={() => decide(false)} disabled={desk.pending || (!!desk.decide && !reason.trim())}>
          Decline handoff
        </Btn>
      </div>
    </section>
  );
}

export function ReviewQueue({ task = null, personal = false, person = "" }) {
  const {
    d,
    desk: { local },
    open,
    go,
  } = use();
  const plans=task?[]:(d.planReviews || []).filter(r=>!person || r.people.includes(person));
  const items = Object.values(local.tickets || {})
    .filter(r=>{
      if (task || personal) return true;
      if (d.queueIds && !d.queueIds.has(r.task)) return false;
      if (!person || r.to===person || r.by===person) return true;
      const work=pick(d.tasks,r.task);
      return work && responsible(work,local.plans?.[r.task],person);
    })
    .filter((r) =>
      task
        ? r.task === task.id
        : r.status === "Pending" &&
          (r.to === id || (!personal && d.rights.includes("manage"))),
    )
    .sort((a, b) => b.at - a.at);
  const handoffs = personal
    ? d.tasks.filter((t) => local.plans?.[t.id]?.handoff === id)
    : [];
  if (!items.length && !handoffs.length && !plans.length) return null;
  return (
    <section className="qbQueue">
      <h3>{task ? "Review history" : "Awaiting a decision"}</h3>
      {plans.map(r=>(
        <div key={r.id} className="deskLine">
          <span>{r.title} · Plan review<small><MemberLink u={r.people[0]} /></small></span>
          <Btn onClick={()=>open("Review production request",{projectPlan:r.id})}>Review request</Btn>
        </div>
      ))}
      {handoffs.map((t) => (
        <div className="deskLine memberActionRow" key={t.id}>
          <TaskSymbol task={t} small />
          <button aria-label={"Handoff · " + t.title} onClick={() => open("Production plan", { task: t.id })}>{t.title}</button>
          <small>
            Handoff from <MemberLink u={local.plans[t.id].requestedBy || t.owner} />
          </small>
        </div>
      ))}
      {items.map((r) => {
        const t = pick(d.tasks, r.task);
        if (!t) return null;
        return (
          <div className="deskLine" key={r.id}>
            <span>
              {!task && (
                <button onClick={() => go(...taskRoute(t))}>
                  {t.title} ·{" "}
                </button>
              )}
              {r.type} · {r.status}
              <small>
                <MemberLink u={r.by} /> → <MemberLink u={r.to} /> · {dates(r.at)} · {r.reason}
              </small>
              {r.decision && (
                <small>
                  <MemberLink u={r.decision.by} /> · {dates(r.decision.at)} ·{" "}
                  {r.decision.note || r.status}
                </small>
              )}
            </span>
            {r.status === "Pending" && r.to === id && (
              <Btn
                onClick={() =>
                  open("Review production request", {
                    task: t.id,
                    ticket: r.id,
                  })
                }
              >
                Review request
              </Btn>
            )}
          </div>
        );
      })}
    </section>
  );
}

function ProjectPlanReview({planId}){
  const {remote,send,show,busy}=use();
  const [value,set]=useState(null);
  const [note,write]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    remote.assignedPlan(planId,controller.signal)
      .then(plan=>{if(!controller.signal.aborted)set({plan})})
      .catch(error=>{if(!controller.signal.aborted)set({problem:remote.problem(error)})});
    return ()=>controller.abort();
  },[remote,planId]);
  if(!value)return <p>Opening plan…</p>;
  const {plan,problem}=value;
  if(!plan?.can_decide)return <Empty>{problem || "This request is no longer pending."}</Empty>;
  const decide=async approve=>{
    if(await send({op:"reviewPlan",plan,approve,note},approve?"Plan approved":"Plan returned"))show(null);
  };
  return <section className="stack">
    <h3>{plan.name} · Plan review</h3>
    <p><MemberLink u={plan.author} /></p>
    {plan.items.map(row=>(
      <div key={row.item_id} className="deskLine">
        <span>{row.title}<small>{row.brief}</small></span>
        {row.owner_id && <MemberLink u={row.owner_id} />}
        <small>{[row.start_date,row.due_date].filter(Boolean).map(date=>dates(date)).join(" – ")}</small>
      </div>
    ))}
    <Field label="Decision note">
      <textarea value={note} maxLength={1000} onChange={e=>write(e.target.value)} />
    </Field>
    <div className="row wrap">
      <Btn disabled={busy} className="primary" onClick={()=>decide(true)}>Approve request</Btn>
      <Btn disabled={busy || !note.trim()} onClick={()=>decide(false)}>Return for changes</Btn>
    </div>
  </section>;
}

export function ReviewRequest() {
  const { d, desk, modal, show } = use();
  const [reason, set] = useState(""),
    [error, warn] = useState("");
  if(process.env.KHP_AUTH && modal.projectPlan)return <ProjectPlanReview key={modal.projectPlan} planId={modal.projectPlan} />;
  const ticket = desk.local.tickets?.[modal.ticket];
  if (!ticket || ticket.to !== id || ticket.status !== "Pending")
    return <Empty>This request is no longer pending.</Empty>;
  const task = pick(d.tasks, ticket.task),
    delegate = desk.local.delegations?.[ticket.task];
  const blocked =
    !desk.decide && ticket.type === "Final approval" &&
    !planningLead(d, task) &&
    delegate?.to !== id;
  async function decide(yes) {
    try {
      if (desk.decide) {
        if (await desk.decide(task.id,ticket.id,yes,reason)) show(null);
        return;
      }
      const changes = reviewChanges(d, desk.local, ticket, yes, reason);
      if (await desk.batch(changes, "review decision", true)) show(null);
    } catch (err) {
      warn(err.message);
    }
  }
  return (
    <section className="stack">
      <h3>
        {task.title} · {ticket.type}
      </h3>
      <p>
        <MemberLink u={ticket.by} /> · {ticket.reason}
      </p>
      {planRequests.includes(ticket.type) ? (
        <p>
          Approval updates this project’s production plan. The Portal assignment
          stays unchanged.
        </p>
      ) : (
        <p>Records a planning decision. Portal delivery approval is separate.</p>
      )}
      <Field label="Decision note">
        <textarea
          value={reason}
          onChange={(e) => set(e.target.value)}
          maxLength={1000}
        />
      </Field>
      {blocked && (
        <p role="alert">
          The project lead must delegate this final review to you.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row wrap">
        <Btn
          disabled={desk.pending || blocked}
          className="primary"
          onClick={() => decide(true)}
        >
          Approve request
        </Btn>
        <Btn
          disabled={desk.pending || !reason.trim()}
          onClick={() => decide(false)}
        >
          Return for changes
        </Btn>
      </div>
    </section>
  );
}

export function ProductionSummary({ task }) {
  const {
    d,
    desk: { local },
    open,
    go,
  } = use();
  const plan = local.plans?.[task.id] || {};
  const tree = taskTree(d.tasks, local.plans || {}, d.projects),
    children = tree.children.get(task.id) || [];
  const parent = pick(d.tasks, plan.parent);
  const totals = tree.totals.get(task.id);
  const members = [
    ...new Set([plan.stageOwner, ...(plan.helpers || [])].filter(Boolean)),
  ].filter((k) => pick(d.projects, task.project).participants.includes(k));
  const delegate = local.delegations?.[task.id]?.to;
  return (
    <>
      {(local.plans?.[task.id] || children.length || delegate) && (
        <section className="qbSummary">
          {plan.description && (
            <>
              <h3>Approved production brief</h3>
              <p className="prose">{plan.description}</p>
            </>
          )}
          <div className="deskBar">
            {parent && (
              <button
                className="inlineAction"
                onClick={() => go(...taskRoute(parent))}
              >
                ↑ {parent.title}
              </button>
            )}
            {plan.stage && (
              <strong
                className="qbStage"
                style={{ borderColor: plan.color || "var(--action)" }}
              >
                {plan.stage}
              </strong>
            )}
            <span>{totals.progress}% complete</span>
            {totals.hours > 0 && <span>{totals.hours} h</span>}
            {totals.seconds > 0 && <span>{totals.seconds} s</span>}
            {members.length > 0 && (
              <span>Contributors · <MemberNames ids={members} /></span>
            )}
            {plan.supervisor && (
              <small>Supervisor · <MemberLink u={plan.supervisor} /></small>
            )}
            {delegate && <small>Final reviewer · <MemberLink u={delegate} /></small>}
            {plan.handoff && (
              <>
                {plan.handoff !== id && <small>Waiting for <MemberLink u={plan.handoff} /></small>}
                <Btn onClick={() => open("Production plan", { task: task.id })}>
                  {plan.handoff === id ? "Review handoff" : "View handoff"}
                </Btn>
              </>
            )}
          </div>
          {children.length > 0 && (
            <details>
              <summary>Subtasks · {children.length}</summary>
              {children.map((t) => (
                <button
                  key={t.id}
                  className="deskLine"
                  onClick={() => go(...taskRoute(t))}
                >
                  <TaskSymbol task={t} small />
                  <span>{t.title}</span>
                  {tree.totals.get(t.id).progress}%
                </button>
              ))}
            </details>
          )}
        </section>
      )}
      <ReviewQueue task={task} />
    </>
  );
}

export function Delegation({ task, selected, set }) {
  const { d } = use();
  if (!planningLead(d, task)) return null;
  const choices = pick(d.projects, task.project).participants.filter(
    (k) => k !== task.owner && k !== id,
  );
  return (
    <Field label="Delegate final approval">
      <Select
        label="Delegate final approval"
        value={selected}
        first="Project leads only"
        options={choices.map((k) => [k, name(k)])}
        onChange={set}
      />
    </Field>
  );
}

export function WorkspaceAlerts({ rows }) {
  const { open, desk, go, d } = use();
  if (!rows.length) return null;
  function detail(row) {
    if (row.decision) go(...taskRoute(pick(d.tasks, row.task)));
    else if (row.marker) open("Calendar marker", { marker: row.marker });
    else if (row.post) open("Replies", { post: row.post });
    else if (row.ticket)
      open("Review production request", { task: row.task, ticket: row.ticket });
    else open("Production plan", { task: row.task });
  }
  return (
    <section className="qbQueue">
      <h3>Workspace · {rows.length}</h3>
      {rows.map((row) => (
        <div className="deskLine" key={row.id}>
          <button className="draftLink" onClick={() => detail(row)}>
            <small>{row.kind}</small>
            <span>{row.title}</span>
          </button>
          <Btn
            className="ghost"
            label={"Dismiss " + row.title}
            onClick={() => desk.put("dismissed", row.id, true, "dismiss alert")}
          >
            Dismiss
          </Btn>
        </div>
      ))}
    </section>
  );
}
