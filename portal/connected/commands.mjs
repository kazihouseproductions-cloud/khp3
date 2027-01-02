import { decidePlan } from "./supervision.mjs";
import { saveScore } from "./performance.mjs";
import { memberPlanning, proposedWeek } from "./schedules.mjs";
import { changeLink, pinChanges, sourcePin, taskLinks } from "./project-links.mjs";
import { mentionedUsers } from "../task-work.mjs";
import { proposal } from "./organization.mjs";
import { projectPlans, reopenAncestors, saveProduction } from "./task-plans.mjs";
import { productionItems, productionProposal } from "./production-rows.mjs";
import { allPages } from "./client.mjs";
import { savePersonal } from "./personal.mjs";
import { divisionSettings, attendanceEvents, chartView, pictureRows, panelProjection, taskActivity, extraReferences, resources, commentView, documents, readCashbook, taskView, readChat, caseView, directoryEntries } from "./views.mjs";
import { accessProblem } from "../session-ui";

function reject(message) {
  throw Object.assign(new Error(message), { display: true });
}

export function problem(error) {
  if (error.display) return error.message;
  if (error.code==="transfer_routing_first") return "Select another reviewer in Reporting lines before changing this account.";
  if (error.code==="transfer_reports_first") return "Assign a new supervisor to the direct reports first.";
  if (error.code==="reassign_members_first") return "Move all users to another role before removing it.";
  if (error.code==="role_name_taken") return "Use a different role name.";
  if (error.code==="team_name_taken") return "Choose another team name in this space.";
  if (error.code==="duplicate_reference") return "This reference is already linked.";
  if (error.code==="panel_order_changed") return "The storyboard changed. Reopen it to check the panel order.";
  if (error.code==="board_image_changed") return "This board image changed. Reopen it to continue.";
  if (error.code === "unsaved_edits") return "Save a revision in the editor before connecting tasks.";
  if (error.code === "cutroom_already_linked") return "This row is already linked. Reopen the file to check the task or restore it from Trash.";
  if (error.code === "shift_overlap") return "These hours overlap a published shift or absence. Check the schedule before publishing.";
  if (error.code === "already_linked") return "Another participant has planned this item. Reopen the sheet.";
  if (error.code === "project_required") return "Select an editable project for this creative file.";
  if(error.code==="evidence_limit")return "A request can have up to ten private files.";
  if(error.code==="evidence_changed")return "Refresh the available files and review this request again.";
  if (error.code === "reviewer_unavailable") return "No independent reviewer is available. Your request has not been sent.";
  if (error.code === "not_yet_effective") return "Work details can be changed once a work mode is in effect.";
  if (error.code === "active_shift") return "Wait until the current shift ends before changing the work mode.";
  if (error.code==="invalid_supervisor") return "Select another project lead as supervisor.";
  if (error.code==="children_changed") return "Finish all subtasks and refresh before completing this task.";
  if (error.code==="approval_required") return "This task needs an approved delivery before completion.";
  if (error.code==="ancestors_changed") return "A parent task changed. Reopen the project before trying again.";
  if (error.code==="output_recorded") return "This stage already has an output record.";
  if (error.code==="no_contributors") return "Choose a contributor before recording output.";
  if (error.code==="pending_review") return "A review is pending. Ask the sender or project lead to replace it.";
  if (["restricted_document","restricted_task","audience_changed"].includes(error.code))
    return "Check that everyone in this conversation can open the attachments.";
  if (error.status === 409) return "This record changed. Reopen it to check the latest version.";
  if (error.status === 422) return "Check the selected values and try again.";
  return accessProblem(error);
}

function taskFiles(d, a, task) {
  const requested = [...(a.file ? [{kind:"File", id:a.file,version:a.version}] : []), ...(a.references || [])];
  const unique = new Map();
  for (const r of requested) {
    if (r.kind !== "File") continue;
    const existing = task?.record.references.find(pin => pin.file_id === r.id && pin.number === r.version);
    const version_id = existing?.version_id || d.files.find(f => f.id === r.id)?.versions[r.version - 1]?.id;
    if (!version_id) reject("Check the file revision before saving.");
    unique.set(version_id,{file_id:r.id,version_id});
  }
  return [...unique.values()];
}

