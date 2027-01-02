// Use the same original Studio controls as the Windows preview. Only
// generated fixture screenplays leave the browser, via the Download button.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const button = (parent,name) => parent.getByRole("button",{name,exact:true}).first();

export async function checkSheetOrder(sheet) {
  const frame=sheet.frameLocator("iframe[title=Cutroom]");
  const grid=frame.locator(".structured-doc").first();
  const heads=grid.locator("thead th[draggable=true]");
  const saved=sheet.locator("#qbSave").filter({hasText:/Saved ·/});
  const a1=grid.getByLabel("A1",{exact:true}), b1=grid.getByLabel("B1",{exact:true});
  await saved.waitFor();
  await button(grid,"Wrap").click();
  assert.equal(await b1.getAttribute("wrap"),"soft");
  await grid.locator("button").filter({hasText:/^A ↕/}).click();
  await grid.locator("button").filter({hasText:/^A ↑/}).click();
  assert.equal(await grid.locator("tbody tr th").first().innerText(),"1");
  await button(grid,"Original order").click();
  const columns=grid.locator("summary").filter({hasText:"Columns"});
  await columns.click();
  const checkbox=grid.locator("details label").filter({hasText:/^B/}).locator("input");
  await checkbox.uncheck();
  assert.equal(await b1.count(),0);
  await checkbox.check();
  await columns.click();
  // Move the first column to second place, then move it back. Cell IDs and
  // physical formula addresses must be unchanged in either display order.
  for (const first of ["Column 2","Column 1"]) {
    await saved.waitFor();
    const before=await saved.innerText();
    await heads.nth(0).dragTo(heads.nth(1),{
      sourcePosition:{x:4,y:5},targetPosition:{x:114,y:12},
    });
    await saved.filter({hasNotText:before}).waitFor();
    await sheet.reload();
    await saved.waitFor();
    await heads.first().getByLabel(first,{exact:true}).waitFor();
    assert.equal(await a1.inputValue(),"36");
    assert.equal(await b1.inputValue(),"72");
    await b1.focus();
    assert.equal(await b1.inputValue(),"=A1+A1");
    await b1.blur();
  }
}

export async function checkScreenplay(writer) {
  const frame=writer.frameLocator("iframe[title=Cutroom]");
  const lines=frame.locator(".sp-editable[data-block]");
  const menu=frame.locator(".doc-name").first();
  const saved=writer.locator("#qbSave").filter({hasText:/Saved ·/});
  const commit=async action=>{
    await saved.waitFor();
    const old=await saved.innerText();
    await action();
    await saved.filter({hasNotText:old}).waitFor();
  };
  // Duplicate through an acknowledged checkpoint, leaving the original intact.
  await writer.reload();
  await lines.nth(5).waitFor();
  const source=writer.url();
  await menu.click();
  await button(frame,"Duplicate").click();
  await writer.waitForURL(url=>url.href!==source);
  await lines.nth(5).waitFor();
  const rev=button(frame,"Revision");
  if (await rev.getAttribute("aria-pressed")!=="true") await commit(()=>rev.click());
  const dialogue=lines.nth(3);
  await commit(async()=>{
    await dialogue.click();
    await writer.keyboard.press("End");
    for (let k=0;k<5;k++) await writer.keyboard.press("Shift+ArrowLeft");
    await writer.keyboard.press("Backspace");
    await writer.keyboard.insertText("dusk.");
    await dialogue.blur();
  });
  await dialogue.click();
  await commit(()=>button(frame,"Bookmark passage").click());
  const name="River Arrival - final pass";
  const sequence=await saved.innerText();
  await menu.click();
  await button(frame,"Rename screenplay").click();
  await frame.getByLabel("Screenplay title",{exact:true}).fill(name);
  await button(frame,"Save title").click();
  await writer.locator(".qbTop").getByText(name,{exact:true}).waitFor();
  await writer.reload();
  await frame.getByText(name,{exact:true}).first().waitFor();
  await saved.waitFor();
  assert.equal(await saved.innerText(),sequence);
  const checkRevisions=async()=>{
    await button(frame,"Review").click();
    await button(frame,"Revisions").click();
    const review=frame.locator(".review").first();
    await review.getByLabel("Filter revisions by writer").selectOption({label:"Synthetic operator"});
    assert.equal(await review.locator("del").first().innerText(),"dawn.");
    await review.getByText("dusk.",{exact:true}).waitFor();
    await button(frame,"Bookmarks").click();
    await review.getByText("We leave at dusk.",{exact:true}).waitFor();
  };
  await checkRevisions();
  await menu.click();
  await button(frame,"Export screenplay").click();
  const output=[];
  for (const [ext,format] of [["fdx",/^Final Draft/],["fountain",/^Fountain/],["cutroom",/^Cutroom project/]]) {
    await frame.getByRole("button",{name:format}).first().click();
    const link=frame.getByRole("link",{name:"Open Cutroom in a browser tab"});
    assert.equal(await link.getAttribute("href"),writer.url());
    const [download]=await Promise.all([writer.waitForEvent("download"),
      button(frame,"Download "+ext.toUpperCase()).click()]);
    assert.equal(download.suggestedFilename(),name+"."+ext);
    const buffer=readFileSync(await download.path());
    if (ext!=="cutroom") {
      const content=buffer.toString();
      assert.ok(content.includes("7B") && content.includes("dusk.") && !content.includes("dawn."));
    } else assert.equal(JSON.parse(buffer.toString()).format,"cutroom-project");
    output.push({ext,buffer,format});
    await button(frame,"Choose another format").click();
  }
  await writer.reload();
  for (const {ext,buffer,format} of output) {
    await menu.click();
    await button(frame,"Import screenplay").click();
    const before=writer.url();
    const [picker]=await Promise.all([writer.waitForEvent("filechooser"),
      frame.getByRole("button",{name:format}).first().click()]);
    await picker.setFiles({name:"Round trip "+ext+"."+ext,mimeType:"application/octet-stream",buffer});
    await writer.waitForURL(url=>url.href!==before);
    await lines.nth(5).waitFor();
    await writer.reload();
    await lines.nth(5).waitFor();
    assert.deepEqual((await lines.allInnerTexts()).map(t=>t.trim()),[
      "INT. CABIN - NIGHT","A lantern swings. Slowly.","MAYA","We leave at dusk.",
      "EXT. RIVER - DAY","A boat passes.",
    ]);
    if (ext==="cutroom") await checkRevisions();
  }
}
