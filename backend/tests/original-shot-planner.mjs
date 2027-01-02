import assert from "node:assert/strict";

const button=(page,name)=>page.getByRole("button",{name,exact:true}).first();
export async function planShots(member,project,record=async()=>{}) {
  const root=new URL(member.url()).origin+"/#/Projects/"+project+"/Production/";
  const rows=member.locator("table.spTable tbody tr");
  const heading="Boat enters the second frame";
  await member.goto(root+"Shot%20list");
  const shot=member.getByLabel("Select "+heading,{exact:true});
  await shot.waitFor({timeout:22000});
  await button(member,"Columns").click();
  await member.getByRole("checkbox",{name:"Description",exact:true}).uncheck();
  await button(member,"Save columns").click();
  await member.getByText("Columns saved",{exact:true}).waitFor();
  await member.reload();
  await shot.waitFor();
  assert.equal(await member.getByRole("columnheader",{name:/Description/}).count(),0);
  await shot.check();
  await member.getByLabel("Select Panel 1",{exact:true}).first().check();
  await record("sheet",member);
  await button(member,"Plan selected (2)").click();
  const form=member.getByRole("dialog").last();
  const title=form.getByLabel("Task title",{exact:true});
  await title.first().fill("Time the wide shot");
  await title.last().fill("Check the first panel");
  await record("plan",member);
  const [proposal]=await Promise.all([
    member.waitForResponse(r=>r.url().endsWith("/production/work-reviews")&&r.request().method()==="POST"),
    button(form,"Save & connect").click(),
  ]);
  assert.equal(proposal.status(),200);
  await button(form,"Confirm work links").waitFor();
  await record("confirm",member);
  await button(form,"Confirm work links").click();
  await form.waitFor({state:"hidden",timeout:23000});
  await member.reload();
  const connected=rows.filter({hasText:"Time the wide shot"});
  await connected.waitFor();
  assert.ok(await shot.isDisabled());
  assert.equal(await rows.filter({hasText:"Check the first panel"}).count(),1);
  await record("linked",member);
  await connected.getByRole("button",{name:/Time the wide shot/}).first().click();
  await button(member,"Open in Storyboard").waitFor();
  await record("task",member);
  await button(member,"Open in Storyboard").click();
  await member.frameLocator("iframe[title=SceneFlow]").getByText("Storyboard",{exact:true}).first().waitFor({timeout:20000});
  assert.ok(new URL(member.url()).hash.startsWith("#/Storyboard/"+project));
  await member.goto(root+"Breakdown");
  await rows.filter({hasText:"Check the first panel"}).waitFor();
  await member.goto(root+"Progress");
  await button(member,"Expand all").click();
  await button(member,"Time the wide shot").waitFor();
  await record("progress",member);
}

export async function planScene(member,project,writer,record=async()=>{},chip,footage=false,manager) {
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const title="INT. STUDIO - DAWN";
  const scene=frame.locator(".sp-editable[data-block]").first();
  await scene.click();
  await writer.keyboard.press("Control+a");
  await writer.keyboard.insertText(title);
  await scene.blur();
  await writer.locator("#qbSave").filter({hasText:/Saved · [1-9]/}).waitFor({state:"attached"});
  const id=await scene.getAttribute("data-block");
  const document=new URL(writer.url()).hash.split("/")[3];
  await button(writer,"File").click();
  await button(writer,"Save revision").click();
  await writer.getByText(/Opened revision 1/).waitFor({state:"attached"});
  await writer.reload();
  await scene.waitFor();
  assert.equal((await scene.innerText()).trim(),title);
  assert.equal(await scene.getAttribute("data-block"),id);
  await record("script",writer);
  await checkSceneJobs(writer,record);
  await checkScriptComments(writer,record,chip);
  await checkSceneCards(writer,record,footage);
  await checkCrew(writer,record);
  await checkLanguages(writer,record);
  await checkLocation(writer,record,chip);
  await checkLocationMap(writer,record);
  await checkLocationWork(writer,record);
  if(chip)await checkGalleryWork(writer,record,chip);
  await checkBeatAndTake(writer,record);
  await checkLinkedPlan(writer,record);
  await checkPlanShare(writer,record);
  if(manager)await checkCallSchedule(writer,manager,record);
  if(typeof footage==="string"&&footage)await checkBehindScenes(writer,record,footage);
  await writer.close();

  const root=new URL(member.url()).origin+"/#/Projects/"+project+"/Production/";
  const row=member.locator("button.spSource").filter({hasText:title}).filter({hasNotText:"To plan"});
  await member.goto(root+"Breakdown");
  await row.waitFor({timeout:22000});
  assert.equal(await member.getByText(/INT\. CABIN - NIGHT/).count(),0);
  await record("breakdown",member);
  await row.click();
  const heading=member.frameLocator("iframe[title=Cutroom]").locator(".sp-editable[data-block]").first();
  await heading.waitFor({timeout:22000});
  const route=new URL(member.url()).hash.split("/");
  assert.equal(route[1],"Cutroom");
  assert.equal(route[3],document);
  assert.equal(new URLSearchParams(Buffer.from(route[4].slice(1),"base64url").toString()).get("anchor"),id);
  assert.equal((await heading.innerText()).trim(),title);
  await record("scene",member);
}

