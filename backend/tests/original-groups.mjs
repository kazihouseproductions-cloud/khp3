import assert from "node:assert/strict";

const button=(container,name)=>container.getByRole("button",{name,exact:true}).first();

export async function checkCreativeGroups(member,project,record=async()=>{}) {
  const root=new URL(member.url()).origin;
  const modal=member.getByRole("dialog");
  const check=async(family,name,views)=>{
    await member.goto(root+"/#/"+family+"/p:"+project);
    await button(member,"Add new "+family).click();
    await modal.getByLabel("Name",{exact:true}).fill(name);
    await record(family+"-new",member);
    const [response]=await Promise.all([
      member.waitForResponse(r=>r.url().endsWith("/document-groups")&&r.request().method()==="POST"),
      button(modal,"Create group").click(),
    ]);
    assert.equal(response.status(),201);
    const created=(await response.json()).data;
    const group=member.getByRole("article",{name:name+" · "+family,exact:true});
    await group.waitFor();
    await member.reload();
    await group.waitFor();
    await record(family+"-group",member);
    assert.equal(await group.getByRole("link").count(),Object.keys(views).length);
    const hrefs={};
    for(const [view,slot] of Object.entries(views)){
      const doc=created.documents.find(row=>row.slot===slot);
      assert.equal(doc.group_id,created.id);
      const href=await group.getByRole("link",{name:view,exact:true}).getAttribute("href");
      const url=new URL(href,root);
      assert.equal(url.origin,root);
      const [,section,scope,id,selection]=url.hash.split("/");
      assert.equal(scope,project);
      assert.equal(id,doc.id);
      assert.equal(section,slot==="story"?"Storyboard":slot==="mood"?"Moodboard":family);
      if (["View","Feedback"].includes(view)) {
        const params=new URLSearchParams(Buffer.from(selection.slice(1),"base64url").toString());
        assert.equal(params.get("mode"),view==="Feedback"?"review":"view");
      }
      hrefs[view]=url.href;
    }
    const open=family==="Cutroom"?"Word":"Edit";
    const [tab]=await Promise.all([member.context().waitForEvent("page"),group.getByRole("link",{name:open,exact:true}).click()]);
    try{
      await tab.locator("iframe[title="+family+"]").waitFor({timeout:20000});
      await tab.locator(".qbTop").getByText(name,{exact:true}).first().waitFor({state:"attached"});
      const editor=tab.frameLocator("iframe[title="+family+"]");
      await editor.locator(family==="Cutroom"?'[aria-label="Reference document body"]':".sf-workspace").first().waitFor({timeout:22000});
      assert.equal(tab.url(),hrefs[open]);
      await record(family+"-editor",tab);
    } finally { await tab.close(); }
    await member.goto(root+"/#/"+family+"/p:"+project+"/Files");
    await button(member,"New file").waitFor();
    assert.equal(await member.getByText(name,{exact:true}).count(),0);
  };
  await check("Cutroom","River notebook",{"Script":"write",Storyboard:"mood","Mood board":"mood",Sheets:"sheets",Word:"word",Slides:"slides"});
  await check("SceneFlow","River scenes",{Storyboard:"story",Edit:"edit",Feedback:"edit",View:"edit"});
}

export async function checkPersonalLink(owner,other,project,record=async()=>{}) {
  const root=new URL(owner.url()).origin;
  const modal=owner.getByRole("dialog");
  const name="Personal exposure log";
  const options=button(owner,"Options for "+name+" · Sheets");
  await owner.goto(root+"/#/Cutroom/General/Files");
  await button(owner,"New file").click();
  await button(modal,"Sheets").click();
  await modal.getByLabel("Name",{exact:true}).fill(name);
  const [sheet] = await Promise.all([
    owner.context().waitForEvent("page"),
    button(modal,"Create & open").click(),
  ]);
  await sheet.locator("#qbSave").filter({hasText:/Saved/}).waitFor({state:"attached",timeout:22000});
  await sheet.frameLocator("iframe[title=Cutroom]").getByLabel("A1",{exact:true}).waitFor({timeout:18000});
  const id=new URL(sheet.url()).hash.split("/")[2];
  const path=root+"/api/v1/documents/"+id;
  const file=async()=> (await (await owner.request.get(path)).json()).data;
  const before=await file();
  await sheet.close();
  const choose=async(scope,step)=>{
    await options.click();
    await button(modal,"Link project").click();
    const select=modal.getByLabel("Link project",{exact:true}).first();
    await select.selectOption(scope);
    await record(step,owner);
    const [saved]=await Promise.all([
      owner.waitForResponse(r=>r.url()===path+"/project" && r.request().method()==="PUT"),
      button(modal,"Save link").click(),
    ]);
    assert.equal(saved.status(),200);
    await modal.waitFor({state:"hidden"});
    await options.waitFor();
    await owner.reload();
    await options.waitFor();
    assert.equal(decodeURIComponent(new URL(owner.url()).hash),"#/Cutroom/"+scope+"/Files");
    assert.equal((await other.request.get(path)).status(),404);
    const linked=await file();
    assert.equal(linked.checkpoint_id,before.checkpoint_id);
    assert.equal(linked.space_id,before.space_id);
    assert.equal(linked.linked_project_id,scope==="General"?null:project);
  };
  await choose("p:"+project,"link");
  await record("linked",owner);
  await choose("General","unlink");
}