async function saveTask(client, d, a, project, task, options, refreshed) {
  const phase = project.columns.find(c => c.label === a.phase);
  if (!phase) reject("Reopen the board to check the current phases.");
  const references = taskFiles(d,a,task);
  const pins = a.references ? pinChanges(d,project.id,task,a.references) : null;
  const supervisor=a.studioSupervisor && a.studioSupervisor!==a.owner ? a.studioSupervisor : null;
  const helpers=(a.studioAssignees || task?.record.helper_ids || []).filter(id=>id!==a.owner);
  const fields = { title: a.title, brief: a.description || "", blocker: a.blocked || "",
    priority: a.priority.toLowerCase() };
  if (!task) {
    if (phase.finish) reject("Create the task in an active phase before completing it.");
    const body = { ...fields,...(a.group?{crew_id:a.group}:{}),...(a.department?{production_department:a.department}:{}),
      references,...(pins?.add.length?{creative_pins:pins.add}:{}),review_supervisor_id:supervisor,helper_ids:helpers,
      owner_id: a.owner || null, phase_id: phase.id, parent_id: a.parentTask || null,
      start_date: a.start || null, due_date: a.due || null,
      checklist: a.checks.map(([label]) => label),
      ...(a.checks.some(([,done])=>done)?{checked_positions:a.checks.flatMap(([,done],i)=>done?[i]:[])}:{}),
    };
    if (a.draftId) {
      const draft = d.workspace.drafts?.[a.draftId];
      if (!draft || (draft.project && draft.project !== project.id)) reject("Assign this draft in its original project.");
      const {audience} = await client.getTaskOptions(project.space, {owner_id:body.owner_id}, {signal:options.signal});
      return client.consumeDraft(draft.id, {base_version:draft.version, space_id:project.space,
        audience, task:body}, options);
    }
    if (a.sourcePost) {
      const source = d.posts.find(post => post.id === a.sourcePost);
      if (!source || source.record.retracted) reject("Message unavailable.");
      return client.convertMessage(source.id, {base_version:source.record.version,
        space_id:project.space, audience:project.participants, task:body},options);
    }
    return client.createTask(project.space, body, options);
  }
  const old = task.record;
  if(a.record?.version && a.record.version!==old.version)
    reject("This task changed while the form was open. Reopen it to check the latest version.");
  const changes = Object.fromEntries(Object.entries(fields).filter(([k,v]) => old[k] !== v));
  const parts = {};
  if(Object.hasOwn(a,"group") && (a.group||null)!==(old.crew_id||null))parts.crew_id=a.group || null;
  if(Object.hasOwn(a,"department") && (a.department||null)!==(old.production_department||null))
    parts.production_department=a.department || null;
  if(pins && (pins.add.length || pins.remove.length))parts.creative_pins=pins;
  if (Object.keys(changes).length) parts.changes=changes;
  if (references.length !== old.references.length ||
      references.some(r => !old.references.some(v => v.version_id === r.version_id)))
    parts.references=references;
  if (Object.hasOwn(a,"studioSupervisor") && supervisor!==(old.review_supervisor_id || null))
    parts.review_supervisor_id=supervisor;
  if ((a.owner || null) !== old.owner_id || helpers.length!==old.helper_ids.length ||
      helpers.some(id=>!old.helper_ids.includes(id)))
    parts.assignment={owner_id:a.owner||null,helper_ids:helpers};
  if (a.start !== task.start || a.due !== task.due) {
    if (!a.due) reject("Select a due date.");
    if (old.due_date && a.due>old.due_date)
      reject("Use the deadline extension action to include a reason.");
    parts.schedule={proposed_start:a.start||null,proposed_due:a.due};
  }
  const submitted=a.checks.map(([label,checked])=>[label,checked]);
  if (JSON.stringify(submitted)!==JSON.stringify(task.checks) ||
      a.checks.some(([, ,id],i)=>id && id!==old.checklist[i]?.id)){
    parts.checklist=a.checks.map(([label,checked,id])=>({id:id||null,label,checked}));
  }
  if (a.phase!==task.phase){
    if (!Object.keys(parts).length) return move(client,d,project,task,a.phase,options,refreshed);
    if(phase.finish||old.completed_at)reject("Save the task edits before completing or reopening this task.");
    const workflow=await client.getWorkflow(project.id,{signal:options.signal});
    parts.phase={phase_id:phase.id,workflow_version:workflow.version};
  }
  const keys=Object.keys(parts),base_version=old.version;
  if(!keys.length)return old;
  // Keep the dedicated commands and their receipts for a single transition.
  if(keys.length===1){
    if(parts.references)return client.setTaskReferences(task.id,{base_version,files:parts.references},options);
    if(parts.assignment)return client.setAssignment(task.id,{base_version,...parts.assignment},options);
    if(parts.schedule)return client.rescheduleTask(task.id,{base_version,start_date:old.start_date,
      due_date:old.due_date,...parts.schedule},options);
  }
  return client.editTask(task.id,{base_version,...parts},options);
}

async function move(client, d, project, task, label, options, refreshed) {
  const row = task.record;
  const phase = project.columns.find(c => c.label === label);
  if (!phase) reject("That phase is no longer available.");
  if (phase.finish) return client.completeTask(row.id, {
    base_version: row.version, round_id: row.round_id,
    child_ids: d.tasks.filter(t => t.parent === row.id).map(t => t.id),
  }, options);
  if (row.completed_at) {
    const ancestors=await reopenAncestors(client,d.tasks,row,options.signal);
    const result=await client.reopenTask(row.id, {
      base_version:row.version,reason:"Reopened from the task board",ancestors,
    },options);
    for (const {id} of ancestors) {
      if (!d.tasks.some(t=>t.id===id)) continue;
      const parent=await client.getTask(id,{signal:options.signal});
      refreshed.push(taskView(parent,project));
    }
    return result;
  }
  const workflow = await client.getWorkflow(project.id, { signal: options.signal });
  return client.moveTask(task.id, { phase_id: phase.id, workflow_version: workflow.version, base_version: row.version }, options);
}

async function upload(client, d, a, project, file, options, editor=false) {
  const existing = (editor && a.predecessor) || d.files.find(f => f.id === a.file);
  if ((a.project && !project) || (a.file && !existing)) reject("Reopen the destination before uploading.");
  const parent=a.destination?.parent, scope=a.destination?.space;
  if (parent && (!project || scope!=="p:"+project.id ||
      !d.spaces[scope]?.entries.some(e=>e.id===parent && e.kind==="Folder" && e.perm.upload)))
    reject("Choose an available folder in this file’s project.");
  if (project?.summary.can_upload === false) reject("Upload permission is required in this project.");
  const space = project?.space || d.general;
  const transfer = await client.startUpload({ purpose: editor && a.privateEvidence ? "evidence" : a.feedbackDocument?"feedback":"file", space_id: space,
    ...(a.feedbackDocument && {feedback_document_id:a.feedbackDocument}),
    name: existing?.name || a.name || file.name, length: file.size, media_type: file.type || "application/octet-stream",
    file_id: existing?.id, expected_head: existing?.head }, options);
  const { signal } = options;
  let state = await client.getUpload(transfer.id, { signal });
  let offset = state.offset;
  while (state.state === "receiving" && offset < file.size) {
    signal.throwIfAborted();
    const part = file.slice(offset, offset + Math.min(1048576, transfer.max_part || 1048576));
    const next = await client.part(transfer.id, offset, part, signal);
    if (next !== offset + part.size) reject("The upload changed. Check the transfer before resuming.");
    offset = next;
  }
  if (state.state === "receiving") {
    state = await client.getUpload(transfer.id, { signal });
    state = await client.completeUpload(transfer.id, { base_version: state.version }, { signal });
  }
  // Receiving all bytes is not publication. Reuse the request ID on retry,
  // including when server inspection outlives the dialog's wait.
  for (let i = 0; state.state === "verifying" && i < 12; i++) {
    await new Promise(resolve => setTimeout(resolve, Math.min(2000, 250 * 2 ** i)));
    signal.throwIfAborted();
    state = await client.getUpload(transfer.id, {signal});
  }
  if (state.state === "verifying")
    reject("The server is still checking this upload. Retry to check its progress.");
  if (state.state !== "published" || !state.file_id)
    reject("The file could not be published. Check the transfer before uploading again.");
  if (editor) return state;
  const list = await resources(client,space,project?.id || "",signal);
  const published = list.find(f => f.id === state.file_id);
  if (!published) reject("File saved. Reopen the folder to see its current version.");
  const result={transfer:state, files:[...d.files.filter(f => f.space !== space),...list]};
  if (parent) {
    try {
      // Retrying the same verified transfer must not create a second shortcut.
      await client.createEntry(space,{kind:"file",name:published.name,parent_id:parent,target_id:published.id},
        {signal,requestId:transfer.id});
      const entries=await directoryEntries(client,space,signal,d.boards);
      result.spaces={...d.spaces,[scope]:{...d.spaces[scope],entries}};
    } catch {
      reject("The file is saved in Project files. Check the folder name and permissions before retrying placement.");
    }
  }
  return result;
}

