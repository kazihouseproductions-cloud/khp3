import {feedbackBatch} from "./connected/native/feedback-batch.mjs";
import {projectFeedback,reviewChanges,workDirectory} from "./connected/native/work-directory.mjs";
import {cutReview,reviewAnchor,reviewPlacement} from "./connected/native/frame-feedback.mjs";
import {displaySheet,sheetSession} from "./connected/sheet-session.mjs";
import {syncCoverage} from "./studio/coverage.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {applyWriting,writingPlan,mergeWriting} from "./connected/native/writing-plan.mjs";
import {callPlan} from "./connected/native/call-plan.mjs";
import {scheduledShoots} from "./connected/personal.mjs";
import {storyPlan,storePlan,restorePlan} from "./connected/native/story-plan.mjs";
import {applySequence,shareTake} from "./connected/native/sequence-plan.mjs";
import {applyLayers,cutPlan,timeline,timelineActivity} from "./connected/native/cut-plan.mjs";
import {moodPlan} from "./connected/native/mood-plan.mjs";
import {liveDocument,writingDocument} from "./connected/native/live-document.mjs";
import {version,picture,panelFields} from "./connected/native/media.mjs";
import {applyStoryEdit} from "./connected/story-edits.mjs";
import {validatedQueue} from "./connected/sheet-journal.mjs";

const uuid=()=>crypto.randomUUID();
function recover(base,edit){
  return validatedQueue({generation:1,changes:[{changeId:uuid(),baseSequence:0,edit}]},1,0,base)[0].edit;
}

test("Cutroom reconciles changed paragraphs and keeps stable neighboring IDs",()=>{
  const old=["one","two","three"].map(insert=>({kind:"paragraph",id:uuid(),runs:[{insert}]}));
  const content={format:"word/1",entries:structuredClone(old)};
  const next=structuredClone(old);
  next[1].runs[0].attributes={bold:true};
  next[1].align="center";
  const [edit]=writingPlan(content,next);
  assert.equal(edit.after,old[0].id);
  assert.equal(edit.before,old[2].id);
  assert.deepEqual(edit.remove,[old[1].id]);
  assert.deepEqual(recover(content,edit),edit);
  assert.throws(()=>recover(content,{...edit,entries:[{...next[1],runs:[{insert:"x",attributes:{html:true}}]}]}));
  applyWriting(content,edit);
  assert.deepEqual(content.entries,next);
  assert.deepEqual(writingPlan(content,next),[]);
  applyWriting(content,{...edit,after:uuid(),entries:[]});
  assert.deepEqual(content.entries,next);
});

test("Storyboard creates a shot, preserves frame counts and orders surviving panels",()=>{
  const board={format:"story/1",shots:[],fps:24};
  const shot={id:uuid(),scene:"3",action:"Walk",panels:[{id:uuid(),duration:31/24},{id:uuid(),duration:2}]};
  for(const edit of storyPlan(board,{shots:[shot]})) applyStoryEdit(board,recover(board,edit));
  assert.equal(board.shots[0].direction.action,"Walk");
  assert.deepEqual(board.shots[0].panels.map(p=>p.frames),[31,48]);
  assert.deepEqual(storyPlan(board,{shots:[shot]}),[]);
  shot.panels.shift();
  for(const edit of storyPlan(board,{shots:[shot]})) applyStoryEdit(board,recover(board,edit));
  assert.deepEqual(board.shots[0].panels.map(p=>p.frames),[48]);
  for(const edit of storyPlan(board,{shots:[]})) applyStoryEdit(board,recover(board,edit));
  assert.equal(board.shots.length,0);
  assert.equal(board.started,true);
});

test("SceneFlow imports only version-pinned media and tracks transform changes",()=>{
  const clip={id:uuid(),label:"1_1",visible:true,track:0,start:2,active:null,takes:[],details:{length:96,spec:{scale:115}}};
  const current={format:"cut/1",clips:[clip],fps:24};
  const project=timeline(current,"Edit",picture);
  assert.equal(project.clips[0].length,4);
  assert.deepEqual(cutPlan(current,{project}),[]);
  project.workspaceSettings.clipSpecs["main:"+clip.id]={scale:117};
  const [edit]=cutPlan(current,{project});
  assert.equal(edit.details.spec.scale,117);
  assert.equal(recover(current,{...edit,version:5}).version,5);
  const pin={file_id:uuid(),version_id:uuid()};
  assert.deepEqual(version(picture(pin)),pin);
  assert.throws(()=>version("https://example.invalid"+picture(pin)));
  project.clips[0].versions.push({id:uuid(),mediaId:picture(pin),duration:4});
  const take=cutPlan(current,{project}).find(x=>x.operation==="take.append");
  assert.equal(take.end,96);
});

test("Mood Board disconnects a source before removing its note",()=>{
  const rectangle={x:200,y:152,width:214,height:180};
  const a=uuid(),b=uuid();
  const nodes=[{id:a,kind:"text",text:"source",rectangle,sources:[]},{id:b,kind:"generator",sources:[a],rectangle}];
  const edits=moodPlan({nodes},{cards:[nodes[1]],links:[]});
  assert.deepEqual(edits.map(e=>e.operation),["mood.connect","mood.remove"]);
});

test("Native edits stop at a peer revision and refresh only a clean document",async()=>{
  let sequence=0,calls=0;
  const session={current:{snapshot:()=>({sequence,content:{}}),submit:async()=>{calls++;sequence+=2;}}};
  const state=liveDocument(session,{sequence},()=>[{operation:"shot.description"},{operation:"shot.description"}]);
  await assert.rejects(state.commit({}),/collaborator/);
  assert.equal(calls,1);
  let refresh=0;
  state.refresh=()=>refresh++;
  state.dirty=true;state.received({sequence});assert.equal(refresh,0);
  state.dirty=false;state.received({sequence});assert.equal(refresh,1);
});

test("draw, thumbnails and color keep independent verified composites, widths and layers",()=>{
  const board={format:"story/1",shots:[],fps:24};
  const panel={id:uuid(),duration:1}, shot={id:uuid(),scene:"3",panels:[panel]};
  const url=()=>picture({file_id:uuid(),version_id:uuid()});
  const planes=[{id:uuid(),name:"Sky",group:"",scale:1,rotation:0,x:5,y:1,opacity:.5,hidden:false,url:url()}];
  Object.assign(panel,{image:url(),rough:url(),colorStudy:url(),roughLayers:planes,roughWidth:1024});
  const ops=storyPlan(board,{shots:[shot]});
  assert.deepEqual(ops.filter(o=>o.operation==="panel.image").map(o=>o.slot),["panel_image","panel_rough","panel_color"]);
  ops.forEach((edit,i)=>applyStoryEdit(board,{...edit,sequence:i+1}));
  const {id,duration,...art}=panel;
  assert.deepEqual(panelFields(board.shots[0].panels[0]),art);
  assert.deepEqual(storyPlan(board,{shots:[shot]}),[]);
  panel.rough=url();
  assert.deepEqual(storyPlan(board,{shots:[shot]}).map(e=>e.slot),["panel_rough"]);
  panel.rough="https://invalid.example/source";
  assert.throws(()=>storyPlan(board,{shots:[shot]}),/verified project/);
});

test("frame rates retime each panel once and preserve both camera endpoints",()=>{
  const p={id:uuid(),duration:1,cameraA:{x:-3,y:1,zoom:1},cameraB:{x:3,y:1,zoom:2},speed:1.5};
  const s={id:uuid(),scene:"1",panels:[p]};
  const board={format:"story/1",fps:24,shots:[{id:s.id,scene:s.scene,description:"",panels:[{id:p.id,frames:24,camera:"",caption:""}]}]};
  const native={shots:[s],fps:30,width:1920,timeMode:"Seconds",documentId:uuid()};
  const changes=storyPlan(board,native);
  assert.deepEqual(changes.map(c=>c.operation),["story.settings","panel.motion"]);
  for(const edit of changes)applyStoryEdit(board,recover(board,edit));
  assert.equal(board.shots[0].panels[0].frames,30);
  assert.deepEqual(storyPlan(board,native),[]);
  assert.throws(()=>recover(board,{...changes[0],fps:0}));
  assert.throws(()=>recover(board,{...changes[1],motion:{...changes[1].motion,speed:-1}}));
});

