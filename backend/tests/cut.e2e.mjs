import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { interruptEditor } from "./editor-recovery.e2e.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const url = process.argv[2];
const [doc, name, editor, viewer, last] = JSON.parse(readFileSync(0, "utf-8"));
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
    if (value === editor) reopen = await interruptEditor(page);
    page.setDefaultTimeout(15000);
    await page.goto(url + "/#/Cuts/" + doc);
    return page;
  }
  const page = await join(editor);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Saved · 6", { exact: true }).waitFor();
  // Delay the actual final media response without replacing its bytes.
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let requested = false;
  await page.route("**/sections/" + last + "/content", async (route) => {
    requested = true;
    await gate;
    await route.continue();
  });
  await click("Preview saved cut");
  await page.getByText(/Playing · Frame/).waitFor();
  await click("Unmute preview");
  await click("Mute preview");
  const pixels = () =>
    page.locator("canvas").evaluate((el) => {
      const ctx = el.getContext("2d");
      return [24, 72].map((x) =>
        Array.from(ctx.getImageData(x, 32, 1, 1).data),
      );
    });
  const [l, r] = await pixels();
  assert(l[1] > 220 && r[0] > 220);
  await click("Prepare ahead");
  await page.getByText(/NAS · 120 of 120 frames · ready/).waitFor();
  await page.getByText(/Buffering .*Frame 95/).waitFor();
  assert(requested);
  assert((await pixels())[0][1] > 220);
  release();
  await page.getByText(/Ended · Frame 119/).waitFor();
  assert((await pixels()).every((p) => p[2] > 220));
  await page.getByText("Entire sequence in memory", { exact: true }).waitFor();
  let permit;
  const authorization = new Promise((resolve) => {
    permit = resolve;
  });
  await page.route("**/sections/*/content", async (route) => {
    if (route.request().method() === "HEAD") await authorization;
    await route.continue();
  });
  const media = [];
  page.on("request", (r) => {
    if (r.url().includes("/sections/") && r.url().endsWith("/content"))
      media.push(r.method());
  });
  await page.getByLabel("Go to frame").fill("95");
  await click("Seek");
  await page.getByText(/Loading requested frame/).waitFor();
  assert.equal(
    await page.getByRole("button", { name: /^Review frame / }).count(),
    0,
  );
  permit();
  await page.getByText(/Paused · Frame 95/).waitFor();
  assert(media.includes("HEAD"));
  assert(!media.includes("GET"));
  assert((await pixels())[0][1] > 220);
  await click("Review frame 95");
  await page.getByLabel("Review target").selectOption({ index: 2 });
  await page.getByLabel("Feedback category").selectOption("correction");
  await page
    .getByLabel("Frame feedback", { exact: true })
    .fill("Check last green frame");
  await click("Save private feedback");
  await page.getByText(/Private draft · Source frame 95/).waitFor();
  await page.getByText("Review publication", { exact: true }).click();
  await page.getByLabel("Delivery", { exact: true }).selectOption("task");
  await click("Publish feedback");
  await page.getByText(/task · pending/).waitFor();
  await click("Dispatch now");
  await page.getByRole("link", { name: "Open correction task" }).waitFor();
  await page
    .getByLabel("Feedback reply", { exact: true })
    .fill("Review posted");
  await click("Reply to feedback");
  await page.getByText(/Editor · Review posted/).waitFor();
  await click("Clear tab copy");
  await page.getByText(/Full sequence prepared on NAS · Streaming/).waitFor();
  await page.getByLabel("Go to frame").fill("97");
  await click("Seek");
  await page.getByText(/Paused · Frame 97/).waitFor();
  assert(media.includes("GET"));
  await click("Close preview");
  // Simulate a denied cache recheck after a successful prepare. Backend RLS
  // and actual policy revocation are exercised independently in test_playback.
  await click("Preview saved cut");
  await page.getByText(/Playing · Frame/).waitFor();
  await click("Prepare ahead");
  await page.getByText("Entire sequence in memory", { exact: true }).waitFor();
  await page.route("**/sections/*/content", (route) =>
    route.request().method() === "HEAD"
      ? route.fulfill({ status: 403 })
      : route.continue(),
  );
  await page.getByLabel("Go to frame").fill("10");
  await click("Seek");
  await page.getByText("Stopped", { exact: true }).waitFor();
  assert(
    (await pixels()).every((p) => p.slice(0, 3).every((value) => value === 0)),
  );
  assert.equal(
    await page.getByText("Entire sequence in memory", { exact: true }).count(),
    0,
  );
  await click("Close preview");
  const peer = await join(viewer);
  await peer.getByText("View only · 6", { exact: true }).waitFor();
  await peer.getByText(/Frame feedback · Revision/).click();
  await peer.getByText("Check last green frame", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Hide clip" }).first().click();
  await peer.getByText("View only · 7", { exact: true }).waitFor();
  await page.getByLabel("Clip name").fill("Third");
  await click("Add clip");
  await page.getByText("Saved · 8", { exact: true }).waitFor();
  const movies = page.getByLabel("Project movie");
  await movies.last().selectOption({ index: 1 });
  await click("Add take");
  await page.getByText("Saved · 9", { exact: true }).waitFor();
  await peer.getByText("View only · 9", { exact: true }).waitFor();
  await click("Save revision");
  await page.getByText(/Revision .* · 9 edits/).waitFor();
  await page.getByText("Saved · 9", { exact: true }).waitFor();
  await page.getByLabel("Also here").waitFor();
  const drag = page.getByRole("button", { name: "Drag clip start" }).first();
  await drag.hover();
  const rect = await drag.boundingBox();
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width / 2 + 32,
    rect.y + rect.height / 2,
    { steps: 5 },
  );
  await page.mouse.up();
  await peer.getByText("View only · 10", { exact: true }).waitFor();
  await peer.getByRole("heading", { name: /Frame 8 · Hidden/ }).waitFor();
  await reopen(
    "cut",
    async () => {
      await click("Show clip");
      await page.getByLabel("Clip name").fill("Offline title");
      await click("Add clip");
    },
    2,
  );
  await peer.getByText("View only · 12", { exact: true }).waitFor();
  await peer
    .getByRole("heading", { name: /Offline title · Track 1/ })
    .waitFor();
  await peer
    .getByRole("heading", { name: /^upper · Track 2 · Frame 8$/ })
    .waitFor();
} finally {
  await browser.close();
}