export async function checkGeneralGroups(page,other,record=async()=>{},sample=null,suffix="") {
  const origin=new URL(page.url()).origin;
  const groups={Cutroom:{"Script":"write",Storyboard:"mood","Mood board":"mood",Sheets:"sheets",Word:"word",Slides:"slides",
    "Studio inventory":"write","Picture breakdown":"write",Organizer:"write"},
    SceneFlow:{Storyboard:"story",Edit:"edit",Feedback:"edit",View:"edit"}};
  const dialog=page.getByRole("dialog").first();
  for(const [family,views] of Object.entries(groups)){
    const name="Morning pencils "+family+suffix;
    const path=origin+"/#/"+family+"/General";
    await page.goto(path);
    const group=page.getByRole("article",{name:name+" · "+family,exact:true});
    await button(page,"Add new "+family).waitFor();
    if(!await group.count()){
      await button(page,"Add new "+family).click();
      await dialog.getByLabel("Name",{exact:true}).fill(name);
      const [created]=await Promise.all([page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/document-groups")),
        button(dialog,"Create group").click()]);
      assert.equal(created.status(),201);
      await dialog.waitFor({state:"hidden"});
      await group.waitFor();
    }
    await page.reload();
    await group.waitFor();
    await record(family+"-list",page);
    const hrefs={};
    const docs=(await (await page.request.get(origin+"/api/v1/documents")).json()).data.filter(d=>d.title===name);
    assert.equal(new Set(docs.map(d=>d.group_id)).size,1);
    assert.equal(docs.length,new Set(Object.values(views)).size);
    for(const [view,slot] of Object.entries(views)){
      const file=docs.find(doc=>doc.slot===slot);
      assert.equal(file.project_id,null);
      const href=await group.getByRole("link",{name:view,exact:true}).getAttribute("href");
      assert.equal(new URL(href).hash.split("/")[2],file.id);
      hrefs[view]=href;
    }
    for(const doc of docs)assert.equal((await other.request.get(origin+"/api/v1/documents/"+doc.id)).status(),404);
    await button(group,"Options for "+name+" · "+family).click();
    await button(dialog,"Share").click();
    const choice=dialog.getByLabel("File in group",{exact:true});
    assert.equal(await choice.locator("option").count(),docs.length);
    await choice.selectOption({label:family==="Cutroom"?"Word":"Edit"});
    await dialog.getByRole("button",{name:"Review changes",exact:true}).waitFor();
    await record(family+"-share",page);
    await button(dialog,"Close").click();
    const check=async(view,run)=>{
      const [tab]=await Promise.all([page.context().waitForEvent("page"),group.getByRole("link",{name:view,exact:true}).click()]);
      tab.setDefaultTimeout(23000);
      const errors=[];
      tab.on("pageerror",e=>errors.push(e.message));
      try{
        const frame=tab.frameLocator("iframe[title="+family+"]");
        await tab.locator("#qbSave").filter({hasText:/Saved/}).first().waitFor({state:"attached"});
        assert.equal(tab.url(),hrefs[view]);
        await run(tab,frame);
        await record(family+"-"+view,tab);
        assert.deepEqual(errors,[]);
      }catch(error){
        await record(family+"-error",tab);
        throw Error(view+" · "+error.message+" "+errors.join(" "));
      }finally{await tab.close();}
    };
    if(family==="Cutroom"){
      await check("Word",async(tab,frame)=>{
        const field=frame.getByLabel("Reference document body",{exact:true}).first();
        await field.click();
        await tab.keyboard.press("Control+a");
        await tab.keyboard.insertText("Flat overcast lighting");
        await field.blur();
        await tab.locator("#qbSave").filter({hasText:/Saved · [1-9]/}).waitFor();
        await tab.reload();
        await frame.getByText("Flat overcast lighting",{exact:true}).first().waitFor();
      });
      await check("Storyboard",async(tab,frame)=>{
        await button(frame,"Note").waitFor();
        await button(frame,"Note").dblclick();
        const note=frame.getByLabel("Board note",{exact:true}).last();
        await note.fill("Use a silver reflector");
        await note.blur();
        await button(tab,"File").click();
        await button(tab,"Save board revision").click();
        await tab.getByRole("dialog").waitFor({state:"hidden"});
        await tab.reload();
        await frame.getByText("Use a silver reflector",{exact:true}).first().waitFor();
      });
    }else{
      await check("Storyboard",async(tab,frame)=>{
        const description=frame.locator("label.st-field").filter({hasText:/^Description/}).locator("textarea").first();
        await description.fill("The ferry casts off");
        await description.blur();
        await button(tab,"File").click();
        await button(tab,"Save revision").click();
        await tab.getByText(/Revision \d+ ·/).first().waitFor({state:"attached"});
        await tab.reload();
        assert.equal(await description.inputValue(),"The ferry casts off");
      });
      await check("Edit",async(tab,frame)=>{
        await frame.locator(".sf-workspace[data-mode=edit]").waitFor();
        if(!sample)return;
        if(!await frame.locator(".sft-clip").count()){
          await frame.locator("input.sf-file").last().setInputFiles({name:"Sample.mp4",mimeType:"video/mp4",buffer:Buffer.from(sample,"base64")});
          await tab.locator("#qbSave").filter({hasText:"Saved · 4"}).waitFor({timeout:38000});
        }
        await tab.reload();
        const layer=frame.locator("video[data-composite-layer]").first();
        await layer.waitFor();
        await button(frame,"Play timeline").click();
        const played=await layer.evaluate(el=>new Promise(resolve=>{
          const timer=setTimeout(()=>resolve(false),6000);
          const check=()=>{ if (!el.paused && el.currentTime>0.1) {
            clearTimeout(timer);
            el.removeEventListener("timeupdate",check);
            resolve(el.videoWidth===640 && el.videoHeight===360);
          }};
          el.addEventListener("timeupdate",check);
          check();
        }));
        assert.equal(played,true);
        await button(frame,"Pause playback").click();
        await record("SceneFlow-movie",tab);
      });
      await check("View",async(tab,frame)=>await frame.locator(".sf-workspace[data-mode=view]").waitFor());
    }
  }
}