export async function uploadEditorMedia(client,d,doc,project,blob,signal,feedback=false,predecessor=null) {
  if (!doc.can_bind || (project?.space || d.general)!==doc.space_id ||
      (!project && (doc.project_id || doc.owner_id!==d.user)))
    throw new Error("File upload permission is required for this document.");
  const name=blob.name || ("Art-"+crypto.randomUUID()+(blob.type==="image/png"?".png":".webm"));
  const file=new File([blob],name,{type:blob.type});
  const result=await upload(client,d,{project:project?.id,feedbackDocument:feedback?doc.id:null,predecessor},project,file,
    {signal,requestId:crypto.randomUUID()},true);
  if (!result.version_id) throw new Error("This upload has not been verified.");
  return {file_id:result.file_id,version_id:result.version_id};
}

export async function messageSetting(client,d,change,options,importing=false) {
  const [kind,key,value] = change;
  const saved = d.postOptions?.[kind]?.[key]?.record;
  if (kind === "routes") {
    if (value) {
      const source=d.conversations[value.source], dest=d.conversations[value.destination];
      if (!source?.project_id || !dest?.project_id) reject("Select two accessible projects.");
      await client.createProjectRoute(key,{conversation_id:source.id,destination_id:dest.id,phrase:value.contains?.trim() || null},options);
    } else {
      if(!saved)reject("Refresh to check this project route.");
      await client.removeProjectRoute(saved.id,{base_version:saved.version},options);
    }
    return readChat(client,d,options.signal);
  }
  if (kind === "saved") await client.setSavedItem("message",key,{saved:!!value},options);
  else if (kind === "favorites") {
    const channel = d.conversations[key];
    if (!channel) reject("Start a conversation before starring it.");
    await client.setSavedItem("conversation",channel.id,{saved:!!value},options);
  } else if (kind === "reactions") {
    await client.reactToMessage(key,{choice:value?.toLowerCase() || null},options);
  } else if (value) {
    const source = d.conversations[value.source], destination = d.conversations[value.destination];
    if (!source || (value.destination && !destination)) reject("Conversation unavailable.");
    await client.saveSubscription(saved?.id || crypto.randomUUID(), {
      conversation_id:source.id, thread_id:value.thread || null,
      phrase:value.contains?.trim() || null, destination_id:destination?.id || null,
      all_messages:!value.thread && !value.contains?.trim() && !destination,
      base_version:saved?.version || null,
    },options);
  } else if (saved) await client.removeSubscription(saved.id,{base_version:saved.version},options);
  else reject("Reopen this conversation before changing subscriptions.");
  if(importing)return {};
  return readChat(client,d,options.signal);
}

function postLinks(d, a, audience, scope) {
  const files = [], task_ids = [], document_ids = [], document_pins=[];
  for (const link of a.links || []) {
    const file = link.kind === "File", task = link.kind === "Task";
    const rows = file ? (a.received || d.files) : task ? d.tasks : d.boards;
    const item = rows.find(x => x.id === link.id);
    const project = d.projects.find(p => p.id === item?.project);
    if (!project || (scope && scope !== project.id) ||
        !audience.every(id => project.participants.includes(id)))
      reject("Check the linked item and conversation audience before posting.");
    if (file) {
      const version = item.versions[link.version - 1];
      if (!version || (link.versionId && link.versionId !== version.id))
        reject("Check the file version before posting.");
      files.push({ file_id:item.id, version_id:version.id, storage_audience:project.participants });
    } else if (task) task_ids.push(item.id);
    else if (item.type === link.kind && ["Moodboard","Cutroom","SceneFlow"].includes(link.kind)) {
      document_ids.push(item.id);
      if(link.image || link.scene || link.clip || link.card || link.pin?.source_id)
        document_pins.push(sourcePin(d,project.id,link));
    } else reject("Reopen the project to check this attachment.");
  }
  return { files, task_ids, document_ids, ...(document_pins.length && {document_pins}) };
}

async function comment(client, d, a, options) {
  const task = d.tasks.find(t => t.id === a.taskId);
  const project = d.projects.find(p => p.id === task?.project);
  if (!project || !task) reject("Reopen this task to check the discussion.");
  const reply = d.comments?.find(m => m.id === a.replyTo && m.taskId === task.id);
  if (a.replyTo && !reply) reject("Reopen the discussion to check the reply.");
  const body = { text:a.text, audience:project.participants, ...postLinks(d,a,project.participants,project.id) };
  const row = reply ? await client.addComment(reply.discussion, { ...body,reply_to:reply.id }, options)
    : await client.startDiscussion({ ...body,kind:"task",task_id:task.id,task_version:task.record.version },options);
  const result = commentView(row,task);
  if (reply) result.parent = reply.parent || reply.id;
  return { commentId:row.id, comments:[...(d.comments || []),result] };
}

async function chat(client, d, a, options) {
  if (a.op === "post" && a.taskId && !d.posts.some(m => m.id === a.replyTo)) return comment(client,d,a,options);
  if (a.op === "read") {
    const messages = d.posts.filter(p => a.ids.includes(p.id) && !p.record.read);
    const notices = d.alerts.filter(n => a.ids.includes(n.id) && !n.read_at);
    // A combined thread can contain multiple project channels. Receipts
    // and the server's visible-id check are scoped to a single channel.
    const byChannel = new Map();
    for (const post of messages) {
      const channel = d.conversations[post.project]?.id;
      if (!channel) reject("Reopen this conversation before marking it as read.");
      if (!byChannel.has(channel)) byChannel.set(channel,[]);
      byChannel.get(channel).push(post.id);
    }
    for (const [channel, ids] of byChannel)
      for (let offset = 0; offset < ids.length; offset += 250)
        await client.readMessages(channel,{visible_ids:ids.slice(offset,offset+250)}, {signal:options.signal});
    for (let offset = 0; offset < notices.length; offset += 250)
      await client.markNotifications({visible_ids:notices.slice(offset,offset+250).map(n => n.id)}, {signal:options.signal});
    return { read: [...new Set([...d.read, ...a.ids])] };
  }
  let channel = d.conversations[a.project];
  if (!channel && a.project.startsWith("dm:")) {
    const recipient_id = a.project.slice(3).split(":").find(k => k !== d.user);
    channel = await client.getOrCreateDirect({ recipient_id }, { signal: options.signal });
  }
  if (!channel?.can_send) reject("You don’t have permission to post to this conversation.");
  const links = postLinks(d,a,channel.audience,a.taskId && a.project);
  if (a.taskId && !links.task_ids.includes(a.taskId)) links.task_ids.unshift(a.taskId);
  const mentions = mentionedUsers(a.text, channel.audience.filter(id => id !== d.user), d.people);
  await client.sendMessage(channel.id, { text: a.text, audience: channel.audience, mentions,
    reply_to: a.replyTo || a.parent || null,
    ...links }, options);
  return readChat(client, d, options.signal);
}

