import assert from "node:assert/strict";

const button=(p,name)=>p.getByRole("button",{name,exact:true}).first();

export async function checkPictures(lead,member,project,record=async()=>{}) {
  const root=new URL(lead.url()).origin;
  const path=root+"/#/Projects/"+project;
  const file=p=>p.locator(".fileActionWrap").filter({has:p.getByTitle(/^Art-.*\.png$/)}).first();
  await lead.goto(path+"/Files");
  await button(file(lead),"Break down image").click();
  const modal=lead.getByRole("dialog",{name:"Picture breakdown"});
  const surface=modal.locator(".picSurface");
  await surface.locator("img").evaluate(img=>img.decode());
  const {x,y,width,height}=await surface.boundingBox();
  assert.ok(width>150&&height>75);
  const draw=async points=>{
    const move=([a,b])=>lead.mouse.move(x+a*width,y+b*height,{steps:4});
    await move(points[0]);
    await lead.mouse.down();
    for(const point of points.slice(1)) await move(point);
    await lead.mouse.up();
  };
  const field=label=>modal.getByLabel(label,{exact:true});
  await draw([[.1,.13],[.41,.5]]);
  await field("Area name").fill("River reflection");
  await field("Instructions").fill("Trace the pencil line");
  await field("Category").selectOption("Artwork");
  await field("Task action").selectOption("new");
  await field("Assign to").selectOption({label:"Studio Member"});
  await modal.getByText("Production details",{exact:true}).first().click();
  await field("Hours").fill("3.5");
  await field("Cost (BDT)").fill("52.25");
  const scene=field("Cutroom scene");
  await scene.selectOption({index:1});
  await record("box",lead);
  await button(modal,"Lasso").click();
  await draw([[.56,.2],[.84,.17],[.92,.69],[.63,.83],[.56,.2]]);
  await button(modal,"Undo area edit").click();
  assert.equal(await surface.locator("[data-area]").count(),1);
  await button(modal,"Redo area edit").click();
  assert.equal(await surface.locator("[data-area]").count(),2);
  await modal.locator(".picList button").filter({hasText:"Area 2"}).click();
  await field("Area name").fill("Lantern edge");
  await field("Task action").selectOption("group");
  await field("Group task title").fill("Lantern pass");
  await field("Assign to").selectOption({label:"Studio Member"});
  await record("lasso",lead);
  await button(modal,"Review changes").click();
  await button(modal,"Create 2 tasks").waitFor();
  await record("review",lead);
  const [answer]=await Promise.all([
    lead.waitForResponse(r=>r.request().method()==="PUT" && r.url().endsWith("/breakdown")),
    button(modal,"Create 2 tasks").click(),
  ]);
  assert.equal(answer.status(),200);
  await button(modal,"Open task").waitFor();
  await lead.reload();
  await button(file(lead),"View breakdown · 2 areas").click();
  await modal.getByText("River reflection",{exact:true}).first().waitFor();
  const csv=decodeURIComponent(await modal.locator("a.picExport").getAttribute("href"));
  assert.match(csv,/52\.25/);
  assert.match(csv,/Lantern pass/);
  await record("opened",lead);
  const listing=root+"/api/v1/projects/"+project+"/picture-breakdowns";
  const rows=async p=>(await (await p.request.get(listing)).json()).data;
  const [saved]=await rows(lead),[peer]=await rows(member);
  assert.equal(saved.items[0].hours,3.5);
  assert.equal(saved.items[0].cost,52.25);
  assert.ok(saved.items[0].scene.scene);
  assert.ok(saved.items[1].points.length>=4);
  assert.ok(peer.items.every(area=>area.cost==null));
  const [first,second]=saved.items;
  const task=async id=>(await (await member.request.get(root+"/api/v1/tasks/"+id)).json()).data;
  assert.equal((await task(second.task)).checklist[0].label,"Lantern edge");
  await member.goto(path+"/File/"+saved.file_id+"/1~"+first.id);
  await member.locator(".picSummary").getByText("Trace the pencil line").waitFor();
  assert.equal(await member.locator("a.picExport").count(),0);
  assert.equal(await member.getByText(/52\.25/).count(),0);
  await record("member",member);
  await member.goto(path+"/Task/"+first.task);
  await member.reload();
  await member.locator(".taskPictures .picRef").getByText("River reflection").waitFor();
  await record("task",member);
  await member.locator(".taskPictures .picRef").first().click();
  await button(member,"Close breakdown").waitFor();
  await button(member,"Close breakdown").click();
  await button(modal,"Close breakdown").click();
}

export async function checkPicturePlan(lead,project,record=async()=>{}) {
  const root=new URL(lead.url()).origin;
  const path=root+"/#/Projects/"+project;
  await lead.goto(path+"/Files");
  const modal=lead.getByRole("dialog",{name:"Picture breakdown"});
  await button(lead,"View breakdown · 2 areas").click();
  await button(modal,"Edit breakdown").click();
  await button(modal,"Add area").click();
  await modal.getByLabel("Area name",{exact:true}).fill("Water line");
  await button(modal,"Save breakdown").click();
  await button(modal,"Edit breakdown").waitFor();
  await button(modal,"Close breakdown").click();
  await lead.goto(path+"/Production/Breakdown");
  const water=lead.locator("table.spTable tbody tr").filter({hasText:"Water line"});
  await button(water,"Plan").click();
  const form=lead.getByRole("dialog").last();
  await form.getByLabel("Task title",{exact:true}).fill("Check water level");
  await button(form,"Save & connect").click();
  await button(form,"Confirm work links").waitFor();
  await record("planner",lead);
  await button(form,"Confirm work links").click();
  await form.waitFor({state:"hidden"});
  await water.getByRole("button",{name:/Check water level/}).waitFor();
  await lead.reload();
  await water.getByRole("button",{name:/Check water level/}).waitFor();
  assert.equal(await button(water,"Plan").count(),0);
  await record("planned",lead);
  const [result]=(await (await lead.request.get(root+"/api/v1/projects/"+project+"/picture-breakdowns")).json()).data;
  assert.equal(result.revision,3);
  assert.equal(result.items[0].cost,52.25);
  assert.ok(result.items[2].task);
}

