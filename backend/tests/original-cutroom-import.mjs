import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as Y from "../../portal/node_modules/yjs/dist/yjs.mjs";
import {readTasks} from "../../portal/cutroom-file.mjs";

const button=(view,name)=>view.getByRole("button",{name,exact:true}).first();

function cutroom(title,documentId="studio-project"){
  const doc=new Y.Doc();
  doc.getMap("meta").set("title","Story assignments");
  doc.getMap("meta").set("keep","Do not change this");
  const tasks=doc.getMap("conversationTasks");
  tasks.set("outside",{id:"outside",title,assignee:{name:"Studio Member"},dueDate:"2031-04-09"});
  tasks.set("inside",{id:"inside",title:"Floor reflections",assignee:{name:"Synthetic operator"}});
  doc.getMap("conversationTaskCompletion").set("inside",true);
  const update=Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
  doc.destroy();
  return {name:"Camera.cutroom",mimeType:"application/octet-stream",buffer:Buffer.from(JSON.stringify({
    format:"cutroom-project",projectId:documentId,update,extra:{preserved:true}
  }))};
}

export async function checkCutroomImport(page,member,project,record=async()=>{}){
  const root=new URL(page.url()).origin;
  const api=root+"/api/v1/tasks?origin=cutroom&project_id="+project;
  const rows=async()=>{
    const response=await member.request.get(api);
    assert.equal(response.status(),200);
    return (await response.json()).data;
  };
  const target=root+"/#/My%20tasks/Sheet";
  const dialog=page.getByRole("dialog").first();
  const load=async(file)=>{
    await page.goto(target);
    await button(page,"More task actions").click();
    await button(page,"Import or export").click();
    await dialog.locator("select").first().selectOption(project);
    await dialog.locator("input[type=file]").setInputFiles(file);
    await button(dialog,"Select eligible").waitFor();
  };
  const ready=async()=>button(dialog,"Import selected (0)").waitFor();
  await load(cutroom("Outside light"));
  const before=(await rows()).length;
  await button(dialog,"Select eligible").click();
  await record("selection",page);
  await button(dialog,"Import selected (2)").click();
  await ready();
  const initial=await rows();
  assert.equal(initial.length,before+2);
  const outside=initial.find(t=>t.title==="Outside light");
  assert.equal(outside.due_date,"2031-04-09");
  assert.equal(outside.owner_id,(await (await member.request.get(root+"/api/v1/session")).json()).data.person_id);
  assert.equal(initial.find(t=>t.title==="Floor reflections").completed_at,null);
  await record("linked",page);
  await page.reload();
  await load(cutroom("Outside rim light"));
  await button(dialog,"Select eligible").click();
  await ready();
  await dialog.getByText(/Linked to Outside light/).waitFor();
  await dialog.getByLabel(/Allow updates/).check();
  await dialog.getByLabel(/Outside rim light/).check();
  await button(dialog,"Import selected (1)").click();
  await ready();
  const after=await rows();
  assert.equal(after.length,before+2);
  const edited=after.find(t=>t.id===outside.id);
  assert.equal(edited.title,"Outside rim light");
  assert.equal(edited.cutroom_key,outside.cutroom_key);
  assert.equal(+edited.version,+outside.version+1);
  await record("update",page);
  const saving=page.waitForEvent("download");
  await button(dialog,"Download updated copy").click();
  const output=await saving;
  assert.equal(output.suggestedFilename(),"Camera-updated.cutroom");
  const text=await readFile(await output.path(),"utf8");
  const copy=readTasks(text);
  assert.equal(copy.tasks.find(t=>t.key==="outside").title,edited.title);
  assert.equal(copy.tasks.find(t=>t.key==="inside").done,false);
  const file=JSON.parse(text);
  assert.equal(file.extra.preserved,true);
  const doc=new Y.Doc();
  Y.applyUpdate(doc,Buffer.from(file.update,"base64"));
  assert.equal(doc.getMap("meta").get("keep"),"Do not change this");
  doc.destroy();
  await page.reload();
  await load(cutroom("Another film","separate"));
  await button(dialog,"Select eligible").click();
  await button(dialog,"Import selected (2)").waitFor();
  assert.equal((await rows()).length,before+2);
  await page.reload();
}