export async function checkSceneJobs(writer,record=async()=>{}){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const scene=frame.locator(".sp-editable[data-block]").first();
  await scene.click();
  const id=await scene.getAttribute("data-block");
  const tools=frame.locator(".inspector-list-heading").filter({hasText:"Make task"}).first();
  const work=writer.getByRole("dialog",{name:"File"});
  const url=new URL(writer.url()),doc=url.hash.split("/")[3];
  const read=async route=>(await (await writer.request.get(url.origin+"/api/v1/"+route)).json()).data;
  const links=async()=>(await read("documents/"+doc+"/work-links")).filter(row=>row.source_id===id);
  await tools.hover();
  await button(tools,"Make task").click();
  await frame.getByLabel("Tasks, one per line").fill("Stage the key light\nMove the flag");
  const form=frame.locator(".dsJobs form").first();
  await form.locator("input[name=group]").check();
  await form.locator("input[name=hours]").fill("1.25");
  await record("jobs",writer);
  await button(form,"Create tasks").click();
  await button(work,"Confirm work links").waitFor();
  assert.equal((await links()).length,0);
  await record("review",writer);
  await button(work,"Confirm work links").click();
  await work.waitFor({state:"hidden"});
  const jobs=frame.locator(".dsJobs .dsJob");
  await jobs.filter({hasText:"Stage the key light"}).waitFor();
  const rows=await links();
  assert.deepEqual(rows.map(row=>row.relation).sort(),["primary","related"]);
  const tasks=await Promise.all(rows.map(row=>read("tasks/"+row.task_id)));
  assert.ok(tasks[0].parent_id && tasks[0].parent_id===tasks[1].parent_id);
  assert.ok(tasks.every(t=>t.estimated_hours===1.25&&t.type==="Scenes"));
  await writer.reload();
  await scene.click();
  await tools.hover();
  await button(tools,"Connect").click();
  const select=frame.getByLabel("Connect to an existing task");
  const candidate=select.locator("option").filter({hasText:"INT. STUDIO - DAWN"}).first();
  await candidate.waitFor({state:"attached"});
  await select.selectOption(await candidate.getAttribute("value"));
  await button(frame,"Link task").click();
  await button(work,"Confirm work link").waitFor();
  await record("connect",writer);
  await button(work,"Confirm work link").click();
  await work.waitFor({state:"hidden"});
  await jobs.nth(2).waitFor();
  assert.equal((await links()).length,3);
  await tools.hover();
  await frame.getByTitle("Open task planner",{exact:true}).first().click();
  await button(work,"Review sync").waitFor();
  assert.equal(await work.getByRole("button",{name:"Review unlink",exact:true}).count(),3);
  await record("planner",writer);
  await button(work,"Close").click();
}

export async function checkScriptComments(writer,record=async()=>{},chip){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const scene=frame.locator(".sp-editable[data-block]").first();
  const url=new URL(writer.url()),doc=url.hash.split("/")[3];
  const read=async suffix=>(await (await writer.request.get(url.origin+"/api/v1/documents/"+doc+suffix)).json()).data;
  // A linked plan and a comment may each advance the journal. Check the
  // acknowledged content instead of assuming a specific number of writes.
  const saved=async n=>{
    await writer.waitForFunction(step=>{
      const notes=window.qStudio?.read().entries[0].info?.notes||[];
      const note=notes.find(item=>item.body==="Try dawn light");
      if(step===1)return !!note;
      if(step===2)return note?.replies?.some(r=>r.body==="Light from the left");
      if(step===3)return note?.resolved;
      return notes.some(item=>item.sceneDiscussion&&item.body==="Review the window position");
    },n);
    assert.ok(await writer.evaluate(()=>window.qStudio.finish()));
  };
  await scene.click();
  await scene.press("Home");
  await writer.keyboard.press("Control+Shift+ArrowRight");
  const text=await scene.evaluate(n=>n.ownerDocument.getSelection().toString());
  assert.equal(text,"INT");
  const add=frame.getByRole("menuitem",{name:"Add comment"});
  if(!await add.isVisible())await scene.click({button:"right",position:{x:14,y:10}});
  await add.click();
  await frame.getByLabel("New comment",{exact:true}).fill("Try dawn light");
  if(chip){
    await frame.getByLabel("Attach images to new comment").setInputFiles({
      name:"Window.png",mimeType:"image/png",buffer:Buffer.from(chip,"base64"),
    });
    await button(frame,"Remove Window.png").waitFor();
  }
  await button(frame,"Post").click();
  await saved(1);
  const card=frame.locator(".fb-card").filter({hasText:"Try dawn light"}).first();
  const open=async()=>{
    await writer.reload();
    await card.waitFor({state:"attached"});
    if(!await card.isVisible())await frame.getByRole("button",{name:/Open comment from/}).first().click();
    await card.hover();
  };
  await open();
  await card.getByRole("button",{name:/Reply to comment/}).click();
  await card.locator("textarea").fill("Light from the left");
  await button(card,"Reply").click();
  await saved(2);
  await open();
  await card.filter({hasText:"Light from the left"}).waitFor();
  await record("reply",writer);
  await button(card,"Resolve comment").click();
  await saved(3);
  await writer.reload();
  await scene.click();
  await button(frame,"Discussion").click();
  const composer=frame.locator(".thread-compose").first();
  await composer.getByLabel("Message",{exact:true}).fill("Review the window position");
  await button(composer,"Post message").click();
  await saved(4);
  await writer.reload();
  await scene.click();
  if(!await frame.getByText("Review the window position",{exact:true}).first().isVisible())await button(frame,"Discussion").click();
  await frame.getByText("Review the window position",{exact:true}).first().waitFor();
  await record("discussion",writer);
  await button(writer,"File").click();
  const savedCopy=writer.waitForResponse(r=>r.url().endsWith("/revisions")&&r.request().method()==="POST");
  await button(writer,"Save revision").click();
  const response=await savedCopy;
  assert.equal(response.ok(),true);
  const revision=(await response.json()).data;
  const [row]=(await read("/revisions/"+revision.id)).content.entries;
  const note=row.info.notes.find(n=>n.body==="Try dawn light");
  assert.equal(note.resolved,true);
  assert.equal(note.quote,text);
  if(chip){
    const [image]=note.images;
    assert.equal(image.name,"Window.png");
    const part=url.origin+"/api/v1/files/"+image.file_id;
    assert.equal((await writer.request.get(part)).status(),404);
    const data=await writer.request.get(part+"/versions/"+image.version_id+"/content");
    assert.equal(data.status(),200);
    assert.deepEqual(await data.body(),Buffer.from(chip,"base64"));
  }
  assert.equal(note.replies[0].body,"Light from the left");
  assert.deepEqual(note.ranges,[{blockId:row.id,start:0,end:3}]);
  assert.ok(row.info.notes.find(n=>n.sceneDiscussion&&n.body==="Review the window position"));
}

