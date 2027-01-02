import assert from "node:assert/strict";

// Production planning must leave the member's delivery and their assignment
// untouched. The recipient observes incoming work through the original views.
export async function reviewProduction(lead, member, taskUrl) {
  const path = new URL(taskUrl);
  const api = path.origin + "/api/v1/tasks/" + path.hash.split("/").at(-1);
  const read = async page => (await (await page.request.get(api)).json()).data;
  const btn = (parent,name) => parent.getByRole("button",{name,exact:true}).first();
  const field = (parent,name) => parent.getByLabel(name,{exact:true});
  async function open(page,title="Production plan") {
    const dialog=page.getByRole("dialog").last();
    await btn(page,title).click({timeout:24000});
    await dialog.waitFor();
    return dialog;
  }
  async function save(page,dialog,command) {
    await btn(dialog,command).click();
    await dialog.waitFor({state:"hidden",timeout:17000});
    return read(page);
  }
  const first=await read(member);
  await lead.goto(taskUrl);
  let dialog=await open(lead);
  await dialog.locator("input[list=stageNames]").fill("Layout");
  await field(dialog,"Stage color").fill("#34457e");
  await field(dialog,"Hours").fill("2.5");
  await field(dialog,"Cost (BDT)").fill("125.40");
  await field(dialog,"Footage (seconds or m:ss)").fill("1:12");
  await field(dialog,"Progress (%)").fill("40");
  await field(dialog,"Record output for this stage").check();
  const initial=await save(lead,dialog,"Save plan");
  assert.equal(initial.stage,"Layout");
  assert.equal(initial.stage_color,"#34457e");
  assert.equal(initial.stage_outputs[0].cost,"125.40");
  assert.equal(initial.footage,72);
  await member.locator(".qbStage").filter({hasText:/^Layout$/}).first().waitFor({timeout:24000});
  dialog=await open(member);
  assert.equal(await field(dialog,"Cost (BDT)").count(),0);
  assert.equal((await read(member)).stage_outputs[0].cost,null);
  assert.equal(await field(dialog,"Footage (seconds or m:ss)").inputValue(),"72");
  await dialog.locator("input[list=stageNames]").fill("Cleanup");
  await field(dialog,"Hand off to").selectOption({index:1});
  await field(dialog,"Handoff note").fill("Check the reflections.");
  const sent=await save(member,dialog,"Save plan");
  assert.equal(sent.stage,"Layout");
  assert.equal(sent.ticket.proposed,"Cleanup");
  await lead.goto(path.origin+"/#/My%20tasks/Week");
  const item=lead.getByRole("button",{name:"Handoff · "+first.title,exact:true});
  await item.waitFor();
  await lead.locator("button.bell").click();
  const alerts=lead.getByRole("dialog");
  const dismiss=btn(alerts,"Dismiss "+first.title);
  const [receipt]=await Promise.all([
    lead.waitForResponse(r=>r.url().endsWith("/me/preferences")&&r.request().method()==="PATCH"),
    dismiss.click(),
  ]);
  assert.equal(receipt.status(),200);
  await dismiss.waitFor({state:"detached"});
  await btn(alerts,"Close").click();
  await lead.reload();
  await item.waitFor();
  await lead.locator("button.bell").click();
  await alerts.waitFor();
  assert.equal(await dismiss.count(),0);
  await btn(alerts,"Close").click();
  await item.click();
  dialog=lead.getByRole("dialog").last();
  assert.equal(await field(dialog,"Next stage").inputValue(),"Cleanup");
  assert.equal(await btn(dialog,"Decline handoff").isEnabled(),false);
  const accepted=await save(lead,dialog,"Accept handoff");
  assert.equal(accepted.stage_owner_id,sent.ticket.recipient);
  assert.equal(accepted.owner_id,first.owner_id);
  await lead.goto(taskUrl);
  await member.locator(".qbStage").filter({hasText:"Cleanup"}).waitFor({timeout:24000});
  for (const [kind,proposal,approve] of [
    ["Edit description","Check the reflections at frame 36.",true],
    ["Change stage","Ink",false],
    ["Change stage","Ink",true],
    ["Final approval","Please review the plan.",true],
  ]) {
    await member.reload();
    dialog=await open(member);
    await btn(dialog,"Request a change or review").click();
    await field(dialog,"Request").selectOption({label:kind});
    if(kind==="Change stage") await field(dialog,"Proposed stage").fill(proposal);
    else await dialog.locator("textarea").fill(proposal);
    const request=await save(member,dialog,"Send request");
    assert.equal(request.ticket.recipient,accepted.stage_owner_id);
    dialog=await open(lead,"Review request");
    await field(dialog,"Decision note").fill(approve?"Production checked.":"Wait for the line test.");
    const resolved=await save(lead,dialog,approve?"Approve request":"Return for changes");
    assert.equal(resolved.ticket,null);
    if(kind==="Edit description") assert.equal(resolved.brief,proposal);
    if(kind==="Change stage") assert.equal(resolved.stage,approve?"Ink":"Cleanup");
  }
  await member.reload();
  await member.getByText("Wait for the line test.",{exact:false}).first().waitFor();
  const final=await read(member);
  assert.equal(final.stage_outputs.length,2);
  assert.equal(final.owner_id,first.owner_id);
  assert.equal(final.delivery,first.delivery);
  assert.deepEqual(final.references,first.references);
  assert.equal(Number(final.version),Number(first.version)+11);
}