test("Storyboard persists chosen passages, preserves hand tags and keeps the rest of a project line private",()=>{
  const board={format:"story/1",fps:24,shots:[]}, documentId=uuid(), line=uuid();
  const shot={id:uuid(),scene:"1",panels:[{id:uuid(),duration:1}],tags:["Boat"],
    passages:[{id:line,start:0,end:4,text:"Dawn"}],follow71:true};
  const linked=syncCoverage({shots:[shot],documentId},{rows:[{id:line,type:"Action",text:"Dawn until evening"}]});
  assert.equal(linked.shots[0].action,"Dawn");
  assert.deepEqual(linked.shots[0].tags,["Boat"]);
  const changes=storyPlan(board,linked);
  assert.ok(!JSON.stringify(changes).includes("evening"));
  for(const change of changes)applyStoryEdit(board,recover(board,change));
  assert.deepEqual(storyPlan(board,linked),[]);
  assert.equal(board.shots[0].direction.follow71,true);
  const imported={...linked,scriptName:"Excerpt.fountain",scriptRows:[{id:line,type:"Action",text:"Set sail"}]};
  const [add]=storyPlan(board,imported);
  applyStoryEdit(board,recover(board,add));
  assert.equal(board.script.rows[0].text,"Set sail");
  const [remove]=storyPlan(board,{...linked,scriptRows:null});
  applyStoryEdit(board,recover(board,remove));
  assert.equal(board.script,null);
});

test("one timeline gesture moves both trim points without changing the uploaded version",()=>{
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),first:12,end:96,movie:{frames:100,width:640,height:360}};
  const clip={id:uuid(),label:"Boat",start:0,track:0,visible:true,takes:[take],active:take.id,version:2};
  const current={format:"cut/1",clips:[clip],fps:24};
  const project=timeline(current,"Cut",picture);
  Object.assign(project.clips[0],{start:0.5,offset:1,length:2});
  const trim={take_id:take.id,first:24,end:72};
  const [gesture]=cutPlan(current,{project});
  assert.deepEqual(gesture,{operation:"clip.move",id:clip.id,track:0,start:12,trim});
  assert.deepEqual(recover(current,{...gesture,version:2}).trim,trim);
  Object.assign(clip,{start:12,trim});
  assert.deepEqual(cutPlan(current,{project:timeline(current,"Cut",picture)}),[]);
  assert.equal(take.first,12);
  project.clips[0].offset=0;
  assert.throws(()=>cutPlan(current,{project}),/selected take/);
});

test("the original activity list uses acknowledged edits and the visible directory",()=>{
  const id=uuid(), actor=uuid();
  const row=(operation,extra={})=>({id:uuid(),actor,sequence:3,created_at:"2027-01-01T00:00:00Z",
    accepted:{value:{operation,id,...extra}}});
  const rows=[row("clip.move",{trim:{first:0,end:36}}),row("take.append"),row("clip.append")];
  const result=timelineActivity(rows,[{id,label:"1_2"}],{[actor]:{name:"Contributor"}});
  assert.deepEqual(result.map(r=>r.message),["Trimmed 1_2","Uploaded a take for 1_2","Inserted Shot"]);
  assert.equal(result[1].action,"Uploaded");
  assert.ok(result.every(r=>r.author==="Contributor" && r.authorId===actor && r.clipId===id));
  const [gone]=timelineActivity([row("clip.remove")],[],{});
  assert.equal(gone.clipId,undefined);
  assert.equal(gone.author,"Project member");
});

test("scene planning, dual dialogue, bookmarks and references round-trip without empty changes",()=>{
  const id=uuid(), reference=uuid(), block={id,kind:"block",type:"Scene Heading",text:"River",pageBreak:false,runs:[]};
  const current={format:"script/1",entries:[block],materials:{}};
  const next={entries:[{...block,info:{sceneNumber:"9A",dualGroup:uuid(),dualSide:0,sceneColors:"#aaaaaa",
    bookmarks:"River",synopses:"Morning",cuts:[{id:uuid(),key:uuid(),at:1,body:"A",time:3,name:"Member",color:"#545454"}]}}],
    materials:{[reference]:{kind:"treatment",title:"Act",overview:"River",rank:1,
      scenes:[{id:uuid(),title:"Boat",rank:1,synopsis:"Arrives"}]},layout:{kind:"layout",sceneNumberLocked:true}}};
  const edits=writingPlan(current,next);
  assert.equal(edits.length,3);
  for(const edit of edits)applyWriting(current,recover(current,edit));
  assert.deepEqual(current.entries,next.entries);
  assert.deepEqual(current.materials,next.materials);
  const saved=structuredClone(current);
  saved.entries[0].info.sceneTitles=null;
  saved.materials.layout.contact=null;
  assert.deepEqual(writingPlan(saved,next),[]);
  const [remove]=writingPlan(saved,{entries:next.entries,materials:{layout:next.materials.layout}});
  assert.equal(remove.key,reference);
  applyWriting(saved,recover(saved,remove));
  assert.ok(!saved.materials[reference]);
  assert.throws(()=>recover(current,{operation:"writer.material",key:"__proto__",material:null}));
  assert.throws(()=>recover(current,{...edits[1],material:{kind:"reference",update:"untyped"}}));
});

test("Board containers, list items and manual links round-trip separately from generator pins",()=>{
  const id=uuid(),folder=uuid(),list=uuid(),note=uuid(),frame=uuid();
  const rectangle={x:0,y:12,width:112,height:82};
  const cards=[
    {id:folder,kind:"folder",text:"Cabin",rectangle},
    {id:frame,kind:"frame",text:"Light",folder,rectangle},
    {id:list,kind:"list",text:"References",folder,rectangle,detail:{listOutput:"cards",listArrangement:{direction:"grid",columns:2}}},
    {id:note,kind:"note",text:"Morning",folder,rectangle,detail:{frame}},
  ];
  const graph={cards,links:[{from:note,to:list}]},state={format:"mood/1",nodes:[]};
  const plan=moodPlan(state,graph,id);
  for(const change of plan)assert.deepEqual(recover(state,change),change);
  assert.deepEqual(plan.map(x=>x.operation),["mood.card","mood.card","mood.card","mood.text","mood.layout"]);
  state.layout=plan.at(-1).layout;
  assert.equal(state.layout.cards[note].frame,frame);
  assert.deepEqual(state.layout.links,[{source:note,target:list}]);
  state.nodes=cards.map(row=>({...row,sources:[],kind:row.kind==="note"?"text":row.kind}));
  assert.deepEqual(moodPlan(state,graph,id),[]);
  assert.deepEqual(moodPlan(state,{cards:cards.slice(0,-1),links:[]},id).map(x=>x.operation),["mood.layout","mood.remove"]);
  assert.throws(()=>recover(state,{...plan.at(-1),layout:{cards:{[list]:{src:"invalid"}},links:[]}}));
});

test("Column display order uses stable IDs while formulas keep physical cell addresses",()=>{
  const [a,b,c,row]=Array.from({length:4},uuid);
  const state={format:"sheet/1",rows:[row],columns:[a,b,c],values:{["cell/"+row+"/"+a]:{value:"45"}}};
  const sheet=displaySheet(state,[],edit=>recover(state,edit));
  const order=sheet.set("order39",[2,0,1]);
  assert.deepEqual(order,{operation:"column.order",columns:[c,a,b]});
  state.values["column-order"]={value:order.columns.join(",")};
  assert.deepEqual(sheet.get("order39"),[2,0,1]);
  assert.equal(sheet.get("cell/0/0"),"45");
  assert.throws(()=>recover(state,{...order,columns:[b,b,a]}));
});