async function savePicture(client,d,project,a,options) {
  const {signal}=options;
  const file=d.files.find(f=>f.project===project?.id && f.id===a.file);
  const version=file?.versions[a.version-1];
  if(!version?.still)reject("Reopen a verified image in this project.");
  function assignment(input) {
    const phase=project.columns.find(col=>!col.finish && col.label===input.phase);
    if(!phase || !project.participants.includes(input.owner))reject("Choose a project member and an open phase.");
    return {owner_id:input.owner,phase_id:phase.id,due_date:input.due||null};
  }
  const items=a.items.map(({id,title,note,category,department,x,y,w,h,points,scene,hours,cost,task,create,group})=>({
    id,title,note,category,department,x,y,w,h,points,scene,task:task||null,group:!!group,
    hours:hours===""?null:hours,
    ...(project.record?.cost_access==="manage" && {cost:cost===""?null:cost}),
    ...(create && {create:assignment(create)}),
  }));
  const group=a.group && {...assignment(a.group),title:a.group.title,note:a.group.note};
  await client.savePictureBreakdown(file.id,version.id,{revision:a.revision,ledger_version:a.ledgerVersion,
    items,source:a.source,group},options);
  const [records,rows]=await Promise.all([pictureRows(client,project,d.files,signal),
    allPages(client.listTasks,{project_id:project.id},signal)]);
  const saved=rows.map(row=>taskView(row,project));
  const active=d.parts[2]==="Task" && saved.find(t=>t.id===d.parts[3]);
  if(active)await taskActivity(client,active,signal,project);
  const jobs=Object.fromEntries(saved.map(t=>[t.id,{parent:t.parent,team:t.record.type||""}]));
  return {pictures:[...d.pictures.filter(b=>b.project!==project.id),...records],
    tasks:[...d.tasks.filter(t=>t.project!==project.id),...saved],
    production:{...d.production,[project.id]:{...d.production[project.id],jobs}},
    workspace:projectPlans(d.workspace,saved)};
}

