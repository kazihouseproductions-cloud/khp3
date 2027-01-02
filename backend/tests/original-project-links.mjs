import assert from "node:assert/strict";

export async function checkOriginalLinks(member,project,record=async()=>{},names={}) {
  const {writer="Studio screenplay",movie="Linked footage",mood="Light and palette",file="S01_SH001.mp4"}=names;
  const original=member.url();
  const origin=new URL(original).origin;
  const dialog=member.getByRole("dialog");
  const button=(name,root=dialog)=>root.getByRole("button",{name,exact:true}).first();
  const folder=origin+"/#/Cutroom/p:"+project+"/Files";
  const links=origin+"/api/v1/projects/"+project+"/connections";
  const read=async tail=>{
    const response=await member.request.get(links+tail);
    assert.equal(response.status(),200);
    return (await response.json()).data;
  };
  const save=async (name,url,method="POST")=>{
    const [result]=await Promise.all([
      member.waitForResponse(r=>r.request().method()===method && r.url().includes(url)),
      button(name).click(),
    ]);
    assert.equal(result.status(),method==="POST"?201:200);
    return (await result.json()).data;
  };
  const select=async (input,find)=>{
    const values=await input.locator("option").allTextContents();
    const index=values.findIndex(find);
    assert.ok(index>0,"Missing project reference");
    await input.selectOption({index});
  };
  const open=async (image=false)=>{
    await member.goto(folder);
    await button("Options for "+(image?mood+" · Mood board":writer+" · Script"),member).click();
    await button("Project links").click();
    await select(dialog.locator("select").first(),s=>s.includes(image?"Board.png":"INT. STUDIO - DAWN"));
  };
  const target=dialog.getByLabel("Project reference",{exact:true});
  const clip=s=>s.includes(movie+" · ") && s.includes(" · V1 · ");
  await open();
  await button("Connect").click();
  await select(target,s=>s.includes("File · "+file+" · v1"));
  await dialog.locator("select").last().selectOption({label:"Props"});
  await record("select",member);
  const link=await save("Connect reference","/connections");
  assert.equal(link.category,"props");
  assert.equal(link.end.kind,"file");
  await button("Unlink "+file).waitFor();
  await record("saved",member);
  await member.reload();
  await open();
  await button("Make task").click();
  await dialog.locator("input").first().fill("Review the dawn cut");
  await button("Add reference").click();
  await select(dialog.getByLabel("Choose a reference",{exact:true}),clip);
  await record("two",member);
  const task=await save("Create task","/tasks");
  await button("Edit task",member).waitFor();
  await member.reload();
  const pins=()=>read("?task_id="+task.id);
  await button("Play moment",member).waitFor();
  const saved=await pins();
  assert.equal(saved.length,2);
  assert.ok(saved.some(r=>r.start.source_id===link.start.source_id &&
    r.start.revision_id===link.start.revision_id));
  assert.ok(saved.some(r=>r.start.frame===0));
  await record("task",member);
  await button("Edit task",member).click();
  await button("Remove "+writer+" · INT. STUDIO - DAWN").click();
  await save("Save changes","/tasks/"+task.id,"PATCH");
  await dialog.waitFor({state:"hidden"});
  await member.reload();
  await button("Play moment",member).click();
  await button("Pause",member).click();
  assert.equal((await pins()).length,1);
  await record("removed",member);
  await open();
  await button("Link to task").click();
  await dialog.getByLabel("Existing task",{exact:true}).selectOption(task.id);
  await record("existing",member);
  await save("Link","/tasks/"+task.id,"PATCH");
  await dialog.waitFor({state:"hidden"});
  assert.equal((await pins()).length,2);
  await member.reload();
  await open();
  await button("Connect").click();
  await save("Unlink "+file,"/connections/"+link.id,"DELETE");
  await button("Unlink "+file).waitFor({state:"hidden"});
  assert.ok(!(await read("")).some(r=>r.id===link.id));
  assert.equal((await pins()).length,2);
  await member.reload();
  await open(true);
  await button("Connect").click();
  const panels=[];
  for(const n of [1,7]){
    await select(target,clip);
    const frame=dialog.getByLabel("Choose a frame",{exact:true});
    for(let i=0;i<n;i++)await frame.press("ArrowRight");
    assert.equal(await frame.inputValue(),String(n));
    await dialog.getByPlaceholder("Optional direction for this panel").fill("Frame "+n);
    await record("frame-"+n,member);
    const panel=await save("Add storyboard panel","/connections");
    assert.equal(panel.end.frame,n);
    panels.push(panel.id);
    await frame.waitFor({state:"hidden"});
  }
  await button("Storyboard").click();
  await dialog.getByText("Panel 1 of 2",{exact:true}).waitFor();
  await record("panels",member);
  await button("Edit caption").click();
  await dialog.getByLabel("Panel caption",{exact:true}).fill("Look up");
  await save("Save","/connections/"+panels[0],"PATCH");
  await dialog.getByText("Look up",{exact:true}).first().waitFor();
  await save("Move panel later","/connections/"+panels[0],"PATCH");
  await dialog.getByText("Panel 2 of 2",{exact:true}).waitFor();
  await record("shift",member);
  await member.reload();
  const order=(await read("")).filter(row=>panels.includes(row.id));
  assert.deepEqual(order.map(r=>[r.end.frame,r.caption]),[[7,"Frame 7"],[1,"Look up"]]);
  await member.goto(original);
}

export async function checkOriginalDiscussion(member,project,record=async()=>{}) {
  const original=member.url(),folder=new URL(original).origin+"/#/Cutroom/p:"+project+"/Files";
  const dialog=member.getByRole("dialog");
  const button=(name,view=dialog)=>view.getByRole("button",{name,exact:true}).first();
  const open=async()=>{
    await member.goto(folder);
    await button("Options for Studio screenplay · Script",member).click();
    await button("Project links").click();
    const select=dialog.locator("select").first();
    const index=(await select.locator("option").allTextContents()).findIndex(s=>s.includes("INT. STUDIO - DAWN"));
    assert.ok(index>0);
    await select.selectOption({index});
    await button("Discuss").click();
  };
  await open();
  const text="Stage the camera below the horizon";
  await dialog.getByLabel("Write a message").fill(text);
  await record("pick",member);
  const [response]=await Promise.all([
    member.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/messages")),
    button("Send").click(),
  ]);
  assert.equal(response.status(),201);
  const {documents,document_pins:pins}= (await response.json()).data;
  assert.equal(pins.length,1);
  assert.equal(pins[0].document_id,documents[0].id);
  await dialog.waitFor({state:"hidden"});
  await member.reload();
  await open();
  const post=dialog.locator(".workPost").filter({hasText:text}).first();
  await post.waitFor();
  await record("visible",member);
  await post.locator("button.reference").first().click();
  await member.frameLocator("iframe[title=Cutroom]").locator(".sp-editable[data-block]").first().waitFor();
  const route=new URL(member.url()).hash.split("/");
  assert.equal(route[3],pins[0].document_id);
  assert.equal(new URLSearchParams(Buffer.from(route.at(-1).slice(1),"base64url").toString()).get("anchor"),pins[0].source_id);
  await record("jump",member);
  await member.goto(original);
}