test("SceneFlow pins a trimmed frame, publishes once, preserves the note identity and restores replies",async()=>{
  const id=uuid(),active=uuid(),author=uuid(),revision=uuid();
  const cut={fps:24,clips:[{id,start:45,active,visible:true,trim:{take_id:active,first:12,end:48},takes:[{id:active,first:0,end:60}]}]};
  const item={id:uuid(),clipId:id,versionId:active,text:"Check reflection",sourceTime:1,kind:"text",status:"draft"};
  assert.deepEqual(reviewAnchor(cut,item),{first:57,end:58,clip_id:id,take_id:active});
  assert.throws(()=>reviewAnchor(cut,{...item,versionId:uuid()}));
  assert.throws(()=>reviewAnchor(cut,{...item,sourceTime:0}));
  const doc={id:uuid(),generation:1,sequence:3,checkpoint_id:revision,
    review:{members:[{id:author,name:"Artist"}],comment:true,dispatch:{mode:"manual"}}};
  let note;const ops=[];
  const client={
    async listFeedback(){return {rows:note?[note]:[]}},
    async getDocument(){return doc},
    async getCheckpoint(){return {id:revision,sequence:3}},
    async createFeedback(key,fields){
      assert.equal(fields.revision_id,revision);assert.equal(fields.first,57);
      ops.push("draft");
      note={...fields,source_first:24,id:uuid(),author,version:"1",created_at:new Date().toISOString(),replies:[]};
      return note;
    },
    async publishFeedback(key,body){
      ops.push("publish");assert.equal(body.intent,"note");assert.equal(body.base_version,"1");assert.deepEqual(body.audience,[author]);
      note={...note,version:"2",published_at:new Date().toISOString()};return {id:key,version:"2"};
    },
    async replyFeedback(key,body){
      ops.push("reply");assert.equal(body.base_version,"2");assert.equal(key,note.id);
      note={...note,replies:[{id:uuid(),author,body:body.body,created_at:new Date().toISOString()}]};return note;
    },
  };
  const review=cutReview(client,doc,author);
  await review.load();
  await review.save([item],cut,3);
  item.status="pending";
  await review.save([item],cut,3);
  item.replies=[{id:uuid(),text:"Confirmed"}];
  await review.save([item],cut,3);
  await review.save([item],cut,3);
  assert.deepEqual(ops,["draft","publish","reply"]);
  const reopened=cutReview(client,doc,author);
  await reopened.load();
  const [restored]=reopened.list(cut);
  assert.equal(restored.replies[0].text,"Confirmed");
  assert.equal(restored.sourceTime,1);
  assert.equal(restored.author,"Artist");
  assert.equal(restored.status,"pending");
  assert.equal(await review.load(),false);
  const external={id:uuid(),author:uuid(),body:"Lighting checked",created_at:new Date().toISOString()};
  note={...note,replies:[...note.replies,external]};
  assert.equal(await review.load(()=>false),false);
  assert.equal(review.list(cut)[0].replies.length,1);
  assert.deepEqual([...await review.load()],[item.id]);
  const refreshed=review.list(cut);
  assert.equal(refreshed.length,1);
  assert.equal(refreshed[0].id,item.id);
  assert.equal(refreshed[0].replies[1].text,"Lighting checked");
  await review.save(refreshed,cut,3);
  assert.deepEqual(ops,["draft","publish","reply"]);
  const stale=review.load();
  await review.save(refreshed,cut,3);
  assert.equal(await stale,false);
  note=undefined;
  assert.deepEqual([...await review.load()],[item.id]);
  assert.deepEqual(review.list(cut),[]);
  await assert.rejects(cutReview(client,{...doc,review:null},author).save([item],cut,3),/access/);
});

test("overlapping authors on one line retain Bengali, run marks, separate fields and inserted paragraphs",()=>{
  const heading=(text)=>({kind:"block",id:"intro",type:"Scene Heading",text,runs:[],pageBreak:false});
  const entry=(...entries)=>({entries,materials:{}});
  const peer=heading("INT. রাত");
  peer.runs=[{insert:"INT. "},{insert:"রাত",attributes:{bold:true}}];
  const fresh={...heading("River"),id:"river"};
  const merged=mergeWriting(entry(heading("INT. ")),entry({...heading("INT. নদী"),pageBreak:true}),entry(peer,fresh));
  assert.equal(merged.entries[0].text,"INT. রাতনদী");
  assert.deepEqual(merged.entries[0].runs[1],peer.runs[1]);
  assert.equal(merged.entries[0].pageBreak,true);
  assert.equal(merged.entries[1].id,fresh.id);
  const slide={id:"1",kind:"slide",title:"One",body:"Old"};
  const deck=mergeWriting(entry(slide),entry({...slide,title:"Title"}),entry({...slide,body:"Changed"}));
  assert.deepEqual(deck.entries[0],{...slide,title:"Title",body:"Changed"});
  const word=t=>entry({id:"p",kind:"paragraph",runs:[{insert:t}]});
  assert.deepEqual(mergeWriting(word("river"),word("the river"),word("river.")).entries[0].runs,
    [{insert:"the river."}]);
  assert.throws(()=>mergeWriting(word("red"),word("blue"),word("green")),/same content/);
  assert.throws(()=>mergeWriting(entry(heading("Hello")),entry(),entry(heading("Help"))),/same content/);
});

test("Cutroom resumes a raced journal before retrying with a new change ID",async()=>{
  const previous=globalThis.window;
  globalThis.window=new EventTarget();
  const sent=[];
  let receive;
  const doc={id:"intro",kind:"word",generation:1};
  const data=text=>({format:"word/1",entries:[{kind:"paragraph",id:"first",runs:[{insert:text}]}],materials:{}});
  const snapshot={sequence:0,content:data("river")};
  const editor=sheetSession({
    sendSheet(msg){sent.push(msg);return true;},
    subscribeSheet(listener){receive=listener;return ()=>{};},
  },doc,snapshot,()=>{});
  const send=(type,fields={})=>receive({room:"first",generation:1,document:doc.id,type,...fields});
  try {
    send("connected");
    send("ready",{head:0,edit:true});
    const bridge=writingDocument({current:editor},snapshot,writingPlan,mergeWriting);
    let seen=0;
    bridge.refresh=()=>seen++;
    bridge.dirty=true;
    const save=bridge.commit(data("the river"));
    const stale=sent.at(-1);
    assert.equal(stale.type,"change");
    send("conflict",{code:"head_changed"});
    assert.equal(sent.at(-1).type,"resume");
    send("applied",{room:"new",sequence:1,changeId:"other",target:"writer/first",
      value:writingPlan(snapshot.content,data("river."))[0]});
    send("ready",{room:"new",head:1,edit:true});
    await new Promise(resolve=>setTimeout(resolve,0));
    const current=sent.at(-1);
    assert.equal(current.baseSequence,1);
    assert.notEqual(current.changeId,stale.changeId);
    assert.equal(current.edit.entries[0].runs[0].insert,"the river.");
    send("applied",{room:"new",changeId:current.changeId,sequence:2,target:"writer/first",value:current.edit});
    await save;
    bridge.finishWriting();
    assert.equal(seen,1);
    assert.equal(editor.snapshot().content.entries[0].runs[0].insert,"the river.");
    assert.equal(editor.snapshot().sequence,2);
  } finally {
    editor.close();
    globalThis.window=previous;
  }
});

