import {test} from "node:test";
import assert from "node:assert/strict";
import {mergeWriting,writingPlan,applyWriting} from "../../portal/connected/native/writing-plan.mjs";
import {projectDirectory} from "../../portal/connected/native/crew.mjs";

const writing=(translations,values)=>({
  entries:[{id:"id",type:"Scene Heading",kind:"block",text:"INT. HALL",runs:[],info:{translations}}],
  materials:{"catalog/sheetCells":{kind:"catalog",name:"sheetCells",values}},
});
test("Independent languages and breakdown fields survive simultaneous edits",()=>{
  const old=writing({bn:"ঘর"},{a:"Lantern"});
  const mine=writing({bn:"হল"},{a:"Blue lantern"});
  const peer=writing({bn:"ঘর",de:"Saal"},{a:"Lantern",b:"Table"});
  const result=mergeWriting(old,mine,peer);
  assert.deepEqual(result.entries[0].info.translations,{bn:"হল",de:"Saal"});
  assert.deepEqual(result.materials["catalog/sheetCells"].values,{a:"Blue lantern",b:"Table"});
  for(const edit of writingPlan(peer,result))applyWriting(peer,edit);
  assert.deepEqual(writingPlan(peer,result),[]);
  assert.throws(()=>mergeWriting(old,mine,writing({bn:"ঘর"},{a:"Red lantern"})),/collaborator/);
});
test("Only project participants appear in a generated production chart",()=>{
  const d={teams:[{name:"Lighting",type:"Department",members:["a","b","c"],leads:["b"]}],
    people:{a:{name:"A"},b:{name:"B"},c:{name:"C",active:false},other:{name:"D"}}};
  const {directory,chart}=projectDirectory(d,{name:"Film",participants:["a","c","other"]});
  assert.equal(directory.some(p=>p.name==="C"),false);
  assert.equal(directory.find(p=>p.name==="B").project,false);
  assert.deepEqual(chart.parts.map(p=>p.members),[["A"],["D"]]);
  assert.equal(chart.parts[0].lead,"");
});

test("Location and camera pictures round-trip as version pins at every depth",async()=>{
  const {loadPlan,readPlan}=await import("../../portal/connected/native/location-plans.mjs");
  const {cleanFields}=await import("../../portal/connected/native/writing-plan.mjs");
  const ref={file_id:crypto.randomUUID(),version_id:crypto.randomUUID()};
  const saved={map:ref,blueprint:ref,model46:ref,point:{x:25,y:15,photo:ref},
    zones46:[{id:crypto.randomUUID(),name:"Door",x:11,y:5,photos:[ref]}],
    angles:[{id:crypto.randomUUID(),x:20,y:50,name:"A",photo:ref,photos:[ref]}]};
  const browser=loadPlan(saved);
  assert.match(browser.angles[0].photo,/^\/api\/v1\/files\//);
  assert.deepEqual(cleanFields(readPlan(browser)),saved);
  assert.throws(()=>readPlan({angles:[{photos:["data:image/png;base64,AA=="]}]}),/verified/);
  assert.throws(()=>readPlan({model46:"https://example.invalid/scan"}),/verified/);
});
