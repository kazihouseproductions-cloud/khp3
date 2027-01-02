import assert from "node:assert/strict";

export async function checkBoardHistory(page,member,record=async()=>{}) {
  const button=name=>page.getByRole("button",{name,exact:true}).first();
  const note=page.getByText("Check the layout",{exact:true}).first();
  const ownerBoard=await page.getByLabel("Personal board",{exact:true}).inputValue();
  const endpoint=new URL(page.url()).origin+"/api/v1/me/boards/"+ownerBoard;
  await button("Edit board").click();
  await button("Remove board").click();
  await button("Undo board removal").waitFor();
  assert.equal((await page.request.get(endpoint)).status(),404);
  assert.equal((await member.request.get(endpoint)).status(),404);
  await page.reload();
  await button("Undo board removal").waitFor();
  assert.equal(await note.count(),0);
  await record("removed",page);
  await button("Undo board removal").click();
  await note.waitFor();
  await record("recovered",page);
  await button("Redo board removal").click();
  await note.waitFor({state:"detached"});
  // The board disappears during the response. DeskUndo intentionally
  // ignores shortcuts until the new history and controls are ready.
  await button("Undo board removal").waitFor();
  await page.locator("main[aria-busy=true]").waitFor({state:"detached"});
  await page.keyboard.press("Control+z");
  await note.waitFor();
  await page.reload();
  await note.waitFor();
  assert.equal(await page.getByLabel("Personal board",{exact:true}).inputValue(),ownerBoard);
  await button("Undo card edit").click();
  await note.waitFor({state:"detached"});
  await button("Redo card edit").click();
  await note.waitFor();
  await page.reload();
  await note.waitFor();
  assert.equal((await member.request.get(endpoint)).status(),404);
}
