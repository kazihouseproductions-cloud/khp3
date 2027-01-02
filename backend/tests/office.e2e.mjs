import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.argv[2];
const [name, admin, artist, person, project, secret] = JSON.parse(
  readFileSync(0, "utf8"),
);
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
const errors = [];
try {
  async function open(value, path) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    await ctx.addCookies([
      {
        name,
        value,
        url: base,
        secure: true,
        httpOnly: true,
        sameSite: "Strict",
      },
    ]);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(18000);
    await page.goto(base + "/#/" + path);
    return page;
  }
  const page = await open(admin, "Expenses/" + project);
  const fill = (label, value) =>
    page.getByLabel(label, { exact: true }).fill(value);
  const click = (text) => page.getByText(text, { exact: true }).click();
  await click("Estimate an image area");
  await page.getByLabel("Image or saved area").selectOption({ index: 1 });
  await page.getByAltText("Estimate source").waitFor();
  const surface = page.getByAltText("Estimate source").locator("..");
  await surface.scrollIntoViewIfNeeded();
  const rect = await surface.boundingBox();
  const mark = (x, y) =>
    page.mouse.move(rect.x + x * rect.width, rect.y + y * rect.height, {
      steps: 4,
    });
  await mark(0.1, 0.1);
  await page.mouse.down();
  await mark(0.4, 0.3);
  await page.mouse.up();
  for (const [key, percent] of [
    ["x", 10],
    ["y", 10],
    ["width", 30],
    ["height", 20],
  ]) {
    const actual = await page
      .getByLabel(key + " (%)", { exact: true })
      .inputValue();
    assert(Math.abs(Number(actual) - percent) < 1, key + " was " + actual);
  }
  await fill("Area name", "Left corner");
  await page.getByLabel("Area estimate unit").selectOption("hour");
  await fill("Area quantity", "2");
  await fill("BDT per area unit", "12");
  await page
    .getByRole("textbox", { name: "Reason", exact: true })
    .fill("Paint corner");
  await click("Save area estimate");
  assert.deepEqual(
    await page
      .locator("input:invalid:visible,select:invalid:visible")
      .evaluateAll((items) => items.map((x) => x.name)),
    [],
  );
  await page.getByText(/Left corner · Image version/).waitFor();
  await page.goto(base + "/#/Members");
  await page.getByLabel("Compare Illustrator", { exact: true }).check();
  await page.getByLabel("Compare Artist", { exact: true }).check();
  await click("Compare delivery timing");
  await click("Export comparison workbook");
  await click("Review export");
  await fill("Current password", secret);
  await click("Confirm export");
  const link = page.getByRole("link", { name: "Download XLSX" });
  const checkJob = page.getByRole("button", { name: "Check export" });
  for (let i = 0; i < 25 && !(await link.isVisible()); i++) {
    await page.waitForTimeout(400);
    if (await checkJob.isVisible()) await checkJob.click();
  }
  await link.waitFor();
  const book = await page.request.get(
    await link.getAttribute("href").then((x) => new URL(x, base).href),
  );
  assert.equal(book.status(), 200);
  assert.equal((await book.body()).subarray(0, 2).toString(), "PK");
  const staff = await open(artist, "Reports/New");
  await staff.getByLabel("Request details").fill("Equipment check");
  async function attach(summary, name) {
    await staff.getByText(summary, { exact: true }).click();
    await staff.getByLabel("Upload evidence").setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from("Synthetic evidence " + name),
    });
    const check = staff.getByRole("checkbox", { name: "Attach " + name });
    for (let n = 0; n < 30 && !(await check.isVisible()); n++) {
      await staff.waitForTimeout(350);
      const refresh = staff.getByRole("button", { name: "Refresh evidence" });
      if (await refresh.isEnabled()) await refresh.click();
    }
    await check.check();
  }
  await attach("Attach private evidence", "note.txt");
  await staff.getByRole("button", { name: "Check recipient" }).click();
  await staff.getByRole("button", { name: "Submit request" }).click();
  const evidence = staff.getByRole("link", { name: "note.txt" });
  await evidence.waitFor();
  await page.goto(staff.url());
  await page.getByRole("link", { name: "note.txt" }).waitFor();
  await click("Ask for information");
  assert.equal(await page.getByText("Attach reply evidence").count(), 0);
  await fill("Decision or reply", "Can you add the second record?");
  await click("Confirm ask for information");
  await page
    .getByText("Can you add the second record?", { exact: true })
    .waitFor();
  await staff.reload();
  await staff.getByRole("button", { name: "Reply", exact: true }).click();
  await staff.getByLabel("Decision or reply").fill("Second record attached");
  await attach("Attach reply evidence", "second.txt");
  await staff.getByRole("button", { name: "Confirm reply" }).click();
  await staff.getByRole("link", { name: "second.txt" }).waitFor();
  await page.reload();
  const extra = page.getByRole("link", { name: "second.txt" });
  await extra.waitFor();
  const content = await page.request.get(
    new URL(await extra.getAttribute("href"), base).href,
  );
  assert.equal(content.status(), 200);
  assert.equal(await content.text(), "Synthetic evidence second.txt");
  await page.goto(base + "/#/Attendance");
  await page.getByRole("button", { name: "View staff shifts" }).click();
  await page.getByLabel("Check-in office").selectOption("Mayapur");
  const filtered = page.waitForResponse(
    (r) => new URL(r.url()).searchParams.get("office") === "Mayapur",
  );
  await page.getByRole("button", { name: "View staff shifts" }).click();
  assert.equal((await filtered).status(), 200);
  await page
    .getByText("No recorded shifts in this period.", { exact: true })
    .first()
    .waitFor();
  await page.goto(base + "/#/Admin/" + person);
  await click("Employment and reporting");
  await fill("Job title", "Painter");
  await click("Review employment changes");
  await fill("Your current password", secret);
  await click("Confirm changes");
  await click("Employment and reporting");
  assert.equal(await page.getByLabel("Job title").inputValue(), "Painter");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
