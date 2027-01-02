// The task is the source of truth for decisions. History can describe an old
// proposal, but only the live ticket supplies a version for a decision.
const kinds = {
  "Change stage":"stage", "Edit description":"brief", "Add a teammate":"teammate",
  "Task change":"review", Review:"review", "Final approval":"plan_final",
};
const labels = {
  stage:"Change stage", brief:"Edit description", teammate:"Add a teammate",
  change:"Task change", review:"Review", plan_final:"Final approval",
};
const timestamp = value => Date.parse(value) || 0;
const has = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const text = value => String(value ?? "").trim() || null;
const number = value => text(value) == null ? null : Number(value);
function invalid(message) {
  throw Object.assign(new Error(message),{display:true});
}

function requestView(task,ticket) {
  const {id,kind,sender,recipient,note,created_at,proposed,teammate_id,request_type} = ticket;
  const type=labels[request_type || kind];
  return {id,task:task.id,project:task.project,type,by:sender,to:recipient,at:timestamp(created_at),
    reason:proposed || note, value:teammate_id || proposed || "",status:"Pending",
    previous:(kind==="brief" ? task.description : task.record.stage) || ""};
}

export function planView(task) {
  const r=task.record;
  const plan={};
  for (const [field,value] of Object.entries({
    parent:r.parent_id,type:r.type,stage:r.stage,color:r.stage_color,level:r.level,
    hours:r.estimated_hours,seconds:r.footage,progress:r.progress_override,
    stageOwner:r.stage_owner_id,cost:r.estimate,supervisor:r.review_supervisor_id,
  })) if (value!=null && value!=="") plan[field]=value;
  const helpers=[...new Set([...(r.helper_ids || []),...(r.contributors || [])])].filter(k=>k!==r.owner_id);
  if (helpers.length) plan.helpers=helpers;
  if (r.stage_outputs?.length) plan.credits=r.stage_outputs.map(o=>({
    index:o.stage_number,stage:o.stage || "Unspecified",level:o.level || "Unspecified",
    by:o.actor,at:timestamp(o.created_at),people:o.people,hours:o.hours || 0,
    seconds:o.footage || 0,cost:Number(o.cost || 0),
  }));
  const t=r.ticket;
  task.reviews=[];
  if (t?.kind==="handoff") Object.assign(plan,{handoff:t.recipient,handoffTicket:t.id,requestedBy:t.sender,
    requestedAt:timestamp(t.created_at),nextStage:t.proposed,handoffNote:t.note});
  else if (t) task.reviews.push(requestView(task,t));
  task.plan=plan;
  return task;
}

export function planHistory(task,history) {
  const plan=task.plan;
  const reviews=new Map();
  for (const event of [...history].reverse()) {
    const {prior={},accepted:change,actor:by,created_at,action}=event;
    const at=timestamp(created_at);
    if (has(change,"stage") && change.stage!==prior.stage)
      (plan.history ??= []).push({by,at,from:prior.stage || "",to:change.stage || ""});
    if (action==="decideHandoff") {
      const decision=change.decision==="accept" ? "Accepted" : "Declined";
      (plan.handoffs ??= []).push({by,at,decision,note:change.response || ""});
      plan.decision=decision;
    }
    if (action==="requestReview" && change.ticket_id!==task.record.ticket?.id) {
      const item=requestView(task,{...change,id:change.ticket_id,sender:by,created_at});
      reviews.set(item.id,{...item,status:"Superseded",previous:prior.previous_value || ""});
    }
    if (action==="decideReview" && reviews.has(change.ticket_id)) {
      const item=reviews.get(change.ticket_id);
      item.status=change.decision==="approve" ? "Approved" : "Returned";
      item.decision={at,by,note:change.response || ""};
      if (change.kind==="brief" && item.status==="Approved" && task.description===change.brief)
        plan.description=change.brief;
    }
  }
  task.reviews.push(...reviews.values());
}

// Rebuild projections in a single pass when loading a route. On a single
// changed task retain the other tasks and the personal workspace collections.
export function projectPlans(workspace,tasks,replace=false) {
  const plans=replace ? {} : {...workspace.plans};
  const delegations=replace ? {} : {...workspace.delegations};
  const tickets=replace ? {} : {...workspace.tickets};
  if (!replace) {
    const ids=new Set(tasks.map(t=>t.id));
    for (const [key,item] of Object.entries(tickets)) if (ids.has(item.task)) delete tickets[key];
  }
  for (const task of tasks) {
    if (Object.keys(task.plan || {}).length) plans[task.id]=task.plan;
    else delete plans[task.id];
    const delegate=task.record.plan_delegate;
    if (delegate) delegations[task.id]={to:delegate,ends:task.record.plan_delegate_end};
    else delete delegations[task.id];
    for(const t of task.reviews || []) tickets[t.id]=t;
  }
  return {...workspace,plans,delegations,tickets};
}

