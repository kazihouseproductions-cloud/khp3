// Two signed-in Chrome contexts edit opposite ends of the same visible
// paragraph or slide. Both writes go through the original 450 ms debounce.
import assert from "node:assert/strict";

const button=(page,name)=>page.getByRole("button",{name,exact:true}).first();
const saved=page=>page.locator("#qbSave").filter({hasText:/Saved ·/});

export async function overlapWriters(owner,member,password,kind,record=async()=>{}) {
  const selector={script:".sp-editable[data-block]",word:'[aria-label="Reference document body"]',
    slides:'[aria-label="Slide text"]'}[kind];
  const frame='iframe[title=Cutroom]';
  const input=page=>page.frameLocator(frame).locator(selector).first();
  const read=page=>input(page).evaluate(el=>(el.value??el.innerText).trim());
  const waitText=(page,value)=>page.waitForFunction(({selector,frame,value})=>{
    const el=document.querySelector(frame)?.contentDocument?.querySelector(selector);
    return el && (el.value??el.innerText).trim()===value;
  },{selector,frame,value},{timeout:21000});
  const share=async permission=>{
    await saved(owner).waitFor();
    await button(owner,"File").click();
    const file=owner.getByRole("dialog");
    await file.getByText("Share "+kind,{exact:true}).click();
    await file.locator("select[name=person]").selectOption({label:"Studio Member"});
    await file.locator("select[name=permission]").selectOption(permission);
    await button(file,"Review "+kind+" access").click();
    await button(file,"Confirm changes").waitFor();
    if(await file.locator("input[type=password]").count())
      await file.locator("input[type=password]").fill(password);
    await button(file,"Confirm changes").click();
    await file.waitFor({state:"hidden"});
    await input(owner).waitFor();
  };
  const peer=await member.context().newPage();
  peer.setDefaultTimeout(22000);
  try {
    await input(owner).waitFor();
    const original=await read(owner);
    assert.ok(original.length);
    await share("edit");
    await peer.goto(owner.url());
    await saved(peer).waitFor({state:"attached"});
    await waitText(peer,original);
    const cursor=async(page,key)=>{
      // Click the first line. The center of a long paragraph can be under
      // a dock when a collaborator restores their saved workspace.
      await input(page).click({position:{x:12,y:8}});
      await page.keyboard.press("Control+"+key);
    };
    await Promise.all([cursor(owner,"Home"),cursor(peer,"End")]);
    await Promise.all([owner.keyboard.insertText("X"),peer.keyboard.insertText("Z")]);
    const both="X"+original+"Z";
    await Promise.all([waitText(owner,both),waitText(peer,both)]);
    await Promise.all([saved(owner).waitFor(),saved(peer).waitFor({state:"attached"})]);
    await record(kind,owner,peer);
    await peer.reload();
    await waitText(peer,both);
    await cursor(owner,"Home");
    await owner.keyboard.press("Delete");
    await waitText(peer,original+"Z");
    await cursor(peer,"End");
    await peer.keyboard.press("Backspace");
    await waitText(owner,original);
    await share("remove");
    await peer.locator(frame).waitFor({state:"detached"});
    const url=new URL(owner.url());
    const api=url.origin+"/api/v1/documents/"+url.hash.split("/")[2];
    assert.equal((await peer.request.get(api)).status(),404);
    await owner.reload();
    await waitText(owner,original);
  } finally {
    await peer.close();
  }
}