export async function checkPrivateMedia(owner,reader,password,record=async()=>{}) {
  const root=new URL(owner.url()).origin;
  const name="Morning pencils SceneFlow";
  const group=owner.getByRole("article",{name:name+" · SceneFlow",exact:true});
  const dialog=owner.getByRole("dialog").first();
  await owner.goto(root+"/#/SceneFlow/General");
  const href=await group.getByRole("link",{name:"View",exact:true}).getAttribute("href");
  const document=new URL(href,root).hash.split("/")[2];
  const doc=root+"/api/v1/documents/"+document;
  const permission=async mode=>{
    await button(group,"Options for "+name+" · SceneFlow").click();
    await button(dialog,"Share").click();
    await dialog.getByLabel("File in group",{exact:true}).selectOption({label:"Edit"});
    await dialog.getByLabel("Studio profile",{exact:true}).first().selectOption({label:"Studio Member"});
    await dialog.getByLabel("Access",{exact:true}).first().selectOption(mode);
    await button(dialog,"Review changes").click();
    await button(dialog,"Confirm changes").waitFor();
    await dialog.getByText(/Attached file versions/).waitFor();
    await record(mode,owner);
    if(await dialog.locator("input[type=password]").count())
      await dialog.locator("input[type=password]").fill(password);
    await button(dialog,"Confirm changes").click();
    await dialog.waitFor({state:"hidden"});
    await group.waitFor();
  };
  assert.equal((await reader.request.get(doc)).status(),404);
  await permission("Viewer");
  const details=await reader.request.get(doc);
  assert.equal(details.status(),200);
  assert.equal((await details.json()).data.can_edit,false);
  const tab=await reader.context().newPage();
  tab.setDefaultTimeout(23000);
  let source;
  try{
    await tab.goto(new URL(href,root).href);
    const frame=tab.frameLocator("iframe[title=SceneFlow]");
    const layer=frame.locator("video[data-composite-layer]").first();
    await layer.waitFor();
    source=await layer.evaluate(node=>node.currentSrc||node.src);
    assert.ok(source.startsWith(root+"/api/v1/files/"));
    await button(frame,"Play timeline").click();
    await layer.evaluate(el=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("Shared clip did not play")),8000);
      const loaded=()=>{if(!el.paused && el.currentTime>.1){
        clearTimeout(timer);el.removeEventListener("timeupdate",loaded);resolve();
      }};
      el.addEventListener("timeupdate",loaded);loaded();
    }));
    await button(frame,"Pause playback").click();
    await record("play",tab);
    const part=await reader.request.get(source,{headers:{Range:"bytes=0-7"}});
    assert.equal(part.status(),206);
    assert.equal((await part.body()).length,8);
    assert.equal((await reader.request.get(source.split("/versions/")[0])).status(),404);
    await permission("Remove");
    assert.equal((await reader.request.get(doc)).status(),404);
    assert.equal((await reader.request.get(source)).status(),404);
    await tab.locator("iframe[title=SceneFlow]").waitFor({state:"detached"});
  }finally{await tab.close();}
}
