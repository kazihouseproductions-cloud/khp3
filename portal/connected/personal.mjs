import { allPages } from "./client.mjs";
import { addDays } from "../calendar.mjs";
import { day } from "../business-date.mjs";

const fail = text => { throw Object.assign(new Error(text), { display: true }); };

export function boardView(row) {
  return { id: row.id, title: row.title, folder: row.folder, version: row.version,
    edges: row.edges.map(({a,b}) => [a,b].sort()),
    cards: row.cards.map(c => ({ id: c.id, title: c.title || "",
      kind: c.kind[0].toUpperCase() + c.kind.slice(1),
      source: c.source_id || "", parent: c.parent_id || "", date: c.day || "",
      x: c.x, y: c.y })) };
}

export function boardChange(board, next) {
  if (!next) return { action: "archive" };
  if (board.title !== next.title) return { action: "rename", title: next.title, folder: board.folder };
  const removed = board.cards.find(c => !next.cards.some(other => other.id === c.id));
  if (removed) return { action: "remove", card_id: removed.id };
  const old = new Map(board.cards.map(c => [c.id,c]));
  for (const c of next.cards) {
    if (c === old.get(c.id)) continue;
    return { action: old.has(c.id) ? "edit" : "add",
      card: { id: c.id, title: c.title, kind: c.kind.toLowerCase(),
        source_id: c.source || null, parent_id: c.parent || null,
        day: c.date || null, x: Math.round(c.x), y: Math.round(c.y) } };
  }
  const added = next.edges.length > board.edges.length;
  const [before, after] = added ? [board,next] : [next,board];
  const pair = after.edges.find(([x,y]) => !before.edges.some(([a,b]) => x === a && y === b));
  if (!pair) fail("No board change was found.");
  return { action: added ? "connect" : "disconnect", a: pair[0], b: pair[1] };
}

function boardHistory(row) {
  if (!row?.changed_at) return null;
  return {id:row.id,version:row.version,undo:row.undo_label,redo:row.redo_label,changed:row.changed_at};
}

export async function loadBoards(client, signal) {
  const index = await allPages(client.listBoards, {include_removed:true}, signal);
  const boards = {};
  let history = null;
  for (const item of index) {
    const row = item.removed ? item : await client.getBoard(item.id, {signal});
    if (!row.removed) boards[row.id] = boardView(row);
    if (row.changed_at && (!history || row.changed_at > history.changed)) history = boardHistory(row);
  }
  return {boards, boardHistory:history};
}

export function viewMarker(item, calendar, d) {
  const project = d.projects.find(p => p.space === (item.project_space_id || calendar.space_id));
  return { id: item.id, record: item, calendar: calendar.label, shared: calendar.space_id !== d.general, date: item.day,
    project: project?.id || "", time: item.wall_time?.slice(0,5) || "",
    title: item.title, remind: item.reminder_minutes != null };
}

export function scheduledShoots(events,projects) {
  const spaces=new Map(projects.map(p=>[p.space,p.id]));
  return events.flatMap(e=>{
    const project=spaces.get(e.space_id);
    if(!project||e.kind!=="shoot"||!e.document_id||!e.source_id)return [];
    const shot=e.parent_id||e.source_id,panel=e.parent_id?e.source_id:"";
    return [{id:"shoot/"+project+"/"+shot+"/"+panel,phase:"Shoot",project,shot,panel,flow:e.document_id,
      title:e.time+"–"+e.until+" · "+e.title.replace(/^Shoot · /,""),due:e.start,
      calendar:e.calendar_label||"Shooting calendar"}];
  });
}

export async function reminderWindow(client,signal) {
  const today=day();
  return client.getCalendar({start:today,end:addDays(today,2),scope:"visible",reminders_only:true},{signal});
}

export function reminderMarkers(events,d) {
  const markers={};
  for(const row of events) {
    if (!row.marker || !row.calendar_label) continue;
    markers[row.id]=viewMarker(row.marker,{space_id:row.space_id,label:row.calendar_label},d);
  }
  return markers;
}

async function dismissMarker(client,d,key,options) {
  const markers={...d.workspace.markers};
  const original=Object.values(markers).find(m=>JSON.stringify(["marker",m.id,m.date,m.time])===key);
  if (!original?.record?.occurrence_id) fail("Open the current reminder and try again.");
  const record=await client.setReminderState(original.id,{
    occurrence_id:original.record.occurrence_id,action:"dismiss",
  },options);
  markers[original.id]={...original,record};
  return {workspace:{...d.workspace,markers}};
}

export async function loadCalendar(client, d, signal) {
  const center = d.parts[0] === "Calendar" && /^\d{4}-\d\d-\d\d$/.test(d.parts[1]) &&
    !isNaN(Date.parse(d.parts[1])) ? d.parts[1] : d.day;
  const [calendars, events] = await Promise.all([
    client.listCalendars({}, { signal }),
    client.getCalendar({ start: addDays(center,-182), end: addDays(center,183), scope: "visible" }, { signal }),
  ]);
  const markers = {};
  for (const e of events) {
    if (!e.marker) continue;
    const cal = calendars.find(c => c.id === e.marker.calendar_id);
    if (cal) markers[e.marker.id] = viewMarker(e.marker, cal, d);
  }
  return { calendars, markers, events };
}

