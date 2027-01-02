import assert from "node:assert/strict";

const button=(page,name)=>page.getByRole("button",{name,exact:true}).first();
const modal=page=>page.getByRole("dialog").first();
const titles=view=>view.getByLabel("Task titles · one per line");
const note=view=>view.getByLabel("Description (optional)");
async function open(page,space){
  const home=new URL(page.url()).origin+"/#/My%20tasks/Sheet";
  await page.goto(home);
  await button(page,"More task actions").click();
  await button(page,"Quick capture").click();
  const dialog=modal(page);
  await titles(dialog).waitFor();
  if(space!==undefined)await dialog.locator("select").first().selectOption({value:space});
  return dialog;
}
const save=async dialog=>{
  await button(dialog,"Save unassigned").click();
  await dialog.waitFor({state:"hidden"});
};
export async function checkCaptureRecovery(page,member,project,record=async()=>{}){
  const origin=new URL(page.url()).origin;
  const home=origin+"/#/My%20tasks/Sheet";
  const drafts=async who=>(await (await who.request.get(origin+"/api/v1/drafts?kind=task")).json()).data;
  const title="Shadows in the branches";
  const more="Track the moving leaves";
  const privateDraft=await open(page,"");
  await titles(privateDraft).fill(title);
  await privateDraft.getByLabel("Start (optional)").fill("2031-03-12");
  await privateDraft.getByLabel("Deadline (optional)").fill("2031-03-15");
  await privateDraft.getByText("Saved on this device").waitFor();
  await page.context().setOffline(true);
  try{
    await note(privateDraft).fill(more);
    await privateDraft.getByText("Saved on this device").waitFor();
    await record("offline",page);
  }finally{await page.context().setOffline(false);}
  await page.reload();
  await open(page);
  await button(privateDraft,"Recover draft").click();
  await button(privateDraft,"Recover draft").waitFor({state:"hidden"});
  assert.equal(await titles(privateDraft).inputValue(),title);
  assert.equal(await note(privateDraft).inputValue(),more);
  assert.equal(await privateDraft.locator("select").first().inputValue(),"");
  await record("recovered",page);
  await save(privateDraft);
  await page.reload();
  await button(page,"Assign "+title).waitFor();
  const draft=(await drafts(page)).find(d=>d.text===title);
  assert.equal(draft.project_id,null);
  assert.equal(draft.start_date,"2031-03-12");
  assert.equal(draft.due_date,"2031-03-15");
  assert.ok(!(await drafts(member)).some(d=>d.text===title));
  await record("unplaced",page);
  await button(page,"Assign "+title).click();
  const form=modal(page);
  await button(form,"Create task").waitFor();
  assert.equal(await form.locator('input[type="date"]').last().inputValue(),draft.due_date);
  await button(form,"Create task").click();
  await page.getByLabel("Task phase").waitFor();
  assert.ok(!(await drafts(page)).some(d=>d.id===draft.id));
  const id=new URL(page.url()).hash.split("/")[4];
  const result=(await (await page.request.get(origin+"/api/v1/tasks/"+id)).json()).data;
  assert.equal(result.due_date,draft.due_date);
  assert.equal(result.brief,more);
  const sharedTitle="Mirror at dawn";
  const other=await open(member,project);
  await titles(other).fill(sharedTitle);
  await save(other);
  const offer=button(member,"Share "+sharedTitle+" with leads");
  await offer.waitFor();
  await page.goto(home);
  await button(page,"More task actions").waitFor();
  assert.equal(await button(page,"Assign "+sharedTitle).count(),0);
  await offer.click();
  await button(member,"Confirm sharing").waitFor();
  await record("audience",member);
  await button(member,"Confirm sharing").click();
  await member.getByText(/Shared with leads ·/).first().waitFor();
  await page.reload();
  await button(page,"Assign "+sharedTitle).waitFor();
  assert.equal(await button(page,"Discard "+sharedTitle).count(),0);
  await record("triage",page);
  await button(page,"Assign "+sharedTitle).click();
  await button(form,"Create task").click();
  await page.getByLabel("Task phase").waitFor();
  assert.ok(!(await drafts(member)).some(d=>d.text===sharedTitle));
  const tasks=(await (await member.request.get(origin+"/api/v1/tasks?project_id="+project)).json()).data;
  assert.equal(tasks.filter(t=>t.title===sharedTitle).length,1);
}

export async function checkCaptureReceipt(page,project,record=async()=>{}){
  const once="Street reflection in rain";
  const next="Rain on the pole";
  const root=new URL(page.url()).origin;
  const ui=await open(page,project);
  await titles(ui).fill(once+"\n"+next);
  await ui.getByText("Saved on this device").waitFor();
  const url=root+"/api/v1/drafts";
  let posted=0;
  await page.route(url,async route=>{
    if(route.request().method()!=="POST")return route.continue();
    const response=await route.fetch();
    assert.equal(response.status(),201);
    posted++;
    await route.abort("failed");
  });
  await Promise.all([
    page.waitForEvent("requestfailed",{predicate:r=>r.url()===url&&r.method()==="POST"}),
    button(ui,"Save unassigned").click()
  ]);
  await page.unroute(url);
  assert.equal(posted,1);
  await page.reload();
  await open(page);
  await button(ui,"Recover draft").click();
  await button(ui,"Recover draft").waitFor({state:"hidden"});
  assert.equal(await titles(ui).inputValue(),next);
  await record("receipt",page);
  await save(ui);
  const mine=(await (await page.request.get(url+"?kind=task")).json()).data;
  for(const title of [once,next])assert.equal(mine.filter(d=>d.text===title).length,1);
  await page.reload();
  await open(page);
  await titles(ui).fill("For the next shot");
  await ui.getByText("Saved on this device").waitFor();
  assert.equal(await button(ui,"Recover draft").count(),0);
  await titles(ui).fill("");
  await ui.getByText("Saved on this device").waitFor({state:"hidden"});
  await page.reload();
}
