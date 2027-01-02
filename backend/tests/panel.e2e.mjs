import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { interruptEditor } from "./editor-recovery.e2e.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const url = process.argv[2];
const [doc, name, artist, peer] = JSON.parse(readFileSync(0, "utf-8"));
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  let reopen;
  async function join(value) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    await ctx.addCookies([
      { name, value, url, secure: true, httpOnly: true, sameSite: "Strict" },
    ]);
    const page = await ctx.newPage();
    if (value === artist) reopen = await interruptEditor(page);
    page.setDefaultTimeout(12000);
    await page.goto(url + "/#/Stories/" + doc);
    await page.getByText("Saved · 1", { exact: true }).waitFor();
    await page
      .getByLabel("Saved source", { exact: true })
      .selectOption({ index: 2 });
    return page;
  }
  const a = await join(artist),
    b = await join(peer);
  await a.getByLabel("Project image").selectOption({ index: 1 });
  await a.getByRole("button", { name: "Place on panel" }).click();
  for (const page of [a, b]) {
    await page.getByText("Saved · 2", { exact: true }).waitFor();
    await page.getByText("Panel image", { exact: true }).click();
    const image = page.getByRole("img", { name: "Storyboard panel" });
    await image.waitFor();
    assert.deepEqual(
      await image.evaluate(async (el) => {
        await el.decode();
        return [el.naturalWidth, el.naturalHeight];
      }),
      [4, 4],
    );
  }
  assert.equal(await b.getByLabel("Project image").count(), 0);
  await a.getByRole("button", { name: "Save revision", exact: true }).click();
  await a.getByText(/Revision .* · 2 edits/).waitFor();
  await b.reload();
  await b
    .getByLabel("Saved source", { exact: true })
    .selectOption({ index: 2 });
  await b.getByText(/Saved panel image · Panel.png/).waitFor();
  await a.getByLabel("Also here").waitFor();
  async function drag(label, dx) {
    const target = a.getByRole("button", { name: label, exact: true }).first();
    await target.hover();
    const rect = await target.boundingBox();
    await a.mouse.down();
    await a.mouse.move(rect.x + rect.width / 2 + dx, rect.y + rect.height / 2, {
      steps: 4,
    });
    await a.mouse.up();
  }
  await drag("Drag panel duration", 24);
  await a.getByText("Saved · 3", { exact: true }).waitFor();
  assert.equal(
    await a.getByLabel("Duration in frames").first().inputValue(),
    "30",
  );
  await a
    .getByRole("button", { name: "Add panel", exact: true })
    .first()
    .click();
  await a.getByText("Saved · 4", { exact: true }).waitFor();
  await drag("Drag panel order", 36);
  await a.getByText("Saved · 5", { exact: true }).waitFor();
  assert.equal(
    await a.getByLabel("Duration in frames").nth(1).inputValue(),
    "30",
  );
  await b.getByText(/^(Saved|View only) · 5$/).waitFor();
  await reopen(
    "story",
    async () => {
      await a.getByLabel("Shot description").first().fill("Ferry landing");
      await a.getByLabel("Panel caption").first().fill("Wide shot");
    },
    2,
  );
  await b.getByText(/^(Saved|View only) · 7$/).waitFor();
  assert.equal(
    await b.getByLabel("Shot description").first().inputValue(),
    "Ferry landing",
  );
  assert.equal(
    await b.getByLabel("Panel caption").first().inputValue(),
    "Wide shot",
  );
} finally {
  await browser.close();
}
