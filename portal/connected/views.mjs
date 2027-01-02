import { readerRecords } from "./reader-data.mjs";
import { readDesk } from "./supervision.mjs";
import { staffView } from "./performance.mjs";
import { positions } from "../spaces.mjs";
import { memberPlanning } from "./schedules.mjs";
import { readLinks, taskLinks } from "./project-links.mjs";
import { planHistory, planView, projectPlans } from "./task-plans.mjs";
import { loadCalendar, loadBoards, reminderWindow, reminderMarkers, scheduledShoots } from "./personal.mjs";
import { productionItems, taskOrigin } from "./production-rows.mjs";
import { allPages } from "./client.mjs";
import { conversationList, savedMessageSort } from "../conversation-list.mjs";

const mapBy = (rows, key = "id") => Object.fromEntries(rows.map(r => [r[key], r]));
const title = value => value ? value[0].toUpperCase() + value.slice(1) : "";
const phaseNames = { pending: "Submitted", approved: "Approved", returned: "Changes requested" };
const timestamp = value => value ? Date.parse(value) : 0;
const roleKeys = ["admin", "manage", "approve", "attendance", "supervise", "share"];

function profile(person) {
  return { name: person.display_name, role: person.title || person.role || "",
    accessRole: person.role, team: person.department || "", active: person.active ?? true,
    bio: person.introduction || "", mode: person.work_mode || "" };
}

// Keep the immutable operation in kind. Render the original timeline wording
// using the record for that event, never the current delivery or deadline.
function eventLabel({action, prior={}, accepted:change}, task, project, extensions, rounds) {
  const span = (from,to) => (from || "Unscheduled")+" → "+(to || "Unscheduled");
  const reason = value => value ? " — "+value : "";
  const phase = id => project?.columns.find(p => p.id === id)?.label;
  const detail = value => value ? " · "+value : "";
  const proposal = extensions.get(change.extension_id);
  switch (action) {
    case "createTask": return change.picture ? "Assigned from "+change.picture : "Created task";
    case "savePictureBreakdown": return change.change+" picture breakdown · "+change.picture;
    case "editTask": return "Updated details";
    case "confirmUndo": return "Restored previous details";
    case "saveTaskPlan":
      return change.ticket_id ? "Updated plan and requested handoff"+detail(change.proposed) :
        Object.hasOwn(change,"stage") ? "Stage · "+(prior.stage || "Start")+" → "+(change.stage || "No stage") :
        change.output_number!=null ? "Recorded stage output" : "Updated production plan";
    case "createHandoff": return "Requested handoff"+detail(change.proposed);
    case "decideHandoff": return (change.decision==="accept" ? "Accepted handoff" : "Declined handoff")+reason(change.response);
    case "requestReview": return "Requested review"+detail(change.note);
    case "decideReview": return (change.decision==="approve" ? "Approved request" : "Returned request")+reason(change.response);
    case "setAssignment": return "Updated assignment";
    case "reopenTask":
    case "reopenAncestor": return "Reopened task";
    case "completeTask":
    case "moveTask": {
      const from=phase(prior.phase_id), to=phase(change.phase_id);
      if (from && to) return from+" → "+to;
      return action==="completeTask" ? "Completed task" : "Changed phase";
    }
    case "rescheduleTask": return (prior.due_date !== change.due_date ?
      "Deadline · "+span(prior.due_date,change.due_date) :
      "Start · "+span(prior.start_date,change.start_date))+reason(change.reason);
    case "requestExtension": return "Requested extension · "+
      span(change.due_date,change.proposed_due)+reason(change.reason);
    case "withdrawExtension":
    case "decideExtension": return "Extension "+change.extension+
      (proposal ? " · "+span(proposal.from,proposal.to) : "")+reason(change.response);
    case "submitDelivery":
    case "decideDelivery": {
      const round = rounds.get(change.round_id);
      const status = phaseNames[change.delivery] || "Delivery updated";
      if (!round) return status;
      return status+" · Delivery "+round.number+(round.file_number ? " · v"+round.file_number : "")+
        (change.due_date ? " · Deadline "+span(prior.due_date,change.due_date) : "")+
        reason(action==="submitDelivery" ? round.note : round.feedback);
    }
    case "addChecklistItem": return "Added checklist item"+detail(change.label);
    case "editChecklistItem": {
      const label=change.label || prior.label ||
        task.record.checklist.find(entry => entry.id === change.item_id)?.label;
      return (typeof change.checked === "boolean" ? change.checked ? "Checked" : "Reopened" :
        "Updated checklist item")+detail(label);
    }
    case "removeChecklistItem": return "Removed checklist item"+detail(prior.label);
    case "orderChecklist": return "Reordered checklist";
    default: return title(action.replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase());
  }
}

export async function taskActivity(client,task,signal,project) {
  const [history,rounds] = await Promise.all([
    allPages((q,o) => client.getTaskHistory(task.id,q,o), {}, signal),
    allPages((q,o) => client.listDeliveries(task.id,q,o), {}, signal),
  ]);
  planHistory(task,history);
  const proposals = new Map();
  for (const change of [...history].reverse()) {
    const {accepted, actor, created_at} = change;
    const id = accepted.extension_id;
    if (!id) continue;
    if (change.action === "requestExtension") {
      proposals.set(id, {id, by:actor, at:timestamp(created_at), from:accepted.due_date,
        to:accepted.proposed_due, reason:accepted.reason, status:"Pending"});
    } else if (proposals.has(id) && ["approved","declined","withdrawn"].includes(accepted.extension)) {
      const request = proposals.get(id);
      request.status = title(accepted.extension);
      request.decision = {by:actor, at:timestamp(created_at), note:accepted.response || ""};
    }
  }
  const byRound = new Map(rounds.map(round => [round.id,round]));
  task.history = history.map(event => ({
    by:event.actor, at:timestamp(event.created_at), kind:event.action,
    text:eventLabel(event,task,project,proposals,byRound),
    ...(event.undo_request_id && event.version===task.record.version && task.record.can_edit && {undoRequest:event.undo_request_id}),
  }));
  // Only the current task record can authorize a pending decision.
  task.extensions = [...Array.from(proposals.values()).filter(x => x.status !== "Pending" &&
    x.id !== task.record.extension?.id), ...task.extensions];
  task.deliveries = rounds.sort((a,b) => a.number-b.number).map(r => ({
    id:r.id, status:phaseNames[r.state] || r.state, file:r.file_id || "", version:r.file_number,
    by:r.submitter, at:timestamp(r.submitted_at), due:r.due_date, note:r.note, record:r,
    decision:r.decided_at ? { by:r.reviewer, note:r.feedback, at:timestamp(r.decided_at), due:r.due_date } : null,
  }));
}