test("SceneFlow restores editable strokes, tags and private audio without repeating the edit",async()=>{
  const clip=uuid(),take=uuid(),member=uuid(),revision=uuid();
  const doc={id:uuid(),sequence:4,generation:1,checkpoint_id:revision,
    review:{members:[{id:member,name:"Reviewer"}],comment:true,dispatch:{mode:"manual"}}};
  const cut={fps:24,clips:[{id:clip,start:0,active:take,visible:true,takes:[{id:take,first:0,end:60}]}]};
  const url=()=>picture({file_id:uuid(),version_id:uuid()});
  const drawing={id:uuid(),clipId:clip,versionId:take,sourceTime:.5,text:"",status:"draft",kind:"drawing",
    strokes:[{id:uuid(),points:[[0,.3],[.8,1]],width:.005,color:"#aa8811",shape:"line"}],
    frameTags:[{id:uuid(),label:"Hold",x:.5,y:.5,sourcePixelsPerUnit:360}],image:url(),frameImage:url()};
  let note,updates=0;
  const client={getDocument:async()=>doc,getCheckpoint:async()=>({id:revision,sequence:4}),
    async listFeedback(){return {rows:[note]};},
    async createFeedback(_,data){
      assert.equal(data.body,"Frame annotation");assert.equal(data.markup.captionless,true);
      return note={...data,id:uuid(),version:"1",author:member,source_first:12,replies:[],created_at:new Date().toISOString()};
    },
    async editFeedback(id,data){
      assert.equal(id,note.id);updates++;
      return note={...note,...data,version:String(Number(note.version)+1)};
    }};
  const room=cutReview(client,doc,member);
  await room.save([drawing],cut,4);
  const other=cutReview(client,doc,member);
  await other.load();
  const [restored]=other.list(cut);
  for(const field of ["text","kind","image","frameImage","strokes","frameTags"])
    assert.deepEqual(restored[field],drawing[field]);
  await other.save([restored],cut,4);
  assert.equal(updates,0);
  const voice={...restored,kind:"voice",audio:url(),image:undefined,frameImage:undefined,strokes:[],frameTags:[]};
  await other.save([voice],cut,4);
  await other.save([voice],cut,4);
  assert.equal(updates,1);
  assert.equal(other.list(cut)[0].audio,voice.audio);
  await assert.rejects(other.save([{...voice,audio:"blob:unverified"}],cut,4),/verified project file/);
});

test("SceneFlow syncs review decisions independently and only deletes by explicit request",async()=>{
  const id=uuid(),take=uuid(),author=uuid(),key=uuid();
  const cut={fps:24,clips:[{id,takes:[{id:take}]}]};
  let record={id:key,clip_id:id,take_id:take,source_first:1,first:5,author,
    published_at:"2026-10-05",created_at:"2026-10-05",body:"Look left",status:"pending",
    version:"3",status_version:"1",revert_count:0,replies:[]};
  const calls=[];
  const review=cutReview({
    async listFeedback(){return {rows:[record]};},
    async setFeedbackStatus(note,fields){
      assert.equal(note,key);
      calls.push(fields);
      return record={...record,status:fields.status,status_version:"2"};
    },
    async removeFeedback(note,fields){assert.equal(note,key);calls.push(fields);},
  },{id:uuid(),review:{members:[{id:author,name:"Artist"}],comment:true}},author);
  await review.load();
  const [item]=review.list(cut);
  item.status="done";
  await review.save([item],cut,1);
  await review.save([item],cut,1);
  assert.deepEqual(calls,[{base_version:"3",base_status_version:"1",status:"done"}]);
  record={...record,status_version:"3",status:"pending",revert_count:1};
  assert.deepEqual([...await review.load()],[key]);
  const [back]=review.list(cut);
  assert.equal(back.reverted,true);
  assert.equal(back.revertCount,1);
  await review.save([],cut,1);
  assert.equal(calls.length,1);
  review.requestRemoval(key);
  await review.save([],cut,1);
  assert.deepEqual(calls[1],{base_version:"3",base_status_version:"3"});
  assert.equal(review.note(key),undefined);
});

test("SceneFlow replacement uses an uncut version and an independent selected span",()=>{
  const actor=uuid();
  const first={id:uuid(),file_id:uuid(),version_id:uuid(),first:0,end:96,movie:{frames:96,width:640,height:360}};
  const clip={id:uuid(),label:"Boat",start:24,track:0,visible:true,takes:[first],active:first.id,version:2};
  const current={format:"cut/1",clips:[clip],fps:24};
  const next={...first,id:uuid(),version_id:uuid(),actor,filename:"Replacement.mov",created_ms:1000,
    placement:{start:24,first:12,end:60},review_status:"done",submitted_ms:1000,stage:"Block"};
  const project=timeline(current,"Cut",picture);
  const v={id:next.id,mediaId:picture(next),stage:"Block",reviewStatus:"done",duration:4,
    originalPlacement:{start:1,offset:.5,length:2}};
  project.clips[0].versions.push(v);
  Object.assign(project.clips[0],{active:v.id,offset:.5,length:2});
  const [append,select]=cutPlan(current,{project});
  assert.deepEqual([append.first,append.end,append.placement],[0,96,next.placement]);
  assert.equal(append.submitted,true);
  assert.deepEqual(select.trim,{take_id:v.id,first:12,end:60});
  assert.deepEqual(recover(current,{...select,version:3}).trim,select.trim);
  assert.throws(()=>recover(current,{...select,trim:{...select.trim,take_id:first.id},version:3}));
  clip.takes.push(next);
  Object.assign(clip,{trim:select.trim,active:next.id});
  const saved=timeline(current,"Cut",picture,{[actor]:{name:"Author"}});
  assert.deepEqual(cutPlan(current,{project:saved}),[]);
  const version=saved.clips[0].versions[1];
  assert.equal(version.filename,next.filename);
  assert.equal(version.author,"Author");
  assert.deepEqual(version.originalPlacement,v.originalPlacement);
  Object.assign(version,{stage:"Polished",displayName:"First pass",reviewStatus:"pending"});
  const [edit]=cutPlan(current,{project:saved});
  assert.equal(edit.operation,"take.details");
  assert.equal(recover(current,{...edit,version:4}).display_name,"First pass");
  assert.throws(()=>recover(current,{...edit,review_status:"invalid",version:4}));
});

test("SceneFlow speeds preserve source duration, frame mapping and magnetic move order",()=>{
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),first:0,end:48,movie:{frames:48,width:640,height:360}};
  const clip={id:uuid(),label:"Sun",start:24,track:0,visible:true,takes:[take],active:take.id,version:2};
  const current={format:"cut/1",clips:[clip],fps:24};
  for(const rate of [1,2,3,4,5,6,8,12,16]){
    const project=timeline(current,"Cut",picture);
    const frames=Math.round(48*4/rate);
    Object.assign(project.clips[0],{speed:rate/4,length:frames/24});
    const changes=cutPlan(current,{project});
    if(rate===4){assert.deepEqual(changes,[]);continue;}
    assert.equal(changes.length,1);
    const move=recover(current,{...changes[0],version:2});
    assert.equal(move.play_frames,frames);
    assert.equal(move.speed_quarters,rate);
    assert.equal(move.trim,undefined);
    const live={...current,clips:[{...clip,speed_quarters:rate,play_frames:frames}]};
    assert.deepEqual(cutPlan(live,{project:timeline(live,"Cut",picture)}),[]);
    const mark=reviewAnchor(live,{clipId:clip.id,versionId:take.id,sourceTime:3*rate/4/24,timelineTime:27/24});
    assert.equal(mark.first,27);
  }
  const next={...clip,id:uuid(),start:72},last={...clip,id:uuid(),start:120};
  const track={...current,clips:[clip,next,last]};
  const project=timeline(track,"Cut",picture);
  Object.assign(project.clips[0],{speed:.5,length:4});
  project.clips[1].start+=2;project.clips[2].start+=2;
  const moves=cutPlan(track,{project});
  assert.deepEqual(moves.map(x=>x.id),[last.id,next.id,clip.id]);
  assert.throws(()=>recover(current,{...moves[2],version:2,speed_quarters:7}));
});

test("SceneFlow keeps a clip's audio version and volume independent of its picture",()=>{
  const takes=[0,1].map(()=>({id:uuid(),file_id:uuid(),version_id:uuid(),first:0,end:48,movie:{frames:48,width:640,height:360}}));
  const clip={id:uuid(),label:"Cutaway",start:0,track:0,visible:true,takes,active:takes[1].id,version:5};
  const current={format:"cut/1",clips:[clip],fps:24};
  const project=timeline(current,"Cut",picture);
  Object.assign(project.clips[0],{gain39:0.45,soundId:takes[0].id});
  for (const [gain,muted,take_id] of [[0.45,false,takes[0].id],[0.45,true,null],[1,false,null]]){
    Object.assign(project.clips[0],{gain39:gain,silent39:muted,soundId:take_id||""});
    const changes=cutPlan(current,{project});
    assert.deepEqual(changes,[{operation:"clip.audio",id:clip.id,audio:{gain,muted,take_id}}]);
    const edit=recover(current,{...changes[0],version:clip.version});
    clip.audio=edit.audio;
    const restored=timeline(current,"Cut",picture);
    assert.deepEqual(cutPlan(current,{project:restored}),[]);
    assert.equal(restored.clips[0].active,takes[1].id);
    assert.equal(restored.clips[0].soundId||null,take_id);
    assert.equal(!!restored.clips[0].silent39,muted);
    assert.equal(restored.clips[0].gain39??1,gain);
    assert.throws(()=>recover(current,{...edit,audio:{...edit.audio,gain:2}}));
  }
  project.clips[0].soundId=uuid();
  assert.throws(()=>cutPlan(current,{project}),/audio version/);
});