// Draw over the synthetic take through SceneFlow. A draft upload must never
// produce a project file, even after the review note is published.
export async function checkFrameDrawing(video, path, read, record=async()=>{}) {
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const player=frame.locator("video[data-composite-layer]").first();
  await button(video,"Open in SceneFlow").click();
  await player.waitFor();
  await button(frame.locator(".sf-header"),"Feedback").click();
  await frame.locator(".sf-workspace[data-mode=review]").waitFor();
  const tool=frame.locator("button:visible").filter({hasText:"Draw (D)"}).first();
  await tool.click();
  await frame.getByRole("button",{name:"Close tools",exact:true}).first().waitFor();
  const box=await player.boundingBox();
  await player.evaluate(async el=>{if(el.readyState<2)await new Promise(resolve=>el.addEventListener("loadeddata",resolve,{once:true}));});
  const saved=video.waitForResponse(r=>r.url().endsWith("/publish") && r.request().method()==="POST",{timeout:45000});
  await video.mouse.move(box.x+box.width*.36,box.y+box.height*.32);
  await video.mouse.down();
  await video.mouse.move(box.x+box.width*.48,box.y+box.height*.42,{steps:9});
  await video.mouse.move(box.x+box.width*.57,box.y+box.height*.28,{steps:7});
  await video.mouse.up();
  assert.equal((await saved).status(),200);
  const drawing=(await read(path+"/feedback")).find(note=>note.markup?.strokes?.length);
  assert.ok(drawing?.published_at);
  assert.ok(drawing.markup.strokes[0].points.length>2);
  assert.notEqual(drawing.markup.image.version_id,drawing.markup.frame_image.version_id);
  const origin=new URL(path).origin;
  const pin=drawing.markup.image;
  const file=origin+"/api/v1/files/"+pin.file_id;
  assert.equal((await video.request.get(file)).status(),404);
  assert.equal((await video.request.get(file+"/versions/"+pin.version_id+"/content")).status(),200);
  await record("draw",video);
  await video.reload();
  await player.waitFor();
  await button(frame.locator(".sf-header"),"Feedback").click();
  await frame.locator(".sf-workspace[data-mode=review]").waitFor();
  const open=button(frame,"Open sidebar");
  if(await open.isVisible())await open.click();
  await frame.locator(".rv-card[data-feedback]").nth(1).waitFor();
  const [reopened]=(await read(path+"/feedback")).filter(note=>note.id===drawing.id);
  assert.deepEqual(reopened.markup,drawing.markup);
  await record("reopened",video);
  const text=frame.locator(".rv-card[data-feedback]").filter({hasText:"Hold the reflection one more frame."}).first();
  async function decide(label){
    await text.hover();
    await text.locator("button.rv-status").click();
    assert.ok(await button(text,"Approved").isDisabled());
    assert.ok(await button(text,"Complete").isDisabled());
    const decision=video.waitForResponse(r=>r.url().endsWith("/status") && r.url().includes("/feedback/") && r.request().method()==="POST");
    await button(text,label).click();
    assert.equal((await decision).status(),200);
  }
  await decide("In review");
  await text.locator(".rv-status.is-done").waitFor();
  await record("review",video);
  await decide("In progress");
  await text.locator(".sf-return-dot").waitFor();
  const scratch="Temporary review reference";
  await button(frame.locator(".sf-header"),"Edit").click();
  await button(frame,"Comment").click();
  const input=frame.getByLabel("Review comment");
  await input.fill(scratch);
  const draft=video.waitForResponse(r=>r.url().endsWith("/publish") && r.request().method()==="POST");
  await input.press("Enter");
  assert.equal((await draft).status(),200);
  await button(frame.locator(".sf-header"),"Feedback").click();
  await frame.locator(".sf-workspace[data-mode=review]").waitFor();
  if(await open.isVisible())await open.click();
  const extra=frame.locator(".rv-card[data-feedback]").filter({hasText:scratch}).first();
  await extra.hover();
  const removed=video.waitForResponse(r=>r.url().endsWith("/remove") && r.request().method()==="POST");
  await button(extra,"Feedback options").click();
  await button(extra.locator(".rv-menu"),"Delete feedback").click();
  assert.equal((await removed).status(),200);
  await video.reload();
  await player.waitFor();
  await button(frame.locator(".sf-header"),"Feedback").click();
  await frame.locator(".sf-workspace[data-mode=review]").waitFor();
  if(await open.isVisible())await open.click();
  await text.locator(".sf-return-dot").waitFor();
  assert.equal(await extra.count(),0);
  const final=await read(path+"/feedback");
  assert.equal(final.length,2);
  assert.equal(final.find(n=>!n.markup).revert_count,1);
  await record("returned",video);
}

// Only the synthetic page handles clipboard text. Keep the machine clipboard
// intact while exercising the exact URL the original menu copies.
export async function checkFrameMenu(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const cards=frame.locator(".rv-card[data-feedback]");
  const notes=await read(path+"/feedback");
  const text=notes.find(n=>!n.markup),art=notes.find(n=>n.markup);
  const card=frame.locator('.rv-card[data-feedback="'+text.id+'"]').first();
  const drawing=frame.locator('.rv-card[data-feedback="'+art.id+'"]').first();
  assert.ok((await read(path+"/work-links")).some(row=>row.feedback_id===text.id));
  const reviewer=(await read(path)).review.members.find(person=>person.id!==text.author);
  await card.hover();
  await button(card,"Feedback details").click();
  async function changeField(change){
    const changed=video.waitForResponse(r=>r.url().endsWith("/feedback/"+text.id) && r.request().method()==="PATCH");
    await change();
    assert.equal((await changed).status(),200);
  }
  await changeField(()=>card.getByLabel("Assign feedback",{exact:true}).selectOption(reviewer.id));
  await changeField(()=>card.getByLabel("Feedback department").fill("Animation"));
  await record("assignment",video);
  await video.reload();
  await button(frame.locator(".sf-header"),"Feedback").click();
  await frame.locator(".sf-workspace[data-mode=review]").waitFor();
  const open=button(frame,"Open sidebar");
  if(await open.isVisible())await open.click();
  await card.hover();
  await button(card,"Feedback details").click();
  assert.equal(await card.getByLabel("Assign feedback",{exact:true}).inputValue(),reviewer.id);
  assert.equal(await card.getByLabel("Feedback department").inputValue(),"Animation");
  await button(card,"Feedback details").click();
  const menu=video.getByRole("group",{name:"Feedback",exact:true});
  async function context(){
    await drawing.click({button:"right",position:{x:11,y:12}});
    await menu.waitFor();
  }
  await context();
  await button(menu,"Select all feedback").click();
  await button(menu,"Send selected as tasks (2)").waitFor();
  assert.equal(await cards.evaluateAll(rows=>rows.filter(r=>r.hasAttribute("data-picked")).length),2);
  await record("menu",video);
  await button(menu,"Clear selection").click();
  assert.ok(await button(menu,"Send selected as tasks (0)").isDisabled());
  await button(menu,"Finish session").click();
  const dialog=video.getByRole("dialog",{name:"File"});
  await dialog.locator("select[name=delivery]").selectOption("manual");
  const policy=video.waitForResponse(r=>r.url().endsWith("/dispatch-policy") && r.request().method()==="PUT");
  await button(dialog,"Save setting & close").click();
  assert.equal((await policy).status(),200);
  await dialog.waitFor({state:"hidden"});
  assert.equal((await read(path)).review.dispatch.mode,"manual");
  await context();
  await button(menu,"Link existing task").click();
  await dialog.getByLabel("Project task",{exact:true}).waitFor();
  assert.equal(await dialog.getByText("Create a task",{exact:true}).count(),0);
  await record("link",video);
  await button(dialog,"Close").click();
  await context();
  await video.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,
    value:{writeText:async value=>{window.copiedFeedback=value;}}}));
  await button(menu,"Copy feedback link").click();
  const link=await video.evaluate(()=>window.copiedFeedback);
  assert.ok(link.startsWith(new URL(video.url()).origin+"/#/SceneFlow/"));
  await video.goto("about:blank");
  await video.goto(link);
  await frame.locator(".sf-workspace[data-mode=review]").waitFor();
  if(await open.isVisible())await open.click();
  await drawing.waitFor();
  await frame.locator('.rv-card.is-focused[data-feedback="'+art.id+'"]').first().waitFor();
  await record("focus",video);
  await context();
  await button(menu,"Send selected as tasks (1)").click();
  const group=dialog.getByRole("combobox",{name:"Group by",exact:true});
  assert.equal(await group.inputValue(),"Shot");
  await group.selectOption("Scene");
  await button(dialog,"Send selected tasks").click();
  await button(dialog,"Confirm work links").waitFor();
  assert.ok(!(await read(path+"/work-links")).some(row=>row.feedback_id===art.id));
  await button(dialog,"Back").click();
  await group.selectOption("Shot");
  await record("batch",video);
  await button(dialog,"Send selected tasks").click();
  await button(dialog,"Confirm work links").waitFor();
  await record("batch-review",video);
  await button(dialog,"Confirm work links").click();
  await dialog.waitFor({state:"hidden"});
  const tasks=await read(path+"/work-links");
  assert.equal(tasks.filter(row=>row.feedback_id===art.id).length,1);
  assert.equal(tasks.filter(row=>row.feedback_id===text.id).length,1);
}

