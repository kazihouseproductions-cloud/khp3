import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

export async function checkScores(lead, member, title, record=async()=>{}) {
  const origin=new URL(lead.url()).origin;
  const read=async (tab,path)=>{
    const r=await tab.request.get(origin+"/api/v1/"+path);
    assert.equal(r.status(),200);
    return (await r.json()).data;
  };
  const person=(await read(member,"bootstrap")).viewer.id;
  const report=()=>read(lead,"performance/"+person);
  const row=tab=>tab.locator(".deskScore").filter({hasText:title});
  const score=(tab,n)=>row(tab).getByText(n+"%",{exact:true}).waitFor();
  const btn=(el,name)=>el.getByRole("button",{name,exact:true}).first();
  const panel=lead.getByRole("dialog").last();
  const save=async label=>{
    await btn(panel,label).click();
    await panel.waitFor({state:"hidden"});
  };
  const show=()=>btn(row(lead),"Adjust").click();
  await lead.goto(origin+"/#/Admin/Supervisor/Performance/"+person);
  await row(lead).waitFor();
  const note="Keep the timing on the last hold.";
  if(!(await report()).ratings.some(r=>r.reason===note)){
    await btn(lead,"Add rating").click();
    await panel.getByRole("spinbutton").fill("94");
    await panel.getByLabel("Reason").fill(note);
    await save("Save rating");
  }
  await lead.reload();
  await lead.getByLabel(/Show private ratings/).check();
  await lead.getByText(note,{exact:false}).waitFor();
  assert.equal((await report()).manual,94);
  await record("rating",lead);
  if(await row(lead).getByText("83%",{exact:true}).count()){
    await show();
    await save("Use automatic score");
  }
  await score(lead,110);
  await show();
  const checks=panel.getByRole("checkbox");
  assert.equal(await checks.count(),2);
  await checks.first().check();
  await panel.getByLabel("Final scoring deadline").fill("2024-03-06");
  await panel.getByText("Preview score · 0",{exact:true}).waitFor();
  await panel.getByLabel("Override (%)",{exact:true}).fill("83");
  await panel.getByLabel("Reason").fill("First submission was for reference.");
  await panel.getByText("Preview score · 83",{exact:true}).waitFor();
  await record("adjust",lead);
  await save("Save adjustment");
  await score(lead,83);
  await lead.reload();
  await score(lead,83);
  const result=await report();
  const changed=result.tasks.find(t=>t.score===83);
  assert.equal(changed.attempts[0].score,null);
  assert.equal(changed.scoring.at(-1).scoring_due,"2024-03-06");
  await record("saved",lead);
  const [file]=await Promise.all([lead.waitForEvent("download"),btn(lead,"Export equations").click()]);
  const xml=await readFile(await file.path(),"utf8");
  assert.ok(xml.includes(title)&&xml.includes("83")&&xml.includes("Formula"));
  await lead.getByLabel("Include adjustments").uncheck();
  await score(lead,110);
  await record("original",lead);
  await member.goto(origin+"/#/My%20tasks/Performance");
  await score(member,83);
  assert.equal(await btn(member,"Adjust").count(),0);
  assert.equal(await btn(member,"Add rating").count(),0);
  await record("member",member);
  await lead.getByLabel("Include adjustments").check();
  await show();
  await panel.getByText("Adjustment history",{exact:true}).click();
  assert.equal(await checks.first().isChecked(),true);
  assert.equal(await panel.getByLabel("Override (%)",{exact:true}).inputValue(),"83");
  await record("history",lead);
  await save("Use automatic score");
  await score(lead,110);
  await member.reload();
  await score(member,110);
  const final=(await report()).tasks.find(t=>t.task_id===changed.task_id);
  assert.equal(final.score,110);
  assert.ok(final.attempts.every(a=>a.score===110));
  await record("restored",lead);
}
