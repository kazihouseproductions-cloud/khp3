// Exercise the real Portal components, cookies, grants and PostgreSQL-backed routes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { checkSheetOrder, checkScreenplay } from "./original-cutroom.mjs";
import { checkCaptureRecovery, checkCaptureReceipt } from "./original-capture.mjs";
import { checkTaskUndo, checkBoardMoves } from "./original-undo.mjs";
import { checkSheetSettings, checkWorkspaceData } from "./original-workspace-data.mjs";
import { checkCutroomImport } from "./original-cutroom-import.mjs";
import { checkWorkspaceChat } from "./original-assistant.mjs";
import { checkProjectSettings, checkSeries } from "./original-project-settings.mjs";
import { checkLift, checkStoryAudio, checkPictures, checkPicturePlan, checkFrameDrawing, checkFrameMenu, checkScheduled, checkFrameTake, checkFrameExport, checkTitles, checkBlade, checkLayers, checkShotInfo, checkAudioRack, checkAttachments, checkSequences, checkMoodTasks, checkDelivery, checkMoodPhotos, checkCardDiscussion } from "./original-pictures.mjs";
import { checkChart, checkDirectory, checkDirectoryMoves } from "./original-directory.mjs";
import { checkReminders } from "./original-reminders.mjs";
import { checkOriginalLinks, checkOriginalDiscussion } from "./original-project-links.mjs";
import { checkCreativeGroups, checkGeneralGroups, checkPersonalLink, checkPrivateMedia } from "./original-groups.mjs";
import { checkGallery } from "./original-gallery.mjs";
import { checkRuleSet, checkTeams, checkWorkCalendar, checkDivisionDetails, checkPeopleTeams } from "./original-teams.mjs";
import { checkBoardHistory } from "./original-board-history.mjs";
import { checkFolderSnapshot, checkProjectReferences } from "./original-resources.mjs";
import { checkBoardReview, planScene, planShots } from "./original-shot-planner.mjs";
import { overlapWriters } from "./original-writers.mjs";
import { discussTask, linkDiscussion } from "./original-discussions.mjs";
import { createHierarchy, deliverHierarchy, scheduleRanges } from "./original-hierarchy.mjs";
import { reviewProduction } from "./original-production.mjs";
import { checkReports, checkCategories } from "./original-reports.mjs";
import { checkIdentity } from "./original-identity.mjs";
import { checkSupervisor } from "./original-supervision.mjs";
import { reviewDelivery } from "./original-delivery.mjs";
import { restartSheet } from "./original-recovery.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.argv[2];
assert.match(origin, /^https:\/\/127\.0\.0\.1:\d+$/);
const [operator, contributor, chips, sample, profile] = JSON.parse(readFileSync(0, "utf-8"));
const password = randomUUID();
const browser = await chromium.launch({channel: "chrome"});
const failures = [];
const button = (view, name) => view.getByRole("button", { name, exact:true }).first();
const open = async (page, route) => {
  await page.goto(origin + "/#/" + route);
};
async function signIn(username, temp, replacement, width = 1366) {
  const context = await browser.newContext({ ignoreHTTPSErrors:true, viewport:{width,height:820} });
  const page = await context.newPage();
  page.setDefaultTimeout(18000);
  page.on("pageerror", e => failures.push(e.message));
  page.on("request", req => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.origin !== origin || url.searchParams.has("as") ||
        !/^\/(?:assets\/|api\/v1\/|$)/.test(url.pathname))
      failures.push("Unexpected request " + url.pathname);
  });
  await page.goto(origin);
  await page.getByLabel("Username").fill(username);
  const fields = page.locator('input[type="password"]');
  await fields.fill(temp);
  await button(page,"Sign in").click();
  await page.getByText("Set your password", {exact:true}).waitFor();
  await fields.first().fill(replacement);
  await fields.last().fill(replacement);
  await button(page,"Save and continue").click();
  await page.getByRole("heading",{name:"Projects",exact:true}).first().waitFor();
  return page;
}

async function create(page,name,grant) {
  await button(page,"New project").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[required]").first().fill(name);
  await dialog.locator("textarea").fill("Timing and final review");
  if (grant) {
    await dialog.getByRole("combobox",{name:/Assign people/}).fill("Studio");
    await dialog.getByRole("option",{name:/Studio Member/}).click();
  }
  await button(dialog,"Create").click();
  await button(dialog,"Confirm project").waitFor();
  if (grant) await dialog.locator('input[type="password"]').fill(password);
  await button(dialog,"Confirm project").click();
  await page.getByRole("heading",{name,exact:true}).first().waitFor();
  const id = new URL(page.url()).hash.split("/")[2];
  assert.match(id,/^[a-f\d-]{36}$/);
  return id;
}