export async function checkSceneCards(writer,record=async()=>{},footage=true){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const mode=frame.getByLabel("Card content");
  const selector=frame.getByLabel("Right window content");
  const heading=frame.locator(".sp-editable[data-block]").first();
  const cards=async()=>{await button(frame,"Scene Cards").click();await mode.waitFor();};
  await writer.reload();
  await heading.click();
  await selector.selectOption("Storyboard");
  const reel=frame.locator(".reel36").last();
  await reel.locator(".r36strip img[src*='/versions/']").first().waitFor({state:"attached"});
  const current=()=>reel.locator(".r36strip [aria-current=true]").getAttribute("data-panel");
  const first=await current();
  await button(reel,"Next panel").click();
  assert.notEqual(await current(),first);
  const open=await reel.locator("a").first().getAttribute("href");
  assert.match(open,/#\/Storyboard\//);
  const params=new URLSearchParams(Buffer.from(open.split("/").at(-1).slice(1),"base64url").toString());
  assert.equal(params.get("panel"),await current());
  await reel.locator(".r36picture img[src*='/versions/']").waitFor();
  await record("reel",writer);
  await button(reel,"Previous panel").click();
  await button(reel,"Play animatic").click();
  await reel.locator("input").evaluate(el=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Storyboard clock did not start")),5000);
    const tick=()=>{if(Number(el.value)>.08){clearTimeout(timer);resolve();}else requestAnimationFrame(tick);};
    tick();
  }));
  await button(reel,"Play animatic").click();
  await selector.selectOption("Inspector");
  await cards();
  await mode.selectOption("Storyboard");
  const master=frame.getByRole("img",{name:"Storyboard",exact:true}).first();
  assert.equal(await master.evaluate(async el=>{await el.decode();return el.naturalWidth;}),12);
  await record("masters",writer);
  if(footage){
    await mode.selectOption("SceneFlow");
    const cut=frame.locator(".sc-card .cut35").first(),player=cut.locator("video");
    await button(cut,"Play").click();
    assert.equal(await player.evaluate(el=>new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),7000);
      const tick=()=>{if(!el.paused && el.currentTime>.08){clearTimeout(timer);resolve(true);}else if(el.isConnected)requestAnimationFrame(tick);};
      tick();
    })),true);
    await button(cut,"Pause").click();
    assert.match(await player.getAttribute("src"),/^\/api\/v1\/files\/[^/]+\/versions\/[^/]+\/content$/);
    const fits=await cut.evaluate(el=>el.querySelector(".cutBar").getBoundingClientRect().bottom<=el.closest(".sc-card").getBoundingClientRect().bottom+1);
    assert.ok(fits);
    await record("card-player",writer);
  }
  await mode.selectOption("Notes");
  const note=frame.getByLabel("Info for scene 1",{exact:true}).first();
  const status=writer.locator("#qbSave"),old=await status.innerText();
  await note.fill("Tighten the entrance");
  await note.blur();
  await status.filter({hasText:/Saved · \d+/,hasNotText:old}).waitFor({state:"attached"});
  await writer.reload();await cards();await mode.selectOption("Notes");
  assert.equal(await note.inputValue(),"Tighten the entrance");
  await record("card-notes",writer);
  await button(frame,"Screenplay").click();
  await heading.waitFor();
}

