import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const button=(view,name)=>view.getByRole("button",{name,exact:true}).first();
const dialog=view=>view.getByRole("dialog").first();
const upload=async(view,value)=>{
  await view.getByLabel("Workspace JSON file").setInputFiles({
    name:"review.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))
  });
};
const download=async(page,label)=>{
  const [item]=await Promise.all([page.waitForEvent("download"),button(dialog(page),label).click()]);
  return JSON.parse(await readFile(await item.path(),"utf8"));
};
async function open(page){
  const root=new URL(page.url()).origin;
  await page.goto(root+"/#/My%20tasks/Sheet");
  await button(page,"More task actions").click();
  await button(page,"Workspace data").click();
  const view=dialog(page);
  await button(view,"Download personal backup").waitFor();
  return view;
}

export async function checkWorkspaceData(page,member,project,record=async()=>{}){
  const origin=new URL(page.url()).origin;
  const ui=await open(page);
  const personal=await download(page,"Download personal backup");
  assert.equal(personal.format,"qboard-personal-1");
  assert.equal(personal.user,(await (await page.request.get(origin+"/api/v1/session")).json()).data.person_id);
  const trial=await open(member);
  await upload(trial,personal);
  await trial.getByText(/belongs to another account/).waitFor();
  await record("boundary",member);
  await button(trial,"Close").click();
  const board={id:"restored-board",title:"Character angles",folder:"Roughs",cards:[
    {id:"note",title:"From above",kind:"Note",parent:"views",x:120,y:135},
    {id:"views",title:"Views",kind:"Folder",x:40,y:55},
    {id:"side",title:"Side view",kind:"Note",x:300,y:310}
  ],edges:[["note","side"]]};
  const marker={id:"marker",title:"Archive reference frames",calendar:"Reviews",project,date:"2034-05-08",
    time:"14:15",remind:true,minutes:30,zone:"Asia/Dhaka"};
  const originalBackup={...personal,boards:[board],markers:[marker],saved:[],rules:[],favorites:[]};
  await upload(ui,originalBackup);
  await button(ui,"Import 2 records").waitFor();
  await record("personal",page);
  await button(ui,"Import 2 records").click();
  await ui.waitFor({state:"hidden"});
  await page.reload();
  await open(page);
  const copy=await download(page,"Download personal backup");
  const restored=copy.boards.find(b=>b.title===board.title);
  assert.equal(restored.cards.length,3);
  assert.equal(restored.edges.length,1);
  assert.equal(restored.folder,"Roughs");
  assert.equal(restored.cards.find(c=>c.title==="From above").parent,restored.cards.find(c=>c.kind==="Folder").id);
  const recovered=copy.markers.find(m=>m.title===marker.title);
  assert.equal(recovered.date,marker.date);
  assert.equal(recovered.minutes,30);
  assert.equal(recovered.project,project);
  assert.equal(recovered.record,undefined);
  await upload(ui,originalBackup);
  await button(ui,"Import 0 records").waitFor();
  await upload(ui,copy);
  await button(ui,"Import 0 records").waitFor();
  await record("existing",page);
  await ui.getByLabel("Transfer project").selectOption(project);
  const plan=await download(page,"Download project plans");
  assert.equal(plan.project,project);
  assert.equal(plan.format,"qboard-plans-1");
  const title="Render the pear trees";
  const list={tasks:[{id:"pear",title,stage:"Rough",caption:"Leaves in the foreground",hours:3.5,seconds:24}]};
  await upload(ui,list);
  await ui.getByText(title+" · unassigned").waitFor();
  await record("draft",page);
  await button(ui,"Import 1 record").click();
  await ui.waitFor({state:"hidden"});
  await page.reload();
  const drafts=async()=> (await (await page.request.get(origin+"/api/v1/drafts?kind=task")).json()).data;
  const initial=(await drafts()).find(d=>d.text===title);
  await button(page,"Discard "+title).click();
  await button(page,"Undo discard draft").waitFor();
  assert.equal((await drafts()).some(d=>d.id===initial.id),false);
  await button(page,"Undo discard draft").click();
  await button(page,"Assign "+title).waitFor();
  const restoredDraft=(await drafts()).find(d=>d.text===title);
  assert.notEqual(restoredDraft.id,initial.id);
  assert.deepEqual(restoredDraft.plan,initial.plan);
  assert.equal(restoredDraft.state,"private");
  await record("undo-draft",page);
  await page.reload();
  await button(page,"Assign "+title).click();
  await button(ui,"Create task").click();
  await page.getByLabel("Task phase").waitFor();
  const id=new URL(page.url()).hash.split("/")[4];
  const row=(await (await member.request.get(origin+"/api/v1/tasks/"+id)).json()).data;
  assert.equal(row.stage,"Rough");
  assert.equal(row.footage,24);
  assert.equal(row.estimated_hours,3.5);
  await record("assigned",page);
  await open(page);
  await ui.getByLabel("Transfer project").selectOption(project);
  const returned=await download(page,"Download project plans");
  assert.equal(returned.tasks.find(t=>t.id===id).plan.stage,"Rough");
  await upload(ui,list);
  await button(ui,"Import 0 records").waitFor();
  await record("kept",page);
  await button(ui,"Close").click();
}