async function taskDetails(client, task, signal, project) {
  await taskActivity(client, task, signal, project);
  const result = [];
  for (const discussion of task.record.discussion_ids) {
    const comments = await allPages((q,o) => client.getDiscussion(discussion,q,o), {}, signal);
    const root = comments[0]?.id;
    for (const comment of comments) {
      const item = commentView(comment,task);
      if (item.parent) item.parent = root;
      result.push(item);
    }
  }
  return result;
}

export async function taskUpdate(client, data, previous, signal) {
  const row = await client.getTask(previous.id, {signal});
  if (row.id !== previous.id || row.project_id !== previous.project)
    throw Object.assign(new Error("Reopen this project."), {status:404});
  // Checklist edits, tickets and new discussions can change independently
  // of the task version. Skip the paginated reads for unchanged records.
  if (JSON.stringify(previous.record) === JSON.stringify(row)) return null;
  const project = data.projects.find(p => p.id === row.project_id);
  const task = taskView(row, project);
  const comments = await taskDetails(client, task, signal, project);
  // A new revision can arrive while the other user has this task open.
  // Get only the missing file histories, including earlier delivery rounds.
  const required = new Set();
  const need = (id, number, version) => {
    if (id && data.files.find(f => f.id === id)?.versions[number-1]?.id !== version) required.add(id);
  };
  for (const ref of row.references) need(ref.file_id, ref.number, ref.version_id);
  for (const {record} of comments)
    for (const ref of record.files || []) need(ref.file_id,ref.number,ref.version_id);
  for (const {record} of task.deliveries)
    need(record.file_id, record.file_number, record.version_id);
  const files = required.size ? await resources(client, project.space, project.id, signal, required) : [];
  const changes = await linkedChanges(client,data,comments,signal);
  return {task, comments, files, changes, references:extraReferences(row,await taskLinks(client,data,row,signal))};
}

export function extraReferences(row,pins=[]) {
  return [...row.references.slice(1).map(r => ({kind:"File",id:r.file_id,version:r.number})),...pins];
}

export function taskView(row, project) {
  const file = row.references[0], extension = row.extension;
  return planView({
    ...taskOrigin(row),
    id: row.id, project: row.project_id, title: row.title, description: row.brief,
    group:row.crew_id || "",department:row.production_department || "",
    requestKey: row.source_message_id ? "message-task/" + row.id + "/" + row.source_message_id : undefined,
    phase: project.columns.find(col => col.id === row.phase_id)?.label,
    owner: row.owner_id || "", studioSupervisor:row.review_supervisor_id || "", studioAssignees: [row.owner_id, ...row.helper_ids].filter(Boolean),
    start: row.start_date || "", due: row.due_date || "", priority: title(row.priority),
    parent: row.parent_id || "", blocked: row.blocker, history: [],
    checks: row.checklist.map(item => [item.label, !!item.checked_at]),
    review: phaseNames[row.delivery] || "", file: file?.file_id || "", version: file?.number,
    extensions: extension ? [{ id: extension.id, by: extension.requester, status: "Pending",
      from: row.due_date, start:extension.proposed_start || "", to: extension.proposed_due, at: timestamp(extension.created_at), reason: extension.reason }] : [],
    record: row,
  });
}

function space(manage, settings = {}) {
  return { manage, settings: { type: "Custom", structure: "Project", ...settings },
    groups: [], entries: [], order: [], chart: {}, shifts: [], staffNotes: [], shiftChanges: [] };
}

export function projectSettings(project) {
  const details = project.details;
  return {structure:project.structure,description:project.description,type:project.production,
    departments:project.labels,runtime:project.runtime,season:details.season,episode:details.episode,
    stage:details.stage,symbol:details.symbol,color:details.color || "",start:details.start_date || "",
    due:details.due_date || "",supervisor:details.supervisor_id || "",cover:details.cover_id || ""};
}

function directory(d, rows) {
  for (const row of rows) {
    const participants = row.participants.map(p => p.id);
    for (const person of row.participants) d.people[person.id] = profile(person);
    const rules = row.rules && Object.fromEntries(row.rules.map(r => [
      r.person_id ? "user:" + r.person_id : "team:" + r.team_id,
      r.allowed ? r.branch ? "tree" : "allow" : r.branch ? "exclude" : "deny",
    ]));
    const project = {
      id: row.id, rules, name: row.name, parent: row.parent_id || "", path: row.path,
      phases: row.phases.map(col => col.label), columns: row.phases, space: row.space_id,
      done: row.phases.find(col => col.finish)?.label, participants, members: rules ? [] : participants,
      managers: row.participants.filter(p=>p.planning_lead).map(p=>p.id), approvers: row.participants.filter(p=>p.delivery_approver).map(p=>p.id),
      fixed: {}, moduleRights: {}, moduleFlags: {}, summary: row,
    };
    d.projects.push(project);
    d.spaces["p:" + row.id] = space(row.can_create_child, { departments:row.labels || [],structure: row.structure, archived: row.archived, symbol:row.symbol, color:row.color || "",supervisor:row.supervisor_id || "" });
    d.spaces["p:" + row.id].groups=spaceTeams(row);
    d.production[row.id] = { items: [], jobs: {} };
  }
}

// The preview presents a four-panel default. Ignore the service's generic two
// starter cards until a personal or shared layout has actually been saved.
export function panelProjection(d, home, layout) {
  const division = !!d.teams.find(t => t.space === home.space);
  const key = division ? "d:" + home.id : home.id;
  const customized = !layout.inherited || layout.shared_version !== "1";
  const panels = layout.panels.map(panel => {
    const item = {id:panel.kind, wide:panel.width === "full"};
    if (panel.source_id !== home.space) {
      const project = d.projects.find(p => p.space === panel.source_id);
      const team = d.teams.find(t => t.space === panel.source_id);
      item.source = project ? "p:" + project.id : team ? "d:" + team.id : "unavailable";
    }
    return item;
  });
  return { layout, prefs: { ...d.prefs,
    layouts:customized ? {[key]:panels} : {},
    foldedPanels:{[key]:customized ? layout.panels.filter(p => p.folded).map(p => p.kind) : []},
  }};
}

export function chartView(d,record) {
  return {
    chartRecord: record,
    chart: record.nodes.map(n => ({
      id:n.position_id || n.person_id, person:n.person_id || "",
      title:n.title || d.people[n.person_id]?.name || "New position",
      role:n.role || "", x:n.x, y:n.y, links:n.links || [],
    })),
  };
}

export function divisionSettings(row){
  const details=row.division_details;
  return details ? {
    symbol:details.symbol,code:details.code,color:details.color || "",description:details.description,
    supervisor:details.supervisor_id || "",cover:details.cover_id || "",showScore:details.show_score,
    version:details.version,policyVersion:row.policy_version,
  } : {};
}

function spaceTeams(row) {
  return (row.teams || []).map(t=>({
    id:t.id,name:t.name,symbol:t.symbol,description:t.description,visible:t.visible,
    lead:t.lead || "", members:t.seats.map(s=>s.person_id),
    roles:Object.fromEntries(t.seats.map(s=>[s.person_id,{
      title:s.title,writer:s.writer,flow:s.flow,preset:s.preset,
      tabs:s.preset==="Custom" ? s.tabs : positions[s.preset],
    }])),
  }));
}