test("SceneFlow reopens editable title versions and real two-second blanks",()=>{
  const title={face:"Georgia",text:"Opening",size:72,align:"center",bold:true,x:50,y:50,color:"#ffffff",tracking:0,leading:1};
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),first:0,end:120,movie:{frames:120,width:640,height:360}};
  const overlay={...take,id:uuid(),file_id:uuid(),version_id:uuid(),title};
  const clip={id:uuid(),label:"Main",start:48,track:0,visible:true,takes:[take],active:take.id,version:7};
  const layer={...clip,id:uuid(),track:1,label:"Type",takes:[overlay],active:overlay.id,layout:{parent_id:clip.id}};
  const blank={...clip,id:uuid(),label:"Gap",start:0,takes:[],active:null,details:{length:48,spec:{}},layout:{spacer:true}};
  const current={format:"cut/1",fps:24,clips:[clip,layer,blank]};
  const project=timeline(current,"Cut",picture);
  assert.deepEqual(project.clips[1].title59,title);
  assert.equal(project.clips[1].baseShotId,clip.id);
  assert.equal(project.clips[2].spacer,true);
  assert.equal(project.clips[2].length,2);
  assert.deepEqual(cutPlan(current,{project}),[]);
  const next={...project.clips[1].versions[0],id:uuid()};
  project.clips[1].versions.push(next);
  project.clips[1].active=next.id;
  project.clips[1].title59={...title,text:"Final"};
  const [append,select]=cutPlan(current,{project});
  assert.equal(append.title.text,"Final");
  assert.equal(select.take_id,next.id);
  assert.equal(layer.takes[0].title.text,"Opening");
  const grouped=timeline(current,"Cut",picture);
  grouped.clips[0].groupId=uuid();
  const [layout]=cutPlan(current,{project:grouped});
  assert.equal(recover(current,{...layout,version:7}).layout.group_id,grouped.clips[0].groupId);
});

test("A split reuses the verified file and follows the original note without republishing it",()=>{
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),first:0,end:48,movie:{frames:48,width:640,height:360}};
  const left={id:uuid(),label:"Main",start:0,track:0,visible:true,takes:[take],active:take.id,version:7,trim:{first:0,end:36,take_id:take.id},speed_quarters:2,play_frames:72};
  const current={format:"cut/1",clips:[left],fps:24};
  const project=timeline(current,"Cut",picture);
  const first=project.clips[0],right=structuredClone(first);
  first.length=.5;
  Object.assign(right,{id:uuid(),active:uuid(),name:"Other",length:2.5,start:2.5,offset:.25});
  Object.assign(right.versions[0],{id:right.active,splitFrom:take.id});
  project.clips.push(right);
  const changes=cutPlan(current,{project});
  const occurrence=changes.find(c=>c.operation==="take.append");
  assert.equal(occurrence.split_from,take.id);
  assert.equal(occurrence.changeId,right.active);
  assert.equal(occurrence.file_id,take.file_id);
  assert.deepEqual(changes.at(-1).trim,{first:6,end:36,take_id:right.active});
  const live={...current,clips:[
    {...left,play_frames:12,trim:{...left.trim,end:6}},
    {...left,id:right.id,start:60,play_frames:60,trim:changes.at(-1).trim,active:right.active,takes:[{...take,id:right.active,split_chain:[take.id]}]},
  ]};
  const note={first:24,source_first:12,clip_id:left.id,take_id:take.id};
  assert.deepEqual(reviewPlacement(live,note),{clipId:right.id,versionId:right.active,timelineTime:3});
  assert.equal(reviewPlacement(live,{...note,source_first:5}).clipId,left.id);
  assert.equal(reviewPlacement(live,{...note,source_first:6}).clipId,right.id);
  assert.equal(note.clip_id,left.id);
});

test("SceneFlow reindexes empty and occupied layers together without mutating the saved cut",()=>{
  const current={format:"cut/1",id:uuid(),fps:24,clips:[{id:uuid(),label:"Title",visible:true,start:0,track:1,takes:[],version:2}]};
  const project=timeline(current,"Cut",picture);
  project.layers.splice(1,0,{id:uuid(),name:"Middle",visible:true});
  Object.assign(project.layers[2],{name:"Sky",locked:true,muted:true,visible:false});
  const [layers,...rest]=cutPlan(current,{project});
  assert.equal(rest.length,0);
  assert.equal(current.clips[0].track,1);
  const edit=recover(current,layers);
  assert.throws(()=>recover(current,{...edit,layers:[...edit.layers,edit.layers[2]]}));
  applyLayers(current,edit,3);
  assert.equal(current.clips[0].track,2);
  assert.equal(current.clips[0].version,3);
  const restored=timeline(current,"Cut",picture);
  assert.deepEqual(restored.layers.map(l=>l.name),["Timeline 1","Middle","Sky"]);
  assert.ok(restored.layers[2].locked&&restored.layers[2].muted&&!restored.layers[2].visible);
  assert.deepEqual(cutPlan(current,{project:restored}),[]);
});

test("Info edits keep camera movement, map references and tags scoped to the original shot",()=>{
  const clip={id:uuid(),label:"1_1",visible:true,track:0,version:4,takes:[],start:0};
  const current={id:uuid(),format:"cut/1",fps:24,clips:[clip]};
  const p=timeline(current,"Test",picture);
  p.shotDetails[clip.id]={Camera:"Reverse",Description:"Pan over water",Location:"River",
    motion59:{cameraB:{zoom:1.4},speed:1.5},tags59:["Lantern"],categories41:{Lantern:"Props"},
    map59:{map50:"scene51/number/1",angle42:{id:"opening",name:"Outside",kind:"angle"}}};
  const [edit]=cutPlan(current,{project:p});
  assert.equal(edit.operation,"clip.info");
  const data=recover(current,{...edit,version:clip.version});
  assert.equal(data.info.motion59.cameraB.zoom,1.4);
  assert.equal(data.info.map59.angle42.name,"Outside");
  clip.info=data.info;
  const restored=timeline(current,"Test",picture);
  assert.deepEqual(cutPlan(current,{project:restored}),[]);
  assert.deepEqual(restored.shotDetails[clip.id].tags59,["Lantern"]);
  restored.shotDetails[clip.id].Description="";
  const [clear]=cutPlan(current,{project:restored});
  assert.equal(clear.info.Description,undefined);
  assert.throws(()=>recover(current,{...data,info:{motion59:{speed:9}}}));
  assert.throws(()=>recover(current,{...data,info:{Action:"a".repeat(2049)}}));
});

test("The Audio panel keeps attachment time and offset separate from track gain and mute",()=>{
  const clip={id:uuid(),track:0,label:"A",visible:true,version:1,start:0,takes:[]};
  const current={id:uuid(),format:"cut/1",fps:24,clips:[clip]};
  const project=timeline(current,"Sequence",picture);
  const sound={container:"wav",codec:"pcm_s16le",samples:48000};
  project.sounds39.push({id:uuid(),url:picture({file_id:uuid(),version_id:uuid()}),anchor:clip.id,
    name:"Tone.wav",sound,pin:.5,offset:.25,muted:true,gain:.35});
  const [op]=cutPlan(current,{project});
  assert.equal(op.operation,"cut.mix");
  const row=recover(current,op).sounds[0];
  assert.deepEqual([row.offset,row.pin,row.gain,row.muted],[12000,24000,.35,true]);
  current.sounds=[row];current.mix_version=3;
  const restored=timeline(current,"Sequence",picture);
  assert.equal(restored.sounds39[0].duration,1);
  assert.deepEqual(cutPlan(current,{project:restored}),[]);
  assert.throws(()=>recover(current,{...op,sounds:[{...row,offset:48000}]}));
  restored.sounds39=[];
  assert.deepEqual(cutPlan(current,{project:restored}),[{operation:"cut.mix",id:current.id,version:3,sounds:[]}]);
});