export async function checkCrew(writer,record=async()=>{}){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const side=frame.getByLabel("Right window content");
  const team=frame.locator(".crewPanel").last();
  const edit=team.locator("form").first();
  const status=writer.locator("#qbSave");
  async function save(action){
    const old=await status.innerText();
    await action();
    await status.filter({hasText:/Saved · \d+/,hasNotText:old}).waitFor({state:"attached"});
  }
  async function open(){
    await frame.locator(".sp-editable[data-block]").first().click();
    await side.selectOption("Team");
    await team.getByText("Studio Member",{exact:true}).first().waitFor();
  }
  await open();
  await button(team,"Freelancer").click();
  await edit.getByLabel("Name",{exact:true}).fill("Ari River");
  await edit.getByLabel("Position",{exact:true}).fill("Gaffer");
  await save(()=>button(edit,"Save").click());
  await writer.reload();await open();
  await team.getByText("Ari River",{exact:true}).first().waitFor();
  await record("crew",writer);
  await save(()=>button(team,"Org chart").click());
  await frame.locator(".pm-card").first().waitFor();
  await record("crew-board",writer);
  await writer.reload();
  await button(frame,"Mood board").click();
  await button(frame,"Org chart · Alif").click();
  await frame.locator('.pm-card[data-desk="Person"]').first().waitFor();
  await record("crew-reopen",writer);
}

export async function checkLanguages(writer,record=async()=>{}){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const versions=frame.getByRole("region",{name:"Language versions"});
  const heading=frame.getByLabel(/Translation · Scene Heading/).first();
  const save=writerSave(writer);
  await writer.reload();
  await button(frame,"Languages").click();
  await button(versions,"Add version").click();
  await versions.getByPlaceholder("Language name or code").fill("Bangla");
  await save(()=>button(versions,"Add").click());
  const title="ইন্ট. স্টুডিও - ভোর";
  await save(async()=>{await heading.fill(title);await heading.blur();});
  await writer.reload();
  await button(frame,"Languages").click();
  await frame.getByLabel("Script language",{exact:true}).selectOption("bn");
  await heading.waitFor();
  const saved=await heading.evaluate(el=>el.value??el.innerText);
  assert.equal(saved.trim(),title);
  await record("languages",writer);
}

function writerSave(writer){
  const status=writer.locator("#qbSave");
  return async action=>{
    const old=await status.innerText();
    await action();
    await status.filter({hasText:/Saved · \d+/,hasNotText:old}).waitFor({timeout:23000});
  };
}

