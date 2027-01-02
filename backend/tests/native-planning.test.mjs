import {test} from "node:test";
import assert from "node:assert/strict";
import {addressed,momentLink,timeTools} from "../../portal/connected/native/time-links.mjs";
import {studioSelection} from "../../portal/studio/routes.mjs";
import {shotProposal} from "../../portal/connected/native/shot-work.mjs";
import {storePlan,restorePlan} from "../../portal/connected/native/story-plan.mjs";

test("Moment and range deep links reopen one saved clip, with no media URL or title",()=>{
  const route=momentLink({id:"cut",project_id:"set"},{id:"clip",name:"Private",at:1.25,rangeStart:.5,rangeEnd:2.5});
  assert.match(route,/^#\/SceneFlow\/set\/cut\/~[A-Za-z0-9_-]+$/);
  assert.deepEqual(Object.fromEntries(studioSelection(route.split("/").at(-1))),{
    mode:"view",source:"clip",at:"1.25",from:"0.5",to:"2.5",anchor:"moment",
  });
  for(const bad of [{at:Infinity},{at:-1},{at:1,rangeStart:2,rangeEnd:3}]){
    assert.throws(()=>momentLink({id:"cut",project_id:"set"},{id:"clip",...bad}));
  }
});

test("Personal moment links use the private module and require a saved cut",()=>{
  const target={id:"clip",at:1.25};
  const route=momentLink({id:"saved"},target);
  assert.ok(route.startsWith("#/Module/saved/View/~"));
  assert.deepEqual(Object.fromEntries(studioSelection(route.split("/").at(-1))),{
    mode:"view",source:"clip",at:"1.25",anchor:"moment",
  });
  assert.throws(()=>momentLink({},target));
});

test("Timecode sharing never sends when a thread is missing, ambiguous or revoked",async()=>{
  const teams=["Project Messages","Team · Art [a]"];
  assert.deepEqual(addressed("Review #Team · Art [a] now",teams),{name:teams[1],body:"Review now"});
  assert.deepEqual(addressed("Frame#1",teams),{body:"Frame#1"});
  for(const bad of ["#Missing","#Project Messages #Team · Art [a]","#Project Messages Extra #Lost"])
    assert.throws(()=>addressed(bad,teams));
  const tools=timeTools({doc:{id:"cut",project_id:"set",can_post:false},q:{discussionChannels:()=>teams},
    signal:new AbortController().signal,selection:new URLSearchParams()});
  assert.deepEqual(tools.destinations(),[]);
  await assert.rejects(()=>tools.sendMoment({id:"clip",at:1},"Check #Project Messages"),/available/);
});

test("Shot forms resolve an open phase and one visible owner before review",()=>{
  const d={user:"a",people:{a:{name:"Kim"},b:{name:"Jo"}}};
  const project={participants:["a","b"],columns:[{label:"Prep",id:"prep"},{label:"Completed",finish:true}]};
  const params={d,project,doc:{id:"story",version:"12",can_schedule:true},revision_id:"checkpoint",policy_version:"3"};
  const row={key:"shot",name:"Shot 1",stage:"Prep",owner:"Jo",due:"2027-09-01"};
  const batch=shotProposal([row],params);
  assert.equal(batch.items[0].change.owner_id,"b");
  assert.equal(batch.items[0].revision_id,"checkpoint");
  assert.equal(batch.items[0].change.phase_id,"prep");
  assert.throws(()=>shotProposal([{...row,stage:"Completed"}],params));
  assert.throws(()=>shotProposal([row],{...params,doc:{can_schedule:false}}));
  d.people.a.name="Jo";
  assert.throws(()=>shotProposal([row],params));
});

test("Detached coverage keeps shot settings, schedules, camera position and scoped gallery media",()=>{
  const file=crypto.randomUUID(),version=crypto.randomUUID();
  const url="/api/v1/files/"+file+"/versions/"+version+"/content";
  const data={shots:[{id:crypto.randomUUID(),scene:"2",shootStart:0,shootMinutes:20,plan62:{owner:"Kim"},
    angle42:{mapKey:"A",kind:"angle",id:crypto.randomUUID(),name:"North",owner:"Location"},
    panels:[{id:crypto.randomUUID(),image:url,duration:1.5,cameraA:{x:12}}]}],
    scenePlans51:{A:{blueprint:url}},fps:24};
  const saved=storePlan(data);
  assert.ok(!JSON.stringify(saved).includes("/api/"));
  const copy=restorePlan(saved);
  assert.equal(copy.shots[0].panels[0].image,url);
  assert.equal(copy.shots[0].shootStart,0);
  assert.equal(copy.shots[0].panels[0].duration,1.5);
  assert.equal(copy.shots[0].panels[0].cameraA.x,12);
  assert.deepEqual(storePlan(copy),saved);
});

import {pictureProposal} from "../../portal/connected/native/picture-work.mjs";

test("Picture plans keep separate sources, routes and hours without posting a ledger amount",()=>{
  const project={id:"here",participants:["p","q"]};
  const d={user:"p",people:{p:{name:"Mina"},q:{name:"Sam"}}};
  const q={routes61:()=>({divisions:["Sets"],teams:[{value:"Grip"}]}),workSource:key=>"id-"+key};
  const params={project,d,q,doc:{can_schedule:true},links:{primary:key=>key==="id-door"},
    pin:{revision_id:"saved",base_version:"2",document_id:"book"},group:"Stage",
    parent:{name:"Stage",route:"Sets",who:"Sam",due:"2027-12-01"},policy_version:"25"};
  const a={name:"Door",key:"door",who:"Mina",dept:"Props",route:"Grip",cost:"115.00",hours:"1.5"};
  const b={name:"Chair",key:"chair",who:"Sam",dept:"Props",route:"Sets",hours:"0"};
  const plan=pictureProposal([a,b,b],params);
  assert.deepEqual(plan.items.map(t=>[t.source_id,t.change.owner_id,t.estimated_hours,t.department,t.change.relation]),[
    ["id-door","p",1.5,"Grip","related"],["id-chair","q",0,"Sets","primary"],["id-chair","q",0,"Sets","related"],
  ]);
  assert.equal(plan.scene_plan.parent_owner_id,"q");
  assert.equal(plan.scene_plan.parent_due,"2027-12-01");
  assert.ok(!JSON.stringify(plan).includes("115.00"));
  assert.equal(pictureProposal([{...a,taskOnly60:true,id:"123"}],params).items[0].source_id,"id-picture59/123");
  for(const invalid of [{route:"Other"},{project62:"elsewhere"},{hours:"-1"},{who:"None"}])
    assert.throws(()=>pictureProposal([{...a,...invalid}],params));
  assert.throws(()=>pictureProposal([b],{...params,doc:{can_schedule:false}}));
});
