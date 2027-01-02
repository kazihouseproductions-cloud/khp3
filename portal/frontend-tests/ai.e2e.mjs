// Synthetic static demo only. No live server or provider credentials required.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createDemo } from "../browser-demo.mjs";
import { mediaTable } from "../studio/records.mjs";
import { embedded, shell } from "../studio/http.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const output = process.env.PORTAL_BUILD;
assert.ok(
  output,
  "Set PORTAL_BUILD to a separate --web-demo output directory.",
);
const demo = createDemo(),
  files = mediaTable(demo.files);
const origin = "https://portal.test/";
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 860 },
  });
  const errors = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(1);
    if (url.origin + "/" !== origin || path.startsWith("ai/")) {
      errors.push(url.origin + "/ unexpected request");
      return route.abort();
    }
    const send = (path) => route.fulfill({ path: resolve(path) });
    if (!path) return send("portal/index.html");
    if (path === "studio" || path === "writer" || path === "flow")
      return route.fulfill({
        contentType: "text/html",
        body: path === "studio" ? shell : embedded(path),
      });
    if (path === "demo-assets.json") return route.fulfill({ json: {} });
    if (/^(main|studio|flow|writer)\.(js|css)$/.test(path))
      return send(resolve(output, path));
    if (path === "studio-theme.css") return send("portal/studio/theme.css");
    if (path === "inter.woff2" || path === "fonts/InterVariable.woff2")
      return send("portal/media/files/inter-latin-wght-normal.woff2");
    if (/^type\/[\w./-]+\.woff2$/.test(path))
      return send("portal/studio/source/modules/" + path);
    if (/^[a-z0-9-]+\.(jpg|png)$/.test(path))
      return send("portal/media/" + path);
    const ref = files.get(url.pathname);
    if (ref)
      return send(
        "portal/media/" +
          demo.files.find((f) => f.id === ref.id).versions[ref.version - 1].src,
      );
    return route.fulfill({ status: 204 });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9500);
  const visit = (path, user = "th") =>
    page.goto(origin + "?as=" + user + "#/" + path);
  const button = (s, container = page) =>
    container.getByRole("button", { name: s, exact: true });
  const dialog = page.locator("dialog.aiPanel"),
    click = (s) => button(s, dialog).click();
  const field = (label) => dialog.getByLabel(label, { exact: true });
  const wait = (text) =>
    dialog.getByText(text, { exact: true }).first().waitFor();
  const write = async (q) => {
    await field("Ask a question").fill(q);
    await click("Send question");
  };
  await visit("Projects/head/Task/t0");
  await button("Ask about this task").click();
  await click("Who owns this task?");
  await dialog.locator(".aiSource button").waitFor();
  assert.match(await dialog.innerText(), /Nadia Tariq/);
  assert.equal(await field("Assistant project").count(), 0);
  assert.equal(
    await dialog.locator(".aiScope").innerText(),
    "Alif / Prop / Head",
  );
  await click("Reassign task");
  await dialog.getByRole("combobox", { name: "Assignee" }).fill("Samiul");
  await dialog.getByRole("combobox", { name: "Assignee" }).press("Enter");
  await click("Review");
  await button("Confirm assignment", dialog).waitFor();
  await click("Cancel");
  await click("Reassign task");
  await dialog.getByRole("combobox", { name: "Assignee" }).fill("Samiul");
  await dialog.getByRole("combobox", { name: "Assignee" }).press("Enter");
  await click("Review");
  await click("Confirm assignment");
  await wait("Assignment updated");
  await click("Create task");
  await field("Title").fill("Prepare studio sample");
  await click("Review");
  await click("Edit");
  await field("Title").fill("Prepare updated sample");
  await click("Review");
  await wait("Prepare updated sample");
  // Simulate a lost reply after the demo transaction committed. Both clicks
  // target the original review. Only the receipt lookup can prove success.
  await page.evaluate(() => {
    const read = Response.prototype.json;
    Response.prototype.json = async function () {
      const value = await read.call(this);
      if (value?.receipt?.intent === "create") {
        Response.prototype.json = read;
        throw Error("Simulated lost response");
      }
      return value;
    };
  });
  await button("Create task", dialog).dblclick();
  await wait("Task created");
  await button("Open task", dialog).last().click();
  await page
    .locator("h1")
    .filter({ hasText: "Prepare updated sample" })
    .waitFor();
  await page.goBack();
  await dialog.waitFor();
  await write("Show the Dream Stage project brief");
  await dialog.locator(".aiScope").filter({ hasText: "Dream Stage" }).waitFor();
  await dialog.locator(".aiSource button").first().waitFor();
  assert.doesNotMatch(
    await dialog.innerText(),
    /Nadia Tariq|Prepare updated sample/,
  );
  await write("Remember that I prefer overdue tasks first");
  await click("Review");
  await click("Save");
  await dialog.locator(".aiMemory").waitFor();
  await wait("I prefer overdue tasks first");
  await click("Edit");
  await dialog
    .getByRole("textbox", { name: "Wording" })
    .fill("Prefer a short summary");
  await click("Review");
  await wait("Previous");
  await click("Save");
  await dialog.locator(".aiMemory").waitFor();
  await wait("Prefer a short summary");
  await page.reload();
  await button("KHP Chatbot").click();
  await click("Assistant options");
  await click("AI memory");
  await wait("Prefer a short summary");
  await click("Forget");
  await wait("Forget this entry?");
  await click("Forget");
  await wait("No saved entries.");
  await click("Back to chat");
  await click("Assistant options");
  await click("Project memory");
  await click("Add decision");
  await dialog
    .getByRole("textbox", { name: "Wording" })
    .fill("Use the approved palette");
  await click("Review");
  await click("Save");
  await dialog.locator(".aiMemory").waitFor();
  await wait("Use the approved palette");
  await click("Back to chat");
  await click("Assistant options");
  await click("Delete chat");
  await click("Delete chat");
  await button("Who owns this task?", dialog).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    await button("KHP Chatbot").evaluate((el) => el === document.activeElement),
    true,
  );
  console.log(
    "PASS Scoped task answers, review, cancellation, receipt recovery, personal and project memory",
  );
  await page.setViewportSize({ width: 390, height: 790 });
  await visit("My%20tasks");
  await page.locator("nav button").filter({ hasText: "More" }).click();
  await button("KHP Chatbot").click();
  assert.ok(await field("Ask a question").isEnabled());
  // Release a stale question only after the user has changed projects.
  await page.evaluate(() => {
    const read = Response.prototype.json;
    Response.prototype.json = async function () {
      const data = await read.call(this);
      if (data?.answer && data.checkedAt) {
        Response.prototype.json = read;
        await new Promise((resolve) => {
          window.releaseQuestion = resolve;
        });
      }
      return data;
    };
  });
  await write("Show the Dream Stage project brief");
  await page.waitForFunction(() => !!window.releaseQuestion);
  await click("Clear project context");
  await page.evaluate(() => window.releaseQuestion());
  assert.equal(await dialog.locator(".aiEntry").count(), 0);
  await write("Show my active tasks in Head");
  await dialog.locator(".aiSource button").first().waitFor();
  await field("Ask a question").fill("A follow up");
  assert.ok(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth));
  await dialog.locator(".aiSource button").first().click();
  await page.waitForURL(/Projects\/head\/Task/);
  await page.goBack();
  await dialog.waitFor();
  assert.equal(await field("Ask a question").inputValue(), "A follow up");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  console.log("PASS Phone prompt context and task citation return with draft");
  await page.setViewportSize({ width: 1360, height: 860 });
  const host = page.frameLocator("iframe.khEditor");
  const w = host.frameLocator('iframe[src*="writer"]');
  const gen = w.locator(".pm-generate");
  const addNote = async (label) => {
    await button("Note", w).click();
    const text = w.getByLabel("Note text", { exact: true });
    await text.fill(label);
    await text.press("Enter");
  };
  // Exercise the directory link. A Cutroom stores its Freeform board inside
  // the script, independently of individual project Mood board files.
  await visit("Cutroom/p:head");
  await button("Add new Cutroom").click();
  await page.getByLabel("Name", { exact: true }).fill("AI sample");
  await button("Create group").click();
  const group = page.getByRole("article", { name: "AI sample · Cutroom" });
  const href = await group
    .getByRole("link", { name: "Mood board" })
    .getAttribute("href");
  assert.match(href, /#\/Cutroom\/head\//);
  await page.goto(href);
  await button("Generate image", w).waitFor();
  await addNote("Bronze lamp at dusk");
  await button("Generate image", w).click();
  await button("Choose notes", gen).click();
  await gen.getByLabel("Bronze lamp at dusk", { exact: true }).check();
  await button("Choose notes", gen).click();
  assert.equal(await gen.locator("output").textContent(), "Bronze lamp at dusk");
  await button("Generate", gen).click();
  await gen.locator("img").waitFor();
  await page.reload();
  await gen.locator("img").waitFor();
  assert.equal(await gen.locator("img").getAttribute("src"), "/alif.jpg?sample");
  console.log("PASS Project Cutroom Mood board creation, generation and reload");
  await visit("Moodboard/head/b1");
  await button("Generate image", w).waitFor();
  assert.equal(await gen.count(), 0);
  await button("KHP Chatbot", host).click();
  assert.match(
    await dialog.locator(".aiSelection").innerText(),
    /Head studies/,
  );
  await click("Close assistant");
  for (const label of ["Blue river", "Yellow flowers"]) await addNote(label);
  await button("Generate image", w).click();
  assert.ok(await button("Generate", gen).isDisabled());
  await button("Choose notes", gen).click();
  for (const label of ["Blue river", "Yellow flowers"])
    await gen.getByLabel(label, { exact: true }).check();
  await button("Move input 2 up", gen).click();
  await button("Choose notes", gen).click();
  assert.equal(
    await gen.locator("output").textContent(),
    "Yellow flowers\n\nBlue river",
  );
  await button("Generate", gen).click();
  await gen.getByText("Generating", { exact: true }).waitFor();
  await page.reload();
  await gen.getByText("Ready", { exact: true }).waitFor();
  await gen.locator("img").waitFor();
  assert.equal(
    await gen.locator("img").getAttribute("src"),
    "/alif.jpg?sample",
  );
  await button("Edit board note", w).filter({ hasText: "Blue river" }).click();
  await w
    .locator(".pm-text-edit[aria-label='Board note']")
    .fill("Wide blue river");
  await w.getByLabel("Board note", { exact: true }).press("Escape");
  await gen.getByText("Inputs changed", { exact: true }).waitFor();
  // An attachment failure must reuse the completed job after recovery.
  const studio = page
    .frames()
    .find((f) => new URL(f.url()).pathname === "/studio");
  await studio.evaluate(() => {
    const api = window.qStudio.moodAI;
    const image = api.image;
    api.image = async (ref) => {
      if (ref.version === 2) {
        api.image = image;
        throw Error("Simulated attachment failure");
      }
      return image(ref);
    };
  });
  await button("Regenerate", gen).click();
  await gen.getByText("Generating", { exact: true }).waitFor();
  await gen.getByText("Ready", { exact: true }).waitFor();
  await gen.getByText(/Bring this board up to date/).waitFor();
  await button("Attach saved image", gen).click();
  await button("Regenerate", gen).waitFor();
  await button("Versions", gen).click();
  assert.equal(
    await gen.getByLabel("Image version").locator("option").count(),
    2,
  );
  await button("Regenerate", gen).click();
  await gen.getByText("Generating", { exact: true }).waitFor();
  await button("Edit board note", w)
    .filter({ hasText: "Yellow flowers" })
    .click();
  await w.locator(".pm-text-edit[aria-label='Board note']").fill("Red flowers");
  await w.getByLabel("Board note", { exact: true }).press("Escape");
  await button("Keep in project files", gen).waitFor();
  assert.ok(await button("Attach saved image", gen).isDisabled());
  assert.equal(
    await gen.getByLabel("Image version").locator("option").count(),
    2,
  );
  await button("Keep in project files", gen).click();
  assert.deepEqual(errors, []);
  console.log(
    "PASS Linked editor context, ordered prompt, reload, attachment retry and input changes during generation",
  );
} finally {
  await browser.close();
}