function group(d, row) {
  const people = row.people || [];
  for (const person of people) d.people[person.id] ??= profile(person);
  const team = { id: row.division_id, name: row.name,
    type: row.division_kind === "department" ? "Department" : "Group",
    participants: people.map(p => p.id), leads: people.filter(p => p.division_lead).map(p => p.id),
    members: people.map(p => p.id), projects: (row.projects || []).map(p => p.id), space: row.id };
  d.teams.push(team);
  d.spaces["d:" + team.id] = {...space(row.can_order,divisionSettings(row)),canPlan:row.can_plan_shifts,
    groups:spaceTeams(row),policyVersion:row.policy_version};
}

async function administration(client, d, signal) {
  const [organization, roles, accounts, audit] = await Promise.all([
    client.getOrganization({ signal }), client.listRoles({ signal }),
    allPages(client.listAccounts, {}, signal),
    d.parts[1] === "Activity" ? allPages(client.listAudit, {}, signal) : [],
  ]);
  d.accounts = accounts;
  d.organization = { ...organization, roles: roles.map(r => [r.id, r.label]) };
  const people = {};
  for (const person of accounts) {
    d.people[person.id] = { ...d.people[person.id], ...profile(person),
      team:person.department || d.people[person.id]?.team || "" };
    people[person.id] = { name: person.display_name, title: person.title, active: person.active,
      mode: person.work_mode || "", roleId: person.role_id, department: person.department_id || "",
      supervisor: person.supervisor_id || "", email: "" };
  }
  d.admin = { people, version: organization.version, teams: d.teams,
    roles: roles.map(r => ({ ...r, name: r.label, restricted:false, permissions: [
      ...(r.key === "admin" ? ["admin"] : []), ...(r.all_projects ? ["all"] : []),
      ...roleKeys.filter(key => r[key] === true),
    ] })), operations: organization.operations, delegate: organization.substitute,
    history: audit.map(row => ({ at: timestamp(row.created_at), by: row.actor, text: row.action,
      kind: row.action, summary: row.outcome, version: row.id, title: row.action, details: [row.outcome] })) };
}

export function channelKey(c) {
  if (c.kind === "project") return c.project_id;
  if (c.kind === "team") return "team:" + c.team_id;
  return "dm:" + [...c.audience].sort().join(":");
}

const boardType = { script:"Cutroom", word:"Cutroom", slides:"Cutroom", sheet:"Cutroom",
  story:"SceneFlow", cut:"SceneFlow", mood:"Moodboard" };

function linkedDocument(doc,pins) {
  const pin=pins?.find(r=>r.document_id===doc.id);
  const ref={kind:boardType[doc.kind],id:doc.id};
  if(!pin)return ref;
  const source=pin.source_id;
  if(doc.kind==="script")return {...ref,pin,scene:source};
  if(doc.kind==="mood")return {...ref,pin,image:source};
  if(doc.kind==="cut")return {...ref,pin,clip:source,at:pin.frame/24};
  return {...ref,pin};
}

function linkedItems(row) {
  const links = [
    ...(row.task_ids || []).map(id => ({kind:"Task",id})),
    ...(row.files || []).map(file => ({kind:"File",id:file.file_id,version:file.number})),
    ...(row.documents || []).filter(doc => boardType[doc.kind]).map(doc => linkedDocument(doc,row.document_pins)),
  ];
  return { links, restricted:row.link_count > links.length };
}

const documentTool = { script:"Script",word:"Word",slides:"Slides",sheet: "Sheets", story: "Storyboard", cut: "Edit", mood: "Mood board" };

function boardView(doc) {
  return { id:doc.id, project:doc.project_id, type:boardType[doc.kind], name:doc.title,
    items:[], scenes:[], images:[], shots:[], notes:[], owner:doc.owner_id, record:doc, tool:documentTool[doc.kind] };
}

// The sender may have created these records after the receiver opened the page.
// Fetch only the unknown targets, using the recipient's session.
async function linkedChanges(client, d, items, signal, includeFiles = false) {
  const missing = new Map();
  for (const {links} of items) {
    for (const ref of links) {
      const found = ref.kind === "File" ? !includeFiles || d.files.some(f => f.id === ref.id && f.versions[ref.version-1]) :
        (ref.kind === "Task" ? d.tasks : d.boards)?.some(item => item.id === ref.id);
      if (!found) missing.set(ref.kind + "/" + ref.id, ref);
    }
  }
  const changes = {tasks:[], boards:[], files:[]};
  await fromProjects([...missing.values()], async ref => {
    try {
      if (ref.kind === "Task") {
        const row = await client.getTask(ref.id, {signal});
        const project = d.projects.find(p => p.id === row.project_id);
        if (project) changes.tasks.push(taskView(row,project));
      } else if (ref.kind === "File") {
        const row = await client.getFile(ref.id, {signal});
        const project = d.projects.find(p => p.space === row.space_id);
        if (project) changes.files.push(await fileHistory(client,row,project.space,project.id,signal));
      } else {
        const doc = await client.getDocument(ref.id, {signal});
        if (d.projects.some(p => p.id === doc.project_id)) changes.boards.push(boardView(doc));
      }
    } catch (error) {
      if (![403,404].includes(error.status)) throw error;
    }
    return [];
  });
  return changes;
}

export function withLinks(data, changes) {
  const add = (rows, extras) => extras.length ? [...rows,...extras.filter(x => !rows.some(r => r.id===x.id))] : rows;
  const files = changes.files.filter(f => !data.files.some(old => old.id === f.id && old.versions.length >= f.versions.length));
  return { ...data, tasks:add(data.tasks,changes.tasks), boards:add(data.boards,changes.boards),
    files:files.length ? [...data.files.filter(row => !files.some(f => f.id === row.id)), ...files] : data.files };
}

export async function chatUpdate(client, data, signal) {
  const patch = await readChat(client,data,signal);
  const changes = await linkedChanges(client,data,patch.posts,signal,true);
  return {patch,changes};
}

export function commentView(row,task) {
  return { id:row.id, parent:row.reply_to || "", replyTo:row.reply_to || "",
    project:task.project, taskId:task.id, discussion:row.discussion_id,
    at:timestamp(row.created_at), text:row.withdrawn ? "Comment withdrawn" : row.text,
    author:row.author, ...linkedItems(row), record:row };
}

