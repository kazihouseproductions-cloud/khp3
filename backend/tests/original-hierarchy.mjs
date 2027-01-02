// Exercise the actual desktop and narrow task forms. Only the fixture
// scanner accepts these two known byte strings in the isolated browser test.
import assert from "node:assert/strict";
import { checkScores } from "./original-performance.mjs";

const btn=(p,name)=>p.getByRole("button",{name,exact:true}).first();
const dialog=p=>p.getByRole("dialog").last();
const route=(p,url)=>p.goto(url);
const read=async(p,url,part="")=>{
  const path=new URL(url);
  const response=await p.request.get(path.origin+"/api/v1/tasks/"+path.hash.split("/").at(-1)+part);
  assert.equal(response.status(),200);
  return (await response.json()).data;
};
const date=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);

async function selectPerson(p,label,who) {
  const box=dialog(p).getByRole("combobox",{name:label,exact:true});
  await box.fill(who);
  await dialog(p).getByRole("option",{name:new RegExp(who)}).click();
}

export async function createHierarchy(lead,member,project) {
  const origin=new URL(lead.url()).origin;
  await lead.goto(origin+"/#/Projects/"+project+"/Tasks");
  async function add(title,child) {
    if(child) {
      await btn(lead,"Production plan").click();
      await btn(dialog(lead),"Create subtask").click();
    } else await btn(lead,"New task").click();
    const previous=lead.url(), form=dialog(lead);
    await form.getByLabel("Task title",{exact:true}).fill(title);
    if(!child) await selectPerson(lead,"Assignee","Studio Member");
    await selectPerson(lead,"Supervisor","Synthetic operator");
    await form.getByLabel("Due date",{exact:true}).fill(date(20));
    if(!child) await selectPerson(lead,"Additional assignees","Synthetic operator");
    await btn(form,"Create task").click();
    await lead.waitForURL(u=>u.href!==previous && u.hash.includes("/Task/"));
    await form.waitFor({state:"hidden"});
    await btn(lead,"Production plan").waitFor();
    return lead.url();
  }
  const parent=await add("Prepare the master shot",false);
  const child=await add("Time the river animation",true);
  const main=await read(lead,parent), sub=await read(lead,child);
  assert.equal(sub.parent_id,main.id);
  assert.equal(main.owner_id,sub.owner_id);
  assert.ok(main.review_supervisor_id);
  assert.equal(main.review_supervisor_id,main.helper_ids[0]);
  assert.equal(sub.review_supervisor_id,main.review_supervisor_id);
  await route(member,child);
  await btn(member,"Edit task").click();
  const box=dialog(member).getByRole("combobox",{name:"Supervisor"});
  assert.equal(await box.inputValue(),"Synthetic operator");
  await btn(dialog(member),"Close").click();
  await btn(member,"Submit for review").click();
  const form=dialog(member);
  await form.getByText(/New uploads require project upload permission/).waitFor();
  assert.equal(await form.locator("option").filter({hasText:"New file"}).count(),0);
  await btn(form,"Cancel").click();
  return {parent,child};
}

