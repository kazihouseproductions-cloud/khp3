import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

const btn=(tab,name)=>tab.getByRole("button",{name,exact:true}).first();
const text=(tab,value)=>tab.getByText(value,{exact:true}).first();
const api=async(tab,path)=>{
  const response=await tab.request.get(new URL(tab.url()).origin+"/api/v1/"+path);
  assert.equal(response.status(),200);
  return (await response.json()).data;
};

export async function checkIdentity(lead,password,record=async()=>{}){
  const origin=new URL(lead.url()).origin;
  const open=async (page,route)=>page.goto(origin+"/#/"+route);
  const form=lead.getByRole("dialog").last(),accounts=()=>api(lead,"admin/accounts");
  const owner=(await api(lead,"bootstrap")).viewer.id;
  const users=async()=>btn(lead,"Add user").waitFor();
  const confirm=async step=>{
    await btn(form,"Confirm changes").waitFor();
    if(step)await record(step,lead);
    await form.locator("input[type=password]").fill(password);
    await btn(form,"Confirm changes").click();
    await form.waitFor({state:"hidden"});
  };
  const review=async step=>{
    await btn(lead,"Review changes").click();
    await confirm(step);
  };
  const suffix=randomUUID().slice(0,6);
  const role="Studio reviews "+suffix,people=[];
  const roles=()=>api(lead,"admin/roles");
  const selectUser=async id=>{
    await open(lead,"Admin/Users/"+id);
    await lead.getByLabel("Access role").waitFor();
  };
  await open(lead,"Admin/Roles");
  if(!(await roles()).some(r=>r.label===role)){
    await btn(lead,"New role").click();
    await lead.getByLabel("Role name").fill(role);
    await lead.getByRole("checkbox",{name:/Final approval/}).check();
    assert.ok(await lead.getByRole("checkbox",{name:/Manage production/}).isChecked());
    await lead.getByRole("checkbox",{name:/Manage production/}).uncheck();
    assert.ok(!await lead.getByRole("checkbox",{name:/Final approval/}).isChecked());
    await lead.getByRole("checkbox",{name:/Review staff requests/}).check();
    await record("role",lead);
    await review("role-impact");
  }
  await text(lead,role).waitFor();
  const picked=(await roles()).find(r=>r.label===role);
  assert.ok(picked.supervise && !picked.manage && !picked.approve);

  async function consume(action){
    await btn(lead,action).waitFor();
    await lead.locator("input[type=password]").last().fill(password);
    await btn(lead,action).click();
    const output=lead.locator('output[aria-label="Temporary password"]');
    const value=await output.innerText();
    await btn(lead,"Done").click();
    // Do not let Playwright include the one-time password in a failure trace.
    await output.waitFor({state:"hidden",timeout:3500}).catch(()=>{
      throw new Error("The one-time password was still visible after Done");
    });
    if(action==="Issue temporary password"){
      const reason=lead.getByLabel("Reason for reset");
      await reason.waitFor();
      assert.equal(await reason.inputValue(),"");
    }
    return value;
  }
  async function login(username,secret,replacement){
    const context=await lead.context().browser().newContext({ignoreHTTPSErrors:true,viewport:{width:1366,height:820}});
    people.push(context);
    const tab=await context.newPage();
    tab.setDefaultTimeout(23000);
    await tab.goto(origin);
    await tab.getByLabel("Username").fill(username);
    const fields=tab.locator("input[type=password]");
    await fields.fill(secret);
    await btn(tab,"Sign in").click();
    if(replacement){
      await text(tab,"Set your password").waitFor();
      await fields.first().fill(replacement);
      await fields.last().fill(replacement);
      await btn(tab,"Save and continue").click();
    }
    await tab.getByRole("heading",{name:"Projects",exact:true}).first().waitFor();
    return tab;
  }
  async function create(username,label,access,supervisor){
    await open(lead,"Admin/Users");
    await btn(lead,"Add user").click();
    const entry=lead.locator("form.securityView");
    await entry.getByLabel("Username").fill(username);
    await entry.getByLabel("Display name").fill(label);
    await entry.getByLabel("Access role").selectOption({label:access});
    await entry.getByLabel("Work mode").selectOption("WFH");
    if(supervisor)await entry.getByLabel("Reports to").selectOption(supervisor);
    await btn(entry,"Review changes").click();
    const temp=await consume("Create account");
    await users();
    const secret=randomUUID(), page=await login(username,temp,secret);
    const id=(await api(page,"bootstrap")).viewer.id;
    return {id,page,username,secret};
  }
  async function recover(actor){
    await selectUser(actor.id);
    await lead.getByLabel("Reason for reset").fill("Reissue access for the isolated account check");
    await lead.getByRole("checkbox",{name:/verified this person independently/}).check();
    await btn(lead,"Review reset").click();
    await btn(lead,"Issue temporary password").waitFor();
    await record("reset-review",lead);
    const temp=await consume("Issue temporary password");
    const secret=randomUUID();
    return {...actor,page:await login(actor.username,temp,secret),secret};
  }
  const lost=async tab=>assert.equal((await tab.request.get(origin+"/api/v1/bootstrap")).status(),401);
  try {
    if(!(await api(lead,"admin/organization")).operations){
      await open(lead,"Admin/Reporting");
      await lead.getByLabel("Operations reviewer").selectOption(owner);
      await review();
    }
    const reviewer=await create("lead."+suffix,"Line Reviewer "+suffix,role);
    const actor=await create("staff."+suffix,"Review Artist "+suffix,"Contributor",reviewer.id);
    const profile=await api(actor.page,"bootstrap");
    assert.equal(profile.supervisor_id,reviewer.id);
    await open(actor.page,"Profile");
    await text(actor.page,"Reports to").waitFor();
    await record("line",actor.page);
    await open(actor.page,"Reports");
    await btn(actor.page,"New request").click();
    const request=actor.page.getByRole("dialog");
    await request.getByLabel("Through").fill(profile.business_date);
    await request.locator("textarea").fill("Review leave with Operations.");
    await record("leave",actor.page);
    await btn(request,"Review request").click();
    await btn(request,"Submit request").click();
    await actor.page.waitForURL(/Reports\/[a-f0-9-]{36}$/);
    const location=actor.page.url(),path="cases/"+new URL(location).hash.split("/").at(-1);
    await reviewer.page.goto(location);
    await reviewer.page.getByLabel("Reviewer note").fill("Please review staffing.");
    await record("escalate",reviewer.page);
    await btn(reviewer.page,"Escalate to Operations").click();
    await reviewer.page.waitForURL(url=>url.hash==="#/Reports");
    assert.equal((await reviewer.page.request.get(origin+"/api/v1/"+path)).status(),404);
    await lead.goto(location);
    await btn(lead,"Approve").click();
    await btn(lead,"Approve").waitFor({state:"hidden"});
    await actor.page.reload();
    await text(actor.page,"Approved").waitFor();
    await record("transferred",actor.page);
    assert.equal((await api(actor.page,path)).reviewer_id,owner);

    const sibling=await login(actor.username,actor.secret);
    await open(actor.page,"Profile/Security");
    await btn(actor.page,"Sign out other devices").waitFor();
    await record("devices",actor.page);
    await btn(actor.page,"Sign out other devices").click();
    await text(actor.page,"Other devices signed out.").waitFor();
    await lost(sibling);
    const security=actor.page.locator(".securityView");
    await btn(security,"Change password").click();
    const changed=randomUUID();
    await security.getByLabel("Current password",{exact:true}).fill(actor.secret);
    await security.getByLabel("New password",{exact:true}).fill(changed);
    await security.getByLabel("Confirm password",{exact:true}).fill(changed);
    await btn(security,"Save password").click();
    await text(actor.page,"Password changed. Other devices signed out.").waitFor();
    const rotated=await login(actor.username,changed);
    const reset=await recover(actor);
    await lost(rotated);
    await lost(actor.page);
    await record("recovered",reset.page);
    // Transfer the reporting line before retiring this role.
    await selectUser(actor.id);
    await lead.getByLabel("Reports to").selectOption(owner);
    await review("reporting");
    await users();
    await lost(reset.page);
    assert.equal((await api(lead,"admin/accounts/"+actor.id)).supervisor_id,owner);
    await selectUser(reviewer.id);
    await lead.getByLabel("Access role").selectOption({label:"Contributor"});
    await review("assign");
    await users();
    await lost(reviewer.page);
    await open(lead,"Admin/Roles/"+picked.id);
    await btn(lead,"Remove unused role").click();
    await confirm("retire");
    await btn(lead,"New role").waitFor();
    assert.equal((await roles()).some(r=>r.id===picked.id),false);
    const before=await login(reset.username,reset.secret);
    for(const active of [false,true]){
      await selectUser(actor.id);
      await lead.getByLabel("Reason for access change").fill(active?"Resume the synthetic account":"End this synthetic shift");
      await btn(lead,active?"Reactivate user":"Suspend user").click();
      await confirm(active?"reactivate":"suspend");
      await users();
      assert.equal((await accounts()).find(r=>r.id===actor.id).active,active);
      await lost(before);
    }
    const restored=await recover(actor);
    assert.equal((await api(restored.page,"bootstrap")).viewer.id,actor.id);
    await open(lead,"Admin/Activity");
    await lead.locator(".org").getByText(/issueTemporaryPassword/).first().waitFor();
    await record("audit",lead);
  }finally{
    await Promise.all(people.map(context=>context.close()));
  }
}