export function messageOptions(channels,posts,subscriptions) {
  const options = { saved:{}, reactions:{}, reactionCounts:{}, favorites:{}, rules:{}, routes:{} };
  const keys = {};
  for (const row of channels) {
    keys[row.id] = channelKey(row);
    if (row.favorite) options.favorites[keys[row.id]] = true;
  }
  for (const {id,record:m} of posts) {
    if (m.saved) options.saved[id] = true;
    if (m.reaction) options.reactions[id] = title(m.reaction);
    if (m.reactions) options.reactionCounts[id] = Object.fromEntries(
      Object.entries(m.reactions).map(([name,count]) => [title(name),count]));
  }
  for (const watch of subscriptions?.watches || []) {
    const source = keys[watch.conversation_id], destination = keys[watch.destination_id];
    if (!source || (watch.destination_id && !destination)) continue;
    const key = watch.thread_id || watch.id;
    options.rules[key] = {id:key, source, destination, thread:watch.thread_id, contains:watch.phrase || "", record:watch};
  }
  for (const route of subscriptions?.routes || []) {
    const source=keys[route.conversation_id],destination=keys[route.destination_id];
    if(source && destination) options.routes[route.id]={id:route.id,source,destination,contains:route.phrase || "",record:route};
  }
  options.alertSetting=subscriptions?.setting;
  options.incoming=(subscriptions?.received || []).filter(r=>keys[r.conversation_id]).map(r=>({
    id:r.message_id,project:keys[r.conversation_id],text:r.excerpt
  }));
  return options;
}

async function fromProjects(projects, read) {
  // Keep the number of concurrent reads bounded on large series.
  const rows = [];
  for (let i = 0; i < projects.length; i += 3) {
    const group = await Promise.all(projects.slice(i,i+3).map(read));
    for (const page of group) rows.push(...page);
  }
  return rows;
}

function scopedProjects(d, selected, include) {
  if (!selected) return [];
  const result = [selected];
  if (!include) return result;
  const visited = new Set([selected.id]);
  const branches = new Map();
  for (const p of d.projects) {
    if (!selected.summary.archived && p.summary.archived) continue;
    if (!branches.has(p.parent)) branches.set(p.parent, []);
    branches.get(p.parent).push(p);
  }
  for (const current of result) {
    for (const sub of branches.get(current.id) || []) {
      if (visited.has(sub.id)) continue;
      visited.add(sub.id);
      result.push(sub);
    }
  }
  return result;
}

export async function readChat(client, d, signal, previous) {
  const [page, pid, tab] = d.parts;
  const [channels, alerts] = await Promise.all([
    allPages(client.listConversations, {}, signal),
    allPages(client.listNotifications, page === "Notifications" ? {} : { unread: true }, signal),
  ]);
  const conversations = Object.fromEntries(channels.map(row => [channelKey(row), row]));
  const project = page === "Projects" && pid && (!tab || ["Overview", "Thread", "Task", "Discussion", "File"].includes(tab));
  // The desktop inbox shows a thread before the first click. Resolve that
  // selection from the same authorized list and sort as the original view.
  let defaultChannel = d.defaultChannel;
  if (page === "Messages" && !pid && !defaultChannel) {
    const {entries} = conversationList({ ...d, conversations, posts:[] }, d.user, id => d.people[id]?.name,
      savedMessageSort(d.user));
    defaultChannel = entries.some(([key]) => previous === key) ? previous : entries[0]?.[0];
  }
  const creative=["Cutroom","SceneFlow","Storyboard","Canvas","Moodboard"].includes(page) &&
    pid && d.projects.find(p=>pid==="p:"+p.id || pid===p.id);
  const current = page === "Messages" ? pid || defaultChannel :
    project ? pid : page === "Divisions" && pid ? "team:" + pid : creative?.id;
  const channel = conversations[current];
  const keys = project && d.projectScope?.length ? d.projectScope.map(p => p.id) : [current];
  const [messages, subscriptions] = await Promise.all([
    fromProjects(keys.filter(key => conversations[key]), async key => {
      // A reply can be on a different page from its root. Walk the active
      // history by message id so newer posts cannot shift the page boundary.
      const history = [];
      let before;
      do {
        signal?.throwIfAborted();
        const result = await client.listMessages(conversations[key].id, {limit:100, ...(before && {before})}, {signal});
        history.push(result.rows.map(row => ({row,key})));
        const first = result.rows[0]?.id;
        if (!result.next_cursor || !first || first === before) break;
        before = first;
      } while (page === "Messages" || ["Task","Thread","Discussion"].includes(tab));
      return history.reverse().flat();
    }),
    channel ? client.getSubscriptions({ conversation_id:channel.id }, {signal}) : null,
  ]);
  const posts = messages.map(({row:m,key}) => ({
    id: m.id, project: key, author: m.author, at: timestamp(m.created_at), text: m.retracted ? "Message withdrawn" : m.text || "",
    parent: m.thread_id || m.reply_to || "", replyTo: m.reply_to || "", task: m.task_ids?.[0], mentions: m.mentions,
    ...linkedItems(m), record: m,
  })).sort((a,b) => a.at-b.at);
  const read = [...posts.filter(m => m.record.read).map(m => m.id), ...alerts.filter(n => n.read_at).map(n => n.id)];
  return { conversations, alerts, posts, read, defaultChannel, postOptions:messageOptions(channels,posts,subscriptions),
    unreadTotal: channels.reduce((n, c) => n + c.unread, 0) };
}

export function signals(d) {
  return d.alerts.map(n => {
    const channel = Object.values(d.conversations).find(c => c.id === n.conversation_id);
    const task = d.tasks.find(t => t.id === n.task_id);
    const post = d.posts.find(p => p.id === n.message_id);
    return { id: n.id, at: timestamp(n.created_at), by: n.author, task: n.task_id,
      project: channel ? channelKey(channel) : task?.project,
      request: n.case_id, post: n.message_id, text: task?.title || post?.text || channel?.name || "Update",
      kind: n.task_id ? "Task" : n.case_id ? "Request" : "Message", action: !!n.task_id };
  });
}

async function fileHistory(client,file,space,project,signal) {
  const list = await allPages((q, o) => client.listFileVersions(file.id, q, o), {}, signal);
  const versions = list.sort((a,b) => a.number-b.number).map(v => ({
    id: v.id, still:v.still, size: v.byte_count, owner: v.creator, at: timestamp(v.created_at), votes: v.votes, voted:v.voted,
    url: "/api/v1/files/" + file.id + "/versions/" + v.id + "/content",
  }));
  return { id: file.id, project, name: file.name, versions, head: file.head, space };
}

export async function pictureRows(client,project,files,signal) {
  const versions=new Map(files.filter(f=>f.project===project.id).flatMap(f=>f.versions.map((v,i)=>
    [v.id,{file:f.id,version:i+1}])));
  const rows=await allPages((q,o)=>client.listPictureBreakdowns(project.id,q,o),{},signal);
  return rows.filter(row=>versions.get(row.id)?.file===row.file_id).map(row=>({
    project:project.id,file:row.file_id,version:versions.get(row.id).version,
    revision:row.revision,at:timestamp(row.created_at),by:row.actor,ledgerVersion:row.ledger_version,
    items:row.items.map(area=>Object.fromEntries(Object.entries(area).filter(([,v])=>v!=null))),
  }));
}