// Exercise the actual SceneFlow preference, persistence and author-only queue.
// The server suite advances the timer separately without holding Chrome open.
export async function checkScheduled(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const dialog=video.getByRole("dialog",{name:"File"});
  const base=video.url().split("/~")[0];
  const post=(suffix)=>video.waitForResponse(r=>r.url().endsWith(suffix)&&r.request().method()==="POST");
  async function reopen(){
    await video.goto("about:blank");
    await video.goto(base);
    await frame.locator("video[data-composite-layer]").first().waitFor();
  }
  async function finish(){
    await button(frame.locator(".sf-header"),"Feedback").click();
    await frame.locator(".sf-workspace[data-mode=review]").waitFor();
    const open=button(frame,"Open sidebar");
    if(await open.isVisible())await open.click();
    await frame.locator(".rv-card[data-feedback]").first().click({button:"right",position:{x:11,y:14}});
    await button(video.getByRole("group",{name:"Feedback",exact:true}),"Finish session").click();
    await dialog.locator("select[name=delivery]").waitFor();
  }
  async function policy(mode){
    await finish();
    await dialog.locator("select[name=delivery]").selectOption(mode);
    await button(dialog,"Save setting & close").click();
    await dialog.waitFor({state:"hidden"});
    assert.equal((await read(path)).review.dispatch.mode,mode);
  }
  async function correction(text){
    await reopen();
    await button(frame,"Comment").click();
    const field=frame.getByLabel("Review comment");
    await field.fill(text);
    const published=post("/publish");
    await field.press("Enter");
    const result=await published;
    assert.equal(result.status(),200);
    const job=(await result.json()).data;
    assert.equal(job.intent,"task");
    return job;
  }
  await reopen();
  await policy("hour");
  for(const cancel of [true,false]){
    const job=await correction(cancel?"Test warmer highlights":"Check contact shadow");
    assert.equal(job.state,"pending");
    const [pending]=await read(path+"/pending-corrections");
    assert.equal(pending.job_id,job.job_id);
    assert.equal(pending.due,job.due);
    await reopen();
    await finish();
    const action=button(dialog,cancel?"Cancel scheduled task":"Send now");
    await action.waitFor();
    if(cancel)await record("scheduled",video);
    const sent=post(cancel?"/cancel-dispatch":"/dispatch");
    await action.click();
    const response=await sent;
    assert.equal(response.status(),200);
    assert.equal((await response.json()).data.state,cancel?"canceled":"delivered");
    await dialog.waitFor({state:"hidden"});
    assert.equal((await read(path+"/pending-corrections")).length,0);
    assert.equal((await read(path+"/work-links")).filter(row=>row.feedback_id===job.id).length,cancel?0:1);
  }
  await reopen();
  await policy("immediate");
  const now=await correction("Check the glass edge");
  assert.equal(now.state,"delivered");
  assert.ok((await read(path+"/work-links")).some(row=>row.task_id===now.task_id&&row.feedback_id===now.id));
  await policy("manual");
}

// The same isolated test movie is uploaded as a new version. It is longer
// than the visible 36-frame interval and must remain extendible after reload.
export async function checkFrameTake(video,path,read,sample,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const player=frame.locator("video[data-composite-layer]").first();
  const head=await read(path);
  const before=(await read(path+"/revisions/"+head.checkpoint_id)).content.clips[0];
  await button(frame.locator(".sf-header"),"Upload").click();
  await frame.locator(".sf-workspace[data-upload=true]").waitFor();
  const chooser=video.waitForEvent("filechooser");
  await frame.getByTitle("Upload version",{exact:true}).first().click();
  await (await chooser).setFiles({name:"Second.mp4",mimeType:"video/mp4",buffer:Buffer.from(sample,"base64")});
  const upload=frame.locator(".sf-upload-dialog");
  await upload.locator("label.sf-form-label").filter({hasText:"Stage"}).locator("select").selectOption("Block");
  await upload.getByRole("checkbox",{name:/Mark addressed: Hold the reflection/}).check();
  await record("take",video);
  const created=video.waitForResponse(r=>r.url().endsWith("/takes") && r.request().method()==="POST",{timeout:45000});
  const decision=video.waitForResponse(r=>r.url().endsWith("/status") && r.url().includes("/feedback/") && r.request().method()==="POST",{timeout:50000});
  await button(upload,"Submit for review").click();
  assert.equal((await created).status(),201);
  assert.equal((await decision).status(),200);
  await upload.waitFor({state:"hidden"});
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const current=await read(path);
  const clip=(await read(path+"/revisions/"+current.checkpoint_id)).content.clips[0];
  assert.equal(clip.takes.length,2);
  assert.notEqual(clip.active,before.active);
  assert.equal(clip.takes[0].id,before.active);
  const take=clip.takes[1];
  assert.equal(take.filename,"Second.mp4");
  assert.deepEqual([take.stage,take.review_status,take.first,take.end],["Block","done",0,48]);
  assert.deepEqual(clip.trim,{take_id:take.id,first:0,end:36});
  assert.deepEqual(take.placement,{start:clip.start,first:0,end:36});
  const notes=await read(path+"/feedback");
  assert.ok(notes.every(n=>n.take_id===before.active));
  assert.equal(notes.find(n=>n.body.startsWith("Hold the reflection")).status,"done");
  assert.equal(notes.find(n=>n.markup).status,"pending");
  await video.reload();
  await player.waitFor();
  await button(frame.locator(".sf-header"),"Upload").click();
  await frame.locator(".sf-workspace[data-upload=true]").waitFor();
  await frame.getByRole("button",{name:"Versions",exact:true}).first().click();
  const info=button(frame,"Details for version 2");
  await info.waitFor();
  if(await info.getAttribute("aria-expanded")!=="true")await info.click();
  await frame.locator("dd:visible").filter({hasText:"Second.mp4"}).first().waitFor();
  await record("versions",video);
}

export async function checkFrameExport(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const speed=frame.locator(".sf-clip-speed select");
  const open=async()=>{
    await frame.locator("video[data-composite-layer]").first().waitFor();
    await button(frame.locator(".sf-header"),"Edit").click();
    await frame.locator(".sf-workspace[data-mode=edit]").waitFor();
    await frame.locator(".sft-clip").first().click();
    await speed.waitFor();
  };
  await open();
  const before=await read(path);
  assert.equal(await speed.inputValue(),"1");
  await speed.selectOption("0.5");
  await video.locator("#qbSave").filter({hasText:"Saved · "+(before.sequence+1)}).waitFor({state:"attached"});
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const current=await read(path);
  const clip=(await read(path+"/revisions/"+current.checkpoint_id)).content.clips[0];
  assert.deepEqual([clip.speed_quarters,clip.play_frames,clip.trim.first,clip.trim.end],[2,72,0,36]);
  await video.reload();
  await open();
  assert.equal(await speed.inputValue(),"0.5");
  assert.equal(await frame.locator(".sf-clip-speed small").innerText(),"00:03:00");
  await record("speed",video);
  await checkFrameDownloads(video,frame,record);
  await button(frame,"Clear range").click();
  await frame.locator(".sft-clip").first().click();
  await checkClipAudio(video,frame,path,read,record,open,clip,current.sequence);
}

export async function checkClipAudio(video,frame,path,read,record,open,clip,sequence){
  const input=frame.locator("label").filter({hasText:/^Audio/}).locator("select").first();
  const volume=frame.locator("label").filter({hasText:/^Volume/}).locator("input[type=range]").first();
  const changed=async()=>video.locator("#qbSave").filter({hasText:"Saved · "+(++sequence)}).waitFor({state:"attached"});
  const alternate=clip.takes[0].id;
  await input.selectOption("mute");
  await changed();
  await input.selectOption(alternate);
  await changed();
  await volume.focus();
  await volume.press("ArrowLeft");
  await changed();
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const current=await read(path);
  const saved=(await read(path+"/revisions/"+current.checkpoint_id)).content.clips[0];
  assert.deepEqual(saved.audio,{gain:0.95,muted:false,take_id:alternate});
  assert.equal(saved.active,clip.active);
  await video.reload();
  await open();
  assert.equal(await input.inputValue(),alternate);
  assert.equal(await volume.inputValue(),"0.95");
  await record("sound",video);
}