test("Version files retain their exact source, viewing choice and completed delivery",()=>{
  const master={file_id:uuid(),version_id:uuid(),name:"Master.mp4",kind:"High-res",video:true,image:false};
  const source={file_id:uuid(),version_id:uuid(),name:"Source.txt",kind:"Project / docs",image:false,video:false};
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),movie:{frames:48},first:0,end:48,
    review_status:"complete",attachments:{files:[master,source],preview:master.version_id}};
  const clip={id:uuid(),start:0,track:0,version:3,label:"First",takes:[take],active:take.id,visible:true};
  const current={format:"cut/1",fps:24,clips:[clip]};
  const project=timeline(current,"Sequence",picture);
  const row=project.clips[0].versions[0];
  assert.equal(row.highResPreview,picture(master));
  assert.deepEqual(cutPlan(current,{project}),[]);
  row.delivery={master:picture(master),source:picture(source),at:100};
  const [change]=cutPlan(current,{project});
  assert.equal(change.operation,"take.files");
  const op=recover(current,{...change,version:3});
  assert.deepEqual(op.attachments.delivery,{master:master.version_id,source:source.version_id});
  assert.throws(()=>recover(current,{...op,attachments:{...op.attachments,preview:source.version_id}}));
  take.attachments=op.attachments;
  take.attachments.delivery.at=234;
  const reopened=timeline(current,"Sequence",picture);
  assert.equal(reopened.clips[0].versions[0].delivery.at,234);
  assert.deepEqual(cutPlan(current,{project:reopened}),[]);
});

test("Sequence switches preserve verified footage, edits, independent specifications and notes",()=>{
  const main=uuid(), copy=uuid(), blank=uuid();
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),movie:{frames:48},first:0,end:48};
  const clip={id:uuid(),start:0,track:0,version:3,label:"First",takes:[take],active:take.id,visible:true,
    details:{length:24,spec:{scale:115}}};
  const state={format:"cut/1",id:main,fps:24,clips:[clip]};
  const load=()=>timeline(state,"Cut",picture,{},s=>s.clips.map(c=>({clipId:c.id})));
  const initial=load();
  assert.deepEqual(cutPlan(state,{project:initial}),[]);
  initial.activeSequenceId=copy;
  initial.sequences.push({...structuredClone(initial.sequences[0]),name:"Alternate",id:copy});
  const ops=cutPlan(state,{project:initial});
  assert.deepEqual(ops.map(e=>e.operation),["cut.sequence"]);
  assert.equal(ops[0].duplicate,true);
  const op=recover(state,ops[0]);
  assert.throws(()=>recover(state,{...op,items:[...op.items,op.items[0]]}));
  applySequence(state,op,4);
  assert.throws(()=>applySequence(state,op,4));
  assert.notEqual(state.clips[0],clip);
  state.clips[0].start=24;
  state.clips[0].details.spec.scale=105;
  state.clips[0].takes[0].review_status="done";
  shareTake(state,state.clips[0].takes[0],5);
  const next=load();
  assert.equal(next.workspaceSettings.clipSpecs[main+":"+clip.id].scale,115);
  assert.equal(next.workspaceSettings.clipSpecs[copy+":"+clip.id].scale,105);
  assert.equal(next.sequences[0].clips[0].versions[0].reviewStatus,"done");
  const empty={id:blank,name:"Empty",layers:[{id:"parent",name:"Timeline 1"}],clips:[],shots:{}};
  next.sequences.push(empty);
  Object.assign(next,empty,{activeSequenceId:blank});
  const changes=cutPlan(state,{project:next});
  assert.deepEqual(changes.map(e=>e.operation),["cut.sequence"]);
  applySequence(state,recover(state,changes[0]),6);
  const reopened=load();
  assert.deepEqual(reopened.clips,[]);
  assert.equal(reopened.feedback.length,0);
  assert.equal(reopened.sequences[0].feedback[0].clipId,clip.id);
  assert.deepEqual(reopened.sequences.map(s=>s.clips[0]?.start),[0,1,undefined]);
  assert.equal(reopened.sequences[1].clips[0].versions[0].mediaId,picture(take));
  assert.deepEqual(cutPlan(state,{project:reopened}),[]);
});

test("Original editor task lists use authorized work and separate feedback from the shot",()=>{
  const project={id:"p",name:"River",done:"Delivered"};
  const d={user:"a",people:{a:{name:"Artist"},b:{name:"Leader"}},day:"2027-01-01",projects:[project],
    tasks:[],posts:[],teams:[{type:"Department",name:"Layout",members:["a"]}]};
  const task={id:uuid(),title:"Scene",project:"p",owner:"a",phase:"Assigned",due:"2027-01-08",
    record:{version:"5",progress:25,delivery:"pending"}};
  const noteTask={...task,id:uuid(),owner:"b",title:"Add lantern",record:{version:"5",completed_at:12}};
  const restricted={...task,id:uuid(),restricted:true};
  const stale={...task,id:uuid()};
  const link={source_id:"shot",relation:"primary",task_id:task.id,task_version:"5"};
  const dir=workDirectory(d,project,[task,noteTask,restricted,stale],[link,
    {...link,task_id:noteTask.id,feedback_id:"note",relation:"related"},
    {...link,task_id:restricted.id,source_id:"hidden"},{...link,task_id:stale.id,source_id:"old",task_version:"4"}]);
  assert.deepEqual(dir.boardJobs("Layout").map(t=>t.id),[task.id,stale.id]);
  assert.equal(dir.card({kind:"Task",id:task.id}).progress,25);
  assert.equal(dir.job(restricted.id),undefined);
  assert.equal(dir.boardStatus("old"),undefined);
  assert.equal(dir.boardStatus("hidden"),undefined);
  assert.equal(dir.boardStatus("shot").status,"done");
  assert.equal(dir.boardStatus("note").status,"complete");
  const item={status:"pending",assigneeId:"a"};
  assert.equal(projectFeedback(item,dir.boardStatus("note"),[{id:"b"}]).assigneeId,"a");
  const display=projectFeedback({status:"pending"},dir.boardStatus("note"),[{id:"b"}]);
  assert.equal(display.assigneeId,"b");
  assert.equal(display.status,"complete");
  const note={assignee_id:"a",status:"pending"};
  assert.deepEqual(reviewChanges(display,note),item);
  assert.equal(reviewChanges({...display,status:"approved"},note).status,"approved");
  assert.equal(projectFeedback(item,dir.boardStatus("note"),[]).assigneeId,"a");
  assert.equal(projectFeedback({status:"draft"},dir.boardStatus("note"),[]).status,"draft");
});

test("Mood board recovery retains task references and excludes task content",()=>{
  const id=uuid(),group=uuid(),task=uuid(),doc=uuid();
  const layout={cards:{[id]:{work:{kind:"Task",id:task}},
    [group]:{work:{kind:"Task list",id:"@studio",view:"All tasks",simple:false}}},links:[]};
  const edit={operation:"mood.layout",id:doc,layout}, base={format:"mood/1",nodes:[]};
  assert.deepEqual(recover(base,edit),edit);
  layout.cards[id].work.title="Wrong";
  assert.throws(()=>recover(base,edit));
});

