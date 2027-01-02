import test from "node:test";
import assert from "node:assert/strict";
import { readChat, taskActivity, taskUpdate, taskView } from "./connected/views.mjs";

const project = { id: "p", space: "s", columns: [{ id: "phase", label: "To do" }] };
const row = {
  id: "task", project_id: project.id, phase_id: "phase", version: "2",
  checklist: [], discussion_ids: [], priority: "normal", helper_ids: [],
  references: [{ file_id: "brief", version_id: "text", number: 1 }],
};
const data = { projects: [project], files: [{ id: "brief", versions: [{ id: "text" }] }] };
const page = rows => ({ rows });

test("an open task skips identical reads and rejects another project", async () => {
  const previous = taskView(row, project);
  assert.equal(await taskUpdate({getTask: () => structuredClone(row)}, data, previous), null);
  await assert.rejects(taskUpdate({getTask: () => ({...row, project_id: "private"})}, data, previous),
    { status: 404 });
});

test("a delivery has its own immutable file revision and only missing histories reload", async () => {
  const requests = [];
  const api = {
    getTask: () => ({...row, version:"3", delivery:"pending", round_id:"round"}),
    getTaskHistory: () => page([]),
    listDeliveries: () => page([{
      id:"round", number:1, file_id:"still", version_id:"shot1", file_number:1, state:"pending",
    }]),
    listResources: () => page([
      {id:"brief", name:"Timing.txt", head:"text"}, {id:"still", name:"Cyan.png", head:"shot2"},
    ]),
    listFileVersions(id) {
      requests.push(id);
      return page([{id:"shot2", number:2}, {id:"shot1", number:1}]);
    },
  };
  const {task, files} = await taskUpdate(api, data, taskView(row, project));
  assert.deepEqual(requests, ["still"]);
  assert.equal(task.file, "brief");
  assert.equal(task.deliveries[0].file, "still");
  assert.equal(files[0].versions[task.deliveries[0].version - 1].id, "shot1");
  assert.equal(files[0].head, "shot2");
});

test("pending authority comes from the current record even with older extension history", async () => {
  const task = taskView({...row, extension:{ id:"current", proposed_due:"2028-04-18" }}, project);
  await taskActivity({
    listDeliveries: () => page([]),
    getTaskHistory: () => page([
      {action:"requestExtension", accepted:{extension_id:"superseded"}},
      {action:"decideExtension", actor:"manager", accepted:{
        extension_id:"old", extension:"declined", response:"Keep the screening date.",
      }},
      {action:"requestExtension", actor:"member", accepted:{
        extension_id:"old", due_date:"2028-04-09", proposed_due:"2028-04-11",
      }},
    ]),
  },task);
  assert.deepEqual(task.extensions.map(item => [item.id, item.status]),
    [["old", "Declined"], ["current", "Pending"]]);
  assert.equal(task.extensions[0].decision.note, "Keep the screening date.");
  assert.equal(task.extensions[0].to, "2028-04-11");
});

test("the original history uses the correct round, extension and phase labels", async () => {
  const task = taskView(row, project);
  await taskActivity({
    listDeliveries: () => page([
      {id:"new", number:2, file_number:7, note:"Resubmitted"},
      {id:"old", number:1, file_number:3, note:"First pass", feedback:"Two more frames"},
    ]),
    getTaskHistory: () => page([
      {action:"reopenTask", accepted:{}},
      {action:"completeTask", prior:{phase_id:"phase"}, accepted:{phase_id:"done"}},
      {action:"submitDelivery", accepted:{delivery:"pending",round_id:"new"}},
      {action:"decideDelivery", accepted:{delivery:"returned",round_id:"old"}},
      {action:"submitDelivery", accepted:{delivery:"pending",round_id:"old"}},
      {action:"withdrawExtension", accepted:{extension_id:"a", extension:"withdrawn"}},
      {action:"requestExtension", accepted:{extension_id:"a",due_date:"2028-04-09",proposed_due:"2028-04-11"}},
      {action:"createTask", accepted:{}},
    ]),
  }, task, undefined, {columns:[...project.columns,{id:"done",label:"Completed"}]});
  assert.deepEqual(task.history.map(h => h.text), [
    "Reopened task", "To do → Completed", "Submitted · Delivery 2 · v7 — Resubmitted",
    "Changes requested · Delivery 1 · v3 — Two more frames",
    "Submitted · Delivery 1 · v3 — First pass", "Extension withdrawn · 2028-04-09 → 2028-04-11",
    "Requested extension · 2028-04-09 → 2028-04-11", "Created task",
  ]);
  assert.equal(task.history[0].kind, "reopenTask");
});

test("another author adds a reply without editing the task or starting another thread", async () => {
  const previous = taskView({...row, discussion_ids:["thread"], discussion_revision:"1"},project);
  const api = {
    getTask: id => id === row.id ? {...previous.record,discussion_revision:"2"} : {...row,id},
    getTaskHistory: () => page([]), listDeliveries: () => page([]),
    getDiscussion: () => page([
      {id:"root",discussion_id:"thread",text:"What changed?"},
      {id:"reply",reply_to:"root",discussion_id:"thread",text:"See v1",
        documents:[{id:"story",kind:"story"}],files:[{file_id:"preview",number:1,version_id:"first"}],
        task_ids:["child"],link_count:3},
      {id:"nested",reply_to:"reply",discussion_id:"thread",text:"",link_count:1},
    ]),
    getDocument: id => ({id,project_id:project.id,kind:"story",title:"The river"}),
    listResources: () => page([{id:"preview",name:"River.png",head:"second"}]),
    listFileVersions: () => page([{id:"second", number:2},{id:"first", number:1}]),
  };
  const change = await taskUpdate(api, {...data,tasks:[previous],boards:[]},previous);
  assert.equal(change.files[0].versions[0].id,"first");
  assert.equal(change.changes.tasks[0].id,"child");
  assert.equal(change.changes.boards[0].name,"The river");
  assert.deepEqual(change.comments[1].links,[
    {kind:"Task",id:"child"}, {kind:"File",id:"preview",version:1}, {kind:"SceneFlow",id:"story"},
  ]);
  assert.equal(change.comments[2].restricted,true);
  assert.equal(change.comments[2].parent,"root");
  assert.equal(change.comments[2].replyTo,"reply");
});

test("the active channel retains earlier roots across the 100-message boundary",async()=>{
  const project={id:"film",kind:"project",project_id:"space",audience:["a"],unread:0};
  const calls=[];
  const result=await readChat({
    listConversations:()=>page([project]),listNotifications:()=>page([]),getSubscriptions:()=>({}),
    listMessages:(key,options)=>{
      calls.push([key,options.before]);
      if (options.before) return page([{id:"open",text:"First"}]);
      return {rows:[{id:"last",reply_to:"open",thread_id:"open",text:"Last",link_count:2,
        documents:[{kind:"mood",id:"art"}]}],next_cursor:"more"};
    },
  },{parts:["Messages","space"]});
  assert.deepEqual(calls,[["film",undefined],["film","last"]]);
  assert.equal(result.posts[0].id,result.posts[1].parent);
  assert.deepEqual(result.posts[1].links,[{kind:"Moodboard",id:"art"}]);
  assert.equal(result.posts[1].restricted,true);
});