async function checkRangeLink(video,frame,record){
  await video.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,
    value:{writeText:async value=>{window.copiedMoment=value;}}}));
  await button(frame,"Make link").click();
  const form=frame.locator(".deskMoment");
  await form.getByText("Timecode copied").waitFor();
  assert.match(await form.locator("strong").innerText(),/^Range/);
  const link=await video.evaluate(()=>window.copiedMoment);
  const dest=new URL(link);
  assert.equal(dest.origin,new URL(video.url()).origin);
  const [,page,,doc,sub]=dest.hash.split("/");
  assert.equal(page,"SceneFlow");
  const selection=new URLSearchParams(Buffer.from(sub.slice(1),"base64url").toString());
  const from=Number(selection.get("from")),to=Number(selection.get("to")),at=Number(selection.get("at"));
  assert.ok(from>0&&from<=at&&at<to);
  await form.locator("input").fill("Review this cut");
  await form.getByLabel("Send to",{exact:true}).selectOption({label:"#Project Messages"});
  await record("time-link",video);
  const [response]=await Promise.all([
    video.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/messages")),
    button(form,"Send link").click(),
  ]);
  assert.equal(response.status(),201);
  const {data}=await response.json();
  assert.equal(data.text,"Review this cut\n"+link);
  assert.deepEqual(data.documents.map(d=>d.id),[doc]);
  await form.waitFor({state:"hidden"});
  const tab=await video.context().newPage();
  try{
    await tab.goto(link);
    const peer=tab.frameLocator("iframe[title=SceneFlow]");
    await peer.locator('.sf-workspace[data-mode="view"] .sf-range-bar').waitFor({state:"attached",timeout:21500});
    await tab.waitForFunction(({at,id})=>Math.abs(window.qStudio?.time-at)<.0001&&window.qStudio.clip===id,
      {at,id:selection.get("source")},{timeout:10000});
    await record("time-view",tab);
    await button(peer.locator(".sf-header"),"Edit").click();
    await peer.locator(".sf-range-bar").waitFor();
    await record("time-range",tab);
  }finally{await tab.close();}
}

export async function checkFrameDownloads(video,frame,record){
  const menu=frame.getByLabel("Export video",{exact:true});
  const checks=[];
  const inspect=r=>{
    if(r.url().endsWith("/media-export-check") && r.request().method()==="POST")
      checks.push([r.status(),r.request().postDataJSON().kind]);
  };
  video.on("response",inspect);
  const save=async kind=>{
    checks.length=0;
    assert.ok(await menu.isEnabled());
    const [file]=await Promise.all([
      video.waitForEvent("download",{timeout:45000}),
      menu.selectOption(kind),
    ]);
    const parts=[];
    for await(const block of await file.createReadStream())parts.push(block);
    const bytes=Buffer.concat(parts);
    assert.deepEqual(checks,[[200,kind],[200,kind]]);
    assert.ok(bytes.length>1024);
    if(kind==="feedback"){
      assert.match(file.suggestedFilename(),/-feedback\.zip$/);
      assert.equal(bytes.readUInt32LE(0),0x04034b50);
      for(const name of ["feedback.jsonl","dataset.json","feedback.html","feedback-image.png"])
        assert.ok(bytes.includes(Buffer.from(name)),name);
    }else{
      assert.match(file.suggestedFilename(),/\.(mp4|webm)$/);
      assert.ok(bytes.readUInt32BE(0)===0x1a45dfa3 || bytes.toString("ascii",4,8)==="ftyp");
      const dimensions=await video.evaluate(async data=>{
        const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
        const el=document.createElement("video");
        const url=URL.createObjectURL(new Blob([raw]));
        try{
          await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(Error("Movie did not load")),12000);
            el.onloadeddata=()=>{clearTimeout(timer);resolve()};
            el.onerror=()=>{clearTimeout(timer);reject(Error("Movie did not decode"))};
            el.src=url;
          });
          return [el.videoWidth,el.videoHeight];
        }finally{el.removeAttribute("src");el.load();URL.revokeObjectURL(url)}
      },bytes.toString("base64"));
      assert.ok(dimensions.every(n=>n>0));
    }
  };
  try{
    await save("feedback");
    await save("selected");
    await save("full");
    await button(frame,"Range tool").click();
    const area=frame.locator(".sf-range-input");
    await area.waitFor();
    const rect=await area.boundingBox();
    await video.mouse.move(rect.x+15,rect.y+9);
    await video.mouse.down();
    await video.mouse.move(rect.x+Math.min(220,rect.width/2),rect.y+9,{steps:9});
    await video.mouse.up();
    await frame.locator(".sf-range-bar").waitFor();
    await record("range",video);
    // Opening the native select must not dismiss the range before change fires.
    await menu.dispatchEvent("pointerdown",{bubbles:true});
    await frame.locator(".sf-range-bar").waitFor();
    await save("range");
    await checkRangeLink(video,frame,record);
  }finally{video.off("response",inspect)}
}

export async function checkTitles(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const home=async()=>{
    await video.reload();
    await frame.locator("video[data-composite-layer]").first().waitFor();
    await button(frame.locator(".sf-header"),"Edit").click();
    await frame.locator(".sf-workspace[data-mode=edit]").waitFor();
  };
  const revision=async()=>{
    await button(video,"File").click();
    const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
    await button(video,"Save revision").click();
    assert.ok((await checkpoint).ok());
    const current=await read(path);
    return (await read(path+"/revisions/"+current.checkpoint_id)).content.clips;
  };
  const heading=frame.getByText("Title card",{exact:true});
  const form=frame.locator("fieldset").filter({has:heading}).first();
  const editTitle=async (title,update=false)=>{
    await button(frame,update?"T · Edit title":"T · Title").click();
    await form.locator("textarea").fill(title);
    await form.getByLabel("Font").selectOption("Georgia");
    await form.getByLabel("bold").check();
    await record(update?"title-revise":"title",video);
    const created=video.waitForResponse(r=>r.url().endsWith("/takes") && r.request().method()==="POST",{timeout:50000});
    await button(form,update?"Update title":"Insert title").click();
    const response=await created;
    assert.equal(response.status(),201);
    const seq=(await response.json()).data.sequence;
    await video.locator("#qbSave").filter({hasText:"Saved · "+(seq+1)}).waitFor({state:"attached"});
    await form.waitFor({state:"hidden"});
  };
  await home();
  await editTitle("Studio\nOpening");
  const clips=await revision();
  const base=clips.find(c=>c.track===0);
  const card=clips.find(c=>c.track===1);
  assert.equal(card.layout.parent_id,base.id);
  const source=card.takes[0];
  assert.equal(source.title.text,"Studio\nOpening");
  assert.ok(source.title.bold && source.movie.alpha);
  assert.deepEqual([source.movie.width,source.movie.height,source.movie.frames],[640,360,120]);
  assert.equal(card.active,source.id);
  await home();
  const visible=frame.locator('[data-clip-id="'+card.id+'"]').first();
  await visible.click();
  await record("title-visible",video);
  await editTitle("Studio\nFinal",true);
  const updated=(await revision()).find(c=>c.id===card.id);
  assert.deepEqual(updated.takes.map(t=>t.title.text),["Studio\nOpening","Studio\nFinal"]);
  assert.equal(updated.active,updated.takes[1].id);
  assert.equal(updated.takes[1].file_id,source.file_id);
  assert.notEqual(updated.takes[1].version_id,source.version_id);
  await home();
  await visible.click();
  await button(frame,"T · Edit title").click();
  assert.equal(await form.locator("textarea").inputValue(),"Studio\nFinal");
  assert.equal(await form.getByLabel("Font").inputValue(),"Georgia");
  assert.ok(await form.getByLabel("bold").isChecked());
  await button(form,"Cancel").click();
  await home();
  const before=await read(path);
  await frame.getByTitle("Insert a 2 second blank shot at the playhead",{exact:true}).click();
  // Moving the two linked layers, adding the gap, its length and its kind
  // all use durable changes. Do not snapshot while the journal is advancing.
  await video.locator("#qbSave").filter({hasText:"Saved · "+(before.sequence+5)}).waitFor({state:"attached"});
  const result=await revision();
  const blank=result.find(c=>c.layout.spacer);
  assert.deepEqual([blank.start,blank.details.length,blank.active],[0,48,null]);
  for(const original of [base,card])
    assert.equal(result.find(c=>c.id===original.id).start,original.start+48);
  await video.reload();
  await button(frame.locator(".sf-header"),"Edit").click();
  await frame.locator('[data-clip-id="'+blank.id+'"]').first().waitFor();
  await record("blank",video);
}

