import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const btn=(root,name)=>root.getByRole("button",{name,exact:true}).first();
const dialog=tab=>tab.getByRole("dialog").last();
async function read(tab,path){
  const response=await tab.request.get(new URL(tab.url()).origin+"/api/v1/"+path);
  assert.equal(response.status(),200);
  return (await response.json()).data;
}

async function attach(zone,name) {
  await zone.locator("summary").filter({hasText:"Attach private evidence"}).click();
  await zone.getByLabel("Upload evidence").setInputFiles({
    name,mimeType:"text/plain",buffer:Buffer.from("12 pencil frames"),
  });
  await zone.getByRole("checkbox",{name,exact:true,checked:true}).waitFor({timeout:35000});
}
async function verify(tab,name){
  const link=tab.getByRole("link",{name,exact:true}).first();
  const [download]=await Promise.all([tab.waitForEvent("download"),link.click()]);
  assert.equal(await readFile(await download.path(),"utf8"),"12 pencil frames");
}

export async function checkReports(lead,member,project,password,record=async()=>{}){
  const root=new URL(lead.url()).origin+"/#/";
  const operator=(await read(lead,"bootstrap")).viewer.id;
  if(!(await read(member,"me/request-routes")).length){
    await lead.goto(root+"Admin/Reporting");
    await lead.getByLabel("Operations reviewer").selectOption(operator);
    await btn(lead,"Review changes").click();
    const modal=dialog(lead);
    await btn(modal,"Confirm changes").waitFor();
    await modal.locator("input[type=password]").fill(password);
    await btn(modal,"Confirm changes").click();
    await modal.waitFor({state:"hidden"});
  }
  const routes=await read(member,"me/request-routes");
  assert.equal(routes.length,5);
  assert.equal(routes.find(r=>r.kind==="Bug report").reviewer_id,operator);
  const [task]=await read(member,"tasks?project_id="+project);
  const taskUrl=root+"Projects/"+project+"/Task/"+task.id;
  await member.goto(taskUrl);
  await btn(member,"Report an issue").click();
  const form=dialog(member);
  await form.getByText(/Goes to/).first().waitFor();
  const title="Viewer timing mismatch";
  await form.getByLabel("App or device").fill("Viewer");
  await form.getByLabel("Short summary").fill(title);
  await form.getByLabel("Issue details").fill("Frames play out of sequence.");
  await attach(form,"frames.txt");
  await record("attachment",member);
  await btn(form,"Review request").click();
  await form.getByText("Attach frames.txt").waitFor();
  await record("preview",member);
  await btn(form,"Submit request").click();
  await member.waitForURL(/Reports\/[a-f0-9-]{36}$/);
  const url=member.url(),id=new URL(url).hash.split("/").at(-1);
  const detail=()=>read(member,"cases/"+id);
  await verify(member,"frames.txt");
  const first=await detail();
  assert.equal(first.linked_task.id,task.id);
  assert.equal(first.evidence.length,1);
  await record("submitted",member);
  await btn(member,task.title).click();
  await member.waitForURL(taskUrl);
  await lead.goto(root+"Admin/Supervisor");
  await btn(lead,title).waitFor();
  await record("queue",lead);
  await btn(lead,title).click();
  await lead.waitForURL(url);
  await verify(lead,"frames.txt");
  await btn(lead,"Start review").click();
  await btn(lead,"Resolve issue").waitFor();
  await lead.getByLabel("Reviewer note").fill("Please attach the timing reference.");
  await btn(lead,"Ask for information").click();
  await btn(lead,"Ask for information").waitFor({state:"hidden"});
  await member.goto(url);
  await member.getByLabel("Your response").fill("Attached the checked example.");
  await attach(member,"reference.txt");
  await record("answer",member);
  await btn(member,"Send response").click();
  await member.getByRole("link",{name:"reference.txt"}).waitFor();
  await lead.reload();
  await verify(lead,"reference.txt");
  await lead.getByLabel("Reviewer note").fill("Corrected the frame order.");
  await btn(lead,"Resolve issue").click();
  await btn(lead,"Resolve issue").waitFor({state:"hidden"});
  await member.reload();
  await btn(member,"Reopen issue").waitFor();
  await record("resolved",member);
  await member.getByLabel("Your response").fill("Please recheck the first frame.");
  await btn(member,"Reopen issue").click();
  await btn(member,"Withdraw request").click();
  await btn(member,"Withdraw request").waitFor({state:"hidden"});
  await member.reload();
  await member.getByText("Withdrawn",{exact:true}).first().waitFor();
  const changed=await detail();
  assert.deepEqual(changed.history.map(e=>e.action),["submit","start","ask","answer","resolve","reopen","withdraw"]);
  assert.equal(changed.evidence.length,2);
  await record("withdrawn",member);
}

export async function checkCategories(lead,member,record=async()=>{}){
  const root=new URL(lead.url()).origin+"/#/";
  const before=await read(member,"me/attendance");
  const today=(await read(member,"bootstrap")).business_date;
  for(const [kind,status,choice] of [
    ["Leave","Approved","Approve"],["Early leave","Declined","Decline"],
    ["Equipment","Resolved","Resolve issue"],["Attendance correction","Approved","Approve"],
  ]){
    await member.goto(root+"Reports");
    await btn(member,"New request").click();
    const form=dialog(member);
    await form.locator("select").first().selectOption({label:kind==="Equipment"?"Equipment issue":kind});
    if(kind==="Leave"){
      await form.locator("select").nth(1).selectOption({label:"Sick"});
      await form.getByLabel("Through").fill(today);
    }
    if(kind==="Early leave")await form.getByLabel("Departure").fill("16:10");
    if(kind==="Equipment")await form.getByLabel("Equipment or device").fill("Drawing tablet");
    await form.locator("textarea").fill("Please review this "+kind.toLowerCase()+" request.");
    await btn(form,"Review request").click();
    await btn(form,"Submit request").click();
    await member.waitForURL(/Reports\/[a-f0-9-]{36}$/);
    const url=member.url(),path="cases/"+new URL(url).hash.split("/").at(-1);
    await lead.goto(url);
    if(kind==="Equipment")await btn(lead,"Start review").click();
    await btn(lead,choice).waitFor();
    await lead.getByLabel("Reviewer note").fill("Reviewed with the studio coordinator.");
    await btn(lead,choice).click();
    await btn(lead,choice).waitFor({state:"hidden"});
    await member.reload();
    await member.getByText(status,{exact:true}).first().waitFor();
    const closed=await read(member,path);
    assert.equal(closed.kind,kind);
    assert.equal(closed.state,status);
    await record(kind.toLowerCase().replaceAll(" ","-"),member);
  }
  const now=await read(member,"me/attendance");
  assert.equal(now.current?.id,before.current?.id);
  assert.equal(now.version,before.version);
  await member.goto(root+"Reports");
  await member.getByRole("button",{name:/^Closed/}).click();
  await btn(member,"Drawing tablet").waitFor();
  await btn(member,"Sick leave").waitFor();
  await record("closed",member);
}
