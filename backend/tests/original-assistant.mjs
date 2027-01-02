import assert from "node:assert/strict";

const button=(view,name)=>view.getByRole("button",{name,exact:true}).first();
const panel=page=>page.locator("dialog.aiPanel");
const open=async(page,name="KHP Chatbot")=>{
  const dialog=panel(page);
  await button(page,name).click();
  await dialog.getByLabel("Ask a question").waitFor();
  return dialog;
};
const ask=async(dialog,text)=>{
  await dialog.getByLabel("Ask a question").fill(text);
  await button(dialog,"Send question").click();
};

export async function checkWorkspaceChat(page,member,project,record=async()=>{}){
  const origin=new URL(page.url()).origin;
  const home=origin+"/#/Projects/"+project;
  const title="Approve amber lanterns";
  const admin="Synthetic operator";
  const artist="Studio Member";
  const writes=[];
  const watch=request=>{
    if(request.method()!=="GET")writes.push(new URL(request.url()).pathname);
  };
  page.on("request",watch);
  await page.goto(home);
  const dialog=await open(page);
  await button(dialog,"Show the project brief").click();
  await dialog.getByText("Timing and final review",{exact:true}).waitFor();
  await record("brief",page);
  await button(dialog,"Assistant options").click();
  await button(dialog,"AI memory").click();
  const first=dialog.getByRole("combobox",{name:/Show first/});
  await first.selectOption("deadline");
  await button(dialog,"Review Show first").click();
  await button(dialog,"Confirm preference").waitFor();
  await record("preference",page);
  await button(dialog,"Confirm preference").click();
  await button(dialog,"Disable").waitFor();
  await button(dialog,"Back to chat").click();

  await ask(dialog,"Create task called "+title+" to "+artist);
  await button(dialog,"Review").click();
  await button(dialog,"Create task").waitFor();
  assert.match(await dialog.innerText(),/Owner · Studio Member/);
  await record("review",page);
  assert.equal(writes.filter(path=>path.endsWith("/tasks")).length,0);
  await button(dialog,"Create task").click();
  await dialog.getByText("Task created",{exact:true}).waitFor();
  assert.equal(writes.filter(path=>path.endsWith("/tasks")).length,1);
  const link=dialog.locator(".aiSource button").filter({hasText:title}).first();
  await link.click();
  await page.waitForURL(url=>url.hash.startsWith("#/Projects/"+project+"/Task/"));
  const id=new URL(page.url()).hash.split("/")[4];
  const read=async()=> (await (await member.request.get(origin+"/api/v1/tasks/"+id)).json()).data;
  const before=await read();
  assert.equal(before.title,title);
  assert.equal(before.project_id,project);
  const artistId=(await (await member.request.get(origin+"/api/v1/session")).json()).data.person_id;
  assert.equal(before.owner_id,artistId);

  await member.goto(page.url());
  const self=await open(member,"Ask about this task");
  await button(self,"Who owns this task?").click();
  await self.getByText(/Owner · Studio Member/).waitFor();
  await record("member",member);
  await button(self,"Assistant options").click();
  assert.doesNotMatch(await self.innerText(),/Restricted film/);
  await button(self,"AI memory").click();
  await button(self,"Review Show first").waitFor();
  assert.equal(await self.getByRole("button",{name:"Disable",exact:true}).count(),0);
  await button(self,"Close assistant").click();

  await page.goto(home);
  await open(page);
  await ask(dialog,"Reassign "+title+" to "+admin);
  await button(dialog,"Review").click();
  await button(dialog,"Confirm assignment").waitFor();
  await record("assignment",page);
  assert.equal((await read()).owner_id,artistId);
  await button(dialog,"Confirm assignment").click();
  await dialog.getByText("Assignment updated",{exact:true}).waitFor();
  const after=await read();
  assert.notEqual(after.owner_id,artistId);
  assert.equal(+after.version,+before.version+1);
  await ask(dialog,"Show my active tasks");
  await dialog.getByRole("button",{name:new RegExp(" · "+title+"$")}).first().waitFor();
  await record("matches",page);
  await dialog.getByRole("button",{name:new RegExp(" · "+title+"$")}).first().click();
  await dialog.getByText(/^Due · No deadline\s+Owner · Synthetic operator/).waitFor();
  await record("facts",page);
  await button(dialog,"Assistant options").click();
  await button(dialog,"Delete chat").click();
  await button(dialog,"Delete chat").click();
  await button(dialog,"Show my active tasks").waitFor();
  assert.doesNotMatch(await dialog.innerText(),/Approve amber lanterns/);
  await button(dialog,"Close assistant").click();
  await page.goto(origin+"/#/Settings");
  await button(page,"Manage memory").click();
  await button(dialog,"Forget").waitFor();
  assert.equal(await first.inputValue(),"deadline");
  await button(dialog,"Forget").click();
  await button(dialog,"Confirm preference").click();
  await button(dialog,"Forget").waitFor({state:"hidden"});
  await button(dialog,"Close assistant").click();
  page.off("request",watch);
  assert.equal(writes.some(path=>/general-chat|\/ai\/chat/.test(path)),false);
}