try {
  const page = await signIn("example.admin", operator, password);
  assert.equal((await page.request.get(origin + "/assets/not-in-the-build.js")).status(),404);
  const hidden = await create(page,"Restricted film",false);
  await open(page,"Projects");
  const project = await create(page,"Alif",true);
  await button(page,"New task").click();
  await page.getByLabel("Task title",{exact:true}).fill("Refine eyelid blink animation");
  await page.getByPlaceholder("Add a checklist item").fill("Check timing");
  await button(page,"Create task").click();
  const phase = page.getByLabel("Task phase");
  await phase.selectOption({label:"In progress"});
  await page.getByText("Phase updated",{exact:true}).first().waitFor();
  await page.getByLabel("Write a comment",{exact:true}).fill("Check exposure length");
  await button(page,"Post comment").click();
  const postedComment = page.getByText("Check exposure length",{exact:true}).first();
  await postedComment.waitFor();
  const taskLink = page.url();
  assert.ok(taskLink.includes("#/Projects/" + project + "/Task/"));
  await page.reload();
  assert.equal(await phase.inputValue(),"In progress");
  await postedComment.waitFor();
  const taskPath=origin+"/api/v1/tasks/"+taskLink.split("/").at(-1);
  const taskAfter=async()=> (await (await page.request.get(taskPath)).json()).data;
  const taskBefore=await taskAfter();
  await button(page,"Edit task").click();
  const taskForm=page.getByRole("dialog").filter({hasText:"Edit task"});
  await taskForm.getByLabel("Description",{exact:true}).fill("Hold the final pose for two frames.");
  await taskForm.getByRole("checkbox",{name:"Check timing"}).check();
  const addCheck=taskForm.getByPlaceholder("Add a checklist item");
  await addCheck.fill("Verify camera");
  await addCheck.press("Enter");
  await addCheck.fill("Discard this item");
  await addCheck.press("Enter");
  await button(taskForm,"Remove Discard this item").click();
  await button(taskForm,"Save changes").click();
  await taskForm.waitFor({state:"hidden"});
  await page.reload();
  await page.getByText("Verify camera",{exact:true}).first().waitFor();
  const updatedTask=await taskAfter();
  assert.equal(updatedTask.brief,"Hold the final pose for two frames.");
  assert.equal(updatedTask.checklist[0].id,taskBefore.checklist[0].id);
  assert.ok(updatedTask.checklist[0].checked_at);
  assert.equal(updatedTask.checklist.length,2);
  assert.equal(Number(updatedTask.version),Number(taskBefore.version)+1);

  await open(page,"Projects");
  await button(page,"New project").waitFor();
  let searches = 0;
  page.on("request", r => { if (r.url().endsWith("/search")) searches++; });
  const lookup = page.getByLabel("Search projects, members and work");
  await lookup.fill("eyelid blink");
  await page.getByRole("option",{name:/Refine eyelid blink/}).first().click();
  await phase.waitFor();
  assert.equal(page.url(),taskLink);
  assert.equal(searches,1);

  const member = await signIn("example.member", contributor, randomUUID(), 375);
  await button(member,"Alif").waitFor();
  assert.equal(await member.getByText("Restricted film").count(),0);
  assert.equal(await button(member,"Admin").count(),0);
  assert.equal((await member.request.get(origin + "/api/v1/projects/" + hidden)).status(),404);
  await member.goto(taskLink);
  await member.getByText("Check timing",{exact:true}).first().waitFor();
  assert.match(await member.locator("main").innerText(), /Refine eyelid blink animation/);
  await discussTask(page,member);
  const thread = "Projects/" + project + "/Thread";
  await open(member,thread);
  await member.getByLabel("Write a message").waitFor();
  await open(page,thread);
  await page.getByLabel("Write a message").fill("Rough timing ready");
  await button(page,"Send").click();
  const delivery = member.getByText("Rough timing ready",{exact:true}).first();
  await delivery.waitFor();
  await button(member,"Save message").click();
  await button(member,"Unsave message").waitFor();
  await member.locator(".postTools").getByText("More",{exact:true}).click();
  await member.getByLabel("Reaction",{exact:true}).selectOption("Done");
  await member.getByText("Done · 1",{exact:true}).waitFor();
  await member.reload();
  await button(member,"Unsave message").waitFor();
  await member.getByText("Done · 1",{exact:true}).waitFor();
  await delivery.waitFor();

  const board = "Resources/Personal%20boards";
  await open(page, board);
  const dialog = page.getByRole("dialog");
  await button(page,"New board").click();
  await dialog.locator("input").first().fill("Studio notes");
  await button(page,"Save board").click();
  await page.getByRole("button",{name:/^(New|Add) card$/i}).first().click();
  await dialog.locator("textarea,input[required]").first().fill("Check the layout");
  await button(dialog,"Save card").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  await page.getByText("Check the layout").first().waitFor();
  await open(member,board);
  await button(member,"New board").waitFor();
  assert.equal(await member.getByText("Check the layout").count(),0);

  await checkBoardHistory(page,member);
  await open(page,"Calendar");
  await button(page,"Add marker").click();
  await dialog.locator("input").first().fill("Pencil test");
  await dialog.getByLabel("Remind me in My week that day").check();
  await dialog.getByLabel("Notify at (Dhaka)").fill("00:00");
  await button(dialog,"Save marker").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  await page.getByText("Pencil test").first().waitFor();
  await checkReminders(page,member);

  await open(page,"Cutroom/General/Files");
  await button(page,"New file").click();
  await button(dialog,"Sheets").click();
  await dialog.locator("input[required]").first().fill("Timing sheet");
  const [sheet] = await Promise.all([
    page.context().waitForEvent("page"),
    button(dialog, "Create & open").click(),
  ]);
  sheet.setDefaultTimeout(12000);
  sheet.on("pageerror", e => failures.push(e.message));
  const grid = sheet.frameLocator("iframe[title=Cutroom]");
  const a1 = grid.getByLabel("A1",{exact:true});
  await sheet.locator("#qbSave").filter({hasText:/Saved/}).waitFor();
  await a1.fill("36");
  const b1 = grid.getByLabel("B1",{exact:true});
  await b1.fill("=A1+A1");
  await b1.blur();
  await button(sheet,"File").click();
  await button(sheet,"Save revision").click();
  await sheet.getByText(/Opened revision 1/).waitFor({state:"attached"});
  await sheet.reload();
  await sheet.getByText(/Opened revision 1/).waitFor({state:"attached"});
  assert.equal(await a1.inputValue(),"36");
  assert.equal(await b1.inputValue(),"72");
  await checkSheetOrder(sheet);
  // Drop only this tab's studio socket. The encrypted device queue must
  // survive reconnection, then both real accounts must see the same cells.
  let interrupted=false,channel;
  await sheet.routeWebSocket("**/*",socket=>{
    if(interrupted) return socket.close({code:1011,reason:"Interrupted test connection"});
    channel=socket;
    socket.connectToServer();
  });
  const saved=sheet.locator("#qbSave");
  await sheet.reload();
  await a1.waitFor();
  await saved.filter({hasText:/Saved/}).waitFor();
  await sheet.getByText("Offline editing available",{exact:true}).waitFor({state:"attached"});
  interrupted=true;
  await channel.close({code:1011,reason:"Interrupted test connection"});
  await saved.filter({hasText:/Offline/}).waitFor();
  await a1.fill("39");
  await a1.blur();
  await saved.filter({hasText:/1 on this device/}).waitFor();
  interrupted=false;
  await saved.filter({hasText:/Saved/}).waitFor({timeout:26000});
  await sheet.reload();
  assert.equal(await a1.inputValue(),"39");
  assert.equal(await b1.inputValue(),"78");
  const grantSheet=async permission=>{
    await saved.filter({hasText:/Saved/}).waitFor();
    await button(sheet,"File").click();
    await sheet.getByText("Share sheet",{exact:true}).click();
    const file=sheet.getByRole("dialog");
    await file.locator("select[name=person]").selectOption({label:"Studio Member"});
    await file.locator("select[name=permission]").selectOption(permission);
    await button(file,"Review sheet access").click();
    await button(file,"Confirm changes").waitFor();
    if(await file.locator("input[type=password]").count())
      await file.locator("input[type=password]").fill(password);
    await button(file,"Confirm changes").click();
    await file.waitFor({state:"hidden"});
    await a1.waitFor();
  };
  await grantSheet("edit");
  const otherSheet=await member.context().newPage();
  otherSheet.on("pageerror",e=>failures.push(e.message));
  await otherSheet.goto(sheet.url());
  const sharedGrid=otherSheet.frameLocator("iframe[title=Cutroom]");
  const peerCell=sharedGrid.getByLabel("A1",{exact:true});
  await peerCell.fill("40");
  await peerCell.blur();
  const syncedFormula=(tab,value)=>tab.waitForFunction(expected=>
    document.querySelector("iframe[title=Cutroom]")?.contentDocument?.querySelector('[aria-label="B1"]')?.value===expected,value,{timeout:15000});
  await syncedFormula(sheet,"80");
  await a1.fill("36");
  await a1.blur();
  await syncedFormula(otherSheet,"72");
  await grantSheet("remove");
  await otherSheet.locator("iframe[title=Cutroom]").waitFor({state:"detached"});
  const sheetId=new URL(sheet.url()).hash.split("/")[2];
  assert.equal((await otherSheet.request.get(origin+"/api/v1/documents/"+sheetId)).status(),404);
  await otherSheet.close();
  const timingSheet=sheet.url();
  await sheet.close();
  if (profile) await restartSheet(chromium,profile,timingSheet,"example.admin",password);
  // The real Cutroom controls save typed rows through the same live room.
  for (const kind of ["Script","Word","Slides"]) {
    await button(page,"New file").click();
    await button(dialog,kind).click();
    await dialog.locator("input[required]").first().fill("River "+kind);
    const [writer] = await Promise.all([
      page.context().waitForEvent("page"),
      button(dialog,"Create & open").click(),
    ]);
    writer.setDefaultTimeout(18000);
    writer.on("pageerror",e=>failures.push(e.message));
    const frame=writer.frameLocator("iframe[title=Cutroom]");
    const text=kind==="Script" ? "INT. BOATHOUSE - DAY" : "The river at dawn";
    const field=kind==="Script"?frame.locator(".sp-editable[data-block]").first():
      frame.getByLabel(kind==="Word"?"Reference document body":"Slide text",{exact:true}).first();
    await field.waitFor();
    await field.click();
    await writer.keyboard.press("Control+a");
    await writer.keyboard.insertText(text);
    if (kind!=="Slides") {
      await writer.keyboard.press("Control+a");
      if (kind==="Script") await writer.keyboard.press("Control+i");
      else await button(frame,"Italic").click();
    }
    await field.blur();
    await writer.locator("#qbSave").filter({hasText:/Saved · [1-9]/}).waitFor();
    if(kind==="Slides"){
      await button(frame,"+ Slide").click();
      await frame.getByLabel("Slide title",{exact:true}).fill("Camera position");
    }
    await button(writer,"File").click();
    await button(writer,"Save revision").click();
    await writer.getByText(/Opened revision 1/).waitFor({state:"attached"});
    await writer.reload();
    await field.waitFor();
    assert.equal((kind==="Slides"?await field.inputValue():await field.innerText()).trim(),text);
    if (kind!=="Slides") assert.equal(await field.evaluate(el=>[...el.querySelectorAll("*")].some(item=>
      item.textContent.trim() && getComputedStyle(item).fontStyle==="italic")),true,kind+" lost emphasis");
    if(kind==="Slides"){
      await button(frame,"2").click();
      assert.equal(await frame.getByLabel("Slide title",{exact:true}).inputValue(),"Camera position");
    }
    if(kind==="Slides") await button(frame,"1").click();
    await overlapWriters(writer,member,password,kind.toLowerCase());
    if(kind==="Script") {
      const save=writer.locator("#qbSave").filter({hasText:/Saved ·/});
      const commit=async step=>{
        await save.waitFor();
        const old=await save.innerText();
        await step();
        await save.filter({hasNotText:old}).waitFor();
      };
      await save.waitFor();
      await frame.locator(".doc-name").first().click();
      await button(frame,"Import screenplay").click();
      const before=writer.url();
      const [pick]=await Promise.all([writer.waitForEvent("filechooser"),
        frame.getByRole("button",{name:/Fountain or plain text/}).click()]);
      await pick.setFiles({name:"River Arrival.fountain",mimeType:"text/plain",
        buffer:Buffer.from("INT. CABIN - NIGHT #7A#\n\nA lantern swings.\n\nMAYA\nWe leave at dawn.\n\nEXT. RIVER - DAY #8#\n\nA boat passes.")});
      await writer.waitForURL(u=>u.href!==before);
      const lines=frame.locator(".sp-editable[data-block]");
      await lines.nth(5).waitFor();
      assert.equal(await lines.count(),6);
      assert.equal((await lines.nth(1).innerText()).trim(),"A lantern swings.");
      await commit(()=>button(frame,"Revision").click());
      await commit(async()=>{
        await lines.nth(1).click();
        await writer.keyboard.press("End");
        await writer.keyboard.insertText(" Slowly.");
        await lines.nth(1).blur();
      });
      await commit(async()=>{
        await field.click();
        await button(frame,"Scene numbers").click();
        await frame.getByPlaceholder("Unnumbered").fill("7B");
        await button(frame,"Apply").click();
      });
      await writer.reload();
      await lines.nth(5).waitFor();
      await save.waitFor();
      assert.equal((await lines.nth(1).innerText()).trim(),"A lantern swings. Slowly.");
      assert.equal(await button(frame,"Revision").getAttribute("aria-pressed"),"true");
      await frame.getByText("7B",{exact:true}).first().waitFor();
      const openResources=()=>frame.getByText("Resources",{exact:true}).first().click();
      const add=button(frame,"New document");
      const edit=(label,value)=>frame.getByLabel(label,{exact:true}).fill(value);
      await openResources();
      await commit(async()=>{
        await add.click();
        await button(frame,"Blank Word").click();
        await edit("Reference title","Lantern notes");
        await edit("Reference document body","Keep the lantern in view.");
      });
      await commit(async()=>{
        await add.click();
        await button(frame,"Blank treatment").click();
        await edit("Treatment title","Dawn departure");
        await edit("Treatment overview","Maya packs.");
        await button(frame,"Add scene").click();
        await edit("Treatment scene 1 title","Cabin");
        await edit("Treatment scene 1 summary","Maya walks to the river.");
      });
      await commit(async()=>{
        await add.click();
        await button(frame,"Sheet").click();
        await edit("Reference title","Morning costs");
        await edit("Column 1","Units");
        await edit("A1","36");
        await edit("B1","=A1+A1");
        await frame.getByLabel("B1",{exact:true}).blur();
      });
      await commit(async()=>{
        await add.click();
        await button(frame,"Slides").click();
        await edit("Reference title","Light study");
        await edit("Slide text","Lantern in foreground.");
        await button(frame,"+ Slide").click();
        await edit("Slide title","Dawn light");
      });
      await commit(async()=>{
        await button(frame,"Add link").click();
        await frame.getByPlaceholder("One link per line").fill("https://example.invalid/lantern");
        await edit("Title (optional)","Lantern study");
        await button(frame,"Add links").click();
      });
      await button(writer,"File").click();
      await button(writer,"Save revision").click();
      await writer.getByRole("dialog").waitFor({state:"hidden"});
      await writer.reload();
      await lines.nth(5).waitFor();
      await save.waitFor();
      await openResources();
      await frame.locator(".td-doc-link").filter({hasText:"Dawn departure"}).click();
      await frame.getByText("Maya walks to the river.").waitFor();
      await frame.locator(".td-doc-link").filter({hasText:"Lantern notes"}).click();
      await frame.getByText("Keep the lantern in view.").waitFor();
      await frame.locator(".td-doc-link").filter({hasText:"Morning costs"}).click();
      assert.equal(await frame.getByLabel("B1",{exact:true}).inputValue(),"72");
      await frame.locator(".td-doc-link").filter({hasText:"Light study"}).click();
      await button(frame,"2").click();
      assert.equal(await frame.getByLabel("Slide title",{exact:true}).inputValue(),"Dawn light");
      await frame.locator(".td-doc-link").filter({hasText:"Lantern study"}).click();
      assert.equal(await frame.locator(".td-address-bar a").getAttribute("href"),"https://example.invalid/lantern");
      await checkScreenplay(writer);
    }
    await writer.close();
  }


  await checkCutroomImport(page,member,project);
  await checkWorkspaceChat(page,member,project);
  await checkCaptureRecovery(page,member,project);
  await checkCaptureReceipt(page,project);
  const capture = async text => {
    await open(page,"My%20tasks/Sheet");
    await button(page,"More task actions").click();
    await button(page,"Quick capture").click();
    await dialog.locator("select").first().selectOption({label:"Alif"});
    await dialog.getByLabel("Task titles · one per line").fill(text);
  };
  await capture("Prepare timing notes");
  await button(dialog,"Save unassigned").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  await button(page,"Assign Prepare timing notes").waitFor();
  assert.deepEqual((await (await member.request.get(origin + "/api/v1/drafts")).json()).data,[]);
  await button(page,"Assign Prepare timing notes").click();
  await button(dialog,"Create task").click();
  await phase.waitFor();
  await capture("Check layout\nCheck framing");
  await dialog.getByLabel("Group under the first task").check();
  await button(dialog,"Create 2 tasks").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  await button(page,"More task actions").waitFor();
  assert.equal(await button(page,"Assign Prepare timing notes").count(),0);
  const afterCapture = (await (await page.request.get(origin + "/api/v1/tasks")).json()).data;
  assert.equal(afterCapture.filter(t => t.title === "Prepare timing notes").length,1);
  assert.equal(afterCapture.find(t => t.title === "Check framing").parent_id,
    afterCapture.find(t => t.title === "Check layout").id);

  await checkTaskUndo(page,member,project,afterCapture.find(t=>t.title==="Prepare timing notes").id);
  await checkSheetSettings(page,member,project);
  await checkWorkspaceData(page,member,project);
  await checkBoardMoves(page,member,project,"Prepare timing notes");
  await open(page,"Taskboard/" + project);
  await button(page,"Manage phases").click();
  await button(dialog,"Add phase").click();
  await dialog.getByLabel("Phase 4",{exact:true}).fill("Review");
  await button(dialog,"Save changes").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  await page.locator("h4").filter({hasText:"Review"}).waitFor();

  await open(page,"Projects/" + project);
  await button(page,"Collapse Files panel").click();
  await button(page,"Expand Files panel").waitFor();
  await page.reload();
  await button(page,"Expand Files panel").click();
  await button(page,"Collapse Files panel").waitFor();
  await button(page,"Customize overview").click();
  await button(page,"Stack panels").click();
  await button(page,"Save layout").click();
  await button(page,"Customize overview").waitFor();
  await page.reload();
  await button(page,"Customize overview").waitFor();
  assert.equal(await page.locator(".overviewSlot.full").count(),4);
  await button(page,"Project options").click();
  await button(dialog,"Edit access").click();
  assert.equal(await dialog.getByLabel("Rule for Studio Member",{exact:true}).inputValue(),"allow");
  await dialog.getByText("2 people with access").waitFor();
  await button(dialog,"Close").click();
  const hierarchy=await createHierarchy(page,member,project);
  await open(page,"Admin/Access/project:" + project);
  const rule = page.getByLabel("Rule for Studio Member",{exact:true});
  await rule.waitFor();
  assert.equal(await rule.inputValue(),"allow");
  const grant = page.getByLabel("Upload files",{exact:true}).first();
  await grant.click();
  await dialog.locator("input[type=password]").fill(password);
  await button(dialog,"Confirm changes").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  await grant.waitFor();
  assert.ok(await grant.isChecked());
  const projectInfo = await member.request.get(origin + "/api/v1/projects/" + project);
  assert.equal((await projectInfo.json()).data.can_upload,true);
  await open(member,"Projects/" + project + "/Files");
  await member.locator("main").getByRole("heading",{name:"Files"}).first().waitFor();
  const upload = member.getByRole("dialog");
  await button(member,"Upload").click();
  if(!await upload.isVisible()){
    await upload.waitFor({timeout:3000}).catch(()=>{});
    if(!await upload.isVisible())await button(member,"Upload").click();
  }
  await upload.locator("input[type=file]").setInputFiles({
    name:"Timing.txt", mimeType:"text/plain", buffer:Buffer.from("12 pencil frames"),
  });
  const uploadLog = [];
  const logStatus = response => {
    const {pathname} = new URL(response.url());
    if (pathname.includes("/uploads") || response.status() >= 400)
      uploadLog.push([response.request().method(),pathname,response.status()]);
  };
  member.on("response",logStatus);
  await button(upload,"Upload").click();
  // Publication can include 12 inspections and backoff before Retry is offered.
  try {
    await upload.getByRole("button",{name:/^(Done|Retry failed files)$/}).waitFor({timeout:32000});
    assert.equal(await button(upload,"Done").count(),1);
    await button(upload,"Done").click();
  } catch (error) {
    console.error(uploadLog,await upload.allTextContents(),await member.locator('[role=status],[role=alert]').allTextContents());
    throw error;
  } finally {
    member.off("response",logStatus);
  }
  await member.reload();
  await member.getByText("Timing.txt",{exact:true}).first().waitFor();
  const {space_id} = (await (await member.request.get(origin + "/api/v1/projects/" + project)).json()).data;
  const data = await (await member.request.get(origin + "/api/v1/resources?space_id=" + space_id)).json();
  assert.equal(data.data[0].name,"Timing.txt");
  const file = data.data[0];
  const response = await member.request.get(origin + "/api/v1/files/" + file.id + "/versions/" + file.head + "/content");
  assert.equal(await response.text(),"12 pencil frames");
  await button(member,"New task").click();
  await member.getByLabel("Task title",{exact:true}).fill("Check uploaded timing");
  await member.getByLabel("Linked project file").selectOption({label:"Timing.txt"});
  await button(upload,"Create task").click();
  await member.waitForURL(/\/Task\/[a-f0-9-]+$/);
  const linked = new URL(member.url()).hash.split("/")[4];
  const pinned = await (await member.request.get(origin + "/api/v1/tasks/" + linked)).json();
  assert.equal(pinned.data.references[0].version_id,file.head);
  const pinnedLog=await member.request.get(origin+"/api/v1/tasks/"+linked+"/history");
  assert.equal(pinnedLog.status(),200);
  assert.equal((await pinnedLog.json()).data[0].accepted.references[0].version_id,file.head);
  await reviewProduction(page, member, member.url());
  await reviewDelivery(page, member, member.url());
  await deliverHierarchy(page, member, hierarchy);
  for (const [name, chip] of Object.entries(chips)) {
    await open(member,"Projects/" + project + "/Files");
    await button(member,"Upload").click();
    await upload.locator("input[type=file]").setInputFiles({
      name, mimeType:"image/png", buffer:Buffer.from(chip,"base64"),
    });
    await button(upload,"Upload").click();
    await button(upload,"Done").click({timeout:32000});
    await upload.waitFor({state:"hidden"});
  }
  await open(member,"Resources");
  for (const name of ["Timing.txt", ...Object.keys(chips)])
    await member.getByText(name,{exact:true}).first().waitFor();
  assert.equal(await member.getByText("Restricted film",{exact:true}).count(),0);
  await open(member,"Resources/Compare");
  const compare = member.locator(".deskCompare");
  const leftImage = compare.locator("section").first();
  await button(leftImage,"Vote").click();
  await button(leftImage,"Remove vote").waitFor();
  await member.reload();
  await button(leftImage,"Remove vote").waitFor();
  assert.equal(await compare.locator("img").count(),2);
  for (const img of await compare.locator("img").all()) {
    assert.equal(await img.evaluate(async el => { await el.decode(); return el.naturalWidth; }),12);
  }
  await leftImage.getByText("1 vote",{exact:true}).waitFor();
  await button(leftImage,"Remove vote").click();
  await button(leftImage,"Vote").waitFor();
  await member.reload();
  await leftImage.getByText("0 votes",{exact:true}).waitFor();
  await open(page,"Projects/" + project + "/People");
  const room = async () => (await (await page.request.get(origin + "/api/v1/spaces/" + space_id)).json()).data;
  const beforeOrder = await room();
  const participant = beforeOrder.people.find(person => person.display_name === "Studio Member");
  await button(page,"Reorder").click();
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/people-order") && r.status() === 200),
    button(page,"Move down " + beforeOrder.people[0].display_name).click(),
  ]);
  await page.reload();
  await button(page,"Reorder").waitFor();
  assert.equal((await room()).people[0].id,beforeOrder.people[1].id);
  await page.getByText("Creative tool access",{exact:true}).click();
  const controls = page.locator("details").filter({hasText:"Creative tool access"});
  await Promise.all([
    page.waitForResponse(r => r.url().includes("/tools?person_id=" + participant.id)),
    controls.locator("select").first().selectOption(participant.id),
  ]);
  await button(controls,"Edit direct access").click();
  for (const tab of ["flow/story","flow/edit","flow/upload","flow/view","flow/review","writer/mood","writer/write","writer/word","writer/slides","writer/sheets"]) {
    await controls.getByLabel("Add tab",{exact:true}).selectOption(tab);
    await button(controls,"Add tab setting").click();
    if(tab==="flow/view")continue;
    await controls.locator('select[aria-label$=" level"]').last().selectOption("edit");
    if (["flow/edit","flow/review"].includes(tab)) await controls.getByLabel("Export",{exact:true}).last().check();
    if(tab==="flow/review"){
      await controls.getByLabel("Comment",{exact:true}).last().check();
      continue;
    }
    await controls.getByLabel("Create module",{exact:true}).last().check();
    if (["flow/story","flow/upload","writer/mood","writer/write"].includes(tab)) await controls.getByLabel("Upload",{exact:true}).last().check();
    if (tab==="flow/upload") await controls.getByLabel("Share",{exact:true}).last().check();
  }
  await button(controls,"Review tab settings").click();
  await controls.locator("input[type=password]").fill(password);
  await button(controls,"Confirm changes").click();
  await button(controls,"Confirm changes").waitFor({state:"hidden"});

  await open(page,"Projects/" + project + "/Production/Org%20chart");
  await button(page,"Auto layout").click();
  await Promise.all([
    page.waitForResponse(r => r.request().method() === "PUT" && r.url().endsWith("/org-chart")),
    button(page,"Save chart").click(),
  ]);
  await page.reload();
  await button(page,"Auto layout").waitFor();
  const chart = (await (await page.request.get(origin + "/api/v1/spaces/" + space_id + "/org-chart")).json()).data;
  assert.equal(chart.nodes.length,2);
  await checkChart(page,member,project);

  // A direct message starts at the original member shortcut. The default
  // desktop inbox must reopen the newest conversation even without a hash ID.
  await open(page,"Members/" + participant.id);
  await button(page,"Message").click();
  await page.getByLabel("Write a message").fill("Review the end title");
  await button(page,"Send").click();
  await page.getByText("Review the end title",{exact:true}).first().waitFor();
  await open(member,"Messages");
  await member.getByTitle("Message Synthetic operator",{exact:true}).click();
  await button(member,"Reply").click();
  await member.getByLabel("Write a reply").fill("@Synthetic operator Titles checked");
  await button(member,"Send").click();
  await member.locator("article.nested").filter({hasText:"Titles checked"}).first().waitFor();
  await open(page,"Messages");
  await page.reload();
  await button(page,"1 reply").click();
  await page.locator("article.nested").filter({hasText:"Titles checked"}).first().waitFor();
  const direct = (await (await page.request.get(origin + "/api/v1/conversations?type=direct")).json()).data;
  assert.equal(direct.length,1);
  const threadData = (await (await page.request.get(
    origin + "/api/v1/conversations/" + direct[0].id + "/messages")).json()).data;
  const parent = threadData.find(m => m.text === "Review the end title");
  const answer = threadData.find(m => m.reply_to === parent.id);
  assert.deepEqual(answer.mentions,[parent.author]);

  await member.setViewportSize({width:1366,height:820});
  await open(member,"SceneFlow/p:" + project + "/Files");
  await button(member,"New file").click();
  const creation = member.getByRole("dialog");
  await button(creation,"Storyboard").click();
  await creation.locator("input[required]").first().fill("River sequence");
  const [story] = await Promise.all([
    member.context().waitForEvent("page", {timeout:12000}),
    button(creation,"Create & open").click(),
  ]);
  story.on("pageerror", e => failures.push(e.message));
  story.setDefaultTimeout(18000);
  await story.setViewportSize({width:1366,height:820});
  const scene = p => p.frameLocator("iframe[title=SceneFlow]");
  const shotField = (p, label) => scene(p).locator("label.st-field")
    .filter({hasText:label}).locator("textarea").first();
  const description = shotField(story,/^Description/);
  await description.waitFor({timeout:24000});
  await description.fill("Boat enters frame");
  await shotField(story,/^Action/).fill("Drift left");
  await scene(story).locator("label").filter({hasText:"Duration · frames"}).locator("input").fill("31");
  await scene(story).getByText("+ Panel",{exact:true}).first().click();
  await button(story,"File").click();
  await button(story,"Save revision").click();
  await story.getByText(/Revision 1 ·/).first().waitFor({state:"attached"});
  await story.reload();
  assert.equal(await description.inputValue(),"Boat enters frame");
  assert.equal(await shotField(story,/^Action/).inputValue(),"Drift left");
  await button(story,"File").click();
  const source = story.getByLabel("Saved source",{exact:true});
  await source.locator("option").nth(3).waitFor({state:"attached"});
  await source.selectOption({index:3});
  const images = story.getByLabel("Project image",{exact:true});
  await images.locator("option").nth(1).waitFor({state:"attached"});
  await images.selectOption({index:1});
  await button(story,"Place on panel").click();
  await story.getByText("Placement accepted.",{exact:false}).waitFor();
  await button(story,"Save revision").click();
  await story.getByText(/Revision 2 ·/).first().waitFor({state:"attached"}).catch(async error=>{
    console.error("Storyboard status",await story.locator("#qbSave").textContent(),
      await story.locator("dialog [role=alert],dialog [role=status]").allTextContents(),
      await story.locator("dialog span").filter({hasText:/Revision/}).allTextContents());
    throw error;
  });
  await story.reload();
  const pinnedPanel = scene(story).locator("img[src*='/versions/']").first();
  await pinnedPanel.waitFor({state:"attached"});
  assert.equal(await pinnedPanel.evaluate(async el=>{await el.decode();return el.naturalWidth;}),12);
  await page.goto(story.url());
  assert.equal(await scene(story).locator("label").filter({hasText:"Duration · frames"}).locator("input").inputValue(),"31");
  await scene(page).getByText("Storyboard",{exact:true}).first().waitFor({timeout:20000});
  assert.equal(await scene(page).getByText("+ Shot",{exact:true}).count(),0);
  assert.equal(await page.locator("#qbSave").innerText().then(text=>text.startsWith("View only")),true);
  // A collaborator already viewing the board must see the next committed edit.
  await description.click();
  await description.evaluate(el=>new Promise(resolve=>el.ownerDocument.defaultView.requestAnimationFrame(()=>resolve())));
  await story.keyboard.press("Control+a");
  await story.keyboard.insertText("Boat enters the second frame");
  await description.blur();
  assert.equal(await description.inputValue(),"Boat enters the second frame");
  const follower=shotField(page,/^Description/);
  await follower.waitFor({state:"attached"});
  await page.waitForFunction(() => {
    const frame=document.querySelector('iframe[title=SceneFlow]')?.contentDocument;
    return [...(frame?.querySelectorAll("textarea")||[])].some(t=>t.value==="Boat enters the second frame");
  },undefined,{timeout:14000});
  assert.equal(await follower.isEditable(),false);
  const studioFrame = scene(story);
  const control = name=>studioFrame.getByLabel(name,{exact:true}).first();
  await control("Frame rate").selectOption("30");
  await control("Time display").selectOption("Timecode");
  await control("Resolution").selectOption("640");
  const drawing = control("Storyboard drawing");
  await drawing.locator("xpath=self::*[@width='640']").waitFor({state:"attached"});
  await control("Artwork").selectOption("Thumbnails");
  // Changing passes replaces the main canvas with a page-mounted surface.
  // Wait until the pencil can receive input on the selected thumbnail.
  const thumbnail = studioFrame.locator('.frame40 canvas[aria-label="Storyboard drawing"][style*="crosshair"]');
  await thumbnail.hover();
  const pad = await thumbnail.boundingBox();
  const x=pad.x+pad.width*.47,y=pad.y+pad.height*.45;
  await story.mouse.move(x,y);
  await story.mouse.down();
  await story.mouse.move(x+30,y+28,{steps:10});
  await story.mouse.up();
  await story.locator("#qbSave").filter({hasText:/Editing|Saving/}).waitFor({state:"attached"});
  await button(story,"File").click();
  await button(story,"Save revision").click({timeout:33000});
  await story.getByText(/Revision 3 ·/).first().waitFor({state:"attached"});
  const reopened=story.waitForResponse(r=>/\/documents\/[a-f0-9-]{36}\/checkpoints\/[a-f0-9-]{36}$/.test(new URL(r.url()).pathname));
  await story.reload();
  const revisionResponse=await reopened;
  assert.equal(revisionResponse.status(),200);
  assert.equal(await control("Frame rate").inputValue(),"30");
  assert.equal(await control("Time display").inputValue(),"Timecode");
  assert.equal(await control("Resolution").inputValue(),"640");
  const painted=(await revisionResponse.json()).data.content.shots[0].panels;
  assert.equal(painted[0].frames,39);
  assert.equal(painted[0].rough.artwork.width,640);
  assert.ok(painted[0].rough.artwork.layers.some(layer=>layer.image?.version_id));
  assert.ok(painted[1].image.version_id);
  await control("Artwork").selectOption("Thumbnails");
  await thumbnail.hover();
  assert.equal(await thumbnail.evaluate(el=>el.width),640);
  const scriptPane=button(studioFrame,"Script and feedback");
  await scriptPane.click();
  await studioFrame.locator('input[accept*=".fountain"]').setInputFiles({
    name:"River.fountain",mimeType:"text/plain",buffer:Buffer.from("EXT. RIVER - DAY\nA boat approaches the pier."),
  });
  const imported=studioFrame.locator("p[data-line]").filter({hasText:"A boat approaches the pier."});
  await imported.waitFor();
  await button(story,"File").click();
  await button(story,"Save revision").click();
  await story.getByText(/Revision 4 ·/).first().waitFor({state:"attached"});
  await story.reload();
  await scriptPane.click();
  await imported.waitFor();
  await studioFrame.getByText("River.fountain",{exact:true}).first().waitFor();
  await button(story,"Notifications").click();
  await story.getByRole("heading",{name:"Notifications",exact:true}).waitFor();
  await story.keyboard.press("Escape");
  await checkStoryAudio(story);
  const reviewURL=story.url();
  await story.getByLabel("Switch creative tool").selectOption("animatic");
  await button(studioFrame,"Share link").click();
  const shareLink=await story.getByLabel("Link",{exact:true}).inputValue();
  assert.ok(shareLink.startsWith(origin+"/#/Storyboard/"));
  await page.goto(shareLink);
  await button(scene(page),"Share link").waitFor({timeout:24000});
  assert.ok((await page.locator("#qbSave").innerText()).startsWith("View only"));
  await story.close();
  const newEditor = async (collection, kind, title) => {
    await open(member,collection+"/p:"+project+"/Files");
    await button(member,"New file").click();
    await button(creation,kind).click();
    await creation.locator("input[required]").first().fill(title);
    const [editor]=await Promise.all([
      member.context().waitForEvent("page"),
      button(creation,"Create & open").click(),
    ]);
    editor.setDefaultTimeout(22000);
    await editor.setViewportSize({width:1366,height:820});
    editor.on("pageerror",e=>failures.push(e.message));
    return editor;
  };
  const cut=await newEditor("SceneFlow","Edit","Opening edit");
  const timeline=scene(cut);
  await timeline.getByTitle("Insert a four-second shot at the playhead").click();
  await cut.locator("#qbSave").filter({hasText:/Saved · 2/}).waitFor({state:"attached"});
  const scale=timeline.getByLabel("Scale",{exact:true});
  await scale.fill("115");
  await scale.blur();
  await cut.locator("#qbSave").filter({hasText:/Saved · 3/}).waitFor({state:"attached"});
  await button(cut,"File").click();
  await button(cut,"Save revision").click();
  await cut.getByText(/Revision 1 ·/).first().waitFor({state:"attached"});
  await cut.reload();
  assert.equal(await scale.inputValue(),"115");
  assert.equal(await timeline.locator(".sft-clip").count(),1);
  await timeline.locator(".sfu-entry-message").filter({hasText:"Inserted Shot"}).first().waitFor();
  await button(timeline,"My activity").click();
  await timeline.locator(".sfu-entry-message").filter({hasText:"Adjusted 1 - 1"}).first().waitFor();
  const openingEdit=cut.url();
  const modes=timeline.locator(".sf-header");
  const chooseMode=async(name,selector)=>{
    await button(modes,name).click();
    await timeline.locator(selector).first().waitFor();
  };
  await chooseMode("View",".sf-workspace[data-mode=view]");
  await chooseMode("Feedback",".sf-workspace[data-mode=review]");
  await chooseMode("Upload",".sf-workspace[data-upload=true]");
  await button(timeline,"Make task").click();
  const work=cut.getByRole("dialog",{name:"File"});
  await work.locator("input[name=title]").fill("Review opening shot");
  await button(work,"Review work link").click();
  await button(work,"Confirm work link").click();
  await work.getByText("Synchronized task",{exact:true}).waitFor();
  await button(work,"Close").click();
  await button(timeline,"Open task").waitFor();
  await chooseMode("Edit",".sf-workspace[data-mode=edit]");
  await chooseMode("Storyboard",".st-studio");
  await chooseMode("Edit",".sft-clip");
  await cut.reload();
  await chooseMode("Upload",".sf-workspace[data-upload=true]");
  await button(timeline,"Open task").click();
  await cut.waitForURL(/#\/Projects\/[^/]+\/Task\//);
  await button(cut,"Edit task").waitFor();
  assert.match(await cut.locator("body").innerText(),/Review opening shot/);
  await cut.close();
  if (sample) {
    const video=await newEditor("SceneFlow","Edit","Motion test");
    const frame=scene(video), player=frame.locator("video[data-composite-layer]").first();
    const file=frame.locator("input.sf-file").last();
    await file.setInputFiles({name:"Sample.mp4",mimeType:"video/mp4",buffer:Buffer.from(sample,"base64")});
    const saved=n=>video.locator("#qbSave").filter({hasText:"Saved · "+n}).waitFor({state:"attached"});
    await saved(4);
    await video.reload();
    await player.waitFor();
    await button(frame,"Play timeline").click();
    const moving=await player.evaluate(el=>new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),6000);
      const check=()=>{if(!el.paused && el.currentTime>0.1) {
        el.removeEventListener("timeupdate",check);
        clearTimeout(timer);
        resolve(el.videoWidth===640 && el.videoHeight===360);
      }};
      el.addEventListener("timeupdate",check);
      check();
    }));
    assert.equal(moving,true);
    await button(frame,"Pause playback").click();
    const clip=await frame.locator(".sft-clip").first().boundingBox();
    const edge=await frame.getByTitle("Trim right edge").first().boundingBox();
    const x=edge.x+edge.width/2,y=edge.y+15;
    await video.mouse.move(x,y);
    await video.mouse.down();
    await video.mouse.move(x-clip.width/4,y,{steps:12});
    await video.mouse.up();
    await saved(5);
    await button(video,"File").click();
    await button(video,"Save revision").click();
    await video.getByText(/Revision 1 ·/).first().waitFor({state:"attached"});
    await video.reload();
    await player.waitFor();
    const id=new URL(video.url()).hash.split("/")[3];
    const path=origin+"/api/v1/documents/"+id;
    const fetchData=async url=>{
      const response=await video.request.get(url);
      assert.equal(response.status(),200);
      return (await response.json()).data;
    };
    const current=await fetchData(path);
    const rev=await fetchData(path+"/revisions/"+current.checkpoint_id);
    const [row]=rev.content.clips;
    const source=await fetchData(path+"/sources/"+row.id+"?revision_id="+rev.id);
    assert.deepEqual([row.trim.first,row.trim.end,row.takes[0].end,source.end_frame],[0,36,48,36]);
    await button(frame,"Play timeline").click();
    await button(frame,"Pause playback").waitFor();
    await button(frame,"Play timeline").waitFor();
    await frame.getByText("No video at the playhead",{exact:true}).first().waitFor();
    assert.equal(await player.evaluate(el=>el.paused),true);
    await frame.locator(".sfu-entry-message").filter({hasText:"Trimmed 1 - 1"}).first().waitFor();
    await button(frame,"Uploads").click();
    assert.deepEqual(await frame.locator(".sfu-entry-message").allTextContents(),["Uploaded a take for 1 - 1"]);
    assert.ok(current.review?.comment);
    await video.reload();
    await player.waitFor();
    await button(frame,"Comment").click();
    const comment=frame.getByLabel("Review comment");
    await comment.fill("Hold the reflection one more frame.");
    const publication=video.waitForResponse(r=>r.url().endsWith("/publish") && r.request().method()==="POST");
    await comment.press("Enter");
    assert.equal((await publication).status(),200);
    const feedback=await fetchData(path+"/feedback");
    assert.equal(feedback.length,1);
    assert.equal(feedback[0].take_id,row.active);
    assert.equal(feedback[0].revision_id,rev.id);
    assert.deepEqual([feedback[0].first,feedback[0].end],[0,1]);
    await video.reload();
    await player.waitFor();
    await button(frame.locator(".sf-header"),"Feedback").click();
    await frame.locator(".sf-workspace[data-mode=review]").waitFor();
    const sidebar=button(frame,"Open sidebar");
    if(await sidebar.isVisible())await sidebar.click();
    const card=frame.locator(".rv-card[data-feedback]").first();
    await card.filter({hasText:"Hold the reflection one more frame."}).waitFor();
    const witness=scene(page);
    await page.goto(video.url());
    await button(witness.locator(".sf-header"),"Feedback").click({timeout:24000});
    await witness.locator(".sf-workspace[data-mode=review]").waitFor();
    const viewerSidebar=button(witness,"Open sidebar");
    if(await viewerSidebar.isVisible())await viewerSidebar.click();
    const watch=witness.locator(".rv-card[data-feedback]").first();
    await watch.hover();
    await button(watch,"View replies").click();
    assert.equal(await witness.getByLabel("Reply",{exact:true}).count(),0);
    assert.equal(await button(witness,"Turn into tasks").count(),0);
    await card.hover();
    await button(frame,"Reply to feedback").click();
    await frame.getByLabel("Reply",{exact:true}).first().fill("Checked against the opening cut.");
    const response=video.waitForResponse(r=>r.url().includes("/feedback/") && r.request().method()==="POST");
    await button(frame,"Send reply").click();
    assert.equal((await response).ok(),true);
    const [thread]=await fetchData(path+"/feedback");
    assert.equal(thread.replies[0].body,"Checked against the opening cut.");
    await watch.filter({hasText:thread.replies[0].body}).waitFor({timeout:25000});
    await saved(5);
    await card.click({position:{x:10,y:15}});
    await button(frame,"Turn into tasks").click();
    const work=video.getByRole("dialog").filter({hasText:"Send feedback as tasks?"});
    await work.getByRole("combobox",{name:"Group by",exact:true}).selectOption("Individual");
    await work.getByText(feedback[0].body,{exact:false}).first().waitFor();
    await button(work,"Send selected tasks").click();
    await button(work,"Confirm work links").click();
    await work.waitFor({state:"hidden"});
    const linkedTask=(await fetchData(path+"/work-links")).find(row=>row.feedback_id===feedback[0].id);
    const relatedId=linkedTask.task_id;
    assert.equal((await fetchData(origin+"/api/v1/tasks/"+relatedId)).title,feedback[0].body);
    await video.goto(origin+"/#/Projects/"+project+"/Task/"+relatedId);
    // The task symbol contributes its status to the heading's accessible name.
    const relatedTitle=video.locator(".taskTitleBlock h1").filter({hasText:feedback[0].body});
    await relatedTitle.waitFor();
    await video.reload();
    await relatedTitle.waitFor();
    await checkFrameDrawing(video,path,fetchData);
    await checkFrameMenu(video,path,fetchData);
    await checkScheduled(video,path,fetchData);
    await checkFrameTake(video,path,fetchData,sample);
    await checkFrameExport(video,path,fetchData);
    await checkTitles(video,path,fetchData);
    await checkBlade(video,path,fetchData);
    await checkLayers(video,path,fetchData);
    await checkShotInfo(video,path,fetchData);
    await checkAudioRack(video,path,fetchData);
    await checkAttachments(video,path,fetchData,sample);
    await checkSequences(video,path,fetchData);
    await video.goto(openingEdit);
    await button(frame.locator(".sf-header"),"Storyboard").click();
    await frame.locator(".st-studio").waitFor();
    await button(frame.locator(".sf-header"),"Upload").click();
    await frame.locator(".sf-workspace[data-upload=true]").waitFor();
    await button(frame,"Open task").waitFor();
    assert.equal(new URL(video.url()).hash.split("/")[3],new URL(openingEdit).hash.split("/")[3]);
    await video.close();
  }
  const boardPage=await newEditor("Cutroom","Mood board","Light and palette");
  const mood=boardPage.frameLocator("iframe[title=Cutroom]");
  await button(mood,"Note").dblclick();
  const note=mood.getByLabel("Board note",{exact:true});
  await note.fill("Warm sunset over the river");
  await note.blur();
  await button(boardPage,"File").click();
  await button(boardPage,"Save board revision").click();
  await boardPage.getByRole("dialog").waitFor({state:"hidden"});
  await boardPage.reload();
  await mood.getByText("Warm sunset over the river",{exact:true}).first().waitFor();
  const card=mood.locator("article.pm-card").first();
  const boardSaved=boardPage.locator("#qbSave").filter({hasText:/Saved · \d+/});
  await boardSaved.waitFor({state:"attached"});
  const status=await boardSaved.innerText();
  await card.evaluate(async element=>{await element.ownerDocument.fonts.ready;});
  const start=await card.boundingBox();
  await boardPage.mouse.move(start.x+23,start.y+12);
  await boardPage.mouse.down();
  await boardPage.mouse.move(start.x+110,start.y+58,{steps:12});
  await boardPage.mouse.up();
  await boardSaved.filter({hasNotText:status}).waitFor({state:"attached"});
  await boardPage.reload();
  await card.waitFor();
  const moved=await card.boundingBox();
  assert.equal(Math.round(moved.x-start.x),87);
  assert.equal(Math.round(moved.y-start.y),46);
  const tools=mood.getByRole("toolbar",{name:"Board tools"});
  const inside=mood.getByRole("button",{name:/^Open folder /}).first();
  const storeCard=async action=>{
    await boardSaved.waitFor();
    const previous=await boardSaved.innerText();
    await action();
    await boardSaved.filter({hasNotText:previous}).waitFor();
  };
  await storeCard(()=>button(tools,"Folder").dblclick());
  await inside.click();
  await storeCard(async()=>{
    await button(tools,"Note").dblclick();
    await note.fill("Lantern against deep blue");
    await note.blur();
  });
  await storeCard(()=>button(tools,"Frame").dblclick());
  await storeCard(()=>button(tools,"List").dblclick());
  await button(boardPage,"File").click();
  await button(boardPage,"Save board revision").click();
  await boardPage.getByRole("dialog").waitFor({state:"hidden"});
  await boardPage.reload();
  await inside.click();
  await mood.getByText("Lantern against deep blue",{exact:true}).first().waitFor();
  await mood.locator(".pm-list-title").first().waitFor();
  assert.equal(await mood.locator("article.pm-card").count(),3);
  await checkMoodTasks(boardPage);
  await checkMoodPhotos(boardPage,chips["Cyan.png"]);
  await checkCardDiscussion(boardPage,chips["Cyan.png"]);
  await boardPage.close();
  await linkDiscussion(page,member,hierarchy.child);
  await planShots(member,project);
  let liftVideo;
  if (sample) {
    const video=await newEditor("SceneFlow","Edit","Linked footage");
    liftVideo=video;
    const frame=video.frameLocator("iframe[title=SceneFlow]");
    await frame.locator("input.sf-file").last().setInputFiles({name:"S01_SH001.mp4",mimeType:"video/mp4",buffer:Buffer.from(sample,"base64")});
    await video.locator("#qbSave").filter({hasText:"Saved · 4"}).waitFor({state:"attached"});
    await button(video,"File").click();
    await button(video,"Save revision").click();
    await video.getByText(/Revision 1 ·/).first().waitFor({state:"attached"});
  }
  await planScene(member,project,await newEditor("Cutroom","Script","Studio screenplay"),undefined,chips["Cyan.png"],sample,page);
  const reviewStory=await member.context().newPage();
  reviewStory.setDefaultTimeout(26000);
  reviewStory.on("pageerror",e=>failures.push(e.message));
  await reviewStory.setViewportSize({width:1366,height:820});
  await reviewStory.goto(reviewURL);
  await checkBoardReview(reviewStory,new URL(member.url()).hash.split("/")[3]);
  await reviewStory.close();
  await checkProjectReferences(member);
  await checkFolderSnapshot(member);
  if(sample)await checkOriginalLinks(member,project);
  await checkOriginalDiscussion(member,project);
  if(liftVideo){await liftVideo.reload();await checkLift(liftVideo);await liftVideo.close();}
  await open(page,"Projects/" + hidden);
  const settings = async () => {
    await button(page,"Project options").click();
    await button(dialog,"Project settings").click();
    await button(dialog,"Save settings").waitFor();
  };
  await settings();
  await dialog.locator("textarea").first().fill("Foley and dialogue");
  await dialog.getByLabel("Project type",{exact:true}).selectOption({label:"Film"});
  await dialog.locator('input[type="number"]').first().fill("8");
  await button(dialog,"Save settings").click();
  await button(dialog,"Confirm changes").click();
  await dialog.waitFor({state:"hidden"});
  await page.reload();
  const changed = async () => (await (await page.request.get(origin + "/api/v1/projects/" + hidden)).json()).data;
  const updated = await changed();
  assert.equal(updated.description,"Foley and dialogue");
  assert.equal(updated.runtime,8);
  assert.equal(updated.production,"Film");
  assert.ok(updated.labels.includes("Sound"));
  for (const archived of [true,false]) {
    await open(page,"Projects/" + hidden);
    await settings();
    await button(dialog,archived ? "Archive project" : "Restore project").click();
    await button(dialog,"Confirm changes").click();
    await dialog.waitFor({state:"hidden"});
    await page.getByRole("heading",{name:"Projects",exact:true}).first().waitFor();
    assert.equal((await changed()).archived,archived);
  }
  // Accounts without an effective work mode must not offer a working punch.
  await open(page,"Attendance");
  await page.getByText("No work mode is in effect today.",{exact:false}).waitFor();
  assert.ok(await button(page,"Check in from home").isDisabled());
  await open(page,"Admin/Users");
  await button(page,"Add user").click();
  const account = page.locator("form.securityView");
  await account.getByLabel("Username").fill("shift.example");
  await account.getByLabel("Display name").fill("Shift Artist");
  await account.getByLabel("Access role").selectOption({label:"Contributor"});
  await account.getByLabel("Work mode").selectOption("WFH");
  await button(account,"Review changes").click();
  await button(page,"Create account").waitFor();
  await page.locator("input[type=password]").fill(password);
  await button(page,"Create account").click();
  const issued = await page.locator('output[aria-label="Temporary password"]').innerText();
  await button(page,"Done").click();
  const artist = await signIn("shift.example", issued, randomUUID());
  await open(artist,"Attendance");
  const attendance = async () =>
    (await (await artist.request.get(origin + "/api/v1/me/attendance")).json()).data;
  await button(artist,"Check in from home").click();
  await button(artist,"Check out").waitFor();
  await artist.reload();
  await button(artist,"Check out").waitFor();
  const shift = (await attendance()).current;
  assert.equal(shift.mode,"WFH");
  assert.equal(await artist.getByRole("button",{ name:"On shift",exact:true }).count(),0);
  assert.ok([403,404].includes((await artist.request.get(origin + "/api/v1/attendance/shifts")).status()));
  await open(page,"Attendance");
  await button(page,"On shift").click();
  await page.locator(".panel .memberLink").filter({hasText:"Shift Artist"}).last().waitFor();
  await button(page,"Sync status").click();
  await page.getByText("No reader connected.",{exact:true}).waitFor();
  await button(artist,"Check out").click();
  await button(artist,"Check in from home").waitFor();
  await artist.reload();
  await button(artist,"Check in from home").waitFor();
  const closed = await attendance();
  assert.equal(closed.action,"IN");
  assert.equal(closed.history[0].id, shift.id);
  assert.ok(closed.history[0].ended_at);
  await button(page,"On shift").click();
  await page.getByText("No one is currently on shift.",{exact:true}).waitFor();
  await artist.context().close();
  await checkTeams(page,member,password);
  await checkWorkCalendar(page,member,password);
  await checkSupervisor(page,member,project);
  await checkReports(page,member,project,password);
  await checkCategories(page,member);
  await checkDivisionDetails(page,member);
  await checkRuleSet(page,member,hidden,password);
  if (sample) await checkGallery(member,project);
  await checkPictures(page,member,project);
  await checkPicturePlan(page,project);
  await checkCreativeGroups(member,project);
  await checkGeneralGroups(page,member,undefined,sample);
  if(sample)await checkPrivateMedia(page,member,password);
  await checkPersonalLink(member,page,project);
  await checkDirectory(page,member,project,password);
  await checkDirectoryMoves(page,member,project);
  await scheduleRanges(page,member,project);
  await checkProjectSettings(page,member,project,password);
  if(sample)await checkDelivery(page,member,project,password);
  await checkPeopleTeams(page,member,password,create);
  await checkSeries(page,member,password,create);
  await checkIdentity(page,password);
  await open(page,"Settings");
  await button(page,"Sign out").click();
  await button(dialog,"Sign out").click();
  await page.getByLabel("Username").waitFor();
  assert.equal(await page.getByText("Synthetic operator").count(),0);
  assert.equal((await page.request.get(origin + "/api/v1/projects")).status(),401);
  assert.deepEqual(failures,[]);
} finally {
  await browser.close();
}
