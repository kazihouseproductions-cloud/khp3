import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.argv[2];
const [initial, owner, imageBytes] = JSON.parse(readFileSync(0, "utf-8"));
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [],
    paths = [],
    frames = [];
  page.on("websocket", (ws) =>
    ws.on("framereceived", (event) =>
      frames.push(JSON.parse(event.payload).kind),
    ),
  );
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== base || !/^\/(assets\/|api\/v1\/|$)/.test(url.pathname))
      errors.push(url.pathname);
    paths.push(url.pathname);
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const link = (name) => page.getByRole("link", { name, exact: true }).click();
  const fill = (label, value) =>
    page.getByLabel(label, { exact: true }).fill(value);
  const heading = (name) =>
    page.getByRole("heading", { name, exact: true }).waitFor();
  const text = (label) =>
    page.getByText(label, { exact: true }).first().waitFor();
  const pass = "Synthetic test phrase 846";
  await page.goto(base + "/?as=ignored#/Projects");
  await heading("Sign in");
  assert(!new URL(page.url()).searchParams.has("as"));
  await fill("Username", "example.admin");
  await fill("Password", initial);
  await click("Sign in");
  await heading("Set your password");
  assert(!paths.includes("/api/v1/bootstrap"));
  const restricted = (await context.cookies()).find(
    (c) => c.name === "__Host-khp3",
  );
  assert(
    restricted.httpOnly && restricted.secure && restricted.sameSite === "Lax",
  );
  await fill("New password", pass);
  await fill("Confirm password", pass);
  await click("Save and continue");
  await heading("Projects");
  const active = (await context.cookies()).find(
    (c) => c.name === "__Host-khp3",
  );
  assert(restricted.value !== active.value);
  await link("Profile");
  await text("This device");
  for (let tries = 0; tries < 50 && !frames.includes("ready"); tries++)
    await page.waitForTimeout(100);
  assert(frames.includes("ready"));
  const second = await browser.newPage({ ignoreHTTPSErrors: true });
  await second.goto(base + "/#/Profile");
  await second.getByLabel("Username", { exact: true }).fill("example.admin");
  await second.getByLabel("Password", { exact: true }).fill(pass);
  await second.getByRole("button", { name: "Sign in", exact: true }).click();
  await second.getByText("This device", { exact: true }).waitFor();
  await page
    .locator("section")
    .getByRole("button", { name: "Refresh", exact: true })
    .click();
  await page.getByRole("button", { name: "Sign out Portal browser" }).waitFor();
  await click("Sign out other devices");
  await second
    .getByRole("heading", { name: "Sign in", exact: true })
    .waitFor({ timeout: 6000 });
  await second.close();
  await link("Admin");
  await link("Roles");
  await heading("Roles");
  await click("New role");
  await fill("Role name", "Shot reviewer");
  await page.getByRole("checkbox", { name: "Final approval" }).check();
  assert(
    await page.getByRole("checkbox", { name: "Manage production" }).isChecked(),
  );
  await click("Review role changes");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await text("Shot reviewer · 0 assigned");
  await link("Users");
  await link("Report routing");
  await heading("Report routing");
  await page
    .getByRole("combobox", { name: "Studio operations", exact: true })
    .selectOption({ label: "Synthetic operator" });
  await click("Review routing");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await page
    .getByRole("button", { name: "Review routing", exact: true })
    .waitFor();
  await link("Users");
  await click("Add user");
  await fill("Username", "assistant.artist");
  await fill("Display name", "Synthetic Artist");
  await page.getByLabel("Access role").selectOption({ label: "Contributor" });
  await page.getByLabel("Work mode").selectOption("Studio");
  await click("Review changes");
  await fill("Your current password", pass);
  await click("Create account");
  await heading("Temporary password issued");
  const issued = (await page.locator("output").innerText()).trim();
  assert(issued.length >= 20);
  await click("Done");
  await link("Projects");
  await click("New project");
  await fill("Name", "Test project");
  await page
    .getByRole("combobox", { name: "Assign people or departments" })
    .fill("Synthetic Artist");
  await page.getByRole("option", { name: /Synthetic Artist/ }).click();
  await click("Create");
  await fill("Your current password", pass);
  await click("Confirm project");
  await heading("Test project");
  await page.getByText("Project access", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Check access for" })
    .selectOption({ label: "Synthetic Artist" });
  await text("Personal grant");
  await link("Project people");
  await page.getByText("Planning chart", { exact: true }).click();
  await page
    .getByLabel("Add planning card")
    .selectOption({ label: "Synthetic Artist" });
  await fill("Planning role", "Colour lead");
  await click("Save planning chart");
  await text("Colour lead");
  await page.getByText("Planning chart", { exact: true }).click();
  await click("Move Synthetic Artist down");
  await click("Save people order");
  await page
    .getByRole("button", { name: "Save people order" })
    .waitFor({ state: "detached" });
  await link("Divisions");
  await page.getByText("New division", { exact: true }).click();
  await fill("Division name", "Animation");
  await click("Review division");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await page.getByRole("link", { name: /Animation.*department/i }).click();
  await heading("Animation");
  await page.getByText("Change membership", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Division member", exact: true })
    .selectOption({ label: "Synthetic Artist" });
  await page
    .getByRole("combobox", { name: "Division position", exact: true })
    .selectOption("lead");
  await click("Review membership");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await text("Division lead");
  await page
    .getByRole("combobox", { name: "Project listing", exact: true })
    .selectOption({ label: "Test project" });
  await click("Review listing");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await page.getByRole("link", { name: "Test project", exact: true }).waitFor();
  await link("Home");
  await heading("Recently opened");
  await page.getByText("Customize Home", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Recently opened" }).uncheck();
  await click("Save Home settings");
  await page
    .getByRole("heading", { name: "Recently opened" })
    .waitFor({ state: "detached" });
  await heading("Home");
  assert.equal(
    await page.getByRole("heading", { name: "Recently opened" }).count(),
    0,
  );
  await fill("Search projects and tasks", "Test proj");
  await click("Search");
  await heading("Results for “Test proj”");
  await page
    .getByRole("link", { name: /Test project/ })
    .first()
    .click();
  await heading("Test project");
  await page.getByText("Project brief", { exact: true }).click();
  await fill("Brief text", "Use natural window light.");
  await click("Publish brief");
  await page.getByText("Project brief · v1", { exact: true }).click();
  await page
    .locator("p")
    .filter({ hasText: "Use natural window light." })
    .waitFor();
  await page.getByText("Taskboard", { exact: true }).click();
  await page.getByText("Edit phases", { exact: true }).click();
  await fill("Phase 2", "Lighting");
  await click("Review phases");
  await click("Save phases");
  await page
    .locator(".connectedPhase")
    .filter({ hasText: "Lighting" })
    .waitFor();
  await click("New subproject");
  await fill("Name", "Test subproject");
  await click("Create");
  await click("Confirm project");
  await heading("Test subproject");
  await page.getByText("Add several tasks", { exact: true }).click();
  await fill("One task per line", "Plan shot\n\nFinish shot");
  await click("Review tasks");
  await text("Enter a title of 1 to 240 characters.");
  assert(
    await page
      .getByRole("button", { name: "Create reviewed tasks" })
      .isDisabled(),
  );
  await fill("Task 2", "Review shot");
  await click("Check rows");
  await click("Create reviewed tasks");
  const linkVisible = (name) =>
    page.getByRole("link", { name: new RegExp("^" + name) }).waitFor();
  await linkVisible("Review shot");
  await linkVisible("Finish shot");
  await page.getByText("Taskboard", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Move Review shot" })
    .selectOption({ label: "In progress" });
  await page
    .getByRole("combobox", { name: "Move Review shot" })
    .waitFor({ state: "hidden" });
  await page.getByText("Taskboard", { exact: true }).click();
  await page
    .locator(".connectedBoard section")
    .filter({ hasText: "In progress · 1" })
    .getByText("Review shot", { exact: true })
    .waitFor();
  await page.getByText("Taskboard", { exact: true }).click();
  await fill("New task", "Initial title");
  await click("Add task");
  await heading("Initial title");
  await click("Ask about this task");
  await click("Checklist status");
  await text("Checklist · 0 of 0 checked");
  await click("Response preferences");
  await page
    .getByRole("combobox", { name: "Show first" })
    .selectOption("deadline");
  await click("Review Show first");
  await click("Confirm preference");
  await page.getByRole("button", { name: "Disable", exact: true }).waitFor();
  await fill("Ask about project work", "When is it due?");
  await click("Ask");
  await page.getByText(/^Due · No deadline/).waitFor();
  await click("Close assistant");
  await click("Ask about this task");
  await heading("Project assistant");
  assert.equal(
    await page.getByText("Checklist · 0 of 0 checked", { exact: true }).count(),
    0,
  );
  await click("Close assistant");
  await fill("Title", "Second title");
  // Lose a successful PATCH after commit. The UI must recover by receipt, never by a second PATCH.
  let edits = 0;
  await page.route("**/api/v1/tasks/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    edits++;
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    await route.abort("failed");
  });
  await click("Save changes");
  await click("Check result");
  await heading("Second title");
  assert.equal(edits, 1);
  await page.reload();
  await heading("Second title");
  await click("View history and deliveries");
  await text("title · Initial title → Second title");
  await click("Review undo");
  await text("title · Second title → Initial title");
  await click("Confirm undo");
  await heading("Initial title");
  await text("Version 3");
  await page.getByText("Task relationships", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Add predecessor", exact: true })
    .selectOption({ label: "Plan shot" });
  await click("Save task links");
  await page
    .getByRole("button", { name: "Save task links" })
    .waitFor({ state: "hidden" });
  await page.getByText("Task relationships", { exact: true }).click();
  await page
    .getByRole("link", { name: "Predecessor · Plan shot", exact: true })
    .waitFor();
  await page.getByText("Task relationships", { exact: true }).click();
  await fill("New checklist item", "Check framing");
  await click("Add item");
  const framing = page.getByRole("checkbox", { name: "Check framing" });
  await framing.click();
  await text("1 of 1 checked · 100% progress");
  assert(await framing.isChecked());
  await page.getByText("Schedule and deadline", { exact: true }).click();
  await fill("Proposed deadline", "2030-04-02");
  await click("Save dates");
  await text("Open · 2030-04-02");
  await page.getByText("Schedule and deadline", { exact: true }).click();
  await fill("Proposed deadline", "2030-04-04");
  await fill("Reason for extension", "One more pass");
  await click("Request extension");
  await heading("Pending extension");
  assert.equal(
    await page.getByRole("button", { name: "Approve extension" }).count(),
    0,
  );
  await click("Withdraw request");
  await page.getByText("Schedule and deadline", { exact: true }).waitFor();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await link("My tasks");
  await heading("My tasks");
  await page.getByText("My week", { exact: true }).click();
  await heading("Monthly output");
  await link("Supervision");
  await heading("Supervision");
  await page
    .getByRole("combobox", { name: "Show queue" })
    .selectOption("workload");
  await heading("Active workload");
  await link("My tasks");
  await page.getByText("Saved task drafts", { exact: true }).click();
  await fill("Private draft title", "Private lighting study");
  await click("Save private draft");
  await click("Review task");
  await click("Create from draft");
  await heading("Private lighting study");
  await click("Complete task");
  await page.getByText("Relationships and reopening", { exact: true }).click();
  await fill("Reason for reopening", "Revise the timing");
  await click("Reopen task");
  await page
    .getByRole("button", { name: "Complete task", exact: true })
    .waitFor();
  await link("Calendar");
  await heading("Calendar");
  await page.getByText("Create calendar", { exact: true }).click();
  await fill("Calendar name", "Personal milestones");
  await click("Save calendar");
  await page.getByText("New marker", { exact: true }).click();
  await fill("Marker title", "Private rehearsal");
  await click("Save marker");
  await click("Private rehearsal");
  await fill("Marker title", "Revised rehearsal");
  await click("Save marker");
  await click("Revised rehearsal");
  await click("Remove marker");
  await click("Confirm removal");
  await page
    .getByRole("button", { name: "Revised rehearsal", exact: true })
    .waitFor({ state: "detached" });
  await link("Files");
  await page.getByText("Overview panels", { exact: true }).click();
  await click("Arrange panels");
  await click("Add panel");
  await click("Save layout");
  await text("My saved layout");
  await click("Arrange panels");
  await click("Reset layout");
  await text("Using default layout");
  await page.getByText("Overview panels", { exact: true }).click();
  await page.getByText("Directory", { exact: true }).click();
  await click("New entry");
  await fill("Entry name", "Backgrounds");
  await click("Add entry");
  await click("Backgrounds");
  await click("New entry");
  await page.getByLabel("Entry type").selectOption("note");
  await fill("Entry name", "Palette");
  await fill("Note text", "Soft blue");
  await click("Add entry");
  await click("Directory root");
  await click("Recycle Backgrounds");
  await fill("Reason for removal", "Consolidate");
  await click("Recycle entry");
  await page.getByText("Palette", { exact: true }).click();
  await text("Soft blue");
  await click("Recycle bin");
  await click("Restore Backgrounds");
  await click("Restore entry");
  await click("Back to directory");
  await click("Backgrounds");
  await text("No matching entries in this folder.");
  await link("Personal boards");
  await fill("Board name", "Pencil studies");
  await click("Create board");
  await heading("Pencil studies");
  await click("Add card");
  await fill("Title or note", "Evening sky");
  await click("Save card");
  await text("Evening sky");
  await click("Canvas");
  await page.reload();
  await text("Evening sky");
  await link("Files");
  await text("Library and collections");
  await page.getByText("Library and collections", { exact: true }).click();
  await page.getByText("New resource", { exact: true }).click();
  await fill("Library label", "Storyboard references");
  await fill("Library details", "A private pencil study");
  await click("Add to Library");
  await text("A private pencil study");
  await page.getByText("New collection", { exact: true }).click();
  await fill("Collection title", "Reference pack");
  await page
    .getByRole("combobox", { name: "Add resource", exact: true })
    .selectOption({ label: "Storyboard references" });
  await click("Save collection");
  await text("Reference pack · folder");
  await page.getByLabel("Upload a file").setInputFiles({
    name: "Synthetic.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("synthetic"),
  });
  await page.getByText(/Synthetic.txt.*Waiting for verification/).waitFor();
  await click("Check verification");
  await text("queued · 0 attempts");
  await click("Cancel transfer");
  await page
    .getByText(/Synthetic.txt.*Waiting for verification/)
    .waitFor({ state: "detached" });
  for (const name of ["Demo_001.png", "Demo_003.png"]) {
    const done = page.waitForResponse(
      (res) => res.url().endsWith("/complete") && res.status() === 202,
    );
    await page.getByLabel("Upload a file").setInputFiles({
      name,
      mimeType: "image/png",
      buffer: Buffer.from(imageBytes, "base64"),
    });
    await done;
    await page.getByLabel("Upload a file").waitFor();
  }
  for (let retry = 0; retry < 20; retry++) {
    await click("Refresh files");
    if (
      await page
        .getByRole("link", { name: "Demo_003.png", exact: true })
        .waitFor({ timeout: 500 })
        .then(
          () => true,
          () => false,
        )
    )
      break;
  }
  await page.getByText("Image sequences", { exact: true }).click();
  await fill("Sequence name", "Gate study");
  await page.getByLabel("Frame 1", { exact: true }).check();
  await page.getByLabel("Frame 3", { exact: true }).check();
  await text("Missing frames · 2");
  await page
    .getByLabel("Missing frame action", { exact: true })
    .selectOption("hold");
  await click("Confirm image sequence");
  await heading("Gate study · 1–3");
  const colleague = await browser.newPage({ ignoreHTTPSErrors: true });
  colleague.setDefaultTimeout(9000);
  await colleague.goto(base + "/#/Messages");
  await colleague
    .getByLabel("Username", { exact: true })
    .fill("assistant.artist");
  await colleague.getByLabel("Password", { exact: true }).fill(issued);
  await colleague.getByRole("button", { name: "Sign in", exact: true }).click();
  await colleague.getByLabel("New password", { exact: true }).fill(pass);
  await colleague.getByLabel("Confirm password", { exact: true }).fill(pass);
  await colleague
    .getByRole("button", { name: "Save and continue", exact: true })
    .click();
  await colleague
    .getByRole("heading", { name: "Messages", exact: true })
    .waitFor();
  const staffLink = (name) =>
    colleague.getByRole("link", { name, exact: true }).click();
  const staffButton = (name) =>
    colleague.getByRole("button", { name, exact: true }).click();
  await staffLink("Divisions");
  await colleague.getByRole("link", { name: /Animation.*department/i }).click();
  await colleague.getByText("Work calendar", { exact: true }).click();
  await staffButton("Set hours");
  await staffButton("Review draft");
  await staffButton("Save plan draft");
  await colleague.getByText("Team draft · v2", { exact: true }).waitFor();
  await colleague.getByText("Restricted staff notes", { exact: true }).click();
  await colleague
    .getByRole("textbox", { name: /Planning note for/ })
    .fill("Schedule handover");
  await staffButton("Add staff note");
  await colleague.getByText("Schedule handover", { exact: true }).waitFor();
  await staffButton("Review week");
  await staffButton("Publish week");
  await colleague.getByText("Published view · v3", { exact: true }).waitFor();
  await staffLink("Profile");
  await colleague.getByText("My planned shifts", { exact: true }).click();
  await colleague.getByText(/09:00 – 18:00/).waitFor();
  await staffLink("Divisions");
  await colleague.getByRole("link", { name: /Animation.*department/i }).click();
  await staffLink("Expenses for Test project");
  await colleague.getByText("Submit a claim", { exact: true }).click();
  await colleague
    .getByRole("combobox", { name: "Expense type" })
    .selectOption("item");
  await colleague.getByLabel("Item or service", { exact: true }).fill("Ticket");
  await colleague
    .getByLabel("Unit price in BDT", { exact: true })
    .fill("24.125");
  await staffButton("Submit expense");
  await colleague
    .getByRole("link", { name: "Ticket · BDT 24.13 · pending" })
    .waitFor();
  assert.equal(
    await colleague.getByText("Labor rates", { exact: true }).count(),
    0,
  );
  await link("Divisions");
  await page.getByRole("link", { name: /Animation.*department/i }).click();
  await link("Expenses for Test project");
  await link("Open claim for Ticket");
  await heading("Ticket");
  await page
    .getByRole("combobox", { name: "Decision", exact: true })
    .selectOption("accepted");
  await fill("Reason", "Travel allowance");
  await click("Record claim decision");
  await text("Travel allowance");
  await link("Back to project expenses");
  await text("Ticket · BDT 24.13");
  await colleague.reload();
  await colleague
    .getByRole("link", { name: "Ticket · BDT 24.13 · accepted" })
    .waitFor();
  await link("Divisions");
  await page.getByRole("link", { name: /Animation.*department/i }).click();
  await link("Test project");
  await heading("Test project");
  await fill("New task", "New storyboard");
  await click("Add task");
  await heading("New storyboard");
  await page.getByText("Stage and reviews", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Send to", exact: true })
    .selectOption({ label: "Synthetic Artist" });
  await fill("Proposed stage", "Inking");
  await fill("Request note", "Clean up frame six");
  await click("Send handoff");
  await text("Version 2");
  await staffLink("My tasks");
  await staffLink("Review queue");
  await colleague
    .getByRole("link", { name: /New storyboard.*Stage handoff/ })
    .click();
  await colleague.getByText("Stage and reviews", { exact: true }).click();
  await colleague.getByText("Clean up frame six", { exact: true }).waitFor();
  await staffButton("Accept handoff");
  await colleague.getByText("Version 3", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("Stage and reviews", { exact: true }).click();
  await text("Stage · Inking · Synthetic Artist");
  await link("Notifications");
  await text("Task review update");
  await click("Dismiss");
  await text("No notifications.");
  await staffLink("Notifications");
  await colleague.getByText("Task review update", { exact: true }).waitFor();
  await staffButton("Dismiss");
  await colleague.getByText("No notifications.", { exact: true }).waitFor();
  await staffLink("Divisions");
  await colleague.getByRole("link", { name: /Animation.*department/i }).click();
  await staffLink("Test project");
  await colleague.getByText("Project plans", { exact: true }).click();
  await colleague
    .getByLabel("Plan name", { exact: true })
    .fill("Launch sequence");
  await staffButton("Create private plan");
  await colleague.getByRole("heading", { name: "Launch sequence" }).waitFor();
  await staffButton("Add plan item");
  await colleague
    .getByLabel("Item 1 title", { exact: true })
    .fill("Outline the frames");
  await staffButton("Save private plan");
  await colleague.getByText("Plan · draft · v2", { exact: true }).waitFor();
  await colleague
    .getByRole("combobox", { name: "Plan reviewer", exact: true })
    .selectOption({ index: 1 });
  await staffButton("Send plan for review");
  await colleague.getByText("Plan · pending · v3", { exact: true }).waitFor();
  await page.goto(colleague.url());
  await heading("Launch sequence");
  await click("Approve plan");
  await text("Plan · approved · v4");
  await click("Review publication");
  await click("Publish plan");
  await text("Plan · published · v5");
  await link("Open task · Outline the frames");
  await heading("Outline the frames");
  await page.getByText("Task discussion", { exact: true }).click();
  await fill("Task comment", "Check the layout");
  await click("Save comment on task");
  await click("Resolve comment");
  await page
    .getByRole("button", { name: "Reopen comment", exact: true })
    .waitFor();
  await click("Review sharing");
  await click("Share in project messages");
  await link("View project post");
  await text("Check the layout");
  await link("Linked task");
  await heading("Outline the frames");
  await link("Project");
  await link("Progress, gallery and credits");
  await heading("Test project · Production");
  await text("No pinned files.");
  await page
    .getByRole("combobox", { name: "Group by", exact: true })
    .selectOption("member");
  await page
    .getByRole("progressbar", { name: "Synthetic Artist", exact: true })
    .waitFor();
  await page
    .getByRole("combobox", { name: "Credit person", exact: true })
    .selectOption({ label: "Synthetic Artist" });
  await fill("Credited role", "Artist");
  await click("Add credit");
  await click("Review credits");
  await click("Save credits");
  await text("Credits · v2");
  await page.reload();
  await text("Synthetic Artist · Artist");
  await staffLink("Messages");
  await link("Messages");
  await heading("Messages");
  await page
    .getByRole("combobox", { name: "Direct message" })
    .selectOption({ label: "Synthetic Artist" });
  await click("Open conversation");
  await heading("Synthetic Artist");
  await fill("Message", "New lighting pass");
  await click("Save message draft");
  await page
    .getByRole("button", { name: "Resume draft", exact: true })
    .waitFor();
  await page.reload();
  await heading("Synthetic Artist");
  await click("Open private drafts");
  await click("Resume draft");
  await page
    .getByRole("button", { name: "Update saved draft", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .inputValue(),
    "New lighting pass",
  );
  await click("Send");
  await text("New lighting pass");
  await click("Open private drafts");
  await text("No saved messages here.");
  await colleague.getByRole("link", { name: /direct · 1 unread/ }).click();
  await colleague.getByText("New lighting pass", { exact: true }).waitFor();
  await colleague
    .getByLabel("Message", { exact: true })
    .fill("Ready to review");
  await colleague.getByRole("button", { name: "Send", exact: true }).click();
  await text("Ready to review");
  assert(frames.includes("message.created"));
  await page
    .getByRole("link", { name: "Notifications", exact: true })
    .getByText("1", { exact: true })
    .waitFor();
  await link("Notifications");
  await text("Message from Synthetic Artist");
  await click("Dismiss");
  await text("No notifications.");
  await link("Messages");
  await page.getByRole("link", { name: /Synthetic Artist.*direct/ }).click();
  await text("Ready to review");
  const received = page
    .locator("article")
    .filter({ hasText: "Ready to review" })
    .last();
  await received.getByText("Message actions", { exact: true }).click();
  await received
    .getByRole("combobox", { name: "Reaction", exact: true })
    .selectOption("thanks");
  await text("thanks · 1");
  await click("Save message");
  await page
    .getByRole("button", { name: "Unsave message", exact: true })
    .waitFor();
  await click("Create task from message");
  await fill("New task title", "Check lighting");
  await click("Review assignment");
  await click("Confirm assignment");
  await heading("Check lighting");
  await link("Open source message");
  await text("Ready to review");
  await link("All conversations");
  await page.getByText("Saved items · 1", { exact: true }).click();
  await link("Ready to review");
  await link("Jump to latest messages");
  await text("Ready to review");
  await page.getByText("Watches and alerts", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Thread to watch", exact: true })
    .selectOption({ label: "Ready to review" });
  await click("Save watch");
  await text("Watches · 1");
  await page
    .getByRole("combobox", { name: "Message alerts", exact: true })
    .selectOption("watched");
  await click("Save alert setting");
  await text("Alert setting · Watches and mentions");
  await click("Remove watch");
  await text("Watches · 0");
  await page
    .getByRole("combobox", { name: "Message alerts", exact: true })
    .selectOption("all");
  await click("Save alert setting");
  await text("Alert setting · All messages");
  let drop;
  await page.routeWebSocket("**/api/v1/live", (socket) => {
    const upstream = socket.connectToServer();
    drop = async () => {
      await socket.close({ code: 1012 });
      await upstream.close();
    };
  });
  const changes = (response) =>
    response.url().includes("/api/v1/changes?") && response.ok();
  const connected = page.waitForResponse(changes);
  await page.reload();
  await text("Ready to review");
  await connected;
  const tickets = "**/api/v1/live-tickets";
  await page.route(tickets, (route) => route.abort());
  const firstReplay = page.waitForResponse(changes);
  await drop();
  await firstReplay;
  const delivery = page.waitForResponse(
    async (response) =>
      changes(response) &&
      (await response.json()).data.events.some(
        (event) => event.kind === "message.created",
      ),
  );
  await colleague
    .getByLabel("Message", { exact: true })
    .fill("While disconnected");
  await colleague.getByRole("button", { name: "Send", exact: true }).click();
  await delivery;
  await text("While disconnected");
  await page.unroute(tickets);
  const resumed = page.waitForResponse(changes);
  await page.reload();
  await resumed;
  await text("While disconnected");
  assert.equal(
    await page.getByText("While disconnected", { exact: true }).count(),
    1,
  );
  await link("Sheets");
  await heading("Sheets");
  await fill("Sheet name", "Shared schedule");
  await click("Create sheet");
  await heading("Shared schedule");
  await text("Saved · 0");
  await page.getByText("Share sheet", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Share with" })
    .selectOption({ label: "Synthetic Artist" });
  await page
    .getByRole("combobox", { name: "Sheet access" })
    .selectOption("edit");
  await click("Review sheet access");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await page
    .getByRole("button", { name: "Confirm changes" })
    .waitFor({ state: "detached" });
  await text("Saved · 0");
  await colleague.goto(page.url());
  await colleague
    .getByText("Saved · 0", { exact: true })
    .waitFor({ timeout: 8000 });
  const cell = (view, name) => view.getByRole("textbox", { name, exact: true });
  await Promise.all([
    cell(page, "A1").fill("20"),
    cell(colleague, "B1").fill("22"),
  ]);
  await text("Saved · 2");
  await colleague
    .getByText("Saved · 2", { exact: true })
    .waitFor({ timeout: 8000 });
  assert.equal(await cell(page, "B1").inputValue(), "22");
  assert.equal(await cell(colleague, "A1").inputValue(), "20");
  await cell(page, "C1").fill("=A1+B1");
  await page.getByRole("heading", { name: "Shared schedule" }).click();
  await text("Saved · 3");
  await colleague
    .getByText("Saved · 3", { exact: true })
    .waitFor({ timeout: 8000 });
  assert.equal(await cell(colleague, "C1").inputValue(), "42");
  await click("Save revision");
  await text("Opened revision 1 · 3 edits");
  await text("Saved · 3");
  await page.getByText("Export saved revision", { exact: true }).click();
  await click("Review export");
  await click("Confirm export");
  await text("Export queued");
  for (
    let i = 0;
    i < 10 && !(await page.getByRole("link", { name: "Download CSV" }).count());
    i++
  ) {
    await click("Check export");
    await page.waitForTimeout(300);
  }
  const csv = await page
    .getByRole("link", { name: "Download CSV" })
    .getAttribute("href");
  const data = await context.request.get(new URL(csv, base).href);
  assert.equal(data.status(), 200);
  assert((await data.text()).includes("'=A1+B1"));
  await page.getByText("Sheet history", { exact: true }).click();
  await text("Revision 1 · 3 edits");
  await colleague.reload();
  await colleague
    .getByText("Saved · 3", { exact: true })
    .waitFor({ timeout: 8000 });
  assert.equal(await cell(colleague, "C1").inputValue(), "42");
  await colleague
    .getByRole("link", { name: "Attendance", exact: true })
    .click();
  const clock = (name) => colleague.getByRole("button", { name, exact: true });
  await clock("Check in WFH").click();
  await clock("Check out WFH").click();
  await clock("Check in WFH").waitFor();
  assert.equal(await clock("View staff shifts").count(), 0);
  assert.equal(await clock("Check readers").count(), 0);
  await link("Attendance");
  await heading("Attendance");
  await click("View staff shifts");
  const shiftRow = page
    .locator(".connectedList > div")
    .filter({ hasText: "Synthetic Artist" });
  await shiftRow.getByText("WFH", { exact: true }).waitFor();
  await click("Check readers");
  await heading("Ogopogo");
  await click("Sync now");
  await text("Read requested. Refresh to check progress.");
  await click("Run history");
  await text("1 new · 0 repeated · 1 expected");
  await fill("Reader PIN", "000781");
  await click("Review evidence");
  await text("PIN 000781");
  assert(!paths.some((path) => path.includes("000781")));
  await page.getByText("Review this punch", { exact: true }).click();
  const evidenceForm = page
    .locator("details[open]")
    .filter({ hasText: "Review this punch" })
    .last();
  await evidenceForm
    .getByLabel("Reason for attendance change")
    .fill("Exclude the synthetic test punch");
  await evidenceForm
    .getByRole("button", { name: "Review attendance change" })
    .click();
  await heading("Review physical punch");
  await fill("Your current password", pass);
  await click("Confirm attendance change");
  await page.getByText(/Unassigned.*exclude/).waitFor();
  await click("Close results");
  await link("Members");
  await click("Attendance for Synthetic Artist");
  await text("1 completed in 30 days");
  await link("Synthetic Artist");
  await heading("Delivery timing");
  await fill("Manual rating", "85");
  await fill("Rating reason", "Synthetic review");
  await click("Record rating");
  await text("Manual rating · 85/100");
  await colleague.getByRole("link", { name: "Reports", exact: true }).click();
  await colleague
    .getByRole("link", { name: "New request", exact: true })
    .click();
  await colleague
    .getByLabel("Request details", { exact: true })
    .fill("Private review");
  await clock("Check recipient").click();
  await colleague
    .getByRole("heading", { name: "Send to Synthetic operator" })
    .waitFor();
  await clock("Submit request").click();
  await colleague.getByText("Pending", { exact: true }).waitFor();
  await link("Notifications");
  await link("Private request update");
  await text("Private review");
  await click("Approve");
  await click("Confirm approve");
  await text("Approved");
  await colleague.reload();
  await colleague.getByText("Approved", { exact: true }).waitFor();
  await colleague.close();
  await link("Projects");
  await page
    .getByRole("link", { name: /Test project/ })
    .first()
    .click();
  await heading("Test project");
  await page.getByText("Project lifecycle", { exact: true }).click();
  await page.getByText("Move project to Trash", { exact: true }).click();
  await fill("Confirm project name", "Test project");
  await click("Review removal");
  await fill("Your current password", pass);
  await click("Confirm recycle");
  await heading("Projects");
  await click("Project Trash");
  await click("Restore Test project");
  await click("Review restore");
  await fill("Your current password", pass);
  await click("Confirm restore");
  await heading("Test project");
  await page.getByText("Creative tool access", { exact: true }).click();
  await click("Edit direct access");
  await page
    .getByLabel("Add tab", { exact: true })
    .selectOption("writer/sheets");
  await click("Add tab setting");
  await page
    .getByLabel("Cutroom · Sheets level", { exact: true })
    .selectOption("edit");
  await page.getByLabel("Create module", { exact: true }).check();
  await page.getByLabel("Share", { exact: true }).check();
  await page.getByLabel("Add tab", { exact: true }).selectOption("flow/story");
  await click("Add tab setting");
  await page
    .getByLabel("SceneFlow · Storyboard and animatic level", { exact: true })
    .selectOption("edit");
  await page.getByLabel("Create module", { exact: true }).last().check();
  await click("Review tab settings");
  await fill("Your current password", pass);
  await click("Confirm changes");
  await page
    .getByRole("button", { name: "Confirm changes", exact: true })
    .waitFor({ state: "detached" });
  await page.reload();
  await page.getByText("Creative tool access", { exact: true }).click();
  await text("edit · assigned · Create module · Share");
  await page.getByText("Creative files", { exact: true }).click();
  await fill("Creative file name", "Colour plan");
  await click("Create group");
  await heading("Colour plan");
  await link("Colour plan · Edit sheet");
  await page.getByText("Review publication", { exact: true }).click();
  await click("Publish revision");
  await text("This saved revision is published.");
  await click("View published revision");
  await heading("Published revision 0");
  await click("Close published revision");
  await page.getByText("Withdraw publication", { exact: true }).click();
  await fill("Withdrawal reason", "Review complete");
  await click("Confirm withdrawal");
  await text("No published revision.");
  await link("Back to group");
  await heading("Colour plan");
  await page.getByText("Rename group", { exact: true }).click();
  await fill("Group title", "Team colour plan");
  await click("Save group title");
  await heading("Team colour plan");
  await link("Back to project");
  await page.getByText("Creative files", { exact: true }).click();
  await page
    .getByLabel("Creative file type", { exact: true })
    .selectOption("flow");
  await fill("Creative file name", "Arrival board");
  await click("Create group");
  await link("Arrival board · Edit storyboard");
  await click("Add shot");
  await fill("Panel caption", "Open gate");
  await fill("Duration in frames", "36");
  await click("Set timing");
  await text("Panel 1 · 00:00:01:12");
  await click("Save revision");
  await page
    .getByLabel("Saved source", { exact: true })
    .selectOption({ index: 2 });
  await page.getByLabel("Link to", { exact: true }).selectOption("range");
  await page.getByText("Schedule shooting call", { exact: true }).click();
  await fill("Shoot day", "2027-01-06");
  await click("Review shooting call");
  await click("Publish shooting call");
  await text("1 · 2027-01-06 · 9:00a Asia/Dhaka · 60 min · Open gate");
  await page.getByText("Move or cancel call", { exact: true }).click();
  await click("Cancel shooting call");
  await click("Confirm cancellation");
  await text("No scheduled calls.");
  await page.getByText("Project references", { exact: true }).click();
  await page
    .getByLabel("Reference target", { exact: true })
    .selectOption({ index: 1 });
  await fill("Reference caption", "Check opening");
  await click("Add reference");
  await text("Check opening");
  await fill("Edit reference caption", "Gate continuity");
  await click("Save caption");
  await text("Gate continuity");
  await click("Remove reference");
  await click("Confirm unlink");
  await text("No project references.");
  await page.getByText("Work from this source", { exact: true }).click();
  await page.getByLabel("New task owner", { exact: true }).selectOption("");
  await fill("New task title", "Paint front gate");
  await click("Review work link");
  await heading("Review source work");
  await click("Confirm work link");
  await text("Synchronized task");
  await text("Preserved fields · title");
  await click("Review unlink");
  await click("Confirm work link");
  await text("No linked work.");
  await fill("First frame", "3");
  await fill("Last frame", "9");
  await page.getByLabel("Loop selection", { exact: true }).check();
  await click("Create selection link");
  await heading("Saved panel selection");
  await text("Original frames 3–9 · 24 fps · Loop");
  await page.reload();
  await text("Open gate");
  await link("Open storyboard");
  await heading("Arrival board");
  await link("Admin");
  await link("Service status");
  await heading("Service status");
  await text("Logical archive snapshot");
  await text("WAL archiving");
  await text("Awaiting measurements");
  await text("Media and model worker");
  await click("Check verification issues");
  await text("No verification issues.");
  await text("No contact recorded");
  await link("Users");
  await link("Access history");
  await heading("Access history");
  await fill("Event name", "confirmProject");
  await click("Filter history");
  await text("confirmProject · committed");
  assert.equal(
    await page.getByRole("link", { name: "Accounts", exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByText("sendMessage · committed", { exact: true }).count(),
    0,
  );
  await click("Sign out");
  await heading("Sign in");
  await page.goto(base + "/#/Accounts");
  await fill("Username", "example.cash");
  await fill("Password", owner);
  await click("Sign in");
  await heading("Set your password");
  await fill("New password", pass);
  await fill("Confirm password", pass);
  await click("Save and continue");
  await heading("Accounts");
  await click("New entry");
  await fill("Category", "Stationery");
  await fill("Description", "Synthetic paper");
  await fill("Amount (BDT)", "107.30");
  await click("Post entry");
  await text("Balance · BDT 107.30");
  await click("Export CSV");
  await fill("Current password", pass);
  await click("Prepare export");
  await text("Export queued");
  await click("Void entry 1");
  await fill("Reason", "Wrong amount");
  await fill("Current password", pass);
  await click("Confirm void");
  await text("Balance · BDT 0.00");
  await text("Voided · Wrong amount");
  await click("Sign out");
  await heading("Sign in");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
