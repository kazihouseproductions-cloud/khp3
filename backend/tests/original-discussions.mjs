import assert from "node:assert/strict";

const button = (p,name) => p.getByRole("button",{name,exact:true}).first();

export async function discussTask(lead, member) {
  const note = "Can we hold on this pose?";
  const answer = "Hold the final drawing.";
  const final = "Updated the timing.";
  const previous = await member.locator('.taskComment').count();
  await member.getByLabel("Write a comment").fill(note);
  await button(member,"Post comment").click();
  const reply = async (page, text, value) => {
    const source = page.locator(".taskComment").getByText(text,{exact:true});
    const target = page.locator(".taskComment").filter({has:page.getByText(text,{exact:true})});
    await source.first().waitFor({timeout:18000});
    await button(target.last(),"Reply").click();
    await page.getByLabel("Write a reply").fill(value);
    await button(page,"Send reply").click();
  };
  await reply(lead,note,answer);
  await reply(member,answer,final);
  const nested = lead.locator(".taskComment.nested").filter({hasText:final});
  await nested.last().waitFor({timeout:18000});
  assert.match(await nested.last().locator(".quoted").innerText(),/Hold the final/);
  await member.reload();
  await member.locator(".taskComment.nested").filter({hasText:final}).waitFor();
  assert.equal(await member.locator(".taskComment").count(),previous+3);
}

export async function linkDiscussion(lead, member, child) {
  await lead.goto(child);
  await member.goto(child);
  await lead.getByLabel("Write a comment").waitFor();
  await member.getByLabel("Write a comment").waitFor();
  for (const [type, name] of [
    ["File","Delivery.txt · v2"],["Task","Prepare the master shot"],["SceneFlow","River sequence"],
  ]) {
    await button(member,"Link "+type).click();
    await button(member.locator(".linkItems"),name).click();
  }
  await button(member,"Post comment").click();
  const pins = lead.locator(".taskComment .reference");
  await pins.nth(2).waitFor({timeout:18000});
  const names = (await pins.allTextContents()).join(" ");
  for (const value of ["Delivery.txt · v2","Prepare the master shot","River sequence"])
    assert.ok(names.includes(value),names);
  await lead.reload();
  await pins.nth(2).waitFor();
  await pins.filter({hasText:"River sequence"}).click();
  await lead.frameLocator("iframe[title=SceneFlow]").getByText("Storyboard",{exact:true}).first().waitFor({timeout:20000});
}
