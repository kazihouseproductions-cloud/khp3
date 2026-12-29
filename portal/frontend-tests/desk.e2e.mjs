// Optional browser test. It always launches a new local fixture and never targets an existing service.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { join, resolve, dirname } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import * as Y from "yjs";
import { readTasks } from "../cutroom-file.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const portal = fileURLToPath(new URL("../", import.meta.url));
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
socket.close();
await once(socket, "close");
const base = "http://127.0.0.1:" + port;
const temp = await mkdtemp(join(portal, "dist-qa-browser-"));
const server = spawn(process.execPath, [join(portal, "server.mjs")], {
  cwd: portal,
  windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    PORTAL_MODE: "preview",
    PORTAL_PORT: String(port),
    PORTAL_STORE: join(temp, "store"),
    PORTAL_BUILD: join(temp, "web"),
    PORTAL_PREBUILT: "0",
  },
});
const exit = once(server, "exit");
let browser;
try {
  await Promise.race([
    once(server.stdout, "data"),
    exit.then(() => {
      throw Error("Fixture failed to start");
    }),
  ]);
  browser = await chromium.launch({
    channel: process.env.PORTAL_BROWSER || "chrome",
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1320, height: 820 },
  });
  context.setDefaultTimeout(6000);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => {
    console.error(error.message);
    errors.push(String(error));
  });
  const visit = async (route, user = "th") => {
    await page.goto(base + "/?as=" + user + "#/" + route);
    await page.locator("main .content").waitFor();
  };
  const button = (label) =>
    page.getByRole("button", { name: label, exact: true }).first();
  const click = async (label) => {
    const root = (await dialog.count()) ? dialog : page;
    await root
      .getByRole("button", { name: label, exact: true })
      .first()
      .click();
  };
  const field = (label) => page.getByLabel(label, { exact: true }).first();
  const dialog = page.locator("dialog[open]").last();
  const close = async () => {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  const body = () => page.locator("main").innerText();
  const text = (label) =>
    page.getByText(label, { exact: true }).first().waitFor();
  const state = async () =>
    (await page.request.get(base + "/api?as=th")).json();
  const checkPanels = async (expected) => {
    const panels = page.locator("main .deskSplit > section, main .deskSection");
    await panels.first().waitFor();
    assert.equal(await panels.count(), expected);
    assert.ok(
      await panels.evaluateAll((nodes) =>
        nodes.every((node) => {
          const css = getComputedStyle(node);
          return ["Top", "Right", "Bottom", "Left"].every(
            (edge) =>
              parseFloat(css["border" + edge + "Width"]) >= 1 &&
              css["border" + edge + "Style"] === "solid",
          );
        }),
      ),
      "Each dashboard section needs a visible border",
    );
  };
  await visit("My%20tasks");
  const nav = page.locator("aside .navscroll");
  assert.equal(await nav.getByText("Dashboard", { exact: true }).count(), 0);
  const items = await nav.locator(".navitem > span").allTextContents();
  assert.deepEqual(items.slice(0, 3), ["My tasks", "Projects", "Taskboard"]);
  assert.equal(items.includes("Supervisor"), false);
  assert.equal(await page.locator(".brand svg").count(), 0);
  assert.deepEqual(
    await page.locator(".personalTabs .tabs button").allTextContents(),
    ["Active", "Review", "Complete", "Sheet"],
  );
  assert.equal(
    await page
      .locator(".personalRows")
      .getByText("Review the hero pose")
      .count(),
    0,
  );
  await click("Review");
  await page
    .locator(".personalRows")
    .getByText("Review the hero pose")
    .waitFor();
  await click("My week");
  await page.locator(".personalInsights .deskWeek").waitFor();
  assert.equal(
    await page.locator(".personalTabs .active").innerText(),
    "Review",
  );
  await click("My performance");
  await text("Delivery history");
  assert.equal(
    await page.locator(".personalTabs .active").innerText(),
    "Review",
  );
  await click("Complete");
  await page
    .locator(".personalTabs button.active")
    .getByText("Complete")
    .waitFor();
  await click("Active");
  await page.waitForURL("**#/My%20tasks");
  for (const label of ["Import or export", "Quick capture", "Workspace data"])
    assert.equal(await button(label).count(), 0);
  await click("More task actions");
  await page.keyboard.press("Escape");
  assert.equal(
    await page.evaluate(() => document.activeElement.title),
    "More task actions",
  );
  await page
    .locator(".personalInsights .tabs .active")
    .getByText("My performance")
    .waitFor();
  await click("My week");
  await page.waitForURL("**#/My%20tasks/Week");
  await page
    .locator(".personalInsights .tabs .active")
    .getByText("My week")
    .waitFor();
  await checkPanels(3);
  await page.locator(".deskSplit .deskLine .taskSymbol").first().waitFor();
  await click("My performance");
  await text("Delivery history");
  await checkPanels(2);
  assert.equal(
    await page.getByText("Team comparison", { exact: true }).count(),
    0,
  );
  assert.equal(await field("View team member").count(), 0);
  await page
    .locator("aside .asidefoot")
    .getByText("Admin", { exact: true })
    .first()
    .click();
  await click("Supervision");
  await text("Team workload");
  await checkPanels(2);
  await text("Extension requests");
  await text("Deliveries to review");
  await click("Workload");
  await page.getByRole("heading", { name: "Workload", exact: true }).waitFor();
  await field("Filter by person").selectOption("lk");
  await page.waitForURL("**#/Admin/Supervisor/Workload/lk");
  await page
    .locator('select[aria-label="Filter by person"] option[value="lk"]:checked')
    .waitFor({ state: "attached" });
  await click("To plan");
  await page.waitForURL("**#/Admin/Supervisor/Plan/lk");
  await page.goBack();
  await page.waitForURL("**#/Admin/Supervisor/Workload/lk");
  await page.getByRole("heading", { name: "Workload", exact: true }).waitFor();
  assert.equal(await field("Filter by person").inputValue(), "lk");
  await click("Performance");
  await text("Team comparison");
  await checkPanels(2);
  await visit("Dashboard");
  await page.locator("main .deskWeek").waitFor();
  assert.equal(new URL(page.url()).hash, "#/My%20tasks/Week");
  await visit("Dashboard/Delivery");
  await text("Delivery history");
  assert.equal(new URL(page.url()).hash, "#/My%20tasks/Performance");
  await visit("My%20tasks/Sheet");
  await click("Reset");
  const statusOf = (title) =>
    page.getByRole("row").filter({ hasText: title }).locator(".taskSymbol");
  assert.equal(
    await statusOf("Finalize base sculpt").getAttribute("data-symbol"),
    "star",
  );
  assert.equal(
    await statusOf("Export expression sheet").getAttribute("data-symbol"),
    "check",
  );
  assert.equal(
    await statusOf("Refine eyelid blink animation").getAttribute("data-symbol"),
    "circle",
  );
  assert.equal(
    await statusOf("Polish the blink timing").getAttribute("data-symbol"),
    "revert",
  );
  assert.equal(
    await statusOf("Schedule the technical rehearsal")
      .locator("circle")
      .count(),
    1,
  );
  await visit("My%20tasks");
  await page.locator(".taskrow .taskSymbol").first().waitFor();
  const assigned = page
    .locator(".taskrow")
    .filter({ hasText: "Send sculpt notes to Paint" });
  const headLocation = assigned.getByRole("link", {
    name: "Head",
    exact: true,
  });
  await headLocation.focus();
  assert.ok(
    await headLocation.evaluate(
      (link) =>
        new Promise((resolve) =>
          requestAnimationFrame(() => resolve(document.activeElement === link)),
        ),
    ),
    "Project link must retain keyboard focus through the next paint",
  );
  await page.keyboard.press("Enter");
  await page.waitForURL("**#/Projects/head");
  await page.goBack();
  await page.waitForURL("**#/My%20tasks");
  await assigned.locator("button.recordLink").click();
  await page.waitForURL("**#/Projects/head/Task/**");
  await visit("Taskboard");
  await page.locator(".kanban .taskSymbol").first().waitFor();
  const stageBoard = page
    .locator("section.board")
    .filter({ hasText: "Prepare projection tests" });
  const boardAction = stageBoard.getByRole("button", {
    name: "Open board",
    exact: true,
  });
  assert.ok(
    await boardAction.evaluate((el) => el.classList.contains("primary")),
  );
  await boardAction.click();
  await page.waitForURL("**#/Taskboard/stage");
  const move = field("Move Prepare projection tests");
  const mark = page
    .locator(".kanban")
    .filter({ hasText: "Prepare projection tests" })
    .locator(".taskSymbol");
  assert.equal(await mark.getAttribute("data-status"), "Assigned");
  for (const [phase, status] of [
    ["In progress", "In progress"],
    ["Completed", "Complete"],
    ["To do", "Assigned"],
  ]) {
    await move.selectOption(phase);
    await page
      .locator(".kanban")
      .filter({ hasText: "Prepare projection tests" })
      .locator('[data-status="' + status + '"]')
      .waitFor();
  }
  await page
    .locator(".crumb")
    .getByText("Dream Stage", { exact: true })
    .click();
  await page.waitForURL("**#/Projects/stage");
  await page.locator('.projectTabs .active[data-page="Overview"]').waitFor();
  await page
    .locator("main .heading")
    .getByRole("button", { name: "Open board", exact: true })
    .click();
  await page.waitForURL("**#/Taskboard/stage");
  await visit("My%20tasks/Sheet");
  await click("Reset");
  const shotRow = page
    .getByRole("row")
    .filter({ hasText: "Export expression sheet" });
  await shotRow.getByRole("link", { name: "Head", exact: true }).click();
  await page.waitForURL("**#/Projects/head");
  await visit("My%20tasks/Week");
  await page
    .locator(".dashboardTask")
    .filter({ hasText: "Send sculpt notes to Paint" })
    .getByRole("link", { name: "Alif", exact: true })
    .click();
  await page.waitForURL("**#/Projects/alif");
  await visit("Notifications");
  const pathLink = page.locator(".alertPath .projectLocation a").first();
  const destination = await pathLink.getAttribute("href");
  await pathLink.click();
  await page.waitForURL("**" + destination);
  await page.locator('.projectTabs .active[data-page="Overview"]').waitFor();
  console.log(
    "Personal and supervisor routes, project locations, board status changes and section borders passed",
  );
  await visit("Projects");
  await field("Filter projects").fill("no-such-project");
  await click("Clear search");
  await click("New project");
  await close();
  assert.equal(
    await button("New project").evaluate((el) => document.activeElement === el),
    true,
  );
  await visit("My%20tasks/Sheet");
  await field("Find tasks").fill("nonexistent assignment");
  await text("No tasks match these filters");
  await click("Reset");
  await click("Columns");
  await field("Sheet scope").selectOption("Open");
  await click("Save filters and sort");
  await button("Forget filters").waitFor();
  await page.locator("main[aria-busy=false]").waitFor();
  await visit("My%20tasks/Week");
  await visit("My%20tasks/Sheet");
  assert.equal(await field("Sheet scope").inputValue(), "Open");
  await click("Columns");
  await click("Forget filters");
  await click("Reset");
  await page
    .locator(".deskOptions")
    .getByText("Hours", { exact: true })
    .click();
  await click("Columns");
  assert.ok(await page.getByRole("columnheader", { name: "Hours" }).count());
  await click("More task actions");
  await click("Quick capture");
  await field("Task titles · one per line").fill("QA inbox");
  await click("Save unassigned");
  await dialog.waitFor({ state: "hidden" });
  await text("QA inbox");
  assert.ok(!(await state()).tasks.some((t) => t.title === "QA inbox"));
  await page.reload();
  await click("Assign QA inbox");
  assert.equal(await field("Task title").inputValue(), "QA inbox");
  await click("Create task");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    (await state()).tasks.filter((t) => t.title === "QA inbox").length,
    1,
  );
  await visit("My%20tasks/Sheet");
  assert.equal(await button("Assign QA inbox").count(), 0);
  await click("More task actions");
  await click("Quick capture");
  await field("Task titles · one per line").fill("QA scene A\nQA scene B");
  await field("Group under the first task").check();
  // Stop the second row once to prove that retry cannot duplicate the first row.
  const conflict = async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.postDataJSON()?.title === "QA scene B"
    ) {
      await route.fulfill({
        status: 409,
        json: {
          error: "A newer version was saved. Reopen this item before saving.",
        },
      });
    } else await route.continue();
  };
  await page.route("**/api?**", conflict);
  await click("Create 2 tasks");
  await dialog
    .getByText(/A newer version was saved/)
    .first()
    .waitFor();
  assert.equal(
    await dialog.getByRole("textbox", { name: /Task titles/ }).inputValue(),
    "QA scene B",
  );
  await page.unroute("**/api?**", conflict);
  await click("Create 1 task");
  await text("QA scene A");
  await button("QA scene B").waitFor();
  assert.equal(
    await button("QA scene B").getAttribute("aria-description"),
    "Subtask of QA scene A",
  );
  const fixture = (await state()).tasks.filter((t) =>
    t.title.startsWith("QA scene"),
  );
  assert.equal(fixture.length, 2);
  const parent = fixture.find((t) => t.title === "QA scene A");
  const child = fixture.find((t) => t.title === "QA scene B");
  assert.equal(child.parent, undefined);
  assert.equal(child.project, parent.project);
  const other = await page.context().newPage();
  await other.goto(base + "/?as=th#/My%20tasks/Sheet");
  await other
    .getByRole("button", { name: "QA scene B" })
    .waitFor({ timeout: 3000 });
  assert.equal(
    await other
      .getByRole("button", { name: "QA scene B" })
      .getAttribute("aria-description"),
    "Subtask of QA scene A",
  );
  await page
    .getByRole("row")
    .filter({ hasText: "QA scene A" })
    .getByText("Plan", { exact: true })
    .click();
  const saveVisible = await button("Save plan").evaluate(
    (el) =>
      el.getBoundingClientRect().bottom <=
      el.closest("dialog").getBoundingClientRect().bottom + 1,
  );
  assert.equal(saveVisible, true, "Keep production plan save in view");
  await field("Footage (seconds or m:ss)").fill("2:61");
  await click("Save plan");
  await dialog.getByRole("alert").waitFor();
  await field("Footage (seconds or m:ss)").fill("1:25");
  await field("Stage").fill("Layout");
  await click("Save plan");
  assert.equal(
    (await state()).tasks.find((t) => t.id === fixture[0].id).seconds,
    undefined,
  );
  await other
    .getByRole("row")
    .filter({ hasText: "QA scene A" })
    .getByText("Layout", { exact: true })
    .waitFor({ timeout: 3500 });
  await click("QA scene A");
  await click("Production plan");
  await field("Hand off to").selectOption("nt");
  await field("Delegate QBoard final approval").selectOption("nt");
  await click("Save plan");
  await dialog.waitFor({ state: "hidden" });
  await other.goto(base + "/?as=nt#/My%20tasks/Week");
  const decide = (label) =>
    other.getByRole("button", { name: label, exact: true }).first().click();
  await decide("Handoff · QA scene A");
  await other.getByLabel("Next stage", { exact: true }).fill("Color");
  await decide("Accept handoff");
  await page.getByText("Color", { exact: true }).first().waitFor();
  await other.goto(base + "/?as=nt#/My%20tasks");
  await other
    .getByRole("button", { name: /QA scene A/ })
    .first()
    .waitFor();
  await click("Production plan");
  await click("Request a change or review");
  await field("Request").selectOption("Final approval");
  await field("Reviewer").selectOption("nt");
  await field("Details").fill("Review QA color");
  await click("Send request");
  await dialog.waitFor({ state: "hidden" });
  await other.goto(base + "/?as=nt#/My%20tasks/Week");
  await decide("Review request");
  await decide("Approve request");
  await page
    .getByText(/Final approval · Approved/)
    .first()
    .waitFor();
  assert.notEqual(
    (await state()).tasks.find((t) => t.id === parent.id).review,
    "Approved",
  );
  await other.locator("dialog[open]").waitFor({ state: "hidden" });
  await other.goto(page.url().replace("?as=th", "?as=nt"));
  await decide("Production plan");
  await decide("Request a change or review");
  await other
    .getByLabel("Request", { exact: true })
    .selectOption("Edit description");
  await other.getByLabel("Reviewer", { exact: true }).selectOption("th");
  await other.getByLabel("Proposed description").fill("Revisit the final pose");
  await decide("Send request");
  await click("Review request");
  await click("Approve request");
  await dialog.waitFor({ state: "hidden" });
  await text("Revisit the final pose");
  assert.notEqual(
    (await state()).tasks.find((t) => t.id === parent.id).description,
    "Revisit the final pose",
  );
  await other.close();
  console.log("Cross-account handoff, workload and delegated review passed");
  await click("Reschedule");
  await field("Start").fill("2030-01-01");
  await field("Deadline").fill("2030-01-02");
  await click("Save dates");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    (await state()).tasks.find((t) => t.title === "QA scene A").due,
    "2030-01-02",
  );
  await click("Reschedule");
  await click("1 day later");
  await field("Reason").fill("Approved pickup");
  await click("Extend deadline");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    (await state()).tasks.find((t) => t.title === "QA scene A").due,
    "2030-01-03",
  );
  assert.equal(
    (await state()).tasks.find((t) => t.id === parent.id).start,
    "2030-01-02",
  );
  console.log(
    "Project filters, focus return, sheet, capture, planning and deadlines passed",
  );
  await visit("Calendar");
  const calendarProject = field("Calendar project");
  const mine = page.getByRole("switch", { name: "My tasks" });
  await calendarProject.selectOption(fixture[0].project);
  await mine.click();
  await field("Color by").selectOption("Stage");
  await field("Color by").selectOption("Phase");
  await click("Reset filters");
  assert.equal(await calendarProject.inputValue(), "");
  assert.equal(await mine.getAttribute("aria-checked"), "false");
  assert.equal(await field("Color by").inputValue(), "Project");
  await click("Add marker");
  await field("Marker").fill("QA marker");
  await field("Remind me in My week that day").check();
  await field("Notify at (Dhaka)").fill("00:00");
  await click("Save marker");
  await text("QA marker");
  await page.locator(".taskBar[draggable=true]").first().press("r");
  await text("Reschedule");
  await close();
  await visit("My%20tasks/Week");
  await text("Personal · QA marker");
  await page.locator("button.bell").click();
  await dialog.getByRole("button", { name: "Dismiss QA marker" }).click();
  await dialog
    .getByRole("button", { name: "Dismiss QA marker" })
    .waitFor({ state: "hidden" });
  await close();
  await text("Personal · QA marker");
  await page.reload();
  await page.locator("button.bell").click();
  assert.equal(
    await dialog.getByRole("button", { name: "Dismiss QA marker" }).count(),
    0,
  );
  await close();
  console.log(
    "Reminder delivery, dismissal, reload and retained agenda passed",
  );
  await visit("Resources/Personal%20boards");
  await click("New board");
  await field("Board name").fill("QA board");
  await click("Save board");
  for (const title of ["First card", "Second card"]) {
    await click("Add card");
    await field("Title or note").fill(title);
    await click("Save card");
    await text(title);
  }
  await click("Connect");
  await click("Connect");
  await page.locator(".boardPlane line").waitFor({ state: "attached" });
  const grip = button("Move First card with arrow keys");
  await grip.press("ArrowRight");
  await page.locator("main[aria-busy=false]").waitFor();
  await page.reload();
  await text("First card");
  assert.equal(
    await page
      .locator(".boardCard")
      .first()
      .evaluate((el) => el.style.left),
    "28px",
  );
  const boardCopy = await page.context().newPage();
  await boardCopy.goto(base + "/?as=th#/Resources/Personal%20boards");
  await boardCopy
    .getByText("First card", { exact: true })
    .waitFor({ timeout: 3500 });
  await boardCopy.close();
  await visit("My%20tasks/Week");
  await click("More task actions");
  await click("Workspace data");
  const backupDownload = page.waitForEvent("download");
  await click("Download personal backup");
  const backupFile = await backupDownload;
  const backupStream = await backupFile.createReadStream();
  const backupBytes = [];
  for await (const chunk of backupStream) backupBytes.push(chunk);
  const backup = Buffer.concat(backupBytes);
  assert.equal(JSON.parse(backup.toString()).boards[0].title, "QA board");
  const copyContext = await browser.newContext();
  const restore = await copyContext.newPage();
  restore.setDefaultTimeout(4500);
  await restore.goto(base + "/?as=th#/My%20tasks/Week");
  await restore.getByRole("button", { name: "More task actions" }).click();
  await restore.getByRole("button", { name: "Workspace data" }).click();
  await restore.locator("dialog input[type=file]").setInputFiles({
    name: "personal.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await restore.getByRole("button", { name: /Import .* records/ }).click();
  await restore.locator("dialog[open]").waitFor({ state: "hidden" });
  await restore.goto(base + "/?as=th#/Resources/Personal%20boards");
  await restore.getByText("First card", { exact: true }).waitFor();
  await copyContext.close();
  await dialog.locator("input[type=file]").setInputFiles({
    name: "qboard.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tasks: [
          {
            id: "legacy",
            title: "QA unassigned source",
            stage: "Pencil cleanup",
            caption: "Test caption",
          },
        ],
      }),
    ),
  });
  await dialog.getByText("QA unassigned source · unassigned").waitFor();
  await click("Import 1 record");
  await dialog.waitFor({ state: "hidden" });
  await visit("My%20tasks");
  await text("QA unassigned source");
  await click("Assign QA unassigned source");
  await click("Create task");
  await dialog.waitFor({ state: "hidden" });
  await text("Pencil cleanup");
  await text("Test caption");
  await visit("Resources/Modules");
  await field("Resource type").selectOption("Script");
  await page.locator(".deskLine").first().waitFor();
  await visit("Resources/Compare");
  await click("Vote");
  await text("1 vote");
  await click("Remove vote");
  const member = "lk";
  await visit("Supervisor/Performance");
  await field("View team member").selectOption(member);
  await click("Adjust");
  await field("Override (%)").fill("74");
  await field("Reason").fill("QA preview");
  await click("Save adjustment");
  await page.getByLabel("Include adjustments").check();
  await text("74%");
  const sheet = page.waitForEvent("download");
  await click("Export equations");
  assert.ok((await sheet).suggestedFilename().endsWith(".xml"));
  await visit("Dashboard/Supervisor");
  await page.waitForURL("**#/Admin/Supervisor");
  await click("Workload");
  console.log(
    "Calendar, personal board persistence, resource views and score preview passed",
  );
  await visit("My%20tasks");
  await click("More task actions");
  await click("Import or export");
  const doc = new Y.Doc();
  doc
    .getMap("conversationTasks")
    .set("q", { id: "q", title: "QA file task", dueDate: "2030-01-05" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "example.cutroom",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      JSON.stringify({
        format: "cutroom-project",
        update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
      }),
    ),
  });
  await click("Select eligible");
  await click("Import selected (1)");
  await text("Download updated copy");
  const copy = page.waitForEvent("download");
  await click("Download updated copy");
  const stream = await (await copy).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.equal(
    readTasks(Buffer.concat(chunks).toString()).tasks[0].title,
    "QA file task",
  );
  await close();
  const fresh = await browser.newContext();
  const imported = await fresh.newPage();
  imported.setDefaultTimeout(5000);
  await imported.goto(base + "/?as=th#/My%20tasks");
  await imported.getByRole("button", { name: "More task actions" }).click();
  await imported.getByRole("button", { name: "Import or export" }).click();
  await imported.locator("dialog input[type=file]").setInputFiles({
    name: "renamed.cutroom",
    mimeType: "application/octet-stream",
    buffer: Buffer.concat(chunks),
  });
  await imported.getByText(/Allow updates to linked/).waitFor();
  await imported.getByRole("button", { name: "Select eligible" }).click();
  assert.equal(
    await imported
      .getByRole("button", { name: "Import selected (0)" })
      .isDisabled(),
    true,
  );
  await fresh.close();
  await visit("Projects/head");
  await click("Project options");
  await click("Project expenses");
  await click("Labor");
  await field("Rate per unit (BDT)").fill("350");
  await click("Save rate");
  await click("Post labor");
  await click("Undo last ledger change");
  await text("Last change undone");
  await click("Budget");
  await field("Budget (BDT)").fill("12000");
  await click("Save budget");
  await dialog.getByText(/Remaining · /).waitFor();
  const grant = dialog.getByRole("checkbox", {
    name: (await state()).people.nt.name,
    exact: true,
  });
  await grant.check();
  await page.locator("main[aria-busy=false]").waitFor();
  const budgetViewer = await context.newPage();
  await budgetViewer.goto(base + "/?as=nt#/Projects/head");
  for (const name of ["Project options", "Project expenses", "Budget"])
    await budgetViewer
      .getByRole("button", { name, exact: true })
      .first()
      .click();
  await budgetViewer
    .getByText("Budget · 12,000 BDT", { exact: true })
    .waitFor();
  assert.equal(
    await budgetViewer
      .locator("dialog")
      .getByText("Labor", { exact: true })
      .count(),
    0,
  );
  await grant.uncheck();
  await budgetViewer
    .getByText("Budget access unavailable", { exact: true })
    .waitFor();
  await budgetViewer.close();
  console.log("Manager grants and revokes read-only budget access across tabs");
  await close();
  console.log("Cutroom import, updated copy and labor undo passed");
  await visit("Messages/head");
  await click("Conversation tools");
  assert.equal(await field("Sort by").inputValue(), "Newer messages");
  assert.equal(await button("Open board").innerText(), "");
  assert.equal(await button("Open board").locator("svg").count(), 1);
  await field("Sort by").selectOption("Group by type");
  await click("Star conversation");
  await click("Save message");
  await field("Show messages").selectOption("Saved");
  await text("Starred");
  assert.equal(await page.locator(".timeline > .post").count(), 1);
  await field("Show messages").selectOption("All");
  await click("Add recording or sketch");
  // Simulate permission rejection. Never ask for access to a real device or display.
  await page.evaluate(() => {
    const denied = async () => {
      throw new DOMException("Permission denied", "NotAllowedError");
    };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getDisplayMedia: denied,
        getUserMedia: denied,
      },
    });
  });
  await click("Capture screen");
  await dialog.getByText(/Screen capture was cancelled/).waitFor();
  await click("Record voice");
  await dialog.getByText(/Recording unavailable/).waitFor();
  await click("Crop");
  await field("Width").fill("0.1");
  assert.ok(await button("Apply crop").isDisabled());
  await field("Width").fill("480");
  await click("Apply crop");
  const canvas = dialog.locator("canvas");
  assert.equal(await canvas.getAttribute("width"), "480");
  await click("Undo image edit");
  assert.equal(await canvas.getAttribute("width"), "840");
  assert.ok(await button("Attach image").isDisabled());
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 15, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 80);
  await page.mouse.up();
  await click("Crop");
  await click("Apply crop");
  await click("Attach image");
  await page
    .getByText(/feedback-.*\.png/)
    .first()
    .waitFor();
  await field("Write a message").fill("QA drawing");
  await click("Send");
  await page
    .locator(".timeline")
    .getByText("QA drawing", { exact: true })
    .waitFor();
  assert.equal(
    (await state()).posts.find((m) => m.text === "QA drawing").links[0].kind,
    "File",
  );
  await click("Send feedback");
  await field("Send to").selectOption("head");
  await dialog.locator("textarea").waitFor();
  await close();
  await visit("Resources/Personal%20boards", "lk");
  assert.ok(!(await body()).includes("QA board"));
  await visit("Admin/Supervisor", "aa");
  await text("Review queue");
  assert.deepEqual(await page.locator(".orgTabs button").allTextContents(), [
    "Supervision",
  ]);
  await visit("Admin/Users", "aa");
  await page
    .locator("main .empty")
    .filter({ hasText: "This record is unavailable." })
    .waitFor();
  assert.equal(await button("Add user").count(), 0);
  await visit("Supervisor", "lk");
  assert.equal(await nav.getByText("Supervisor", { exact: true }).count(), 0);
  assert.equal(
    await page.getByText("Team workload", { exact: true }).count(),
    0,
  );
  await visit("My%20tasks/Performance", "lk");
  await text("Delivery history");
  await text("My results");
  assert.equal(
    await page.locator(".performanceSummary dd").first().innerText(),
    "100%",
  );
  assert.equal(await button("Adjust").count(), 0);
  assert.equal(
    await page.getByText("Team comparison", { exact: true }).count(),
    0,
  );
  await visit("Resources", "lk");
  assert.ok(!(await body()).includes("Dream Stage"));
  console.log(
    "Conversation filters, sketch upload, feedback and role isolation passed",
  );
  {
    await visit("Modules");
    const side = page.locator("aside .navscroll");
    assert.equal(
      await side.getByText("Creative tools", { exact: true }).count(),
      0,
    );
    await side.getByRole("button", { name: "Modules", exact: true }).click();
    const kinds = [
      "Script",
      "Storyboard",
      "Edit",
      "Mood board",
      "Sheets",
      "Word",
      "Slides",
      "Studio inventory",
      "Picture breakdown",
      "Organizer",
      "Cutroom",
      "SceneFlow",
    ];
    await page
      .getByRole("heading", { name: "+ Add New", exact: true })
      .waitFor();
    assert.equal(await button("Add New").count(), 0);
    const tools = page.locator(".moduleTools");
    await tools.waitFor();
    assert.deepEqual(await tools.locator("button").allTextContents(), kinds);
    assert.deepEqual(
      (await side.locator("#moduleTypes button").allTextContents()).slice(1),
      kinds,
    );
    await side
      .locator("#moduleTypes")
      .getByText("Word", { exact: true })
      .click();
    await page.waitForURL("**#/Modules/General/Word");
    await field("Search modules").fill("old filter");
    await tools.getByText("Word", { exact: true }).click();
    await dialog.locator(".typePicker").waitFor();
    assert.deepEqual(
      await dialog.locator(".typePicker button").allTextContents(),
      kinds,
    );
    const moduleName = dialog.getByLabel("Name", { exact: true });
    assert.equal(await moduleName.inputValue(), "Untitled Word");
    await moduleName.fill("QA creative notes");
    await dialog
      .locator(".typePicker")
      .getByText("Sheets", { exact: true })
      .click();
    assert.equal(await moduleName.inputValue(), "QA creative notes");
    await dialog
      .locator(".typePicker")
      .getByText("Word", { exact: true })
      .click();
    const launch = async () => {
      const pending = context.waitForEvent("page");
      await click("Create & open");
      const child = await pending;
      child.on("pageerror", (err) => errors.push(String(err)));
      await dialog.waitFor({ state: "hidden" });
      return child;
    };
    const documentTab = await launch();
    assert.equal(await field("Search modules").inputValue(), "");
    assert.equal(await field("Module type").inputValue(), "");
    const editor = documentTab.frameLocator(".moduleStudio");
    const docBody = editor
      .frameLocator("#qbCanvas iframe")
      .getByLabel("Reference document body");
    await docBody.click({ timeout: 13000 });
    await documentTab.keyboard.type("My weekly priorities");
    const docUrl = documentTab.url();
    await editor.locator(".portalClose").click();
    await documentTab.waitForURL("**#/Modules/General");
    await documentTab.goto(docUrl);
    await docBody
      .filter({ hasText: "My weekly priorities" })
      .waitFor({ timeout: 10000 });
    await documentTab.close();
    await text("QA creative notes");
    const searchModules = field("Search modules");
    await searchModules.fill("no results");
    await text("No matching modules here.");
    await searchModules.fill("CREATIVE");
    await click("List");
    await page.locator(".moduleFiles.listMode").waitFor();
    await page.reload();
    await page.locator(".moduleFiles.listMode").waitFor();
    await click("Icons");
    await click("Options for QA creative notes · Word");
    await click("Share");
    await dialog.getByLabel("Studio profile").selectOption("lk");
    await dialog.getByLabel("Access", { exact: true }).selectOption("Viewer");
    await click("Save");
    await dialog.getByText("Viewer", { exact: true }).first().waitFor();
    await close();
    const reader = await context.newPage();
    await reader.goto(docUrl.replace("as=th", "as=lk"));
    await reader
      .frameLocator(".moduleStudio")
      .getByText("View only", { exact: true })
      .first()
      .waitFor({ timeout: 10000 });
    await click("Options for QA creative notes · Word");
    await click("Share");
    await dialog.getByLabel("Studio profile").selectOption("lk");
    await dialog.getByLabel("Access", { exact: true }).selectOption("Remove");
    await click("Save");
    await reader
      .getByText("Module unavailable for this account.", { exact: true })
      .waitFor();
    await reader.close();
    await close();
    await click("Options for QA creative notes · Word");
    await click("Link project");
    await dialog
      .getByLabel("Link project", { exact: true })
      .selectOption("p:stage");
    await click("Save link");
    await page.waitForURL("**#/Modules/p:stage");
    await click("Open directory");
    await text("QA creative notes");
    await visit("Modules/p:stage");
    await tools.getByText("Sheets", { exact: true }).click();
    await moduleName.fill("QA module schedule");
    const projectEditor = await launch();
    await projectEditor
      .frameLocator(".khEditor")
      .locator("#qbCanvas iframe")
      .waitFor({ timeout: 11000 });
    assert.match(projectEditor.url(), /#\/Cutroom\/stage\//);
    await projectEditor.close();
    await field("Module type").selectOption("Sheets");
    await text("QA module schedule");
    assert.equal(await page.locator(".moduleFiles article").count(), 1);
    await visit("Projects");
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.evaluate(
        () =>
          Array.from(document.fonts).filter(
            (f) =>
              f.status === "loaded" &&
              ["DM Sans", "Plus Jakarta Sans"].includes(f.family),
          ).length,
      ),
      2,
    );
    console.log(
      "Modules, editor reload, sharing, revocation, directory link, project Sheets and fonts passed",
    );
  }
  {
    await visit("Projects");
    assert.equal(
      await page
        .locator(".navscroll")
        .getByRole("button", { name: "Library", exact: true })
        .count(),
      0,
    );
    await click("Resources");
    await page.locator(".resourceRow").first().waitFor();
    const searchFiles = field("Find files, links or library assets");
    await searchFiles.fill("Characters/Alif");
    const sourceAsset = page
      .locator(".resourceRow")
      .getByRole("button", { name: "Alif source.blend", exact: true });
    await sourceAsset.click();
    await dialog
      .getByText("Alif source.blend", { exact: true })
      .first()
      .waitFor();
    await close();
    await visit("Asset%20Browser");
    await page.waitForURL("**#/Resources/Library");
    await field("Library folder").selectOption("Characters/Alif");
    await field("Library type").selectOption("Design");
    assert.equal(await page.locator(".prodShelf article").count(), 1);
    await visit("Library");
    await page.waitForURL("**#/Resources/Library");
    await field("Search Library").fill("missing asset");
    await text("No matching assets.");
    const options = async () => {
      await click("Actions for Dream Stage");
      await dialog.locator(".projectActions").waitFor();
      assert.deepEqual(
        await dialog.locator(".projectActions").evaluate((el) => {
          const s = getComputedStyle(el);
          return [
            s.borderTopWidth,
            s.borderBottomWidth,
            Array.from(el.querySelectorAll("button")).every(
              (b) =>
                getComputedStyle(b).borderWidth === "0px" &&
                getComputedStyle(b).boxShadow === "none",
            ),
          ];
        }),
        ["1px", "1px", true],
      );
      await click("Edit access");
      await dialog.locator(".accessList").waitFor();
    };
    await visit("Projects");
    await options();
    const accessSearch = field("Search users and teams");
    assert.equal(
      await accessSearch.evaluate((el) => el === document.activeElement),
      true,
    );
    assert.equal(await dialog.getByLabel("Rule for Tariq Hasan").count(), 0);
    assert.equal(
      await dialog.getByRole("button", { name: "Review changes" }).isDisabled(),
      true,
    );
    await accessSearch.fill("missing user");
    await text("No matching users or teams.");
    await accessSearch.fill("paint");
    await click("Teams");
    const teamAccess = field("Rule for Paint");
    assert.equal(await dialog.getByRole("listitem").count(), 1);
    await click("Add Paint");
    assert.equal(await teamAccess.inputValue(), "allow");
    assert.equal(await accessSearch.inputValue(), "");
    await teamAccess.selectOption("tree");
    await teamAccess.selectOption("allow");
    await accessSearch.fill("LINA");
    await click("Users");
    assert.equal(await dialog.getByRole("listitem").count(), 1);
    await field("Rule for Lina Karim").selectOption("deny");
    await click("Review changes");
    await click("Back to editing");
    assert.equal(await accessSearch.inputValue(), "LINA");
    assert.equal(await field("Rule for Lina Karim").inputValue(), "deny");
    await click("Review changes");
    await click("Confirm changes");
    await dialog.waitFor({ state: "hidden" });
    const getProject = async (id) =>
      (await state()).projects.find((p) => p.id === id);
    const changed = await getProject("stage");
    assert.equal(changed.rules["team:Paint"], "allow");
    assert.equal(changed.rules["user:lk"], "deny");
    assert.equal(changed.participants.includes("lk"), false);
    await options();
    await teamAccess.selectOption("inherit");
    await field("Rule for Lina Karim").selectOption("inherit");
    await click("Review changes");
    await click("Confirm changes");
    await dialog.waitFor({ state: "hidden" });
    await visit("Admin/Access/project:stage");
    assert.equal(await field("Rule for Paint").inputValue(), "inherit");
    await visit("Admin/Access/team:Paint");
    assert.equal(await field("Rule for Dream Stage").inputValue(), "inherit");
    await visit("Projects/head", "aa");
    await click("Project options");
    await click("Edit access");
    await accessSearch.fill("lina");
    await click("Add Lina Karim");
    await click("Save access");
    await dialog.waitFor({ state: "hidden" });
    assert.ok((await getProject("head")).members.includes("lk"));
    await click("Project options");
    await click("Edit access");
    await click("Remove Lina Karim");
    await click("Save access");
    await dialog.waitFor({ state: "hidden" });
    assert.ok(!(await getProject("head")).members.includes("lk"));
    await visit("Projects/paint", "lk");
    await click("Project options");
    await click("View access");
    await accessSearch.fill("Paint");
    await click("Teams");
    await dialog.getByRole("listitem").first().waitFor();
    assert.equal(
      await dialog.locator("select,input[type=checkbox]").count(),
      0,
    );
    await close();
    await page.setViewportSize({ width: 320, height: 720 });
    await visit("Projects");
    await options();
    assert.equal(
      await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
      0,
    );
    await close();
    await visit("Resources");
    const resourceViews = page.getByRole("group", { name: "Resource views" });
    assert.equal(await resourceViews.getByRole("button").count(), 5);
    assert.equal(
      await resourceViews.evaluate((el) => el.scrollWidth - el.clientWidth),
      0,
    );
    console.log(
      "Combined Resources, legacy links, project action list, access search, team and individual changes, membership and read-only access passed",
    );
  }
  await page.setViewportSize({ width: 1320, height: 820 });
  {
    // A saved link opens the single Freeform editor and never changes the
    // stored document just by viewing it.
    await visit("Projects/head/Creative");
    await page.locator(".moduleTools").waitFor();
    assert.match(decodeURIComponent(page.url()), /#\/Modules\/p:head$/);
    await visit("Moodboard/head");
    await page.locator(".moduleTools").waitFor();
    assert.match(
      decodeURIComponent(page.url()),
      /#\/Modules\/p:head\/Mood board$/,
    );
    const boardUrl = base + "/canvas?as=th&board=b1";
    const savedBoard = async () => (await page.request.get(boardUrl)).json();
    const before = (await savedBoard()).doc?.revision;
    const scriptBefore = (await state()).boards.find(
      (b) => b.id === "head-script",
    );
    await page.goto(base + "/editor?as=th&board=b1&image=ref-sheet");
    await page.waitForURL("**#/Moodboard/head/b1/ref-sheet");
    const studio = page.frameLocator(".khEditor");
    const writer = studio.frameLocator("#qbCanvas iframe");
    const card = writer.locator('[data-board-entry="ref-sheet"]');
    const discussion = writer.locator(".board-card-discussion");
    const openCard = async () => {
      await card.hover();
      await card.locator('[title="Discussion"]').click();
      await discussion.waitFor();
    };
    await card.waitFor();
    assert.equal(
      await writer.locator('[data-board-entry="ref-photo"]').count(),
      1,
    );
    await openCard();
    assert.equal((await savedBoard()).doc?.revision, before);
    const audience = discussion.getByRole("combobox", {
      name: "Post to",
      exact: true,
    });
    assert.equal(await audience.inputValue(), "board");
    const comment = async (value) => {
      await discussion.locator("textarea").last().fill(value);
      await discussion
        .getByRole("button", { name: "Post message", exact: true })
        .click();
    };
    await discussion.getByLabel("Receive from team").selectOption("Animation");
    await comment("QA local card note");
    await audience.selectOption("project");
    let interrupted = false;
    const dropReply = async (route) => {
      const req = route.request();
      if (
        !interrupted &&
        req.method() === "POST" &&
        req.postData()?.includes('"op":"post"')
      ) {
        interrupted = true;
        await route.fetch();
        await route.abort();
      } else await route.continue();
    };
    await page.route("**/api?as=th", dropReply);
    await comment("QA shared card note");
    await studio.getByRole("button", { name: /Retry sharing/ }).click();
    await studio.locator("#retryShares").waitFor({ state: "hidden" });
    await page.unroute("**/api?as=th", dropReply);
    const snap = await state();
    const roots = snap.posts.filter((p) =>
      p.text.startsWith("QA shared card note"),
    );
    assert.equal(roots.length, 1);
    const root = roots[0];
    assert.match(root.text, /#\/Moodboard\/head\/b1\/ref-sheet\?discussion=/);
    assert(!snap.posts.some((p) => p.text.includes("QA local card note")));
    const reviewer = await context.newPage();
    await reviewer.goto(base + "/?as=nt#/Messages/head");
    const sharedRow = reviewer.locator('[data-message="' + root.id + '"]');
    await sharedRow
      .getByRole("button", { name: "Reply", exact: true })
      .first()
      .click();
    await reviewer
      .locator(".discussion textarea")
      .last()
      .fill("QA response from Nadia");
    await reviewer.getByRole("button", { name: "Send", exact: true }).click();
    await reviewer
      .getByText("QA response from Nadia", { exact: true })
      .first()
      .waitFor();
    await reviewer.close();
    await page.reload();
    await openCard();
    await discussion
      .getByText("QA response from Nadia", { exact: false })
      .first()
      .waitFor();
    assert.equal(
      await discussion.getByText("QA local card note", { exact: true }).count(),
      1,
    );
    assert.equal(await audience.inputValue(), "board");
    await audience.selectOption("project");
    await discussion
      .getByRole("button", { name: "Reply", exact: true })
      .last()
      .click();
    await discussion
      .locator("textarea")
      .first()
      .fill("QA reply from the board");
    const sent = page.waitForResponse(
      (r) =>
        r.url().includes("/studio-api/message") &&
        r.request().method() === "POST",
    );
    await discussion
      .getByRole("button", { name: "Send reply", exact: true })
      .click();
    await sent;
    const after = await state();
    assert.deepEqual(
      after.posts.filter((p) => p.parent === root.id).map((p) => p.text),
      ["QA response from Nadia", "QA reply from the board"],
    );
    assert.deepEqual(
      after.boards.find((b) => b.id === "head-script"),
      scriptBefore,
    );
    assert((await savedBoard()).doc.writer.update);
    await studio.getByText("Messages", { exact: true }).first().click();
    await studio.locator("#qPerson").selectOption("Nadia Tariq");
    await dialog.getByText("Direct message", { exact: true }).first().waitFor();
    await dialog.locator(".discussion textarea").fill("QA private from editor");
    await dialog.getByRole("button", { name: "Send", exact: true }).click();
    await dialog.getByText("QA private from editor", { exact: true }).waitFor();
    assert.equal(
      (await state()).posts.find((p) => p.text === "QA private from editor")
        .project,
      "dm:nt:th",
    );
    await close();
    await studio.getByText("All conversations", { exact: true }).click();
    await dialog.locator(".channel").first().waitFor();
    await close();
    await page.goto(base + "/editor?as=th&board=b2&at=0");
    await page.waitForURL("**#/SceneFlow/head/b2/0");
    await page.locator('.khEditor[src*="module=flow"]').waitFor();
    console.log(
      "Saved board, retry, two-account card replies, editor inbox and old editor links passed",
    );
  }
  {
    await visit("Messages/head");
    const message = "QA for the team channel";
    await page.locator(".discussion textarea").last().fill(message);
    await click("Send");
    const own = page.locator(".post").filter({ hasText: message }).last();
    await own.getByRole("button", { name: "More", exact: true }).click();
    await own.getByText("Send to teams", { exact: true }).click();
    await own.getByLabel("# Animation").check();
    await own.getByLabel("# Production").check();
    await own.getByText("Send copies", { exact: true }).click();
    await own.getByText(/Production.*Sent/).waitFor();
    await own.getByText(/Animation.*Sent/).waitFor();
    assert.deepEqual(
      (await state()).posts
        .filter((m) => m.text === message)
        .map((m) => m.project)
        .sort(),
      ["head", "team:Animation", "team:Production"],
    );
    const sort = page.locator(".conversationSort select");
    assert.equal(await sort.inputValue(), "Group by type");
    const list = page.locator(".channelList");
    const selected = await list.locator('[aria-current="page"]').innerText();
    await sort.selectOption("Newer messages");
    assert.equal(await list.locator(".group > small").count(), 0);
    assert.equal(
      await list.locator('[aria-current="page"]').innerText(),
      selected,
    );
    const rows = list.locator("button.channel");
    await rows.first().locator("svg.lucide-users").waitFor();
    await rows.nth(1).locator("svg.lucide-users").waitFor();
    await rows.nth(2).locator("svg.lucide-folder").waitFor();
    await list.locator(".channel .avatar").first().waitFor();
    await field("Find a conversation").fill("Animation");
    assert.equal(await rows.count(), 1);
    await page.reload();
    await sort.waitFor();
    assert.equal(await sort.inputValue(), "Newer messages");
    await sort.selectOption("Group by type");
    await list.getByText("Team channels", { exact: true }).waitFor();
    console.log(
      "Opt-in team copies and chronological conversation sorting passed",
    );
  }
  {
    await visit("");
    await page.locator(".personalTabs").waitFor();
    await click("New task");
    const combo = (label) =>
      dialog.getByRole("combobox", { name: label, exact: true });
    await combo("Project").fill("Missing project");
    await text("No matches found.");
    await page.keyboard.press("Escape");
    assert.ok(await dialog.isVisible());
    await combo("Project").fill("dream");
    await page.keyboard.press("Enter");
    assert.equal(await combo("Project").inputValue(), "Dream Stage");
    await combo("Supervisor").fill("Arif");
    await page.keyboard.press("Enter");
    await combo("Project").fill("Alif / Prop / Head");
    await page.keyboard.press("Enter");
    assert.ok(!(await combo("Supervisor").inputValue()).includes("Arif Ahmed"));
    await combo("Project").fill("dream");
    await page.keyboard.press("Enter");
    await combo("Assignee").fill("sami");
    await dialog.getByRole("option", { name: /Samiul/ }).click();
    await combo("Supervisor").fill("arif");
    await page.keyboard.press("Enter");
    await field("Task title").fill("QA search assigned");
    await click("Create task");
    await page.waitForURL("**/Projects/stage/Task/**");
    await text("Supervisor · Arif Ahmed");
    await page.reload();
    await text("Supervisor · Arif Ahmed");
    await click("Edit task");
    assert.equal(await combo("Assignee").inputValue(), "Samiul Islam");
    assert.equal(await combo("Supervisor").inputValue(), "Arif Ahmed");
    await close();
    console.log(
      "Searchable task inputs, project switch, keyboard selection and supervisor persistence passed",
    );
  }
  {
    await visit("Messages/head");
    const total = page.locator("aside .unreadCount");
    const current = page.locator('.channel[aria-current="page"] .unreadCount');
    const bell = page.locator(".bell .unreadCount");
    const before = Number(await total.innerText());
    const count = Number(await current.innerText());
    const notices = Number(await bell.innerText());
    assert.ok(count > 0 && before >= count && notices > 0);
    for (const badge of [current, total, bell])
      assert.equal(
        await badge.evaluate((el) => getComputedStyle(el).backgroundColor),
        "rgb(201, 35, 62)",
      );
    await page.reload();
    assert.equal(Number(await current.innerText()), count);
    await click("Mark conversation as read");
    await current.waitFor({ state: "detached" });
    assert.equal(Number(await total.innerText()), before - count);
    await click("Notifications");
    const pending = await dialog.locator(".isUnread").count();
    await close();
    await click("Notifications");
    assert.equal(await dialog.locator(".isUnread").count(), pending);
    await dialog
      .getByRole("button", { name: /^Mark (all|Portal updates) read$/ })
      .click();
    await dialog.locator(".isUnread").first().waitFor({ state: "detached" });
    const outstanding = await dialog.locator(".qbQueue .deskLine").count();
    await close();
    assert.equal(await bell.count(), outstanding ? 1 : 0);
    if (outstanding) assert.equal(Number(await bell.innerText()), outstanding);
    await page.reload();
    await page.locator(".channelList").waitFor();
    assert.equal(await current.count(), 0);
    console.log(
      "Unread badges persist until read and retain independent workspace alerts",
    );
  }
  for (const width of [375, 768, 1320]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of [
      "Projects",
      "My%20tasks",
      "My%20tasks/Week",
      "My%20tasks/Performance",
      "Supervisor",
      "Supervisor/Week",
      "Supervisor/Performance",
      "Taskboard/stage",
      "Projects/stage",
      "Calendar",
      "Modules",
      "Modules/p:head",
      "Projects/stage/Directory",
      "Resources",
      "Resources/Library",
      "Resources/Modules",
      "Resources/Personal%20boards",
      "Resources/Compare",
      "My%20tasks/Sheet",
      "Projects/" + fixture[0].project + "/Task/" + fixture[0].id,
      "Messages/head",
    ]) {
      await visit(route);
      if (route.endsWith("/Week")) await checkPanels(3);
      else if (route === "Supervisor" || route.endsWith("/Performance"))
        await checkPanels(2);
      const overflow = await page
        .locator("main")
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      assert.equal(overflow, 0, route + " overflowed at " + width);
    }
  }
  await page.route("**/api?**", (route) =>
    route.fulfill({ status: 503, body: "Offline" }),
  );
  await page.goto(base + "/?as=th#/My%20tasks/Week");
  await button("Retry now").waitFor();
  await page.unroute("**/api?**");
  await click("Retry now");
  await page.locator("main .deskWeek").waitFor();
  assert.deepEqual(errors, []);
  console.log("Mobile, tablet, desktop and offline retry passed");
} finally {
  await browser?.close();
  server.kill();
  await exit;
  if (
    dirname(resolve(temp)) === resolve(portal) &&
    temp.startsWith(join(portal, "dist-qa-browser-"))
  )
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