async function pictureData(client,d,project,signal) {
  const boards=d.boards.filter(b=>b.project===project.id && ["mood","script"].includes(b.record?.kind));
  const [records,sources]=await Promise.all([pictureRows(client,project,d.files,signal),
    boards.length ? allPages((q,o)=>client.listPictureSources(project.id,q,o),{},signal) : []]);
  const visible=new Map(boards.map(board=>[board.id,board]));
  for(const source of sources) {
    const board=visible.get(source.document_id);
    if(!board) continue;
    if(board.record.kind==="script") {
      if(!board.scenes.some(s=>s.id===source.source_id))board.scenes.push({id:source.source_id,heading:source.heading || "Untitled scene",refs:[]});
    } else {
      const file=d.files.find(f=>f.project===project.id && f.id===source.file_id);
      const version=file?.versions.findIndex(v=>v.id===source.version_id);
      if(file && version>=0 && !board.images.some(i=>i.image===source.source_id))board.images.push({image:source.source_id,file:file.id,version:version+1});
    }
  }
  return records;
}

export async function resources(client, space, project, signal, selected) {
  const files = await allPages(client.listResources, { space_id: space }, signal);
  const result = [];
  for (const file of files) {
    if (selected && !selected.has(file.id)) continue;
    result.push(await fileHistory(client,file,space,project,signal));
  }
  return result;
}

export async function libraryView(client, d, selected, signal) {
  const sources = selected ? [selected] : d.projects.filter(p => !p.summary.archived);
  const scopes = [{ space:d.general }, ...sources];
  const entries = await fromProjects(scopes, async ({ space, id }) => {
    try {
      const items = await allPages(client.listLibrary, { space_id:space }, signal);
      return items.map(record => ({ record, project:id }));
    } catch (error) {
      // General library access is not available for all roles.
      if (space !== d.general || error.status !== 404) throw error;
      return [];
    }
  });
  const rows = new Map();
  for (const {record:r, project} of entries) {
    const file = r.file;
    let asset = rows.get(r.id);
    if (!asset) {
      asset = { id:r.id, name:r.label, record:r, detail:r.detail, linkedProjects:[],
        type:{file:"File", note:"Note", url:"Link"}[r.kind],
        folder:r.space_id === d.general ? "General" :
          d.projects.find(p => p.space === r.space_id)?.path || "Library",
        url:file ? "/api/v1/files/" + file.file_id + "/versions/" + file.version_id + "/content" : r.url };
      rows.set(r.id,asset);
    }
    if (project && (r.usage || r.space_id === d.projects.find(p => p.id === project)?.space))
      asset.linkedProjects.push(project);
  }
  return [...rows.values()];
}

export function fileVotes(files) {
  const votes = {}, voteCounts = {};
  for (const file of files) for (const [i, v] of file.versions.entries()) {
    const key = file.id + "/" + (i + 1);
    votes[key] = v.voted;
    voteCounts[key] = v.votes;
  }
  return { votes, voteCounts };
}

export async function readCashbook(client, signal) {
  const entries = [];
  let cursor, version;
  do {
    const batch = await client.getCashbook({ cursor, limit: 100 }, { signal });
    if (version && version !== batch.version) throw Object.assign(new Error("journal_changed"), {status:409});
    version = batch.version;
    entries.push(...batch.entries.map(r => ({ ...r, date: r.entry_date,
      cents: Math.round(Number(r.amount)*100),
      voided: r.voided_at ? { at: timestamp(r.voided_at), reason: r.reason } : null })));
    cursor = batch.next_cursor;
  } while (cursor);
  return { version, entries };
}

export function caseView(c) {
  const time = timestamp(c.changed_at);
  // Case history exposes the historical names. Only the two current
  // participants have IDs for links, even when a prior reviewer has left.
  const events = c.history?.map(e => ({
    at:timestamp(e.created_at), actorName:e.actor, reviewerName:e.reviewer,
    by:[c.requester_id,c.reviewer_id].includes(e.actor_id) ? e.actor_id : null,
    assigned:e.reviewer_id === c.reviewer_id ? c.reviewer_id : null,
    status:e.action === "escalate" ? "Escalated" : e.state, note:e.explanation,
  })) ||
    [{ at: time, by: c.requester_id, status: c.state }];
  return { date:c.date,end:c.end,summary:c.subject,...c.details,task:c.linked_task?.id,leaveType: c.details?.leave_type, id: c.id, user: c.requester_id,
    assigned: c.reviewer_id, type: c.kind, status: c.state, at: events[0]?.at || time,
    events, record: c };
}

export async function directoryEntries(client, id, signal, boards=[]) {
  const tools=new Map(boards.map(board=>[board.id,board.tool]));
  const list = await allPages((q, o) => client.listEntries(id, q, o), { scope: "tree" }, signal);
  return list.filter(r => r.available).map(r => ({
    id: r.id, name: r.name, parent: r.parent_id || "", text: r.body || "", url: r.url || "",
    by:r.creator, at:timestamp(r.created_at || r.updated_at),updated:timestamp(r.updated_at),
    ref: r.target_id, ...(r.kind==="document" ? {tool:tools.get(r.target_id)} : {}), kind: ({ folder: "Folder", url: "Link", note: "Note", task: "Task",
      file: "File", document: "Module", group: "Group" })[r.kind],
    perm: {edit:r.can_edit,upload:r.permissions.upload,create:r.permissions.create_module,comment:r.permissions.comment,share:r.permissions.share},
    grants: Object.fromEntries(r.grants.map(rule => [rule.person_id,{
      level:rule.level[0].toUpperCase()+rule.level.slice(1),upload:rule.upload,create:rule.create_module,
    }])),
    record:r, comments:r.comments.map(comment=>({
      id:comment.id,by:comment.author,text:comment.text,at:timestamp(comment.created_at),
    })),
  }));
}

export function documents(d, rows) {
  for (const doc of rows) {
    const board = boardView(doc);
    const tool = documentTool[doc.kind];
    if (doc.project_id) {
      if (d.boards.some(b => b.id === doc.id)) continue;
      const entries = d.spaces["p:" + doc.project_id]?.entries;
      if (!entries) continue;
      d.boards.push(board);
      const shortcuts = entries.filter(e => e.kind === "Module" && e.ref === doc.id);
      if (shortcuts.length) for(const item of shortcuts) item.tool = tool;
      else if (!doc.group_id) entries.push({ kind: "Module", ref: doc.id, parent: "",
        name: doc.title, id: doc.id, tool, comments: [], perm: {edit: false} });
    } else {
      const tagged = doc.linked_project_id && d.spaces["p:"+doc.linked_project_id];
      d.catalog.files[doc.id] = { ...board, tool, parent: "",
        grants: doc.owner_id === d.user ? {} : { [d.user]: doc.can_edit ? "Editor" : "Viewer" }, comments:[],
        members: {}, scope: tagged ? "p:"+doc.linked_project_id : "General", shared: {}, updated: 0 };
    }
  }
}