export async function checkBlade(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const head=await read(path);
  const {clips}= (await read(path+"/revisions/"+head.checkpoint_id)).content;
  const original=clips.find(c=>c.track===0 && c.active);
  const picture=frame.locator('[data-clip-id="'+original.id+'"]').first();
  await button(frame,"Blade tool").click();
  await picture.scrollIntoViewIfNeeded();
  await record("blade",video);
  const box=await picture.boundingBox();
  const copies=[];
  const trace=r=>{
    if(r.url().endsWith("/takes") && r.request().method()==="POST")copies.push(r);
  };
  video.on("response",trace);
  try{
    const attached=video.waitForResponse(r=>r.url().endsWith("/takes") && r.request().method()==="POST" &&
      r.request().postDataJSON().split_from===original.active);
    await picture.click({position:{x:Math.round(box.width/2),y:Math.round(box.height/2)}});
    const response=await attached;
    assert.equal(response.status(),201);
    const lastTake=(await response.json()).data.sequence;
    await video.locator("#qbSave").filter({hasText:"Saved · "+(lastTake+2)}).waitFor({state:"attached"});
  } finally {video.off("response",trace)}
  assert.deepEqual(copies.map(r=>r.request().postDataJSON().split_from),original.takes.map(t=>t.id));
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const saved=await read(path);
  const output=(await read(path+"/revisions/"+saved.checkpoint_id)).content.clips;
  const [left,right]=output.filter(c=>c.track===0 && c.active).sort((a,b)=>a.start-b.start);
  assert.equal(output.length,clips.length+1);
  assert.equal(left.play_frames+right.play_frames,original.play_frames);
  assert.equal(left.start+left.play_frames,right.start);
  assert.equal(left.trim.end,right.trim.first);
  assert.equal(right.trim.end,original.trim.end);
  assert.deepEqual(right.takes.map(t=>t.version_id),left.takes.map(t=>t.version_id));
  assert.deepEqual(right.takes.map(t=>t.split_chain),left.takes.map(t=>[t.id]));
  assert.equal(right.audio.take_id,right.takes[0].id);
  assert.equal(right.active,right.takes[1].id);
  await video.reload();
  await button(frame.locator(".sf-header"),"Edit").click();
  const second=frame.locator('[data-clip-id="'+right.id+'"]').first();
  await second.click();
  await frame.locator(".sf-clip-speed select").waitFor();
  assert.equal(await frame.locator(".sf-clip-speed select").inputValue(),"0.5");
  await record("split",video);
}

export async function checkLayers(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  let sequence=(await read(path)).sequence;
  const saved=async()=>video.locator("#qbSave").filter({hasText:"Saved · "+(++sequence)}).waitFor({state:"attached"});
  const label=name=>frame.getByLabel("Layer name: "+name,{exact:true});
  const title=label("Title");
  await title.fill("Opening credit");
  await title.press("Enter");
  await saved();
  const lane=frame.locator(".sft-layer").filter({has:label("Opening credit")}).first();
  await lane.getByTitle("Mute track",{exact:true}).click();
  await saved();
  await button(lane,"Hide Opening credit").click();
  await saved();
  await button(lane,"Lock Opening credit").click();
  await saved();
  await button(frame,"Add layer").click();
  await saved();
  const extra=label("Timeline 3");
  await extra.fill("Retouch");
  await extra.press("Enter");
  await saved();
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const revision=(await read(path)).checkpoint_id;
  const cut=(await read(path+"/revisions/"+revision)).content;
  const track=cut.layers.findIndex(l=>l.name==="Opening credit");
  const credit=cut.layers[track];
  assert.deepEqual([credit.muted,credit.visible,credit.locked],[true,false,true]);
  assert.equal(cut.clips.find(c=>c.takes.some(t=>t.title)).track,track);
  assert.equal(cut.layers.length,3);
  await video.reload();
  await button(frame.locator(".sf-header"),"Edit").click();
  await label("Retouch").waitFor();
  await button(lane,"Unlock Opening credit").waitFor();
  await lane.getByTitle("Unmute track",{exact:true}).waitFor();
  await button(lane,"Show Opening credit").waitFor();
  assert.ok(await label("Opening credit").evaluate(el=>el.readOnly));
  await lane.scrollIntoViewIfNeeded();
  await record("layers",video);
  await button(lane,"Unlock Opening credit").click();
  await saved();
  await button(lane,"Show Opening credit").click();
  await saved();
  await lane.getByTitle("Unmute track",{exact:true}).click();
  await saved();
}

export async function checkShotInfo(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  await video.reload();
  const head=await read(path);
  const {clips}=(await read(path+"/revisions/"+head.checkpoint_id)).content;
  const clip=clips.filter(c=>c.track===0 && c.active).sort((a,b)=>b.start-a.start)[0];
  let sequence=head.sequence;
  const saved=()=>video.locator("#qbSave").filter({hasText:"Saved · "+(++sequence)}).waitFor({state:"attached"});
  const panel=frame.locator(".rv-shot-description");
  const info=async()=>{
    await button(frame.locator(".sf-header"),"Edit").click();
    await frame.locator('[data-clip-id="'+clip.id+'"]').first().click();
    await frame.getByText("Info",{exact:true}).first().click();
    await panel.waitFor();
  };
  await info();
  const details={Description:"The river at dusk",Action:"A lantern rises",Dialogue:"Hold it there.",Location:"East bank","Camera notes":"Hold on the reflection"};
  for(const [field,value] of Object.entries(details)){
    const input=(field==="Camera notes"?panel.locator("label").filter({hasText:/^Camera notes/}).locator("textarea").first():panel.getByLabel(field,{exact:true}));
    await input.fill(value);
    await input.blur();
    await saved();
  }
  await button(panel,"Camera movement").click();
  await panel.locator("fieldset label").filter({hasText:/^Speed/}).locator("select").first().selectOption("1.5");
  await saved();
  await panel.getByLabel(/^Pan/).press("ArrowRight");
  await saved();
  await record("camera",video);
  await button(panel,"Camera movement").click();
  await panel.locator("summary").filter({hasText:"Asset tags"}).click();
  await panel.getByTitle("Add Props",{exact:true}).click();
  const input=panel.getByPlaceholder("New item · Enter");
  await input.fill("Lantern");
  await input.press("Enter");
  await saved();
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const current=await read(path);
  const values=(await read(path+"/revisions/"+current.checkpoint_id)).content.clips;
  const savedInfo=values.find(c=>c.id===clip.id).info;
  assert.equal(savedInfo.Camera,details["Camera notes"]);
  assert.equal(savedInfo.motion59.speed,1.5);
  assert.equal(savedInfo.motion59.cameraA.x,1);
  assert.deepEqual(savedInfo.tags59,["Lantern"]);
  assert.equal(savedInfo.categories41.Lantern,"Props");
  assert.ok(values.filter(c=>c.id!==clip.id).every(c=>!c.info?.Description));
  await video.reload();
  await info();
  for(const [field,value] of Object.entries(details))assert.equal(await (field==="Camera notes"?panel.locator("label").filter({hasText:/^Camera notes/}).locator("textarea").first():panel.getByLabel(field,{exact:true})).inputValue(),value);
  await panel.locator("summary").filter({hasText:"Asset tags"}).click();
  await button(panel,"Remove Lantern").waitFor();
  await panel.getByLabel("Description",{exact:true}).scrollIntoViewIfNeeded();
  await record("info",video);
}

