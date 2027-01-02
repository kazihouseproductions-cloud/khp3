import {test} from "node:test";
import assert from "node:assert/strict";
import {planHistory,planView,projectPlans,reopenAncestors,saveProduction,planChanges} from "./connected/task-plans.mjs";

function current(fields={}) {
  return planView({id:"work",project:"film",record:{version:"7",owner_id:"lead",helper_ids:["helper"],
    contributors:["artist"],stage:"Layout",progress_override:0,estimated_hours:2.5,
    predecessor_ids:["prior"],parent_id:"s1",...fields}});
}

const d={user:"member",tasks:["prior","s1","s2"].map((id,i)=>({id,record:{version:String(i+1)}}))};
test("the plan sends only changed fields and pins every existing relationship",()=>{
  const t=current();
  const draft={...t.plan,hours:"2.50",progress:"0",parent:"s2",seconds:"0",cost:"1"};
  assert.deepEqual(planChanges(d,t,{draft,reviewer:""}),{base_version:"7",footage:0,parent:{id:"s2",
    expected:[{id:"s2",version:"3"},{id:"s1",version:"2"},{id:"prior",version:"1"}]}});
  assert.deepEqual(planChanges(d,t,{draft:{...t.plan,helpers:["helper"],progress:""},reviewer:""}),
    {base_version:"7",contributors:[],progress_override:null});
  assert.throws(()=>planChanges(d,t,{draft:{...t.plan,parent:"hidden"},reviewer:""}),/project/);
});

test("a proposed stage is sent to the recipient first and a decision uses the current ticket",async()=>{
  const t=current();
  const draft={...t.plan,stage:"Ink",handoff:"member"};
  const intent=await saveProduction({createHandoff:(id,body)=>({id,...body})},d,t,
    {op:"savePlan",draft,reviewer:"",handoffNote:"Ready"});
  assert.deepEqual(intent,{id:"work",base_version:"7",stage:"Ink",recipient:"member",note:"Ready"});
  const pending=current({ticket:{kind:"handoff",id:"k",version:"3",recipient:"member",proposed:"Ink"}});
  assert.equal(pending.plan.stage,"Layout");
  const decision={op:"decideTicket",ticket:"k",approve:false,note:"Missing pages"};
  assert.deepEqual(await saveProduction({decideHandoff:(id,body)=>body},d,pending,decision),
    {base_version:"7",ticket_version:"3",decision:"decline",response:"Missing pages"});
  await assert.rejects(saveProduction({},d,pending,{...decision,ticket:"old"}),/no longer pending/);
  await assert.rejects(saveProduction({},d,pending,{...decision,note:" "}),/reason/);
});

test("typed reviews keep team proposals and brief changes separate from delivery",async()=>{
  const requestReview=(key,body)=>body;
  const send=type=>saveProduction({requestReview},d,current(),{op:"askReview",
    proposal:{type,to:"lead",value:"artist",reason:"Reason"}});
  assert.deepEqual(await send("Add a teammate"),{base_version:"7",recipient:"lead",kind:"review",
    request_type:"teammate",teammate_id:"artist",note:"Reason"});
  assert.equal((await send("Edit description")).brief,"artist");
  assert.equal((await send("Change stage")).stage,"artist");
  assert.equal((await send("Task change")).request_type,"change");
  assert.equal((await send("Final approval")).kind,"plan_final");
});

test("an inactive ticket cannot be revived from history or left actionable after a refresh",()=>{
  const pending=current({ticket:{kind:"stage",id:"active",recipient:"member",proposed:"Ink"}});
  const workspace=projectPlans({drafts:{kept:true}},[pending]);
  const saved=current({stage:"Ink"});
  planHistory(saved,[
    {action:"decideReview",accepted:{ticket_id:"active",decision:"approve",stage:"Ink"},prior:{stage:"Layout"}},
    {action:"requestReview",accepted:{ticket_id:"active",kind:"stage",proposed:"Ink"}},
    {action:"requestReview",accepted:{ticket_id:"earlier",kind:"stage",proposed:"Test"}},
  ]);
  const next=projectPlans(workspace,[saved]);
  assert.equal(next.tickets.active.status,"Approved");
  assert.equal(next.tickets.earlier.status,"Superseded");
  assert.equal(next.plans.work.history[0].from,"Layout");
  assert.equal(next.drafts,workspace.drafts);
  assert.equal(workspace.tickets.active.status,"Pending");
});

test("reopening pins completed parents in order and refuses cycles or another space",async()=>{
  const row={id:"child",space_id:"s",parent_id:"p"};
  const tasks=[{id:"p",record:{id:"p",version:"2",space_id:"s",completed_at:"yesterday",parent_id:"a"}}];
  const fetch=parent_id=>({getTask:id=>({id,space_id:"s",parent_id:id==="a" ? parent_id : null,
    completed_at:id==="g" ? "today" : null,version:"4"})});
  assert.deepEqual(await reopenAncestors(fetch("g"),tasks,row),[{id:"p",version:"2"},{id:"g",version:"4"}]);
  await assert.rejects(reopenAncestors(fetch("p"),tasks,row),/parent links/);
  await assert.rejects(reopenAncestors({getTask:id=>({id,space_id:"hidden"})},tasks,row),/unavailable/);
});