test("Mood references fill the original slot, retaining its label, style, title and caption",()=>{
  const doc=uuid(),note=uuid(),slot=uuid(),image={file_id:uuid(),version_id:uuid()};
  const rectangle={x:32,y:72,width:224,height:192};
  const crop={turn:1,x:0.16,y:0,width:0.74,height:1,originalWidth:768,originalHeight:576};
  const photo={added:45,name:"River",stage:"Concept",crop,caption:"Water",title:"Riverbank",
    style:{align:"center",size:18,italic:true,bold:false}};
  const typography={fontSize:20,fontFamily:"Georgia",fontWeight:700};
  const nodes=[{id:slot,kind:"slot",text:"Shot 1",rectangle},{id:note,kind:"text",text:"Sketch",rectangle}];
  const base={format:"mood/1",nodes};
  const cards=[{id:slot,kind:"reference",src:picture(image),text:"Shot 1",rectangle,detail:{slotLabelled:true,photo}},
    {id:note,kind:"note",rectangle,text:"Sketch",detail:{typography,fill:"#cdeed3"}}];
  const [bind,edit]=moodPlan(base,{cards,links:[]},doc);
  assert.deepEqual(bind,{operation:"mood.image",id:slot,image});
  const recovered=recover(base,edit);
  assert.deepEqual(recovered,edit);
  nodes[0].kind="image";nodes[0].image=image;
  assert.deepEqual(moodPlan({...base,layout:edit.layout},{cards,links:[]},doc),[]);
  recovered.layout.cards[slot].photo.crop.x=0.6;
  assert.throws(()=>recover(base,recovered));
  edit.layout.cards[note].typography.color="url(external)";
  assert.throws(()=>recover(base,edit));
});

test("Feedback planner keeps individual pins, assignments, groups and dates",()=>{
  const doc={id:uuid(),version:"3",review:{assign:true}};
  const me=uuid(),owner=uuid(),shot=uuid(),revision_id=uuid();
  const entries=[shot,shot,uuid()].map((id,i)=>({id:uuid(),version:"2",title:"Note "+i,
    source:{id,revision_id,label:"Scene 1 shot "+i},scene:"1"}));
  const fields=new Map([["batch",owner],["department","Animation"],["start","2027-01-02"],["due","2027-01-05"]]);
  for(let i=0;i<3;i++)fields.set("pick"+i,true);
  const plan=()=>feedbackBatch(doc,entries,fields,me,"200");
  assert.deepEqual(plan().feedback_groups.map(g=>g.feedback_ids.length),[2,1]);
  assert.ok(plan().items.every(i=>i.change.owner_id===owner&&i.department==="Animation"&&i.change.start_date==="2027-01-02"));
  fields.set("group","Scene");
  assert.equal(plan().feedback_groups.length,1);
  fields.set("group","Individual");
  fields.delete("pick0");
  assert.equal(plan().items.length,2);
  assert.deepEqual(plan().feedback_groups,[]);
  fields.set("start","2027-01-06");
  assert.throws(plan);
  doc.review.assign=false;
  assert.ok(plan().items.every(i=>i.change.owner_id===me&&i.change.start_date===null));
});

test("SceneFlow queues a correction only for explicitly enabled, authorized project delivery",async()=>{
  const actor=uuid(),other=uuid(),active=uuid(),id=uuid(),revision=uuid();
  const cut={fps:24,clips:[{id,start:0,active,visible:true,takes:[{id:active,first:0,end:24}]}]};
  for(const [mode,version,full,assign,to,intent] of [
    ["hour","0",true,true,other,"note"],
    ["manual","2",true,true,other,"note"],
    ["hour","1",false,true,other,"note"],
    ["immediate","1",true,false,other,"note"],
    ["immediate","1",true,true,other,"task"],
    ["hour","4",true,false,null,"task"],
  ]){
    const doc={id:uuid(),generation:1,sequence:4,checkpoint_id:revision,can_edit:true,
      review:{members:[{id:actor},{id:other}],comment:true,project_delivery:full,assign,dispatch:{mode,version}}};
    const item={id:uuid(),clipId:id,versionId:active,text:"Hold",sourceTime:0,kind:"text",assigneeId:to,status:"draft"};
    let note,sent=0,reloaded=0;
    const client={
      async getDocument(){return doc},
      async getCheckpoint(){return {id:revision,sequence:4}},
      async createFeedback(key,data){
        assert.equal(data.category,"note");
        note={...data,id:uuid(),version:"1",author:actor,source_first:0,replies:[]};
        return note;
      },
      async editFeedback(key,data){
        assert.equal(key,note.id);
        note={...note,...data,version:"2"};
        return note;
      },
      async publishFeedback(key,body){
        sent++;
        assert.equal(body.intent,intent);
        assert.equal(body.mode,mode);
        assert.equal(body.base_version,note.version);
        assert.equal(note.category,intent==="task"?"correction":"note");
        assert.equal(body.assignee,intent==="task"?to||actor:null);
        return {version:"3",state:mode==="immediate"?"delivered":"pending"};
      },
    };
    const review=cutReview(client,doc,actor,undefined,()=>{reloaded++});
    await review.save([item],cut,4);
    assert.equal(sent,0);
    item.status="pending";
    await review.save([item],cut,4);
    await review.save([item],cut,4);
    assert.equal(sent,1);
    assert.equal(reloaded,mode==="immediate"&&intent==="task"?1:0);
  }
});

test("Script merges distinct replies to a selected line and preserves a peer resolution",()=>{
  const id=uuid(),note={id:uuid(),body:"Light",ranges:[{blockId:id,start:0,end:3}],resolved:false};
  const left={id:uuid(),body:"First"},right={id:uuid(),body:"Second"};
  const state=(fields)=>({entries:[{id,kind:"block",type:"Action",text:"Day",info:{notes:[{...note,...fields}]}}]});
  const merged=mergeWriting(state({}),state({replies:[left]}),state({resolved:true,replies:[right]}));
  const [saved]=merged.entries[0].info.notes;
  assert.equal(saved.resolved,true);
  assert.deepEqual(saved.ranges,note.ranges);
  assert.deepEqual(saved.replies,[right,left]);
  assert.throws(()=>mergeWriting(state({}),state({body:"One"}),state({body:"Two"})),/same content/);
});

test("A lifted take frees the base before the new blank occupies it, and undo clears the lane",()=>{
  const take={id:uuid(),file_id:uuid(),version_id:uuid(),first:0,end:48,movie:{frames:48,width:640,height:360}};
  const main={id:uuid(),label:"Studio",start:0,track:0,visible:true,takes:[take],active:take.id,version:4};
  const content={id:uuid(),format:"cut/1",fps:24,clips:[main]};
  const before=timeline(content,"Studio",picture);
  const project=structuredClone(before),layer={...project.layers[0],id:uuid(),name:"Lifted",independent:true};
  project.layers.push(layer);
  const blank={...project.clips[0],id:uuid(),versions:[],active:"",name:"Blank",spacer:true};
  project.clips[0].layerId=layer.id;
  project.clips[0].baseShotId=blank.id;
  project.clips.unshift(blank);
  const edits=cutPlan(content,{project});
  const index=(operation,id)=>edits.findIndex(e=>e.operation===operation&&e.id===id);
  const move=index("clip.move",main.id);
  assert.ok(move>=0 && move<index("clip.layout",blank.id));
  assert.ok(index("clip.append",blank.id)<index("clip.layout",main.id));
  assert.ok(!edits.some(e=>e.operation==="take.append"||e.operation==="clip.remove"));
  const lifted={...content,layers:project.layers,clips:[
    {...main,track:1,layout:{parent_id:blank.id}},
    {...main,id:blank.id,label:"Blank",takes:[],active:null,layout:{spacer:true},details:{length:48}},
  ]};
  const undo=cutPlan(lifted,{project:before});
  assert.deepEqual(undo.slice(0,3).map(e=>e.operation),["clip.remove","clip.move","cut.layers"]);
  assert.equal(undo[0].id,blank.id);
  assert.equal(undo[1].id,main.id);
  assert.equal(undo[1].track,0);
});