async function saveMarker(client, d, key, value, options) {
  const markers = { ...d.workspace.markers };
  const old = markers[key]?.record;
  if (old && !old.can_edit) fail("You can only view this marker.");
  if (!value) {
    await client.removeMarker(key, { base_version: old.version }, options);
    delete markers[key];
    return { workspace: { ...d.workspace, markers } };
  }
  const tag = value.project ? d.projects.find(p => p.id === value.project)?.space : null;
  if (value.project && !tag) fail("Project unavailable.");
  const label = value.calendar.trim();
  const target=!old && value.sharedId ? d.workspace.calendars?.find(c=>c.id===value.sharedId && c.can_edit && !c.archived && c.space_id!==d.general) : null;
  if(value.sharedId && !target)fail("Reopen the calendar to check sharing.");
  const shared = markers[key]?.shared;
  if (shared && (markers[key].project !== value.project || markers[key].calendar !== label))
    fail("Shared markers stay on their original calendar.");
  const destination = shared || target ? undefined : {label,project_space_id:tag};
  const fields = { destination, title: value.title.trim(), day: value.date,
    wall_time: value.time || null, zone: old?.zone || value.zone || "Asia/Dhaka",
    reminder_minutes: value.remind ? old?.reminder_minutes ?? value.minutes ?? 0 : null };
  const saved = old ?
    await client.editMarker(key, { base_version: old.version, ...fields }, options) :
    target ? await client.createMarker(target.id,fields,options) : await client.createPersonalMarker(d.general, fields, options);
  const calendar = d.workspace.calendars?.find(c=>c.id===saved.calendar_id);
  markers[saved.id] = viewMarker(saved, calendar || {label,space_id:d.general}, d);
  return { workspace: { ...d.workspace, markers } };
}

export async function savePersonal(client, d, changes, options) {
  if (changes.length !== 1) fail("This set of changes is not yet connected.");
  const [[kind, key, value]] = changes;
  if (kind === "drafts" && value === null) {
    const drafts = {...d.workspace.drafts};
    if (!drafts[key]) fail("Draft unavailable.");
    await client.discardDraft(key, {base_version:drafts[key].version}, options);
    delete drafts[key];
    return {workspace:{...d.workspace,drafts}};
  }
  if (kind === "votes") {
    const [fileId, index] = key.split("/");
    const file = d.files.find(f => f.id === fileId);
    const version = file?.versions[Number(index) - 1];
    if (!version?.id) fail("Reopen the comparison to check the file revision.");
    const result = await client.setFileVote(file.id, version.id, {choice:value ? "vote" : null}, options);
    const files = d.files.map(f => f !== file ? f : { ...f,
      versions:f.versions.map(v => v !== version ? v : {...v, voted:result.voted, votes:result.votes}) });
    return { files, workspace:{ ...d.workspace,
      votes:{...d.workspace.votes, [key]:result.voted},
      voteCounts:{...d.workspace.voteCounts, [key]:result.votes} } };
  }
  if (kind === "dismissed" && key.startsWith('["marker",')) return dismissMarker(client,d,key,options);
  if (kind === "dismissed") {
    const [type,id] = key.split("/");
    if (!["handoff","request","decision","watch"].includes(type) || !id || !value)
      fail("Reopen the alert and try again.");
    const settings=d.preferences.settings;
    const prior=(settings.dismissed || []).filter(item=>item.kind+"/"+item.id!==key);
    const preferences=await client.savePreferences({
      surface:"home",base_version:d.preferences.version,
      settings:{...settings,dismissed:[...prior.slice(-499),{kind:type,id}]},
    },options);
    const dismissed=Object.fromEntries(preferences.settings.dismissed.map(item=>[item.kind+"/"+item.id,true]));
    return {preferences,workspace:{...d.workspace,dismissed}};
  }
  if (kind === "markers") return saveMarker(client, d, key, value, options);
  const boards = {...d.workspace.boards};
  const board = boards[key];
  let saved;
  if (kind === "boardHistory") {
    const history = d.workspace.boardHistory;
    if (history?.id !== key || !["undo","redo"].includes(value) || !history[value])
      fail("Reopen Personal boards to check your latest change.");
    saved = await client.editBoard(key, {base_version:history.version,change:{action:value}},options);
  } else if (kind === "boards") {
    if (!board && (!value || value.version)) fail("This board is unavailable.");
    saved = board ?
      await client.editBoard(key, { base_version:board.version,change:boardChange(board,value) },options) :
      await client.createBoard({title:value.title},options);
  } else fail("This action is not yet connected. No changes were saved.");
  if (saved.removed) delete boards[saved.id];
  else boards[saved.id] = boardView(saved);
  return {boardId:saved.id,workspace:{...d.workspace,boards,boardHistory:boardHistory(saved)}};
}