function punchEvents(shifts) {
  return shifts.flatMap(shift => [shift.started_at, shift.ended_at].flatMap((at, index) => at ? [{
    id: shift.id + "-" + index, shift, user: shift.person_id, dir: index ? "OUT" : "IN", at: timestamp(at),
    source: shift.mode === "WFH" ? "WFH" : "Device", workDate:shift.work_date, reader:shift.office?.toLowerCase(),
  }] : [])).sort((a,b) => a.at-b.at);
}

// The current-shift screen excludes punches older than 16 hours. Yesterday
// is needed for the open night shift on either side of Dhaka midnight.
export async function monthAttendance(client,start,end,signal) {
  const history=await allPages(async(q,o)=>{
    const page=await client.getMyAttendance(q,o);
    return {rows:page.history,next_cursor:page.next_cursor};
  },{start,end},signal);
  return punchEvents(history);
}

export async function attendanceMonitor(client, tab, date, signal, admin=false, range) {
  const start = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10);
  const health = tab === "Sync status";
  const detail=health && admin;
  const period=detail && range ? range : {start,end:date};
  const [shifts, readers, records] = await Promise.all([
    allPages(client.monitorAttendance, period, signal),
    health ? client.getReaderHealth({ signal }) : [],
    detail ? client.getReaderRecords({signal}) : null,
  ]);
  const evidence=records ? await Promise.all(readers.map(async reader=>{
    const punches=await allPages(({cursor},o)=>client.searchReaderEvidence({
      reader_id:reader.id,...period,cursor
    },o),{},signal);
    return punches.map(record=>({reader:reader.id,record}));
  })) : [];
  return {
    ...(records ? readerRecords(records,evidence.flat()) : {}),
    shifts:detail ? shifts : [],
    events: punchEvents(health ? shifts : shifts.filter(s => !s.ended_at)),
    stations: readers.map(r => ({
      id:r.id, name:r.office, version:r.version, enabled:r.enabled, last:timestamp(r.last_success),
      failed:r.last_state === "failed", verified:r.direction === "verified",
      partial:r.last_state === "partial", pending:r.pending, unresolved:r.unresolved,
    })),
  };
}

export function attendanceEvents(attendance) {
  const shifts = [...attendance.history];
  if (attendance.current && !shifts.some(s => s.id === attendance.current.id)) shifts.push(attendance.current);
  return punchEvents(shifts);
}