export async function availableReviewers(client,task,signal) {
  const options=await client.getTaskOptions(task.record.space_id,{task_id:task.id},{signal});
  return Object.fromEntries(Object.entries(kinds).map(([label,key])=>[label,options.reviewers[key] || []]));
}

export function planChanges(d,task,form) {
  const row=task.record, base_version=row.version;
  const {draft,reviewer,ends,password,handoffNote}=form;
  const body={base_version};
  for (const [field,value] of Object.entries({
    type:text(draft.type),level:text(draft.level),stage_color:text(draft.color),
    estimated_hours:number(draft.hours),footage:number(draft.seconds),progress_override:number(draft.progress),
  })) if (value!==(row[field] ?? null)) body[field]=value;
  if (body.progress_override!=null && !Number.isInteger(body.progress_override))
    invalid("Enter a whole percentage between 0 and 100.");
  const parent=text(draft.parent);
  if (parent!==(row.parent_id || null)) {
    const related=[...new Set([parent,row.parent_id,...row.predecessor_ids].filter(Boolean))];
    body.parent={id:parent,expected:related.map(id=>{
      const item=d.tasks.find(t=>t.id===id);
      if (!item) invalid("Open this task in its project to change its parent.");
      return {id,version:item.record.version};
    })};
  }
  const contributors=(draft.helpers || []).filter(k=>k!==row.owner_id && !row.helper_ids.includes(k));
  const old=row.contributors || [];
  if (contributors.length!==old.length || contributors.some(k=>!old.includes(k)))
    body.contributors=contributors;
  if (draft.credit) body.credit=true;
  if (row.estimate_version && number(draft.cost)!==number(row.estimate)) {
    const amount=text(draft.cost);
    if (amount && !/^(0|[1-9]\d{0,13})(\.\d{1,2})?$/.test(amount))
      invalid("Use a BDT amount with at most two decimal places.");
    body.estimate={ledger_version:row.estimate_version,amount};
  }
  if (reviewer!==(row.plan_delegate || "") || (reviewer && ends!==row.plan_delegate_end)) {
    if (!password || (reviewer && !ends)) invalid("Confirm the dates and enter your current Portal password.");
    body.delegation={recipient:reviewer || null,grant_id:row.plan_grant || null,
      ends:reviewer ? ends : null,current_password:password};
  }
  if (draft.handoff) {
    const stage=text(draft.stage);
    if (!stage) invalid("Choose the stage you want to hand off.");
    body.handoff={base_version,recipient:draft.handoff,stage,note:text(handoffNote) || "Hand off "+stage};
  } else if (text(draft.stage)!==(row.stage || null)) body.stage=text(draft.stage);
  if(row.ticket?.kind==="handoff" && !draft.handoff && Object.keys(body).length===1)
    invalid("Save a plan change to replace this handoff.");
  return body;
}

export async function saveProduction(client,d,task,action,options) {
  const {ticket,version:base_version}=task.record;
  if (action.op==="savePlan") {
    const body=planChanges(d,task,action);
    if (Object.keys(body).length===1) return task.record;
    if (body.handoff && Object.keys(body).length===2)
      return client.createHandoff(task.id,body.handoff,options);
    return client.saveTaskPlan(task.id,body,options);
  }
  if (action.op==="askReview") {
    const {type,value,reason,to:recipient}=action.proposal;
    const key=kinds[type];
    const kind=key==="teammate" ? "review" : key;
    const fields=key==="teammate" ? {request_type:"teammate",teammate_id:value} :
      type==="Task change" ? {request_type:"change"} :
      ["stage","brief"].includes(kind) ? {[kind]:value} : {};
    return client.requestReview(task.id,{base_version,recipient,kind,...fields,
      note:kind==="brief" ? "Edit description" : reason},options);
  }
  if (!ticket || ticket.id!==action.ticket || ticket.recipient!==d.user)
    invalid("This request is no longer pending for you.");
  const response=text(action.note);
  if (!action.approve && !response) invalid("Enter a reason for the decision.");
  const input={base_version,ticket_version:ticket.version,response};
  if (ticket.kind==="handoff") return client.decideHandoff(ticket.id,
    {...input,decision:action.approve ? "accept" : "decline"},options);
  return client.decideReview(ticket.id,{...input,decision:action.approve ? "approve" : "return"},options);
}

// Reopening resets the delivery floor of each completed ancestor. Pin the
// state observed on the board and include active parents in traversal only.
export async function reopenAncestors(client,tasks,row,signal) {
  const known=new Map(tasks.map(t=>[t.id,t.record]));
  const seen=new Set([row.id]),ancestors=[];
  for (let id=row.parent_id;id;) {
    if (seen.has(id)) invalid("Reopen the task tree to check the parent links.");
    seen.add(id);
    const parent=known.get(id) || await client.getTask(id,{signal});
    if (parent.id!==id || parent.space_id!==row.space_id)
      invalid("The parent task is unavailable.");
    if (parent.completed_at) ancestors.push({id,version:parent.version});
    id=parent.parent_id;
  }
  return ancestors;
}