function audioFixture(){
  const buf=Buffer.alloc(48044);
  buf.write("RIFF",0);buf.writeUInt32LE(48036,4);buf.write("WAVEfmt ",8);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(16000,24);buf.writeUInt32LE(32000,28);
  buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);
  buf.write("data",36);buf.writeUInt32LE(48000,40);
  for(let i=0;i<24000;i++)buf.writeInt16LE(Math.round(2000*Math.sin(i*2*Math.PI*440/16000)),44+2*i);
  return {name:"Test tone.wav",mimeType:"audio/wav",buffer:buf};
}

export async function checkAudioRack(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  let sequence=(await read(path)).sequence;
  const saved=()=>video.locator("#qbSave").filter({hasText:"Saved · "+(++sequence)}).waitFor({state:"attached"});
  const rack=frame.locator(".sound39").filter({has:frame.getByRole("button",{name:/Audio/})}).first();
  const tracks=rack.locator(".mix39");
  const open=async()=>{
    await button(frame.locator(".sf-header"),"Edit").click();
    await frame.locator(".sf-workspace[data-mode=edit]").waitFor();
    await rack.getByRole("button",{name:/Audio/}).first().click();
    await tracks.waitFor();
  };
  await video.reload();
  await open();
  await tracks.locator('input[type="file"]').setInputFiles(audioFixture());
  await tracks.getByText("Test tone.wav",{exact:true}).waitFor();
  await saved();
  await tracks.getByLabel("Volume",{exact:true}).press("ArrowLeft");
  await saved();
  await button(tracks,"Mute").click();
  await saved();
  const bar=tracks.getByTitle("Drag to move and attach to the shot below",{exact:true});
  const bounds=await bar.boundingBox();
  await video.mouse.move(bounds.x+5,bounds.y+8);
  await video.mouse.down();
  await video.mouse.move(bounds.x+45,bounds.y+8,{steps:6});
  await video.mouse.up();
  await saved();
  await record("audio",video);
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const head=await read(path);
  const cut=(await read(path+"/revisions/"+head.checkpoint_id)).content;
  const [sound]=cut.sounds;
  assert.equal(cut.sounds.length,1);
  assert.equal(sound.sound.samples,72000);
  assert.equal(sound.gain,0.95);
  assert.equal(sound.muted,true);
  assert.ok(sound.pin>0);
  assert.ok(cut.clips.some(c=>c.id===sound.anchor));
  await video.reload();
  await open();
  assert.equal(await tracks.getByLabel("Volume",{exact:true}).inputValue(),"0.95");
  await button(tracks,"Unmute").click();
  await saved();
  await record("audio-saved",video);
}

export async function checkAttachments(video,path,read,sample,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const head=await read(path);
  const {clips}=(await read(path+"/revisions/"+head.checkpoint_id)).content;
  const clip=clips.find(c=>c.active && c.track===0);
  const files=frame.locator(".sf-version-files:visible").first();
  let sequence=head.sequence;
  const saved=()=>video.locator("#qbSave").filter({hasText:"Saved · "+(++sequence)}).waitFor({state:"attached"});
  const open=async()=>{
    await video.reload();
    await button(frame.locator(".sf-header"),"Edit").click();
    await frame.locator('[data-clip-id="'+clip.id+'"]').first().click();
    await frame.getByText("Info",{exact:true}).first().click();
    await files.waitFor();
  };
  await open();
  const inputs=files.locator(".sf-project-files input[type=file]");
  await inputs.nth(0).setInputFiles({name:"Master.mp4",mimeType:"video/mp4",buffer:Buffer.from(sample,"base64")});
  await saved();
  const original=Buffer.from("Verified synthetic project document.");
  await inputs.nth(1).setInputFiles({name:"Source.txt",mimeType:"text/plain",buffer:original});
  await saved();
  const choice=files.locator(".sf-project-files select");
  await choice.selectOption({index:1});
  await saved();
  await button(video,"File").click();
  const checkpoint=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(video,"Save revision").click();
  assert.ok((await checkpoint).ok());
  const doc=await read(path);
  const updated=(await read(path+"/revisions/"+doc.checkpoint_id)).content.clips.find(c=>c.id===clip.id);
  const {attachments}=updated.takes.find(t=>t.id===updated.active);
  assert.deepEqual(attachments.files.map(f=>f.name),["Master.mp4","Source.txt"]);
  assert.equal(attachments.preview,attachments.files[0].version_id);
  assert.equal(attachments.delivery,null);
  await open();
  assert.ok((await choice.inputValue()).includes(attachments.preview));
  const [download]=await Promise.all([video.waitForEvent("download"),button(files,"Project / docs · Source.txt").click()]);
  const blocks=[];
  for await(const part of await download.createReadStream())blocks.push(part);
  assert.deepEqual(Buffer.concat(blocks),original);
  await files.locator(".sf-deliver summary").click();
  const buttonComplete=button(files,"Complete shot to deliver");
  await buttonComplete.scrollIntoViewIfNeeded();
  assert.ok(await buttonComplete.isDisabled());
  await record("files",video);
}

export async function checkSequences(video,path,read,record=async()=>{}){
  const frame=video.frameLocator("iframe[title=SceneFlow]");
  const head=await read(path);
  const original=(await read(path+"/revisions/"+head.checkpoint_id)).content;
  let sequence=head.sequence;
  const saved=()=>video.locator("#qbSave").filter({hasText:"Saved · "+(++sequence)}).waitFor({state:"attached"});
  const picker=frame.getByLabel("Timeline sequence",{exact:true});
  const open=async()=>{
    await video.reload();
    await button(frame.locator(".sf-header"),"Edit").click();
    await picker.waitFor();
  };
  const checkpoint=async()=>{
    await button(video,"File").click();
    const response=video.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
    await button(video,"Save revision").click();
    assert.ok((await response).ok());
    const doc=await read(path);
    return (await read(path+"/revisions/"+doc.checkpoint_id)).content;
  };
  const add=async (control,name)=>{
    await button(frame,control).click();
    await frame.getByLabel("Timeline name",{exact:true}).fill(name);
    await button(frame,"Create timeline").click();
    await saved();
    return picker.inputValue();
  };
  await open();
  assert.equal(await picker.inputValue(),original.id);
  const alternate=await add("Duplicate timeline","Agency cut");
  assert.notEqual(alternate,original.id);
  await record("duplicate",video);
  const blank=await add("New timeline","Trailer");
  const empty=await checkpoint();
  assert.equal(empty.id,blank);
  assert.deepEqual(empty.clips,[]);
  assert.deepEqual(empty.sequence_order,[original.id,alternate,blank]);
  const [source,copy]=empty.inactive;
  assert.deepEqual(copy.clips.map(c=>c.takes),source.clips.map(c=>c.takes));
  assert.deepEqual(copy.sounds,source.sounds);
  await open();
  assert.equal(await picker.inputValue(),blank);
  await record("empty",video);
  await button(frame,"Delete timeline").click();
  await button(frame.locator("dialog:visible"),"Delete timeline").click();
  await saved();
  assert.equal(await picker.inputValue(),alternate);
  await picker.selectOption(original.id);
  await saved();
  const recovered=await checkpoint();
  assert.equal(recovered.id,original.id);
  assert.deepEqual(recovered.sequence_order,[original.id,alternate]);
  const geometry=({id,active,start,track,trim,speed_quarters})=>({id,active,start,track,trim,speed_quarters});
  assert.deepEqual(recovered.clips.map(geometry),original.clips.map(geometry));
  assert.deepEqual(recovered.sounds,original.sounds);
  await open();
  assert.equal(await picker.inputValue(),original.id);
  await frame.locator(".sft-clip").first().waitFor();
  assert.deepEqual(await picker.locator("option").allTextContents(),["Timeline 1","Agency cut"]);
  await record("restored",video);
}