export async function checkSheetSettings(page,member,project,record=async()=>{}){
  const root=new URL(page.url()).origin;
  const route=root+"/#/My%20tasks/Sheet";
  const preferences=async viewer=>(await (await viewer.request.get(root+"/api/v1/me/preferences?surface=home")).json()).data.settings;
  const before=await preferences(member);
  await page.goto(route);
  const change=async action=>{
    const [reply]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith("/api/v1/me/preferences")&&r.request().method()==="PATCH"),action()
    ]);
    assert.equal(reply.status(),200);
    return (await reply.json()).data.settings;
  };
  await button(page,"Columns").click();
  const options=page.locator(".deskOptions");
  const field=options.getByRole("checkbox",{name:"Hours",exact:true});
  if(await field.isChecked())await change(()=>button(options,"Default columns").click());
  await change(()=>field.click());
  await button(options,"Move Hours left").waitFor();
  await change(()=>button(page,"Undo sheet columns").click());
  await button(page,"Redo sheet columns").waitFor();
  assert.equal(await field.isChecked(),false);
  await change(()=>button(page,"Redo sheet columns").click());
  await button(options,"Move Hours left").waitFor();
  const cols=await change(()=>button(options,"Move Hours left").click());
  assert.equal(cols.sheetColumns.at(-2),"Hours");
  await page.getByLabel("Sheet scope").selectOption({label:"Open"});
  await page.getByLabel("Sheet project").selectOption(project);
  const selected=await change(()=>button(options,"Save filters and sort").click());
  assert.equal(selected.sheetFilters.project,project);
  assert.equal(selected.sheetFilters.scope,"Open");
  await page.reload();
  await button(page,"Columns").click();
  assert.ok(await field.isChecked());
  assert.equal(await page.getByLabel("Sheet project").inputValue(),project);
  assert.equal(await page.getByLabel("Sheet scope").inputValue(),"Open");
  await record("preferences",page);
  const other=await preferences(member);
  assert.deepEqual(other.sheetFilters,before.sheetFilters);
  assert.deepEqual(other.sheetColumns,before.sheetColumns);
  const [csv]=await Promise.all([page.waitForEvent("download"),button(page,"Export").click()]);
  const text=await readFile(await csv.path(),"utf8");
  assert.ok(text.split("\n")[0].includes("Hours"));
  await change(()=>button(options,"Forget filters").click());
  await change(()=>button(options,"Default columns").click());
  assert.equal((await preferences(page)).sheetFilters,null);
}