export async function commit(client, d, a, { request, signal, blob }) {
  const options = { signal, requestId: request };
  const refreshed=[];
  const task = d.tasks.find(t => t.id === a.task);
  const project = d.projects.find(p => p.id === (a.project || task?.project));
  const row = task?.record;
  let result;
  switch (a.op) {
    case "connectWork":
    case "disconnectWork":
    case "movePanel":
    case "captionPanel":
      return changeLink(client,d,project,a,options);
    case "linkTask":
      if(!row?.can_edit || task.project!==project?.id)reject("Choose an editable task in this project.");
      result=await client.editTask(row.id,{base_version:row.version,creative_pins:{
        add:[sourcePin(d,project.id,a.reference)],remove:[]}},options);
      break;
    case "picture": return savePicture(client,d,project,a,options);
    case "organization": {
      if (!a.preview || !d.viewer.admin || !a.version) reject("Open Admin to review this change.");
      return { accessReview: await client.previewAccess(proposal(d, a), options) };
    }
    case "sheetShare": {
      const {doc,person,role} = a;
      const permission = {Viewer:"view",Editor:"edit",Remove:"remove"}[role];
      if (!doc.can_share || !permission || !person) reject("Select a member and available permission.");
      const accessReview = await client.previewAccess({kind:"document.share",
        base_version:doc.policy_version, document_id:doc.id, document_version:doc.version,
        sequence:doc.sequence, person_id:person, permission},options);
      return {accessReview};
    }
    case "moduleSwitch": {
      const [[tool,enabled]] = Object.entries(a.flags);
      const accessReview = await client.previewAccess({kind:"tools.configure",project_id:project.id,
        base_version:project.policyVersion,setting:{target:"switch",tool,enabled}},options);
      return {accessReview};
    }
    case "layout": {
      const home = project || d.teams.find(t => t.id === a.division);
      const current = d.layout;
      if (!home || !current) reject("Reopen this workspace to edit its panels.");
      const available = [...current.panels];
      const panels = a.panels?.map(panel => {
        const index = available.findIndex(entry => entry.kind === panel.id);
        const prior = index < 0 ? null : available.splice(index,1)[0];
        const linked = panel.source && (panel.source.startsWith("p:") ? d.projects : d.teams)
          .find(item => item.id === panel.source.slice(2));
        if (panel.source && !linked) reject("Choose an available source or remove the unavailable panel.");
        return {id:prior?.id || crypto.randomUUID(), kind:panel.id, source_id:linked?.space || home.space,
          folded:a.folded.includes(panel.id), width:panel.wide ? "full" : "half", height:prior?.height || 240};
      }) ?? null;
      await client.saveLayout(home.space, {audience:"personal", base_version:current.version,
        shared_version:current.shared_version, panels}, options);
      const layout = await client.getLayout(home.space,{audience:"personal"},{signal});
      return panelProjection(d, home, layout);
    }
    case "capture": {
      const preview = a.correction ? await client.correctBatch(a.correction.id,{
        base_version:a.correction.version,rows:a.rows},options) :
        await client.previewBatch({kind:"task_capture",space_id:project.space,rows:a.rows},options);
      if(preview.state==="committed")return {captureIssue:null};
      if(preview.state!=="review")reject("Reopen the batch before continuing.");
      if (!preview.ready) {
        const problems = preview.rows.flatMap((r,i) => r.errors.map(e => "Row " + (i+1) + " · " + e.replaceAll("_"," ")));
        return {captureIssue:{id:preview.id,version:preview.version,project:project.id,
          message:problems.join(". ") || "Review the selected tasks and try again."}};
      }
      const committed = await client.commitBatch(preview.id, {base_version:preview.version,digest:preview.digest},
        {signal,requestId:a.commit});
      if (committed.state !== "committed") reject("Check the batch before trying again.");
      return {captureIssue:null};
    }
    case "discardCapture":
      await client.discardBatch(a.id,{base_version:a.version},options);
      return {captureIssue:null};
    case "editDraft": {
      const draft=d.workspace.drafts[a.id];
      if(!draft || draft.author!==d.user || draft.shared || draft.version!==a.version)reject("Reopen your private draft.");
      const receipt=await client.editDraft(a.id,{base_version:a.version,text:a.title,brief:a.description},options);
      return {workspace:{...d.workspace,drafts:{...d.workspace.drafts,[a.id]:{...draft,
        title:a.title,description:a.description,version:receipt.version}}}};
    }
    case "shareDraft": {
      const draft=d.workspace.drafts[a.id];
      if(!draft || !project || draft.project!==project.id || draft.author!==d.user || draft.shared)
        reject("Open your private draft again.");
      const receipt=await client.shareDraft(a.id,{base_version:a.version,project_id:project.id,audience:a.audience},options);
      return {workspace:{...d.workspace,drafts:{...d.workspace.drafts,
        [a.id]:{...draft,shared:true,version:receipt.version}}}};
    }
    case "restorePrivateDraft":
    case "draft": {
      const previous=a.op==="restorePrivateDraft"?a.draft:null;
      if(previous && (previous.author!==d.user || previous.shared || previous.project!==a.project ||
          d.workspace.drafts[previous.id]))reject("Reopen My tasks to check this draft.");
      if(a.project && !project)reject("Choose a current project.");
      const {title,description,start,due}=previous||a;
      const receipt = await client.createDraft({kind:"task",space_id:project?.space||d.general,
        start_date:start||null,due_date:due||null,text:title,brief:description,...previous?.transfer},options);
      const item = {id:receipt.draft_id, version:receipt.version, project:project?.id||"",author:d.user,shared:false,
        description,title,start:start||"",due:due||"",
        ...(previous?.transfer?{transfer:previous.transfer,plan:previous.plan}:{})};
      return {workspace:{...d.workspace,drafts:{...d.workspace.drafts,[item.id]:item}}};
    }
    case "phases": {
      const board = a.workflow;
      const phases = a.rows.map(r => {
        const old = board.phases.find(col => col.label === r.old);
        const label = r.name.trim();
        const finish = label === a.done;
        if (old?.tasks && old.finish !== finish)
          reject("Move the tasks before changing their completion status.");
        return {id:old?.id || null, label, finish, color:old?.color || "#567491"};
      });
      if (!a.done || phases.length < 2 || phases.some(col => !col.label))
        reject("Name at least two phases and select one completion phase.");
      const remap = board.phases.filter(col => col.tasks && !phases.some(item => item.id === col.id)).map(col => {
        const destination_index = phases.findIndex(item => item.label === a.move[col.label]);
        if (destination_index === -1 || phases[destination_index].finish !== col.finish)
          reject("Choose a destination with the same completion status for " + col.label + ".");
        return {source:col.id, destination_index};
      });
      await client.saveWorkflow(project.id, { base_version:board.version, occupancy:board.occupancy, phases, remap }, options);
      return {};
    }
    case "journal": {
      const base_version = d.finance.version;
      if (a.export) {
        const job = await client.exportCashbook({ base_version, format: "csv", ...a.export,
          current_password: a.password }, options);
        return { cashExport: job };
      }
      if (a.void)
        await client.voidCashEntry(a.void, { base_version, reason: a.reason, current_password: a.password }, options);
      else
        await client.postCashEntry({ base_version, kind: a.kind, category: a.category, note: a.note,
          entry_date: a.date, amount: a.amount }, options);
      return { finance: await readCashbook(client, signal) };
    }
    case "module":
    case "board": {
      const change = a.change;
      if (change?.action === "link") {
        const file=d.catalog.files[change.id];
        const target=d.projects.find(p=>"p:"+p.id===change.scope);
        if (file?.owner!==d.user || (!target && change.scope!=="General")) reject("Choose an available file and project.");
        const saved=await client.setDocumentProject(file.id,{
          base_version:change.version,project_id:target?.id || null,
        },options);
        const catalog={files:{...d.catalog.files}};
        documents({...d,catalog},[saved]);
        return {catalog};
      }
      if (change && change.action !== "new") reject("Use the protected sharing review for this change.");
      const file = change?.file || a.destination;
      if (!file || (!project && file.scope !== "General") ||
          (project && file.space !== "p:" + project.id))
        reject("Select General or the destination project.");
      const parent_id=file.parent || undefined;
      const kind = { "Mood board":"mood", Moodboard:"mood", Sheets:"sheet", Script:"script", Word:"word", Slides:"slides", Storyboard:"story", Edit:"cut" }[file.tool];
      const title = file.name || a.name;
      let rows;
      if (kind) rows = [await client.createDocument(project?.space || d.general, { kind, title, parent_id }, options)];
      else if (["Cutroom","SceneFlow"].includes(file.tool)) {
        const flow = file.tool === "SceneFlow";
        const family=flow?"flow":"writer";
        const tabs=project && (project.tabs || (await client.getTools(project.id,{},{signal})).tabs);
        const slots=(flow?["story","edit"]:["write","word","sheets","slides","mood"]).filter(slot=>
          !project || tabs.some(g=>g.tab===family+"/"+slot && g.level==="edit" && g.create_module));
        if (!slots.length) reject("Creating a group requires permission to create a file in this tool.");
        const group = await client.createGroup(project?.space || d.general,{title,kind:family,slots,parent_id},options);
        rows = group.documents;
      } else reject("This type of creative file is not yet connected.");
      const catalog = { files: { ...d.catalog.files } }, boards = [...d.boards], spaces = { ...d.spaces };
      if (project) {
        const scope = "p:" + project.id;
        const entries=await directoryEntries(client,project.space,signal,d.boards);
        spaces[scope] = { ...spaces[scope], entries };
      }
      documents({ ...d, catalog, boards, spaces }, rows);
      return { catalog, boards, spaces, fileId: rows[0]?.id };
    }
    case "useAsset": {
      const item = d.library.find(asset => asset.id === a.asset)?.record;
      if (!project || !item || item.space_id === project.space) reject("Choose a different project for this reference.");
      const linked = await client.linkResource(project.space, {
        item_id:item.id, item_version:item.version, usage:"reference" }, options);
      return { refs:[...d.refs, {project:project.id, asset:linked.id}] };
    }
    case "savePlan":
    case "askReview":
    case "decideTicket":
      if (!row) reject("Reopen this task.");
      result=await saveProduction(client,d,task,a,options);
      break;
    case "desk":
      if (a.changes.length === 1 && ["saved","favorites","reactions","rules","routes"].includes(a.changes[0][0]))
        return messageSetting(client,d,a.changes[0],options);
      return savePersonal(client, d, a.changes, options);
    case "planWork": {
      if (!a.review)
        return { productionReview:await client.previewProductionWork(productionProposal(d,a.work),options) };
      await client.commitProductionWork(a.review.review_id,{base_version:a.review.base_version},options);
      const tasks=[],pictures=[];
      for (const p of d.projectScope) {
        if (d.pictures.some(b=>b.project===p.id)) pictures.push(...await pictureRows(client,p,d.files,signal));
        const rows=await allPages(client.listTasks,{project_id:p.id},signal);
        tasks.push(...rows.map(row=>taskView(row,p)));
      }
      const next=await productionItems(client,{...d,tasks},signal);
      return { ...next,pictures,productionReview:null,workspace:projectPlans(d.workspace,next.tasks,true),
        taskReferences:Object.fromEntries(tasks.map(task=>[task.id,extraReferences(task.record,d.taskReferences?.[task.id]?.filter(r=>r.connection))])) };
    }
    case "prefs": {
      if (a.value.recent) {
        await client.recordRecent({ kind: "project", id: a.value.recent[0] }, options);
        return { prefs: { ...d.prefs, recent: a.value.recent } };
      }
      const preferences = await client.savePreferences({ surface: "home",
        base_version: d.preferences.version, settings: { ...d.preferences.settings, ...a.value } }, options);
      return { preferences, prefs: { ...d.prefs, ...preferences.settings },
        workspace:{...d.workspace,columns:preferences.settings.sheetColumns,filters:preferences.settings.sheetFilters} };
    }
    case "reviewPlan":
      return decidePlan(client,d,a,options);
    case "performance":
      return saveScore(client,d,a,options);
    case "profile": {
      const profile = await client.editProfile({ base_version: d.profile.version,
        display_name: a.name, introduction: a.bio }, options);
      return { profile, people: { ...d.people, [d.user]: { ...d.people[d.user],
        name: profile.display_name, bio: profile.introduction } } };
    }
    case "previewUndo":
      if(!row?.can_edit || !task.history.some(h=>h.undoRequest && h.undoRequest===a.original))
        reject("Reopen task history to check the latest edit.");
      return {undoReview:await client.previewUndo({kind:"task_fields",task_id:row.id,
        original_request_id:a.original,base_version:row.version},options)};
    case "task":
      result = await saveTask(client, d, a, project, task, options, refreshed);
      break;
    case "move":
      result = await move(client, d, project, task, a.phase, options, refreshed);
      break;
    case "dependencies": {
      const required=new Set([...row.predecessor_ids,...a.before,row.parent_id,a.parent].filter(Boolean));
      const expected=d.tasks.filter(t=>required.has(t.id) && t.project===task.project).map(t=>({id:t.id,version:t.record.version}));
      if(required.size!==expected.length || row.version!==a.version)reject("Reopen the task to check its relationships.");
      result=await client.setTaskLinks(task.id,{base_version:a.version,parent_id:a.parent || null,
        predecessor_ids:a.before,expected},options);
      break;
    }
    case "commentAction": {
      const m=d.comments.find(m=>m.id===a.comment && m.taskId===task.id);
      if(!m || m.record.version!==a.version)reject("Review the latest comment before changing it.");
      let changed;
      if(a.publish) {
        const channel=d.conversations[task.project];
        if(!channel || a.taskVersion!==row.version || a.audience.join()!==channel.audience.join())
          reject("The audience or task changed. Review the publication again.");
        changed=await client.publishComment(a.comment,{base_version:a.version,conversation_id:channel.id,
          audience:a.audience,task_version:a.taskVersion},options);
      } else changed=await client.resolveComment(a.comment,{base_version:a.version,resolved:a.resolved},options);
      return {comments:d.comments.map(c=>c.id===a.comment ? {...commentView(changed,task),parent:m.parent} : c)};
    }
    case "check": {
      const item = row.checklist[a.index];
      if(a.item && (item?.id!==a.item || row.checklist_version!==a.version))reject("Review the updated checklist.");
      if(a.remove) {
        if(!item || item.version!==a.itemVersion) reject("Review the updated item.");
        result=await client.removeChecklistItem(task.id,item.id,{base_version:a.itemVersion},options);
        break;
      }
      if(a.step) {
        const item_ids=row.checklist.map(r=>r.id);
        const other=a.index+a.step;
        if(!item_ids[other])reject("Review the updated checklist.");
        [item_ids[a.index],item_ids[other]]=[item_ids[other],item_ids[a.index]];
        result=await client.orderChecklist(task.id,{base_version:a.version,item_ids},options);
        break;
      }
      result = item ? await client.editChecklistItem(task.id, item.id, { base_version: item.version, checked: a.done }, options)
        : await client.addChecklistItem(task.id, { base_version: row.checklist_version, label: a.text }, options);
      break;
    }
    case "reschedule": {
      if (!row || !a.due) reject("Select a task and deadline.");
      result=await client.rescheduleTask(row.id,{
        base_version:row.version, start_date:row.start_date, due_date:row.due_date,
        proposed_start:a.start || null, proposed_due:a.due,
      },options);
      break;
    }
    case "extension": {
      const before = { base_version: row.version, start_date: row.start_date, due_date: row.due_date };
      const extension = row.extension;
      if (a.requestId !== extension?.id) reject("This request has changed. Reopen the task to see its current status.");
      const dates = {...before,proposed_due:a.to,reason:a.reason,
        ...(Object.hasOwn(a,"proposedStart") ? {proposed_start:a.proposedStart} : {})};
      if (a.status === "Requested")
        result = await client.requestExtension(row.id, dates, options);
      else if (a.status === "Withdrawn")
        result = await client.withdrawExtension(extension.id, { base_version: row.version, request_version: extension.version }, options);
      else if (extension)
        result = await client.decideExtension(extension.id, { ...before, request_version: extension.version,
          decision: a.status === "Approved" ? "approve" : "decline", response: a.reason?.trim() || null }, options);
      else result = await client.rescheduleTask(row.id, dates, options);
      break;
    }
    case "review": {
      if (!row.owner_id || !row.due_date) reject("Set an owner and a due date before delivery.");
      if (a.take) reject("Use the take review for this delivery.");
      const submitted = a.status !== "Submitted" && task.deliveries?.find(r => r.id === row.round_id)?.record;
      if (a.status !== "Submitted" && (!submitted || a.round !== row.round_id)) reject("Reopen this delivery before deciding.");
      const version = d.files.find(f => f.id === a.file && f.project === task.project)?.versions[a.version - 1];
      if (!submitted && a.file && !version) reject("Reopen the project file and select a saved revision.");
      const before = { base_version: row.version, owner_id: row.owner_id, due_date: row.due_date,
        file_id: submitted ? submitted.file_id : a.file || null, version_id: submitted ? submitted.version_id : version?.id || null };
      result = a.status === "Submitted" ? await client.submitDelivery(task.id, { ...before, note: a.note }, options)
        : await client.decideDelivery(row.round_id, { ...before, decision: a.status === "Approved" ? "approve" : "return",
          feedback: a.note, ...(a.due ? {revised_due:a.due} : {}) }, options);
      break;
    }
    case "messageRevision": {
      const current=d.posts.find(p=>p.id===a.id && p.author===d.user && !p.record.retracted);
      if(!current || current.record.version!==a.version)reject("The message changed. Reopen it before saving.");
      if (a.withdraw) await client.retractMessage(a.id,{reason:a.text,base_version:a.version},options);
      else await client.editMessage(a.id,{text:a.text,base_version:a.version},options);
      return readChat(client,d,signal);
    }
    case "alertMode": {
      const setting=d.postOptions.alertSetting;
      if(!setting || d.conversations[a.target]?.id!==setting.conversation_id)reject("Reopen the conversation.");
      const next=await client.saveAlertSettings({conversation_id:setting.conversation_id,base_version:setting.version,mode:a.mode},options);
      return {postOptions:{...d.postOptions,alertSetting:next}};
    }
    case "dismissNotification":
      await client.dismissNotification(a.id,options);
      return {alerts:d.alerts.filter(n=>n.id!==a.id)};
    case "post":
    case "read":
      return chat(client, d, a, options);
    case "upload": {
      const delivery = a.delivery && d.tasks.find(t => t.id === a.delivery.task);
      if (a.delivery && (!delivery?.owner || !delivery.due)) reject("Set an owner and a due date before delivery.");
      const published = await upload(client, d, a, project, blob, options);
      if (!a.delivery) return published;
      const file = published.files.find(f => f.id === published.transfer.file_id);
      try {
        const review = await commit(client,{...d,...published},{op:"review",...a.delivery,status:"Submitted",
          file:file.id, version:file.versions.findIndex(v => v.id === published.transfer.version_id) + 1},
          {signal,request:crypto.randomUUID()});
        return { ...published,...review };
      } catch {
        reject("File saved. Reopen the task to check delivery status before trying again.");
      }
      break;
    }
    case "uploadEvidence": {
      const evidence=await upload(client,d,{privateEvidence:true},null,blob,options,true);
      if(!evidence.version_id || evidence.attached)reject("Choose available private evidence.");
      return {lastEvidence:evidence};
    }
    case "reportPreview": {
      const details = { kind: a.type, date: a.date, reason: a.reason, evidence_versions:a.evidence || [] };
      if (a.task && ["Equipment","Bug report"].includes(a.type))details.task_id=a.task;
      if (a.type === "Leave") Object.assign(details, { end: a.end, leave_type: a.leaveType });
      if (a.type === "Early leave") details.time = a.time;
      if (a.type === "Equipment") details.equipment = a.equipment;
      if (a.type === "Bug report") Object.assign(details, { system: a.system, summary: a.summary });
      return { caseReview: await client.previewCase(details, options) };
    }
    case "decision": {
      const record = d.reports.find(r => r.id === a.id)?.record;
      const action = ({ "In review": "start", Approved: "approve", Declined: "decline",
        Withdrawn: "withdraw", Escalated: "escalate", Resolved: "resolve", Reopened: "reopen",
        "Needs information": "ask", Resubmitted: "answer" })[a.status];
      if (!record?.actions.includes(action)) reject("Reopen this request to check available actions.");
      const body = { action, base_version: record.version };
      if (["ask", "answer"].includes(action)) await client.replyToCase(a.id, {
        ...body, text: a.note, ...(action==="answer"?{evidence_versions:a.evidence || []}:{}),
      }, options);
      else await client.transitionCase(a.id, { ...body, reason: a.note || null }, options);
      // Escalation hands the record to a different reviewer immediately.
      if(action==="escalate")return {reports:[],transferred:true};
      const saved=await client.getCase(a.id,{signal});
      return { reports:[caseView(saved)], people:{...d.people,
        [saved.reviewer_id]:d.people[saved.reviewer_id] || {name:saved.reviewer,active:true}} };
    }
    case "space": {
      const target = (a.space.startsWith("p:") ? d.projects : d.teams).find(t => t.id === a.space.slice(2));
      const scope = d.spaces[a.space], v = a.value;
      const updateSpace = patch => ({spaces:{...d.spaces,[a.space]:{...scope,...patch}}});
      if(a.action==="group" || a.action==="removeGroup"){
        if(!scope?.manage || !scope.policyVersion)reject("Reopen People to check access.");
        const remove=a.action==="removeGroup";
        if(remove && !v.id)reject("Open the team before removing it.");
        const details=remove ? null : {
          name:v.name.trim(),symbol:v.symbol.trim(),description:v.description.trim(),
          visible:v.visible,lead:v.lead || null,
          seats:v.members.map(person_id=>{
            const role=v.roles[person_id];
            const preset=role.preset || "Use module settings";
            return {person_id,title:role.title || "",preset,writer:role.writer || "View",flow:role.flow || "View",
              tabs:preset==="Custom" ? role.tabs || [] : []};
          }),
        };
        return {accessReview:await client.previewAccess({
          kind:"space.team",space_id:target.space,base_version:scope.policyVersion,team_id:v.id || null,details,
        },options)};
      }
      if(a.action==="settings" && a.space.startsWith("d:")){
        if(!scope?.manage || !v.version)reject("Reopen Division settings to check access.");
        await client.saveDivisionDetails(target.id,{
          base_version:v.version,policy_version:v.policyVersion,
          symbol:v.symbol.trim(),code:v.code.trim(),color:v.color || null,
          supervisor_id:v.supervisor || null,description:v.description.trim(),show_score:v.showScore,
          ...(v.cover!==scope.settings.cover ? {cover_id:v.cover || null}:{}),
        },options);
        const current=await client.getDivision(target.id,{signal});
        return updateSpace({settings:{...scope.settings,...divisionSettings(current)}});
      }
      if(a.action==="shift" || a.action==="staffNote"){
        if(!target || !a.space.startsWith("d:") || !scope.canPlan)
          reject("Only a current division lead can make this change.");
        if(a.action==="staffNote"){
          await client.addStaffNote(target.id,v.person,{text:v.text.trim(),day:d.day},options);
          return updateSpace(await memberPlanning(client,target.id,v.person,signal));
        }
        const plan=a.plan;
        if(plan?.division!==target.id)reject("Reopen the selected week.");
        await client.saveShiftPlan(target.id,plan.week,{
          base_version:plan.version,policy_version:plan.policy,state:a.draft?"draft":"published",
          rows:proposedWeek(plan,v),
        },options);
        return {shiftRevision:(d.shiftRevision || 0)+1};
      }
      if (a.action === "order") {
        if (!scope.peopleVersion) reject("Open People to change the order.");
        const saved = await client.orderPeople(target.space, {base_version:scope.peopleVersion, person_ids:v.order},options);
        return updateSpace({order:v.order,peopleVersion:saved.version});
      }
      if (a.action === "chart") {
        const prior = scope.chartRecord;
        if (!prior?.can_edit) reject("Open the editable org chart before saving.");
        const saved = new Set(prior.nodes.map(n=>n.position_id).filter(Boolean));
        const ids = new Map(v.nodes.map(n=>[n.id,saved.has(n.id) ? n.id : crypto.randomUUID()]));
        if(v.nodes.some(n=>!n.title.trim() && !n.person))
          reject("Name each vacant position before saving.");
        const nodes=v.nodes.map(n=>({position_id:ids.get(n.id),person_id:n.person || null,
          title:n.person && n.title===d.people[n.person]?.name ? null : n.title.trim() || null,
          x:n.x,y:n.y,role:n.role || "",links:n.links.map(id=>ids.get(id))}));
        await client.saveOrgChart(target.space,{base_version:prior.version,policy_version:prior.policy_version,nodes},options);
        return updateSpace(chartView(d, await client.getOrgChart(target.space,{signal})));
      }
      const existing = scope.entries.find(r => r.id === v.id)?.record;
      if (v.id && (!existing || (v.version && v.version !== existing.version)))
        reject("This item changed. Reopen it before saving.");
      if (a.action === "share" && existing) {
        const accessReview=await client.previewAccess({kind:"directory.grant",base_version:existing.policy_version,
          space_id:target.space,entry_id:existing.id,entry_version:existing.version,
          person_id:v.person,level:v.level.toLowerCase(),
          upload:existing.kind==="folder" && v.level!=="Inherit" && !!v.upload,
          create_module:existing.kind==="folder" && v.level!=="Inherit" && !!v.create,
        },options);
        return {accessReview};
      }
      if (a.action==="comment" && existing)
        await client.commentOnEntry(existing.id,{text:v.text.trim()},options);
      else if (a.action === "remove" && existing)
        await client.recycleItem(target.space, { base_version: existing.version, kind: existing.kind, id: existing.id,
          reason: "Removed from directory" }, options);
      else if (a.action === "entry") {
        const kind = ({ Folder: "folder", Note: "note", Link: "url", Task: "task", Module: "document", File: "file" })[v.kind];
        const fields = { name: v.name, ...(kind === "note" ? { body: v.text || "" } : {}),
          ...(kind === "url" ? { url: v.url } : {}) };
        if (existing && (v.parent || null) !== existing.parent_id) {
          const changed = kind && (fields.name !== existing.name ||
            (kind === "note" && fields.body !== existing.body) ||
            (kind === "url" && fields.url !== existing.url));
          const first=scope.entries.find(e=>e.parent===(v.parent||"") && e.id!==existing.id && e.record);
          await client.moveEntries(target.space, { entries: [{ id: existing.id, base_version: existing.version,
            parent_id: existing.parent_id, ...(changed ? { fields } : {}) }], destination: v.parent || null,
            after: null, before:first?.id || null }, options);
        } else if (existing && !kind) return {};
        else if (existing)
          await client.editEntry(existing.id, { ...fields, base_version: existing.version }, options);
        else if (kind)
          await client.createEntry(target.space, { ...fields, kind, parent_id: v.parent || null, target_id: v.ref || null }, options);
        else reject("This entry type is not available here.");
      } else reject("This directory change is not yet connected.");
      const entries = await directoryEntries(client, target.space, signal,d.boards);
      return { spaces: { ...d.spaces, [a.space]: { ...scope, entries } } };
    }
    case "reader": {
      if (a.action !== "sync" || !d.viewer.admin) reject("Reader changes require administrator review.");
      await client.queueReaderSync(a.reader, options);
      return {};
    }
    case "wfh": {
      if (a.dir !== d.attendance.action) reject("Reopen Attendance to check your available action.");
      await client.recordWfh({ action: a.dir, base_version: d.attendance.version,
        current_id: d.attendance.current?.id || null, work_date: d.attendance.work_date }, options);
      const attendance = await client.getMyAttendance({limit:100},{signal});
      return {attendance, events:attendanceEvents(attendance)};
    }
    default:
      reject("This action is not yet connected. No changes were saved.");
  }
  const saved = taskView(result, project);
  if (a.requestKey) saved.requestKey = a.requestKey;
  if (task && d.parts[2] === "Task") await taskActivity(client,saved,signal,project);
  else saved.history = task?.history || [];
  const area=d.production?.[saved.project];
  const changed=new Map([...refreshed,saved].map(t=>[t.id,t]));
  const workspace=projectPlans(d.workspace,[...changed.values()]);
  if(a.draftId){
    workspace.drafts={...workspace.drafts};
    delete workspace.drafts[a.draftId];
  }
  const oldPins=d.taskReferences?.[saved.id]?.filter(r=>r.connection)||[];
  const pins=a.op==="linkTask" || (a.op==="task" && (oldPins.length || a.references?.some(r=>r.kind!=="File"))) ?
    await taskLinks(client,d,result,signal) : oldPins;
  return { workspace,
    ...(area ? {production:{...d.production,[saved.project]:{...area,jobs:{...area.jobs,[saved.id]:{parent:saved.parent}}}}} : {}),
    taskReferences:{...d.taskReferences,[saved.id]:extraReferences(result,pins)}, tasks: task ? d.tasks.map(t => changed.get(t.id) || t) : [...d.tasks, saved] };
}