export async function checkMoodTasks(page,record=async()=>{}){
  const mood=page.frameLocator("iframe[title=Cutroom]");
  const saved=page.locator("#qbSave").filter({hasText:/Saved · \d+/});
  const picker=mood.getByRole("dialog",{name:"Add tasks to board"});
  const add=async(select)=>{
    await button(mood.getByRole("toolbar",{name:"Board tools"}),"Task list").click();
    await button(picker,"All tasks").click();
    const before=await saved.innerText();
    const item=select();
    const title=(await item.innerText()).trim();
    await item.click();
    await saved.filter({hasNotText:before}).waitFor();
    return title;
  };
  await page.reload();
  const single=await add(()=>picker.locator(".pm-job-results small:last-of-type ~ button").first());
  await add(()=>button(picker,"Studio"));
  const row=mood.locator(".pm-job-list");
  await row.waitFor();
  await row.getByText(single,{exact:true}).first().waitFor();
  await record("tasks",page);
  await button(page,"File").click();
  const response=page.waitForResponse(r=>r.url().endsWith("/revisions") && r.request().method()==="POST");
  await button(page,"Save board revision").click();
  assert.ok((await response).ok());
  await page.reload();
  await row.waitFor();
  assert.equal(await button(row,"All tasks").getAttribute("aria-pressed"),"true");
  await row.getByText(single,{exact:true}).first().waitFor();
  const work=mood.locator(".deskNote:not(.pm-job-list)").filter({hasText:single}).first();
  await work.locator("progress").waitFor();
  await record("tasks-saved",page);
}

async function grantDelivery(page,project,password,admin){
  await page.goto(new URL("/#/Projects/"+project+"/People",page.url()).href);
  await page.getByText("Creative tool access",{exact:true}).click();
  const controls=page.locator("details").filter({hasText:"Creative tool access"});
  const who=controls.locator("select").first();
  if(await who.inputValue()!==admin){
    await Promise.all([
      page.waitForResponse(r=>r.url().includes("/tools?person_id="+admin)),
      who.selectOption(admin)
    ]);
  }
  await button(controls,"Edit direct access").click();
  for(const tab of ["flow/edit","flow/upload","flow/review","flow/view"]){
    await controls.getByLabel("Add tab",{exact:true}).selectOption(tab);
    await button(controls,"Add tab setting").click();
    if(tab==="flow/view")continue;
    await controls.locator('select[aria-label$=" level"]').last().selectOption("edit");
    if(tab==="flow/review")await controls.getByLabel("Comment",{exact:true}).last().check();
    if(tab==="flow/upload")await controls.getByLabel("Upload",{exact:true}).last().check();
  }
  await button(controls,"Review tab settings").click();
  await controls.locator("input[type=password]").fill(password);
  await button(controls,"Confirm changes").click();
  await button(controls,"Confirm changes").waitFor({state:"hidden"});
}

export async function checkDelivery(page,member,project,password,record=async()=>{}){
  const origin=new URL(page.url()).origin;
  const read=async(p,path)=>(await (await p.request.get(origin+"/api/v1/"+path)).json()).data;
  const tools=await read(page,"projects/"+project+"/tools");
  assert.equal(tools.direct.length,0);
  await grantDelivery(page,project,password,tools.person_id);
  const doc=(await read(page,"documents?kind=cut")).find(t=>t.title==="Motion test"&&t.project_id===project);
  const path="documents/"+doc.id;
  const head=await read(page,path);
  assert.ok(head.review?.approve && head.review?.complete);
  const state=(await read(page,path+"/revisions/"+head.checkpoint_id)).content;
  const clip=state.clips.find(c=>c.takes.some(t=>t.attachments?.preview));
  const open=async tab=>{
    await tab.goto(origin+"/#/SceneFlow/"+project+"/"+doc.id);
    const frame=tab.frameLocator("iframe[title=SceneFlow]");
    await button(frame.locator(".sf-header"),"Edit").click();
    await frame.locator('[data-clip-id="'+clip.id+'"]').first().click();
    return frame;
  };
  {
    const p=page,frame=await open(p);
    await button(frame.locator(".sf-header"),"Upload").click();
await frame.locator(".sf-workspace[data-upload=true]").waitFor();
await frame.locator('[data-clip-id="'+clip.id+'"]').first().click();await button(frame,"Versions").click();
const info=button(frame,"Details for version 2");
await info.waitFor();
if(await info.getAttribute("aria-expanded")!=="true")await info.click();

    let seq=head.sequence;
    const saved=()=>p.locator("#qbSave").filter({hasText:"Saved · "+(++seq)}).waitFor({state:"attached"});
    const version=frame.locator(".vp-details:visible").filter({hasText:"Second.mp4"});
    await button(version,"Approve").click();
    await saved();
    await button(version,"Complete").waitFor();
    await record("approved",p);
    await button(version,"Complete").click();
    await saved();
    await record("complete",p);
  }
  const p=member,frame=await open(p);
  const actor=(await read(p,"session")).person_id;
  const current=await read(p,path);
  assert.equal(current.sequence,head.sequence+2);
  assert.ok(current.can_bind && !current.review?.complete);
  await frame.getByText("Info",{exact:true}).first().click();
const files=frame.locator(".sf-version-files:visible").first();
await files.locator(".sf-deliver summary").click();
await button(files,"Deliver Master.mp4").click();
await p.locator("#qbSave").filter({hasText:"Saved · "+(current.sequence+1)}).waitFor({state:"attached",timeout:35000});
await button(p,"File").click();
const checkpoint=p.waitForResponse(r=>r.url().endsWith("/revisions")&&r.request().method()==="POST");
await button(p,"Save revision").click();
assert.ok((await checkpoint).ok());
const after=await read(p,path);
const sealed=(await read(p,path+"/revisions/"+after.checkpoint_id)).content;
for(const s of [sealed,...sealed.inactive]){
  const target=s.clips.find(c=>c.id===clip.id);
  const version=target.takes.find(t=>t.id===clip.active);
  assert.equal(version.review_status,"complete");
  const {files,delivery}=version.attachments;
  assert.equal(delivery.master,files[0].version_id);
  assert.equal(delivery.source,files[1].version_id);
  assert.equal(delivery.actor,actor);
  assert.ok(delivery.at>1);
}
await p.reload();
await button(frame.locator(".sf-header"),"Edit").click();
await frame.locator('[data-clip-id="'+clip.id+'"]').first().click();
await frame.getByText("Info",{exact:true}).first().click();
await files.locator(".sf-deliver summary").click();
await files.getByText(/Delivered · Master.mp4/).first().waitFor();
assert.equal(await button(files,"Deliver Master.mp4").count(),0);

  await record("delivered",p);
}

