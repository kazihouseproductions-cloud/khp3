import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

// Seed an existing service plan from the member account, then use only the
// original review dialog as the assigned reviewer in the other session.
export async function checkSupervisor(lead,member,project,record=async()=>{}){
  const origin=new URL(lead.url()).origin,api=origin+"/api/v1/";
  const read=async (tab,path)=>{
    const response=await tab.request.get(api+path);
    assert.equal(response.status(),200);
    return (await response.json()).data;
  };
  async function propose(path,data){
    const token=(await read(member,"session")).csrf_token;
    const response=await member.request.post(api+path,{data,headers:{
      Origin:origin,"X-Request-ID":randomUUID(),"X-CSRF-Token":token,
    }});
    assert.ok(response.ok(),path+" "+response.status());
    return (await response.json()).data;
  }
  const reviewer=(await read(lead,"bootstrap")).viewer.id,artist=(await read(member,"bootstrap")).viewer.id;
  const space=(await read(member,"projects/"+project)).space_id;
  const title="Light and colour",path="spaces/"+space+"/plans";
  let plan=(await read(member,path)).find(p=>p.name===title && p.state!=="approved");
  if(!plan)plan=await propose(path,{name:title,items:[{item_id:randomUUID(),title:"Match the sky",brief:"Check day and night.",owner_id:artist}]});
  const panel=lead.getByRole("dialog").last();
  const btn=(zone,name)=>zone.getByRole("button",{name,exact:true}).first();
  const item=lead.locator(".qbQueue .deskLine").filter({hasText:title});
  for(const approve of [false,true]){
    if(plan.state!=="pending")
      plan=await propose("plans/"+plan.id+"/reviews",{base_version:plan.version,reviewer});
    await lead.goto(origin+"/#/"+(approve?"My%20tasks/Week":"Admin/Supervisor"));
    await item.waitFor();
    if(!approve){
      const select=lead.getByLabel("Filter by person",{exact:true});
      await select.selectOption(reviewer);
      await lead.waitForURL(url=>url.hash.endsWith(reviewer));
      await item.waitFor({state:"hidden"});
      await select.selectOption(artist);
      await item.waitFor();
    }
    await record(approve?"personal":"assigned",lead);
    await btn(item,"Review request").click();
    await panel.getByText("Match the sky").waitFor();
    assert.ok(await btn(panel,"Return for changes").isDisabled());
    const reason=approve?"Timing verified.":"Compare both skies.";
    await panel.getByLabel("Decision note").fill(reason);
    await record(approve?"approve":"return",lead);
    await btn(panel,approve?"Approve request":"Return for changes").click();
    await panel.waitFor({state:"hidden"});
    await item.waitFor({state:"hidden"});
    await lead.reload();
    await lead.locator("main .content").waitFor();
    assert.equal(await item.count(),0);
    plan=await read(member,"plans/"+plan.id);
    assert.equal(plan.state,approve?"approved":"returned");
    assert.equal(plan.response,reason);
  }
  await lead.goto(origin+"/#/Admin/Supervisor/Workload");
  await btn(lead,"Filter by Studio Member").click();
  await lead.waitForURL(url=>url.hash.endsWith(artist));
  await lead.locator('button[aria-label="Filter by Studio Member"][aria-pressed="true"]').waitFor();
  assert.equal(await lead.getByLabel("Filter by person").inputValue(),artist);
  await record("workload",lead);
}