test("Shot direction, cover and panel calls survive the journal and a detached plan",()=>{
  const id=uuid(),panel=uuid(),shot=uuid(),board={format:"story/1",shots:[],fps:24};
  const call45={shootDay:"2027-02-28",shootStart:480,shootMinutes:45};
  const data={shots:[{id:shot,scene:"4",masterPanelId:panel,panels:[{id,duration:2},{id:panel,duration:1,call45}],
    shootDay:"2027-02-28",shootStart:390,shootMinutes:55,shootOrder:2,plan62:{stage:"Layout",owner:"Mae"},
    map50:"floor",mapped51:true,angle42:{id:"P",name:"West",owner:"U",mapKey:"floor",kind:"pin"}}]};
  const edits=storyPlan(board,data);
  for(const edit of edits){
    const restored=recover(board,edit);
    assert.deepEqual(restored,edit);
    applyStoryEdit(board,restored);
  }
  assert.deepEqual(storyPlan(board,restorePlan(storePlan(data))),[]);
  const [a,b]=callPlan(board,"@",[]);
  assert.equal(a.id,shot);
  assert.equal(a.proposed.wall_time,"06:30");
  assert.equal(b.id,panel);
  assert.equal(b.proposed.wall_time,"08:00");
  const published=[{...b.proposed,source_id:panel,version:"1",kind:"panel"}];
  assert.deepEqual(callPlan(board,"@",published),[a]);
  assert.equal(callPlan(board,id,published)[1].proposed.calendar_id,id);
  assert.equal(callPlan(board,"",published)[0].proposed,undefined);
  for(const change of [{shootDay:"2027-02-29"},{shootStart:1431},{shootMinutes:0}])
    assert.throws(()=>recover(board,{operation:"panel.call",id:panel,call45:{...call45,...change}}));
  data.shots[0].panels[1].call45=null;
  const [clear]=storyPlan(board,data);
  assert.deepEqual(clear,{operation:"panel.call",id:panel,call45:null});
  applyStoryEdit(board,recover(board,clear));
  assert.equal(callPlan(board,"@",[]).length,1);
  assert.equal(board.shots[0].direction.masterPanelId,panel);
  applyStoryEdit(board,{operation:"panel.remove",id:panel});
  assert.equal(board.shots[0].direction.masterPanelId,null);
});

test("Calendar entries reopen the exact document, shot and panel only in a visible project",()=>{
  const flow=uuid(),shot=uuid(),panel=uuid(),space=uuid(),project=uuid();
  const row={kind:"shoot",title:"Shoot · Spring",document_id:flow,source_id:panel,parent_id:shot,
    space_id:space,time:"08:00",until:"08:45",start:"2027-01-03",calendar_label:"Unit 2"};
  const [entry]=scheduledShoots([row,{...row,space_id:uuid()},{...row,kind:"task"}],[{space,id:project}]);
  assert.deepEqual(entry,{project,flow,shot,panel,phase:"Shoot",id:"shoot/"+project+"/"+shot+"/"+panel,
    title:"08:00–08:45 · Spring",due:row.start,calendar:"Unit 2"});
});

test("Animatic tracks keep 48 kHz offsets and pin to a shot through recovery and planning",()=>{
  const id=uuid(),doc=uuid(),panel=uuid(),board={format:"story/1",shots:[],fps:24};
  const track={id:uuid(),url:picture({file_id:uuid(),version_id:uuid()}),anchor:id,pin:0.25,offset:0.5,
    gain:0.7,muted:true,name:"Dialog.wav",sound:{container:"wav",codec:"pcm_s16le",samples:72000}};
  const data={documentId:doc,shots:[{id,scene:"5",panels:[{id:panel,duration:2}]}],sounds39:[track]};
  for(const edit of storyPlan(board,data))applyStoryEdit(board,recover(board,edit));
  assert.equal(board.sounds[0].pin,12000);
  assert.equal(board.sounds[0].offset,24000);
  assert.deepEqual(storyPlan(board,restorePlan(storePlan(data))),[]);
  const [remove]=storyPlan(board,{documentId:doc,shots:[]});
  applyStoryEdit(board,recover(board,remove));
  assert.deepEqual(board.sounds,[]);
  assert.throws(()=>recover(board,{operation:"story.mix",id:doc,sounds:[{...track,offset:-1}]}));
});

test("Scene maps, selected library and panel feedback survive journal recovery",()=>{
  const file=uuid(),panel=uuid(),comment=uuid(),asset=uuid(),key="scene51/number/3";
  const board={format:"story/1",shots:[],fps:24};
  const note={id:comment,text:"She enters",frame:14,by:"Not trusted",date:1};
  const data={documentId:file,bible39:uuid(),scenePlans51:{[key]:{map:picture({file_id:asset,version_id:uuid()}),
    angles:[{id:uuid(),name:"Wide",x:20,y:60}]}},defaultMaps51:{"number/3":{map50:key}},
    shots:[{id:uuid(),scene:"3",origins41:{"Field":"Script"},
      panels:[{id:panel,duration:1,review59:[note]}]}]};
  const edits=storyPlan(board,data);
  const feedback=edits.find(e=>e.operation==="panel.feedback");
  assert.deepEqual(feedback.note,{id:comment,text:note.text,frame:14,image:null});
  for(const edit of edits)applyStoryEdit(board,recover(board,edit));
  assert.deepEqual(storyPlan(board,data),[]);
  assert.equal(board.bible39,data.bible39);
  assert.equal(board.scenePlans51[key].map.file_id,asset);
  assert.deepEqual(board.shots[0].direction.origins41,{Field:"Script"});
  note.done=true;
  const [resolve]=storyPlan(board,data);
  assert.deepEqual(resolve,{operation:"panel.resolve",id:panel,review_id:comment,previous:false,done:true});
  applyStoryEdit(board,recover(board,resolve));
  assert.equal(board.shots[0].panels[0].review59[0].done,true);
  assert.throws(()=>recover(board,{...feedback,note:{...feedback.note,image:{file_id:asset}}}));
  assert.equal(storePlan(data).shots[0].panels[0].review59,undefined);
});

test("Screenplay recovery accepts typed production tables and rejects mismatched namespaces",()=>{
  const doc={format:"script/1",entries:[]};
  const values={"scene51/number/1":{blank62:true,angles:[]}};
  const edit={operation:"writer.material",key:"catalog/plans42",material:{kind:"catalog",name:"plans42",values}};
  assert.deepEqual(recover(doc,edit),edit);
  assert.throws(()=>recover(doc,{...edit,key:"catalog/departmentColors"}));
  assert.throws(()=>recover(doc,{...edit,key:"catalog/unknown",material:{...edit.material,name:"unknown"}}));
  assert.throws(()=>recover({format:"word/1",entries:[]},edit));
  const beat={operation:"writer.material",key:uuid(),material:{kind:"beat",position:0,title:"Start",description:"Walk"}};
  assert.deepEqual(recover(doc,beat),beat);
  const [translation]=writingPlan(doc,[{kind:"block",id:uuid(),type:"Action",text:"Walk",pageBreak:false,info:{translations:{en:"Walk"}}}]);
  assert.deepEqual(recover(doc,translation),translation);
});

test("Recovery keeps folder membership, linked discussions, crew and document selections",()=>{
  const person=uuid(),folder=uuid(),card=uuid(),message=uuid();
  const layout={cards:{
    [card]:{person:{kind:"Crew",id:person,name:"Lighting"},surface:"desk/planning",
      discussion:[{id:message,body:"Keep this",refs:[{kind:"asset",id:"studio"}]}]},
    [folder]:{released:[{id:card,home:{folder,x:30,y:41}}]},
  },links:[],references:{targets:{studio:"stage"},filters:{studio:["artwork"]},photos:[]},
  crew:{[person]:{name:"Lighting",position:"Lead",department:"Art"}},tabs:{planning:{name:"Plan"}}};
  const board={format:"mood/1",nodes:[]},edit={operation:"mood.layout",id:uuid(),layout};
  assert.deepEqual(recover(board,edit),edit);
  layout.cards[folder].released[0].id=folder;
  assert.throws(()=>recover(board,edit));
  const id=uuid(),clip={id,sourceId:uuid(),kind:"document",title:"Note",quote:"red",start:0,end:3,field:"body",owners:["studio"]};
  const material={kind:"catalog",name:"documentReferenceClips",values:{[id]:clip}};
  const op={operation:"writer.material",key:"catalog/documentReferenceClips",material};
  assert.deepEqual(recover({format:"script/1",entries:[]},op),op);
});