export async function checkMoodPhotos(page,chip,record=async()=>{}){
  const mood=page.frameLocator("iframe[title=Cutroom]");
  const tools=mood.getByRole("toolbar",{name:"Board tools"});
  const saved=page.locator("#qbSave").filter({hasText:/Saved · \d+/});
  const store=async action=>{
    await saved.waitFor();
    const before=await saved.innerText();
    await action();
    await saved.filter({hasNotText:before}).waitFor();
  };
  await page.reload();
  const note=button(mood,"Edit board note");
  await note.click();
  const palette=mood.locator(".pm-note-tools");
  await store(()=>palette.getByLabel("Typeface").selectOption("Georgia"));
  await store(()=>palette.getByTitle("Bold",{exact:true}).click());
  await store(()=>palette.getByLabel("Note color",{exact:true}).fill("#cdeed3"));
  await record("type",page);
  await palette.getByTitle("Done",{exact:true}).click();
  await store(()=>button(tools,"Image").dblclick());
  const choose=button(mood,"Choose image");
  await choose.waitFor();
  await page.reload();
  const [chooser]=await Promise.all([page.waitForEvent("filechooser"),choose.click()]);
  await store(()=>chooser.setFiles({name:"Board.png",mimeType:"image/png",buffer:Buffer.from(chip,"base64")}));
  const photo=mood.locator("article.pm-card").filter({has:mood.locator(".photo-frame-control")}).first();
  await photo.hover();
  await button(photo,"Add caption").click();
  const input=photo.getByLabel("Image caption",{exact:true});
  await store(()=>input.fill("Reflection in cyan"));
  await button(photo,"Caption formatting").click();
  await store(()=>button(photo,"Italic text").click());
  await input.press("Enter");
  await photo.hover();
  await photo.locator(".photo-frame-control").first().click();
  await button(mood,"Rotate 90°").click();
  await record("rotate",page);
  await store(()=>button(mood,"Save framing").click());
  await button(page,"File").click();
  const response=page.waitForResponse(r=>r.url().endsWith("/revisions")&&r.request().method()==="POST");
  await button(page,"Save board revision").click();
  const res=await response;
  assert.ok(res.ok());
  const head=(await res.json()).data;
  const content=(await (await page.request.get(res.url()+"/"+head.id)).json()).data.content;
  const details=Object.values(content.layout.cards);
  const pic=details.find(v=>v.photo)?.photo;
  assert.equal(pic.name,"Board");
  assert.equal(pic.caption,"Reflection in cyan");
  assert.ok(pic.style.italic);
  assert.equal(pic.crop.turn,1);
  const styled=details.find(v=>v.fill==="#cdeed3");
  assert.equal(styled.typography.fontWeight,700);
  assert.equal(styled.typography.fontFamily,"Georgia");
  await page.reload();
  await photo.getByText("Reflection in cyan",{exact:true}).first().waitFor();
  await note.waitFor();
  assert.ok((await note.evaluate(el=>getComputedStyle(el).fontFamily)).includes("Georgia"));
  await record("photo-saved",page);
  const board=page.url();
  const pin=content.nodes.find(n=>n.kind==="image"&&n.image);
  await photo.hover();
  await photo.getByTitle("Picture breakdown",{exact:true}).click();
  await page.locator(".picWindow.embedded").waitFor();
  const route=new URL(page.url()).hash.split("/");
  assert.equal(route[4],pin.image.file_id);
  assert.equal(route[5],"1~~"+new URL(board).hash.split("/")[3]+"~"+pin.id);
  await record("photo-breakdown",page);
  await page.goto(board);
  await note.waitFor();
}

export async function checkCardDiscussion(page,chip,record=async()=>{}) {
  const frame=page.frameLocator("iframe[title=Cutroom]");
  const note=button(frame,"Edit board note");
  const chat=frame.getByRole("dialog",{name:/Discussion for Warm/}).first();
  const reopen=async()=>{
    await page.reload();
    await note.hover();
    await frame.getByRole("button",{name:/Discussion for Warm/}).first().click();
    await chat.waitFor();
  };
  const url=new URL(page.url()),doc=url.hash.split("/")[3];
  const path=url.origin+"/api/v1/documents/"+doc;
  const read=async suffix=>(await (await page.request.get(path+suffix)).json()).data;
  const seq=Number((await read("")).sequence);
  await reopen();
  assert.equal(await chat.getByLabel("Post to",{exact:true}).inputValue(),"board");
  const form=chat.locator(".thread-compose").last();
  await form.getByLabel("Message",{exact:true}).fill("Keep the horizon low");
  await form.getByLabel("Attach images to message").setInputFiles({
    name:"Board-note.png",mimeType:"image/png",buffer:Buffer.from(chip,"base64"),
  });
  await button(form,"Remove Board-note.png").waitFor();
  await button(form,"Post message").click();
  await page.locator("#qbSave").filter({hasText:"Saved · "+(seq+1)}).waitFor({state:"attached"});
  await reopen();
  await chat.getByText("Keep the horizon low",{exact:true}).first().waitFor();
  await record("discussion",page);
  await chat.getByText("Card tasks",{exact:true}).click();
  await button(chat,"Make task").click();
  await chat.getByLabel("Tasks, one per line").fill("Frame the river");
  await button(chat,"Create tasks").click();
  const dialog=page.getByRole("dialog",{name:"File"});
  await button(dialog,"Confirm work links").waitFor();
  assert.ok(!(await dialog.innerText()).includes("Keep the horizon low"));
  await record("card-review",page);
  await button(dialog,"Confirm work links").click();
  await dialog.waitFor({state:"hidden"});
  const task=chat.locator(".dsJob").filter({hasText:"Frame the river"}).first();
  await task.waitFor();
  const [link]=await read("/work-links");
  const head=await read("");
  const snapshot=await read("/revisions/"+head.checkpoint_id);
  const card=snapshot.content.layout.cards[link.source_id];
  assert.equal(card.discussion[0].body,"Keep the horizon low");
  assert.equal(card.discussion[0].images[0].name,"Board-note.png");
  await task.click();
  await button(page,"Open in Moodboard").click();
  await note.waitFor();
  await record("card-return",page);
}

export async function checkLift(video,record=async()=>{}){
  const flow=video.frameLocator("iframe[title=SceneFlow]");
  const ready=()=>flow.locator("video[data-composite-layer]").first().waitFor({timeout:22000});
  await ready();
  await button(flow.locator(".sf-header"),"Edit").click();
  const clip=flow.locator(".sft-clip").first();
  await clip.click({button:"right"});
  const lift=button(video,"Lift from timeline");
  await lift.waitFor();
  const read=()=>video.evaluate(()=>window.qStudio.read().clips.map(c=>({
    id:c.id,track:c.track,start:c.start,active:c.active,spacer:!!c.layout?.spacer,
  })));
  const [source]=await read();
  assert.ok(source.active);
  await record("lift-menu",video);
  await lift.click();
  await video.waitForFunction(()=>window.qStudio?.read().clips.some(c=>c.layout?.spacer));
  assert.ok(await video.evaluate(()=>window.qStudio.finish()));
  const check=async()=>{
    const saved=await read();
    assert.equal(saved.length,2);
    assert.deepEqual(saved.find(c=>c.id===source.id),{...source,track:1});
    assert.ok(saved.some(c=>c.spacer&&c.track===0&&c.start===source.start));
  };
  await check();
  await video.reload();
  await ready();
  await check();
  await record("lift-reopened",video);
}

export async function checkStoryAudio(story,record=async()=>{}){
  const frame=story.frameLocator("iframe[title=SceneFlow]");
  const cover=frame.getByTitle("Scene cover",{exact:true}).first();
  const audio=frame.locator(".st-sequence .sound39").getByRole("button",{name:/Audio/}).first();
  const mix=frame.locator("#soundRack40 .mix39");
  const read=()=>story.evaluate(()=>window.qStudio.read());
  const flush=async()=>{
    assert.ok(await story.evaluate(()=>window.qStudio.finish()));
  };
  await cover.click();
  await flush();
  const saved=(await read()).shots.find(s=>s.direction.masterPanelId);
  assert.ok(saved?.panels.some(panel=>panel.id===saved.direction.masterPanelId));
  await audio.click();
  await mix.locator("input[type=file]").setInputFiles({...audioFixture(),name:"Board tone.wav"});
  await mix.getByText("Board tone.wav",{exact:true}).first().waitFor();
  const gain=mix.getByLabel("Volume",{exact:true}).first();
  await gain.press("ArrowLeft");
  await button(mix,"Mute").click();
  await flush();
  const [track]=(await read()).sounds;
  assert.equal(track.name,"Board tone.wav");
  assert.ok(track.muted);
  assert.equal(track.gain,0.95);
  assert.equal(track.anchor,saved.id);
  await record("board-audio",story);
  await button(story,"File").click();
  const checkpoint=story.waitForResponse(r=>r.url().endsWith("/revisions")&&r.request().method()==="POST");
  await button(story,"Save revision").click();
  assert.ok((await checkpoint).ok());
  await story.reload();
  await audio.click();
  await button(mix,"Unmute").waitFor();
  assert.equal(await gain.inputValue(),"0.95");
  const restored=await read();
  assert.deepEqual(restored.sounds,[track]);
  assert.equal(restored.shots.find(s=>s.id===saved.id).direction.masterPanelId,saved.direction.masterPanelId);
  await record("board-audio-reopened",story);
  await audio.click();
}