let revision = 0;
export async function readRoute(client, bootstrap, route, signal, subtree, lastChannel) {
  const { viewer } = bootstrap;
  const parts = route.replace(/^#\/?/, "").split("/").map(s => decodeURIComponent(s));
  const [page = "Projects", pid, tab, sub] = parts;
  const user = viewer.id;
  const d = {
    rev: ++revision, contentRev: revision, deployed: true, route, parts, viewer, user,
    finance: bootstrap.navigation.includes("Accounts"), day: bootstrap.business_date, general: bootstrap.general_space_id,
    supervisor:bootstrap.supervisor_id || "",
    rights: roleKeys.filter(key => viewer[key]), people: {}, contacts: [], directReports: [],
    admin: viewer.admin ? { teams: [], people: {}, roles: [], history: [] } : undefined,
    projects: [], spaces: {}, teams: [], production: {}, recycle: [], tasks: [],
    reports: [], reportRoutes: {}, summaries: {}, staff: {}, events: [],
    files: [], refs: [], boards: [], library: [], connections: [], sourceIndex:new Map(), pictures: [], taskReferences: {},
    shoots: [], storyboards: [], itemMessages: [], catalog: { files: {} }, workspace: { plans: {} },
    prefs: {}, orgVersion: bootstrap.policy_version,
  };
  const options = { signal };
  const directoryScreen = ["Projects", "Taskboard", "Members", "Calendar", "Messages", "My tasks",
    "Divisions", "Resources", "Admin", "Notifications", "Cutroom", "SceneFlow", "Canvas", "Settings", "Profile",
    "Storyboard", "Moodboard"].includes(page);
  const allResources = page === "Resources" && (!pid || pid === "All resources");
  const access = viewer.admin && page === "Admin" && pid === "Access";
  const calendar=["Calendar", "My tasks"].includes(page) || tab === "Calendar";
  const home=page==="Projects" && !pid;
  const [rows, preferences, attendance, recentItems, reminders] = await Promise.all([
    directoryScreen ? allPages(client.listProjects, { purpose: access ? "access" : "directory", scope: "all" }, signal) : [],
    home ? client.getHome(options) : client.getPreferences({ surface: "home" }, options),
    client.getMyAttendance({ limit: page === "Attendance" ? 100 : 1 }, options),
    page === "Projects" && !home ? client.getRecents({ kind: "project" }, options) : [],
    directoryScreen && !calendar ? reminderWindow(client,signal) : [],
  ]);
  const pref=home ? preferences.preferences : preferences;
  const recents=home ? preferences.recents.filter(r=>r.kind==="project") : recentItems;
  directory(d, rows);
  if (viewer.admin && page === "Projects" && !pid)
    d.recycle = await allPages(client.listRecycledProjects, {}, signal);
  d.preferences = pref;
  d.workspace.columns=pref.settings.sheetColumns;
  d.workspace.filters=pref.settings.sheetFilters;
  d.workspace.dismissed = Object.fromEntries((pref.settings.dismissed || []).map(item=>[item.kind+"/"+item.id,true]));
  d.prefs = { ...pref.settings, recent: recents.map(r => r.id) };
  d.attendance = attendance;
  d.events = attendanceEvents(attendance);
  d.syncEnabled = !["not_connected", "unverified"].includes(attendance.reader_status);
  d.delayed = attendance.reader_status === "delayed";
  const selected = ["Projects", "Taskboard"].includes(page) && pid ? d.projects.find(p => p.id === pid) : null;
  const include = page === "Projects" && (!tab || ["Overview","Tasks","Thread","Production","Directory"].includes(tab))
    && ((subtree ?? d.prefs.scope) || (tab === "Production" && sub === "Episodes"));
  d.projectScope = scopedProjects(d, selected, include);
  const personal = ["Profile", "Settings", "My tasks"].includes(page);
  const workspace = ["Cutroom", "SceneFlow", "Canvas", "Resources", "Moodboard", "Storyboard", "Module"].includes(page);
  const workspaceProject=workspace && pid && d.projects.find(p=>pid==="p:"+p.id || pid===p.id);
  const division = page === "Divisions";
  const supervision=page==="Admin" && (pid==="Supervisor" || (!pid && !viewer.admin));
  const staff=supervision || page==="My tasks" || page==="Profile" || (page==="Members" && !!pid) ||
    (["Projects","Divisions"].includes(page) && !!pid && (tab==="People" || !tab || tab==="Overview"));
  const people = staff || (page === "Attendance" && viewer.attendance) || ["Members", "Messages", "Admin", "Divisions", "Profile", "Settings"].includes(page) || (page === "Resources" && pid === "Personal boards");
  const active = ["Projects", "Taskboard"].includes(page);
  const writerOpen=!!pid && ["Cutroom","Module","Canvas","Moodboard"].includes(page);
  const loadTasks = supervision || writerOpen || workspaceProject || personal || (page === "Resources" && pid === "Personal boards") || (active && (selected || (page === "Taskboard" && !pid))) ||
      ["Calendar", "Members", "Divisions"].includes(page);
  const [detail, tasks, members, teams, me, docs, files, inbox, cases, incoming, desk, routes] = await Promise.all([
    selected ? client.getProject(pid, options) : null,
    selected ? fromProjects(d.projectScope, p => allPages(client.listTasks, {project_id:p.id},signal)) :
      page==="Members" && pid ? allPages((q,o)=>client.getMemberWork(pid,q,o),{},signal) :
      loadTasks ? allPages(client.listTasks, personal ? { contributor_id: user } : {}, signal) : [],
    people ? allPages(client.listMembers, staff?{include_staff:"summary"}:{}, signal) : [],
    people || workspace || page==="My tasks" || (selected && (!tab || tab === "Overview")) ? allPages(client.listSpaces, { kind: "division" }, signal) : [],
    personal ? client.getProfile(options) : viewer,
    workspace ? allPages(client.listDocuments, {}, signal) :
      selected && (page === "Taskboard" || !tab || ["Overview","Directory","Production","Task","Tasks","Thread","Discussion","File","Files"].includes(tab)) ?
        fromProjects(d.projectScope, p => allPages(client.listDocuments, {space_id:p.space},signal)) : [],
    selected ? fromProjects(d.projectScope, p => resources(client,p.space,p.id,signal)) :
      allResources || (page === "Resources" && pid === "Compare") ?
        fromProjects([{space:d.general, id:""}, ...d.projects.filter(p => !p.summary.archived)],
          p => resources(client, p.space, p.id, signal)) : workspaceProject ? resources(client,workspaceProject.space,workspaceProject.id,signal) : [],
    page === "Messages" && !pid ? null : readChat(client, d, signal),
    page === "Reports" ? pid ? [await client.getCase(pid, options)] :
      Promise.all(["mine","assigned"].map(view => allPages(client.listCases, {view}, signal))).then(lists => lists.flat()) :
      supervision && (!tab || tab==="Review") ? allPages(client.listCases,{view:"assigned"},signal) :
      page==="Profile" || page==="Settings" ? allPages(client.listCases,{view:"needs_me"},signal) : [],
    page === "My tasks" ? allPages(client.getReviewQueue, {view:"personal"}, signal) : [],
    readDesk(client,d,signal),
    page==="Reports" || page==="Attendance" || (page==="Projects" && tab==="Task") ?
      client.getRequestRoutes(options) : [],
  ]);
  Object.assign(d, inbox, desk);
  d.files = files;
  Object.assign(d.workspace, fileVotes(files));
  if (allResources) {
    await fromProjects(d.projects.filter(p => !p.summary.archived), async p => {
      d.spaces["p:" + p.id].entries = await directoryEntries(client,p.space,signal);
      return [];
    });
  }
  if (page === "Accounts" && d.finance) d.finance = await readCashbook(client, signal);
  if (allResources || (page === "Resources" && pid === "Library") || (selected && page === "Projects" && !["Task","Thread"].includes(tab))) {
    d.library = await libraryView(client, d, selected, signal);
    d.refs = d.library.flatMap(a => a.linkedProjects.map(project => ({ project, asset:a.id })));
  }
  d.assignedCounts=Object.fromEntries(members.filter(m=>Number.isInteger(m.ongoing)).map(m=>[m.id,m.ongoing]));
  d.directReports=members.filter(m=>m.direct_report).map(m=>m.id);
  for (const person of members) d.people[person.id] = profile(person);
  if(page==="Members" && pid && d.people[pid]){
    const details=await client.getMember(pid,options);
    d.people[pid].bio=details.introduction || "";
  }
  const departments = writerOpen ? await fromProjects(teams.filter(t=>t.division_kind==="department"),async team=>{
    try {return [await client.getSpace(team.id,options)];}
    catch(error){if([403,404].includes(error.status))return [];throw error;}
  }):[];
  const listing=(division && !pid || page==="Profile" || (supervision && tab==="Week")) ? await fromProjects(teams,async row=>
    [await client.getDivision(row.division_id,options)]) : teams;
  for (const row of listing) {
    const memberPage=page==="Members" && tab==="d:"+row.division_id;
    const full = memberPage || (division && row.division_id === pid) ||
      (page === "Admin" && viewer.admin && ["Departments","Access","Reporting"].includes(pid)) ? await client.getDivision(row.division_id, options) : departments.find(team=>team.id===row.id)||row;
    group(d, full);
    if(memberPage && full.can_plan_shifts && full.people.some(person=>person.id===pid))
      Object.assign(d.spaces[tab],await memberPlanning(client,row.division_id,pid,signal));
  }
  if (page === "My tasks") {
    const drafts = await allPages(client.listDrafts, {scope:"mine",kind:"task"}, signal);
    if (viewer.manage && pid==="Sheet"){
      const shared=await fromProjects(d.projects,project=>
        allPages(client.listDrafts,{scope:"triage",kind:"task",space_id:project.space},signal));
      drafts.push(...shared);
    }
    d.workspace.drafts = mapBy(drafts.map(row => ({
      id:row.id, title:row.text, project:row.project_id||"", description:row.brief,
      start:row.start_date||"",due:row.due_date||"",version:row.version,
      author:row.author,shared:row.state==="triage",
      ...(row.plan?{transfer:{plan:row.plan,transfer_key:row.transfer_key},
        plan:{type:row.plan.type,stage:row.plan.stage,level:row.plan.level,color:row.plan.stage_color,
        hours:row.plan.estimated_hours,seconds:row.plan.footage,progress:row.plan.progress_override,
        helpers:row.plan.contributors,parent:row.plan.parent_id}}:{}),
    })));
  }
  if (page === "Resources" && pid === "Personal boards") Object.assign(d.workspace, await loadBoards(client, signal));
  if (calendar) {
    Object.assign(d.workspace, await loadCalendar(client,d,signal));
    d.shoots=scheduledShoots(d.workspace.events,d.projects);
  }
  else d.workspace.markers = reminderMarkers(reminders,d);
  if (page === "Admin" && viewer.admin) await administration(client, d, signal);
  if (access && tab?.startsWith("project:") && d.projects.some(p => p.id === tab.slice(8)))
    d.effective = mapBy(await client.getProjectAccess(tab.slice(8), {}, options), "person_id");
  d.profile = me;
  d.people[user] = { ...profile(me),team:d.people[user]?.team || "",mode: attendance.contract || "Unassigned" };
  if(d.supervisor)d.people[d.supervisor] ??= {name:bootstrap.supervisor_name,active:true};
  d.contacts = Object.keys(d.people).filter(k => k !== user && d.people[k].active);
  if (!inbox) Object.assign(d, await readChat(client, d, signal, lastChannel));
  if (page === "Messages" || division) {
    const key = division ? "team:"+pid : pid || d.defaultChannel;
    const audience = d.conversations[key]?.audience || (key?.startsWith("dm:") ? key.slice(3).split(":") : []);
    const linked = new Set(division ? d.teams.filter(t=>!pid || t.id===pid).flatMap(t=>t.projects):[]);
    const shared = d.projects.filter(p => !p.summary.archived && (linked.has(p.id) || p.id === key || (key?.includes(":") && audience.length &&
      audience.every(id => p.participants.includes(id)))));
    await fromProjects(shared, async p => {
      if (!loadTasks) tasks.push(...await allPages(client.listTasks,{project_id:p.id},signal));
      if(!division || pid)docs.push(...await allPages(client.listDocuments,{space_id:p.space},signal));
      files.push(...await resources(client,p.space,p.id,signal));
      return [];
    });
    Object.assign(d.workspace, fileVotes(files));
  }
  if (detail) {
    selected.record = detail;
    Object.assign(d.spaces["p:" + pid].settings, projectSettings(detail));
  }
  const scoped = selected || workspaceProject;
  if (scoped) {
    const tools = await client.getTools(scoped.id, {}, options);
    scoped.tabs = tools.tabs;
    scoped.policyVersion = tools.policy_version;
    for (const [key, prefix] of Object.entries({ writer: "writer/", flow: "flow/", story: "flow/story" })) {
      const allowed = tools.tabs.filter(t => t.tab.startsWith(prefix) && t.level !== "off");
      scoped.moduleRights[key] = !allowed.length ? "Off" : allowed.some(t => t.level === "edit") ? "Edit" : "View";
      scoped.moduleFlags[key] = tools.switches[key] ?? allowed.length > 0;
    }
  }
  const selectedSpace = selected || (division && d.teams.find(t => t.id === pid));
  if (selectedSpace && (!tab || tab === "Overview")) {
    const layout = await client.getLayout(selectedSpace.space, { audience:"personal" }, options);
    Object.assign(d, panelProjection(d,selectedSpace,layout));
  }
  if (selectedSpace && (tab === "People" || [tab,sub].includes("Org chart") ||
      d.layout?.panels.some(panel => ["people","chart"].includes(panel.kind) && panel.source_id === selectedSpace.space))) {
    const scope = d.spaces[(division ? "d:" : "p:") + pid];
    const [detail,chart] = await Promise.all([
      client.getSpace(selectedSpace.space,options),
      [tab,sub].includes("Org chart") || d.layout?.panels.some(p => p.kind === "chart") ?
        client.getOrgChart(selectedSpace.space,options) : null,
    ]);
    scope.manage = detail.can_order;
    scope.groups = spaceTeams(detail);
    scope.policyVersion = detail.policy_version;
    scope.order = detail.people.map(p => p.id);
    scope.peopleVersion = detail.people_version;
    for (const p of detail.people) d.people[p.id] ??= profile(p);
    if (chart) Object.assign(scope,chartView(d,chart));
  }
  if (workspace && scoped && !allResources) {
    d.spaces["p:" + scoped.id].entries = await directoryEntries(client,scoped.space,signal);
  }
  if (selectedSpace && tab === "Directory") {
    const scope = d.spaces[(division ? "d:" : "p:") + pid];
    scope.entries = await directoryEntries(client, selectedSpace.space, signal);
  }
  documents(d, docs);
  if(workspace && Object.values(d.catalog.files).some(f=>f.owner===user && f.record?.group_id)){
    const groups=mapBy(await allPages((q,o)=>client.listGroups(d.general,q,o),{},signal));
    for(const f of Object.values(d.catalog.files))if(f.owner===user && f.record.group_id)
      f.groupTitle=groups[f.record.group_id]?.title;
  }
  const taskPins={};
  const linkProjects=selected?d.projectScope:workspaceProject?[workspaceProject]:[];
  const linkData=await fromProjects(linkProjects.filter(p=>d.boards.some(b=>b.project===p.id)),async p=>
    [await readLinks(client,d,p.id,signal)]);
  for(const {connections,pins} of linkData){
    d.connections.push(...connections);
    Object.assign(taskPins,pins);
  }
  if(selected) {
    const stills=new Set(files.filter(f=>f.versions.some(v=>v.still)).map(f=>f.project));
    d.pictures=await fromProjects(d.projectScope.filter(p=>stills.has(p.id)),p=>pictureData(client,d,p,signal));
  }
  const projects = mapBy(d.projects);
  const visibleTasks = new Map(tasks.map(row=>[row.id,row]));
  for (const row of incoming) if (row.ticket?.recipient===user) visibleTasks.set(row.id,row);
  d.tasks = [...visibleTasks.values()].filter(t => projects[t.project_id]).map(t => taskView(t, projects[t.project_id]));
  for (const t of d.tasks) {
    d.taskReferences[t.id] = extraReferences(t.record,taskPins[t.id]);
    d.production[t.project].jobs[t.id] = { parent:t.parent, team:t.record.type || "" };
  }
  if (selected && page==="Projects" && (tab==="Production" && ["Breakdown","Shot list"].includes(sub) || !tab || tab==="Overview"))
    Object.assign(d,await productionItems(client,d,signal));
  const task = tab === "Task" && d.tasks.find(t => t.id === sub);
  if (task) d.comments = await taskDetails(client, task, signal, projects[task.project]);
  if (d.posts.some(m => m.links.length)) {
    const extra = await linkedChanges(client,d,d.posts,signal,true);
    Object.assign(d,withLinks(d,extra));
  }
  d.workspace = projectPlans(d.workspace,d.tasks,true);
  if(staff){
    const scope=page==="Divisions"?d.teams.find(t=>t.id===pid):selected;
    const roster=scope?new Set(scope.participants):null;
    await staffView(client,d,roster?members.filter(m=>roster.has(m.id)):members,signal);
  }
  for(const route of routes){
    d.people[route.reviewer_id] ??= {name:route.reviewer,active:true};
    d.reportRoutes[route.kind]={owner:route.reviewer_id,label:route.supervisor?"Supervisor":"Operations"};
  }
  d.reports = cases.map(caseView);
  d.reviewer = viewer.supervise || cases.some(c => c.reviewer_id === user);
  for (const c of cases) {
    d.people[c.requester_id] ??= { name: c.requester, active: true };
    d.people[c.reviewer_id] ??= { name: c.reviewer, active: true };
  }
  signal.throwIfAborted();
  return d;
}