export async function deliverHierarchy(lead,member,{parent,child}) {
  async function form(page,url,action,submit,note,upload=0,extend=false) {
    if (page.url()===url) await page.reload();
    else await route(page,url);
    await btn(page,action).click({timeout:22000});
    const panel=dialog(page);
    if(upload) {
      await panel.locator("select").first().selectOption({label:upload===1?"New file":"New revision"});
      await panel.getByLabel("Upload delivery file").setInputFiles({
        name:"Delivery.txt",mimeType:"text/plain",buffer:Buffer.from("River timing v"+upload),
      });
    }
    if(extend) await panel.getByLabel("Revised deadline",{exact:false}).fill(date(24));
    await panel.locator("textarea").last().fill(note);
    await btn(panel,submit).click();
    await panel.waitFor({state:"hidden",timeout:27000});
    return read(page,url);
  }
  async function move(url,phase) {
    if (lead.url()!==url) await route(lead,url);
    const task = await read(lead,url);
    await lead.locator(".taskTitleBlock h1").filter({hasText:task.title}).waitFor();
    const endpoint="/api/v1/tasks/"+task.id+(phase==="Completed"?"/complete":"/reopen");
    const [response]=await Promise.all([
      lead.waitForResponse(r=>r.url().endsWith(endpoint)&&r.request().method()==="POST"),
      lead.getByLabel("Task phase").selectOption({label:phase}),
    ]);
    assert.equal(response.status(),200);
    await lead.getByText("Phase updated",{exact:true}).first().waitFor();
    return read(lead,url);
  }
  const initial=await form(member,child,"Submit for review","Submit delivery","Timing pass 1",1);
  assert.equal(initial.delivery,"pending");
  const returned=await form(lead,child,"Request changes","Request changes","Hold for one more frame.",0,true);
  assert.equal(returned.due_date,date(24));
  assert.equal(returned.delivery,"returned");
  const submitted=await form(member,child,"Submit revision","Submit delivery","Timing pass 2",2);
  assert.equal(submitted.delivery,"pending");
  await form(lead,child,"Final approval","Approve delivery","Timing checked.");
  const history=await read(member,child,"/deliveries");
  assert.equal(history[0].file_id,history[1].file_id);
  assert.notEqual(history[0].version_id,history[1].version_id);
  assert.deepEqual(history.map(r=>[r.file_number,r.state,r.due_date]),[
    [2,"approved",date(24)], [1,"returned",initial.due_date],
  ]);
  assert.ok((await move(child,"Completed")).completed_at);
  await form(member,parent,"Submit for review","Submit delivery","The sequence is timed.");
  await form(lead,parent,"Final approval","Approve delivery","Master shot verified.");
  assert.ok((await move(parent,"Completed")).completed_at);
  await checkScores(lead,member,"Time the river animation");
  const reopened=await move(child,"To do");
  const root=await read(member,parent);
  for(const t of [root,reopened]) {
    assert.equal(t.completed_at,null);
    assert.equal(t.delivery,null);
  }
  const audit=await read(member,parent,"/history");
  assert.equal(audit[0].action,"reopenAncestor");
  assert.equal(audit[0].accepted.reopened_from,reopened.id);
  assert.equal((await read(member,child,"/deliveries")).length,2);
}

export async function scheduleRanges(lead,member,project,record=async()=>{}) {
  const origin=new URL(lead.url()).origin;
  await lead.goto(origin+"/#/Projects/"+project+"/Tasks");
  await btn(lead,"New task").click();
  const form=dialog(lead);
  await form.getByLabel("Task title",{exact:true}).fill("Approve a revised schedule");
  await selectPerson(lead,"Assignee","Studio Member");
  await selectPerson(lead,"Supervisor","Synthetic operator");
  await form.getByLabel("Due date",{exact:true}).fill(date(10));
  await btn(form,"Create task").click();
  await lead.waitForURL(u=>u.hash.includes("/Task/"));
  await form.waitFor({state:"hidden"});
  const url=lead.url();
  await member.goto(url);
  const change=async(page,start,due,action)=>{
    await btn(page,"Reschedule").click();
    const modal=dialog(page);
    await modal.getByLabel("Start",{exact:true}).fill(date(start));
    await modal.getByLabel("Deadline",{exact:true}).fill(date(due));
    await modal.getByLabel("Reason",{exact:true}).fill("Allow another pencil pass");
    await record(action.startsWith("Request")?"proposal":"manager",page);
    await btn(modal,action).click();
    await modal.waitFor({state:"hidden"});
  };
  await change(member,7,14,"Request extension");
  const pending=await read(member,url);
  assert.equal(pending.start_date,null);
  assert.equal(pending.due_date,date(10));
  assert.equal(pending.extension.proposed_start,date(7));
  await lead.reload();
  await btn(lead,"Review extension").click();
  await form.getByText(/Proposed start/).waitFor();
  await record("review",lead);
  await btn(form,"Approve extension").click();
  await form.waitFor({state:"hidden"});
  await member.reload();
  await btn(member,"Reschedule").waitFor();
  const approved=await read(member,url);
  assert.equal(approved.start_date,date(7));
  assert.equal(approved.due_date,date(14));
  assert.equal(approved.extension,null);
  await change(lead,8,16,"Extend deadline");
  const extended=await read(member,url);
  assert.equal(Number(extended.version),Number(approved.version)+1);
  assert.equal(extended.start_date,date(8));
  assert.equal(extended.due_date,date(16));
  await member.reload();
  await btn(member,"Reschedule").waitFor();
  await record("saved",member);
  await change(member,10,19,"Request extension");
  await btn(member,"Withdraw extension").click();
  await btn(dialog(member),"Withdraw request").click();
  await dialog(member).waitFor({state:"hidden"});
  const withdrawn=await read(lead,url);
  assert.equal(withdrawn.extension,null);
  assert.equal(withdrawn.start_date,date(8));
  assert.equal(withdrawn.due_date,date(16));
}