async function openLocation(writer){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const item=frame.locator(".dock-asset");
  await writer.reload();
  await button(frame,"Breakdown").click();
  await frame.getByText("Studio",{exact:true}).first().click();
  await item.getByLabel("Production level").waitFor();
  await item.evaluate(el=>new Promise(resolve=>el.ownerDocument.defaultView.requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
  async function panel(name,expanded=true){
    const control=item.getByText(name,{exact:true}).first();
    const toggle=control.locator("xpath=ancestor-or-self::button[@aria-expanded][1]");
    if(!await toggle.count()||await toggle.getAttribute("aria-expanded")!==String(expanded))await control.click();
  }
  return {item,frame,panel,save:writerSave(writer)};
}

export async function checkLocation(writer,record=async()=>{},chip){
  const {item,panel,save}=await openLocation(writer);
  const level=item.getByLabel("Production level");
  await save(()=>level.selectOption("2"));
  await panel("Add description");
  const desc=item.getByLabel("Item description");
  const text="South stage by the large window";
  await save(async()=>{await desc.fill(text);await desc.blur();});
  await panel("Discussion");
  const message="Leave room for the dolly";
  await item.getByPlaceholder("Message").or(item.getByLabel("Message",{exact:true})).first().fill(message);
  await save(()=>button(item,"Post message").click());
  await openLocation(writer);
  assert.equal(await level.inputValue(),"2");
  await item.getByText(text,{exact:true}).first().waitFor();
  await panel("Discussion");
  await item.getByText(message,{exact:true}).first().waitFor();
  await record("location-discussion",writer);
  await panel("Discussion",false);
  if(chip){
    await save(()=>item.getByLabel("Add cover image").setInputFiles({
      name:"Set-photo.png",mimeType:"image/png",buffer:Buffer.from(chip,"base64"),
    }));
    await openLocation(writer);
    const cover=item.locator(".asset-cover img[src*='/versions/']").first();
    await cover.waitFor();
    await cover.evaluate(image=>image.decode());
    const bytes=await writer.request.get(new URL(await cover.getAttribute("src"),writer.url()).href);
    assert.deepEqual(await bytes.body(),Buffer.from(chip,"base64"));
    await record("location-cover",writer);
  }
}

export async function checkLocationMap(writer,record=async()=>{}){
  const {item,panel,save}=await openLocation(writer);
  const map=item.locator(".map46").first();
  await panel("Map");
  await button(map,"Edit map").click();
  await save(()=>button(map,"+ Angle").click());
  const point=map.locator("[data-camera50]").first();
  const id=await point.getAttribute("data-point");
  await openLocation(writer);
  await panel("Map");
  await point.waitFor();
  assert.equal(await point.getAttribute("data-point"),id);
  await button(map,"Edit map").click();
  await record("location-map",writer);
}

export async function checkLocationWork(writer,record=async()=>{}){
  const {item,panel}=await openLocation(writer);
  const name="Inspect the window track";
  const cover=item.locator(".asset-cover img[src*='/versions/']").first();
  if(await cover.count()){
    await cover.evaluate(image=>image.decode());
    await record("location-cover",writer);
  }
  await panel("Tasks");
  await item.getByText("Tasks",{exact:true}).first().hover();
  await button(item,"Make task").click();
  await item.getByLabel("Tasks, one per line").fill(name);
  await button(item,"Create tasks").click();
  await button(writer,"Confirm work links").waitFor();
  await writer.getByText("Create primary task · "+name,{exact:true}).first().waitFor();
  await record("location-task-review",writer);
  await button(writer,"Confirm work links").click();
  const job=item.locator(".dsJob").filter({hasText:name});
  await job.waitFor();
  await openLocation(writer);
  if(!await job.isVisible())await panel("Tasks");
  await job.waitFor();
  assert.match(await job.innerText(),/Primary/);
  await record("location-task",writer);
}

export async function checkBehindScenes(writer,record=async()=>{},sample){
  const path=new URL(writer.url());
  const script=path.hash.split("/")[3];
  const {item,panel,save}=await openLocation(writer);
  await panel("Behind the scenes");
  const input=item.locator(".bts59 input[type=file]").first();
  await save(()=>input.setInputFiles({name:"BTS.mp4",mimeType:"video/mp4",buffer:Buffer.from(sample,"base64")}));
  await openLocation(writer);
  await panel("Behind the scenes");
  const build=button(item,"Make SceneFlow timeline");
  await build.waitFor();
  await record("behind-scenes",writer);
  await build.click();
  await writer.waitForURL(/#\/SceneFlow\//);
  const cut=new URL(writer.url()).hash.split("/")[3];
  const status=writer.locator("#qbSave").filter({hasText:"Saved · 4"});
  await status.waitFor({timeout:35000});
  const content=async id=>{
    const result=await writer.request.get(path.origin+"/api/v1/documents/"+id+"/content");
    assert.ok(result.ok());return (await result.json()).data.content;
  };
  const reel=Object.values((await content(script)).materials).find(m=>m.kind==="reel");
  assert.equal(reel.flow,cut);
  assert.equal(reel.files[0].name,"BTS.mp4");
  const take=(await content(cut)).clips[0].takes[0];
  assert.equal(take.movie.frames,48);
  await record("behind-timeline",writer);
  await writer.reload();
  await status.waitFor();
  assert.equal((await content(cut)).clips.length,1);
  await writer.goto(path.href);
  await button(writer.frameLocator("iframe[title=Cutroom]"),"Breakdown").waitFor();
  await openLocation(writer);
  await panel("Behind the scenes");
  assert.ok((await item.locator("a[data-reel]").getAttribute("href")).includes(cut));
  await button(item,"Play here").click();
  await item.locator(".cut35 video").first().evaluate(v=>new Promise((resolve,reject)=>{
    if(v.readyState>=2)return resolve(true);
    v.onloadeddata=()=>resolve(true);v.onerror=()=>reject(Error("Linked movie failed to load"));
    setTimeout(()=>reject(Error("Linked movie timed out")),10000);
  }));
  await record("behind-preview",writer);
}

export async function checkBeatAndTake(writer,record=async()=>{}){
  const save=writerSave(writer);
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const side=frame.getByLabel("Left window content",{exact:true});
  const title=frame.getByLabel("Beat title",{exact:true}).first();
  const memo=frame.getByLabel("Beat description",{exact:true}).first();
  const beat="The opening";
  await writer.reload();
  await side.selectOption({label:"Step board"});
  await save(()=>button(frame,"Add beat").click());
  await save(()=>title.fill(beat));
  await save(()=>memo.fill("We see the full studio"));
  await writer.reload();
  await side.selectOption({label:"Step board"});
  await button(frame,"Beat "+beat).click();
  assert.equal(await memo.inputValue(),"We see the full studio");
  await record("step-board",writer);

  async function shooting(){
    await writer.reload();
    await button(frame,"Script coverage").click();
    await button(frame,"Shooting script").click();
  }
  await shooting();
  const line=frame.locator(".shoot-scroll .sp-editable").first();
  await line.waitFor();
  const box=await line.boundingBox();
  await writer.mouse.click(box.x+2,box.y+box.height/2);
  await save(()=>writer.mouse.click(box.x+Math.min(box.width-3,176),box.y+box.height/2));
  const detail=frame.locator(".shoot-log");
  const close=button(frame,"Close take feedback");
  if(await close.isVisible())await close.click();
  await save(()=>detail.getByLabel("Take notes").fill("Watch the eyeline"));
  await save(()=>button(detail,"Good").click());
  await detail.getByLabel("Create preset tag").click();
  await detail.getByLabel("Tag label").fill("Print");
  await save(()=>button(detail,"Apply").click());
  await record("shooting",writer);
  await shooting();
  await button(frame,"Shooting takes").click();
  const log=frame.locator(".take-sheet");
  await log.getByTitle("Print",{exact:true}).first().waitFor();
  assert.equal(await log.getByLabel("Rating",{exact:true}).first().inputValue(),"Good");
  assert.equal(await detail.getByLabel("Take notes").inputValue(),"Watch the eyeline");
  await record("take-log",writer);
}

export async function checkLinkedPlan(writer,record=async()=>{}){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const status=frame.locator(".cvInfo header small");
  const description=frame.locator(".cvInfo label").filter({hasText:"Description"}).locator("textarea").first();
  const label="Track along the window";
  const open=async()=>{await writer.reload();await button(frame,"Script coverage").click();};
  await open();
  const add=frame.locator("button.cvAdd");
  const code=(await add.innerText()).replace(/^Create( shot)?\s+/u,"").trim();
  await add.click();
  await status.filter({hasText:"Saved"}).waitFor();
  await description.fill(label);
  await status.filter({hasText:"Saved"}).waitFor();
  await record("linked-plan",writer);
  await open();
  await button(frame,"Shot list").click();
  const owner=frame.getByLabel("Assigned to "+code,{exact:true});
  await owner.waitFor();
  assert.ok(await frame.locator("textarea").evaluateAll((fields,s)=>fields.some(f=>f.value===s),label));
  await owner.selectOption({label:"Studio Member"});
  await status.filter({hasText:"Saved"}).waitFor();
  await record("linked-sheet",writer);
  const task=owner.locator("xpath=ancestor::tr[1]").locator("button.make62");
  await task.click();
  await button(writer,"Confirm work links").waitFor();
  await record("linked-shot-review",writer);
  await button(writer,"Confirm work links").click();
  await button(frame,"Open task").first().waitFor();
  await open();
  await button(frame,"Shot list").click();
  await frame.locator("tr").filter({hasText:"Studio Member"}).filter({hasText:"Open task"}).first().waitFor();
  await record("linked-shot-task",writer);
}

export async function checkPlanShare(writer,record=async()=>{}){
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const save=writerSave(writer);
  const path=writer.url();
  const open=async()=>{await writer.reload();await button(frame,"Script coverage").click();};
  const description=frame.locator(".cvInfo label").filter({hasText:"Description"}).locator("textarea").first();
  const plans=frame.getByLabel("Saved Planning script");
  async function share(){
    await button(frame,"Share").click();
    const dialog=writer.getByRole("dialog",{name:"Share",exact:true});
    const url=await dialog.getByLabel("Link",{exact:true}).inputValue();
    await button(dialog,"Close").click();
    return new URL(url);
  }
  const origin=new URL(path).origin;
  await open();
  const original=await description.inputValue();
  const linked=await share();
  assert.equal(linked.origin,origin);
  assert.ok(linked.hash.startsWith("#/Storyboard/"));
  const id=linked.hash.split("/")[3];
  const board=async()=> (await (await writer.request.get(origin+"/api/v1/documents/"+id+"/content")).json()).data;
  const before=await board();
  const params=new URLSearchParams(Buffer.from(linked.hash.split("/")[4].slice(1),"base64url").toString());
  assert.equal(before.content.shots.find(s=>s.id===params.get("shot")).description,original);
  await save(()=>button(frame,"Linked · Unlink").click());
  const label="Detached · try the wide angle";
  // The original control places the caret at the end on its first animation frame.
  await description.focus();
  await description.evaluate(el=>new Promise(done=>el.ownerDocument.defaultView.requestAnimationFrame(()=>done(true))));
  await save(()=>description.fill(label));
  await open();
  assert.equal(await description.inputValue(),label);
  await record("detached-plan",writer);
  await button(frame,"New Planning script").click();
  const name=frame.getByLabel("Script name",{exact:true});
  await name.fill("Alternative");
  await name.press("Enter");
  await frame.locator(".cvAdd").filter({hasText:"1-1"}).waitFor();
  await writer.waitForFunction(()=>window.qStudio?.read().materials["catalog/isolatedCoverage38"]?.values.draft.shots.length===0);
  await record("alternate-plan",writer);
  await plans.selectOption("main");
  await writer.waitForFunction(text=>window.qStudio?.read().materials["catalog/isolatedCoverage38"]?.values.draft.shots.some(s=>s.description===text),label);
  const detached=await share();
  assert.ok(detached.hash.startsWith("#/Cutroom/"));
  assert.equal(detached.origin,origin);
  await writer.goto("about:blank");
  await writer.goto(detached.href);
  await button(frame,"Relink SceneFlow").waitFor();
  assert.equal(await description.inputValue(),label);
  await record("shared-plan",writer);
  writer.once("dialog",d=>d.accept());
  await save(()=>button(frame,"Relink SceneFlow").click());
  await writer.goto(path);
  await open();
  await button(frame,"Linked · Unlink").waitFor();
  assert.equal(await description.inputValue(),original);
  assert.equal((await board()).sequence,before.sequence);
  await record("relinked",writer);
}

export async function checkGalleryWork(writer,record=async()=>{},chip){
  const {item,frame,save}=await openLocation(writer);
  const section=item.locator(".sections59"),ref=section.locator("details").first();
  const panel=frame.getByRole("dialog",{name:"Picture breakdown",exact:true});
  const field=name=>panel.getByLabel(name,{exact:true});
  const choice=field("Create");
  const active=field("Division / team · Default");
  const undo=button(panel,"Undo approval");
  const approve=async mode=>{
    await choice.selectOption({label:mode});
    await button(panel,"Approve 2 · "+mode).click();
  };
  async function show(upload){
    if(!await section.isVisible())await item.getByText("Artwork",{exact:true}).first().click();
    await section.waitFor();
    if(!await section.evaluate(el=>el.open))await section.locator(":scope>summary").click();
    if(!await ref.evaluate(el=>el.open))await ref.locator("summary").first().click();
    if(upload){
      const file=ref.locator("input[type=file][accept='image/*,video/*']").first();
      await save(()=>file.setInputFiles({name:"Gallery.png",mimeType:"image/png",buffer:Buffer.from(chip,"base64")}));
    }
    await ref.getByTitle("View and break down").first().click();
    await panel.locator("img").first().evaluate(el=>el.decode());
  }
  await show(true);
  await button(panel,"Import list").click();
  await panel.locator("textarea[name=paste]").fill("Mirror\nDolly");
  await button(panel,"Add rows").click();
  await choice.selectOption({label:"Grouped tasks"});
  await active.selectOption({index:1});
  await field("Cost · Mirror").fill("34.50");
  await field("Hours · Dolly").fill("1.75");
  await panel.getByLabel("Picture title").fill("Studio pieces");
  await save(()=>button(panel,"Save").click());
  await panel.getByText("Breakdown saved").waitFor();
  await openLocation(writer);
  await show(false);
  assert.equal(await field("Cost · Mirror").inputValue(),"34.50");
  assert.equal(await field("Hours · Dolly").inputValue(),"1.75");
  assert.ok(await active.inputValue());
  const [download]=await Promise.all([writer.waitForEvent("download"),button(panel,"Budget CSV").click()]);
  const pieces=[];
  for await(const buf of await download.createReadStream())pieces.push(buf);
  assert.match(Buffer.concat(pieces).toString(),/Total,34\.5/);
  await record("picture-sheet",writer);
  const uri=new URL(writer.url());
  const get=async path=>(await (await writer.request.get(uri.origin+"/api/v1/"+path)).json()).data;
  const sheet=async()=> (await get("documents/"+uri.hash.split("/")[3]+"/content")).content.materials;
  const jobs=async()=> (await get("tasks?project_id="+uri.hash.split("/")[2])).filter(t=>["Mirror","Dolly","Studio pieces"].includes(t.title));
  assert.equal((await jobs()).length,0);
  await panel.getByText("Scene, location and map",{exact:true}).click();
  await panel.locator("input[name=map]").check();
  await approve("Grouped tasks");
  const confirm=button(writer,"Confirm work links");
  await confirm.waitFor({timeout:33500});
  assert.equal((await jobs()).length,0);
  await record("picture-group",writer);
  await confirm.click();
  await undo.waitFor();
  const linked=await jobs();
  const parent=linked.find(t=>t.title==="Studio pieces");
  assert.equal(linked.filter(t=>t.parent_id===parent.id).length,2);
  assert.equal(linked.find(t=>t.title==="Dolly").estimated_hours,1.75);
  const stored=await sheet();
  assert.ok(Object.values(stored["catalog/plans42"].values).some(plan=>plan.zones46?.length===2));
  const crops=Object.values(stored["catalog/picture59"].values)[0].rows.map(r=>r.crop62);
  assert.ok(crops.every(id=>stored[id]?.kind==="artwork"));
  await record("picture-added",writer);
  await undo.click();
  await panel.getByText(/Approval undone/).waitFor();
  assert.equal((await jobs()).length,0);
  const after=await sheet();
  assert.ok(crops.every(id=>!after[id]));
  assert.equal(await field("Hours · Dolly").inputValue(),"1.75");
  await record("picture-undo",writer);
  await approve("Tasks only");
  await confirm.waitFor();
  await confirm.click();
  await undo.waitFor();
  assert.equal((await jobs()).length,2);
  await record("picture-tasks",writer);
  await undo.click();
  await panel.getByText(/Approval undone/).waitFor();
  assert.equal((await jobs()).length,0);
  await button(panel,"Close").click();
}

export async function checkCallSchedule(writer,manager,record=async()=>{}){
  const path=writer.url();
  const frame=p=>p.frameLocator("iframe[title=Cutroom]");
  const dest=p=>frame(p).getByLabel("KHP Portal calendar");
  const open=async page=>{
    await page.goto(path);
    await page.reload();
    await button(frame(page),"Script coverage").click();
    await button(frame(page),"Shooting schedule").click();
    await dest(page).waitFor();
  };
  const panel=frame(writer).locator("button.panel40").first();
  await open(writer);
  await panel.waitFor();
  const panelId=await panel.getAttribute("data-pid");
  const call=frame(writer).locator(".call45").first();
  if(!await call.count())await panel.dragTo(frame(writer).locator(".slot45").first());
  await call.waitFor();
  assert.equal(await button(frame(writer),"Review calls").count(),0);
  const save=async()=>{
    await button(frame(writer),"Save schedule").click();
    await frame(writer).getByText("Schedule saved for review.",{exact:true}).waitFor();
  };
  await dest(writer).selectOption("@");
  await save();
  await open(writer);
  await call.waitFor();
  assert.equal(await dest(writer).inputValue(),"@");
  const day=await frame(writer).getByLabel("Shooting date").inputValue();
  await record("panel-schedule",writer);
  const lead=await manager.context().newPage();
  lead.setDefaultTimeout(19000);
  try{
    const review=async cancel=>{
      await open(lead);
      await button(frame(lead),"Review calls").click();
      await button(lead,cancel?"Review cancellation":"Review shooting call").click();
      const confirm=button(lead,cancel?"Confirm cancellation":"Confirm shooting call");
      await confirm.waitFor();
      await record(cancel?"call-withdraw":"call-review",lead);
      await confirm.click();
      await lead.getByText("Shooting calendar updated.",{exact:true}).waitFor();
      await button(lead,"Done").click();
    };
    await review(false);
    const calendar=new URL(path).origin+"/#/Calendar/"+day;
    const item=lead.locator("button.taskBar").filter({hasText:"08:00–"});
    await lead.goto(calendar);
    await button(lead.locator(".scheduleTools"),"Week").click();
    await item.first().waitFor();
    assert.equal(await item.count(),1);
    await record("published-call",lead);
    await item.click();
    await lead.frameLocator("iframe[title=SceneFlow]").locator(".st-studio").waitFor({timeout:26000});
    const selection=new URLSearchParams(Buffer.from(new URL(lead.url()).hash.split("/")[4].slice(1),"base64url").toString());
    assert.equal(selection.get("panel"),panelId);
    await lead.frameLocator("iframe[title=SceneFlow]").locator('.panel40[data-pid="'+panelId+'"][data-focused=true]').first().waitFor();
    await record("calendar-panel",lead);
    await open(writer);
    await call.click();
    await button(frame(writer),"Unschedule").click();
    await call.waitFor({state:"hidden"});
    await save();
    await review(true);
    await lead.goto(calendar);
    await lead.locator(".scheduler").waitFor();
    assert.equal(await item.count(),0);
  }catch(error){
    console.error("Call check",lead.url(),(await lead.locator("body").innerText()).slice(-460));
    await record("schedule-problem",lead);
    throw error;
  }finally{await lead.close();}
}

export async function checkBoardReview(story,script,record=async()=>{}){
  const frame=story.frameLocator("iframe[title=SceneFlow]");
  const rack=frame.locator(".st-studio"), notes=frame.locator(".feedback59");
  const read=()=>story.evaluate(()=>window.qStudio.read());
  const flush=async()=>assert.ok(await story.evaluate(()=>window.qStudio.finish()));
  const side=async tab=>{
    const control=button(frame.locator(".st-line"),tab);
    if(!await control.isVisible())await button(frame,"Script and feedback").click();
    await control.click();
  };
  const map=frame.locator(".map46").first(),source=frame.getByLabel("Map source",{exact:true});
  const openMap=async()=>{
    await frame.locator(".cameraTabs51 button").filter({hasText:"Map"}).click();
    await source.waitFor();
  };
  const address=async name=>{
    const edit=button(map,"Edit map");
    if(await edit.isVisible())await edit.click();
    await map.locator("button").filter({hasText:/Google Maps address|Edit address/}).first().click();
    const field=map.locator("input[name=title49]").first();
    await field.fill(name);
    await field.press("Enter");
    await field.waitFor({state:"hidden"});
    await map.getByRole("link",{name:/Google Maps/}).first().waitFor();
    await flush();
  };
  const contents=async()=>{
    const origin=new URL(story.url()).origin;
    const response=await story.request.get(origin+"/api/v1/documents/"+script+"/content");
    assert.ok(response.ok());
    return (await response.json()).data;
  };
  await rack.waitFor();
  await side("Library");
  const bible=frame.getByLabel("Cutroom source",{exact:true});
  await bible.selectOption(script);
  await flush();
  await side("Feedback");
  const text="Move the camera left";
  const note=notes.locator("article").filter({hasText:text});
  await notes.locator("input[name=note]").fill(text);
  await button(notes,"Post").click();
  await note.waitFor();
  await flush();
  await button(notes,"✎ Sketch").click();
  const canvas=story.locator(".sketch35 canvas");
  await canvas.waitFor();
  const box=await canvas.boundingBox();
  await story.mouse.move(box.x+box.width*.25,box.y+box.height*.28);
  await story.mouse.down();
  await story.mouse.move(box.x+box.width*.57,box.y+box.height*.48,{steps:16});
  await story.mouse.up();
  await record("panel-sketch",story);
  await button(story,"Use sketch").click();
  await notes.locator("article img").first().waitFor();
  await flush();
  await button(note,"Resolve").click();
  await flush();
  await story.reload();
  await rack.waitFor();
  await side("Feedback");
  await button(note,"✓ Resolved").waitFor();
  await notes.locator("article img").first().evaluate(el=>el.decode());
  const saved=await read();
  assert.equal(saved.bible39,script);
  const comments=saved.shots.flatMap(s=>s.panels.flatMap(p=>p.review59||[]));
  assert.ok(comments.some(r=>r.text===text&&r.done&&r.author_id));
  assert.ok(comments.some(r=>r.image?.version_id&&r.author_id));
  await record("panel-feedback",story);
  await side("Library");
  assert.equal(await bible.inputValue(),script);
  await openMap();
  const location=await source.locator("option").filter({hasText:/^STUDIO$/}).first().getAttribute("value");
  const local=await source.locator('option[value^="scene51/"]').first().getAttribute("value");
  await source.selectOption(location);
  await flush();
  await address("Studio gate 4");
  const shared=await contents();
  const lookup=data=>data.content.materials["catalog/plans42"].values[location];
  assert.equal(lookup(shared).address50,"Studio gate 4");
  await record("shared-map",story);
  await source.selectOption(local);
  await flush();
  await address("West door 3");
  await story.reload();
  await rack.waitFor();
  await openMap();
  assert.equal(await source.inputValue(),local);
  assert.equal((await read()).scenePlans51[local].address50,"West door 3");
  const remaining=await contents();
  assert.equal(remaining.sequence,shared.sequence);
  assert.deepEqual(lookup(remaining),lookup(shared));
  await record("scene-map",story);
}
