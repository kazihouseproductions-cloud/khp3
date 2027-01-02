import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const url = process.argv[2];
let offline;
const [doc, name, artist, peer] = JSON.parse(readFileSync(0, "utf8"));
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  async function join(value) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    await ctx.addCookies([
      { name, value, url, secure: true, httpOnly: true, sameSite: "Strict" },
    ]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(16000);
    if (value === peer)
      await page.routeWebSocket("**/api/v1/live", (socket) => {
        const server = socket.connectToServer();
        offline = async () => {
          await ctx.setOffline(true);
          await socket.close({ code: 1011 });
          await server.close();
        };
      });
    await page.goto(url + "/#/Documents/" + doc);
    await page.getByText("Mood Board · Saved · 0", { exact: true }).waitFor();
    return page;
  }
  const a = await join(artist),
    b = await join(peer);
  await a.getByLabel("Text note", { exact: true }).fill("Quiet room");
  await a.getByRole("button", { name: "Add note" }).click();
  await b.getByText("Mood Board · Saved · 1", { exact: true }).waitFor();
  await b.getByRole("button", { name: "Add generator" }).click();
  await a.getByText("Mood Board · Saved · 2", { exact: true }).waitFor();
  const button = a.getByRole("button", { name: "Generate", exact: true });
  assert(await button.isDisabled());
  await a.getByText("Connect inputs (0)", { exact: true }).click();
  await a.getByRole("checkbox", { name: "Quiet room" }).check();
  await a.getByText("Mood Board · Saved · 3", { exact: true }).waitFor();
  await button.click();
  for (const page of [a, b]) {
    await page.getByText("Mood Board · Saved · 4", { exact: true }).waitFor();
    const img = page.getByRole("img", { name: "Board artwork" });
    assert.equal(
      await img.evaluate(async (el) => {
        await el.decode();
        return el.naturalWidth;
      }),
      512,
    );
  }
  assert.equal(
    await b.getByRole("button", { name: "Regenerate", exact: true }).count(),
    0,
  );
  await a.getByRole("button", { name: "Regenerate", exact: true }).waitFor();
  await b.getByLabel("Board note").fill("Morning");
  await b.getByRole("button", { name: "Save note" }).click();
  await a.getByText("Inputs changed", { exact: true }).waitFor();
  await a.getByRole("button", { name: "Save board revision" }).click();
  await a
    .getByRole("button", { name: "Save board revision", disabled: true })
    .waitFor();
  await b.reload();
  await b.getByText("Mood Board · Saved · 5", { exact: true }).waitFor();
  await b.getByRole("img", { name: "Board artwork" }).waitFor();
  async function drag(page) {
    await page.getByLabel("Also here").waitFor();
    await page.getByText("Offline editing available").waitFor();
    const handle = page.getByRole("button", { name: "Drag node" }).first();
    await handle.hover();
    const { x, y, width, height } = await handle.boundingBox();
    assert(await handle.isEnabled());
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 22, y + height / 2 + 40, {
      steps: 4,
    });
  }
  await drag(a);
  assert.match(
    await a
      .getByRole("article")
      .first()
      .evaluate((el) => el.style.transform),
    /^translate/,
  );
  await b
    .getByLabel("Also here")
    .getByText(/moving node 1/)
    .waitFor();
  await drag(b);
  await b.getByText(/Someone else is moving/).waitFor();
  await b.mouse.up();
  await b.getByText(/Proposed change · x/).waitFor();
  await b.getByRole("button", { name: "Dismiss proposal" }).click();
  await a.mouse.up();
  await b.getByText("Mood Board · Saved · 6", { exact: true }).waitFor();
  await b
    .getByLabel("Also here")
    .getByText(/moving node/)
    .waitFor({ state: "hidden" });
  await b.getByText("Offline editing available").waitFor();
  await offline();
  await b.getByText(/Offline · Last synced/).waitFor();
  await b.getByLabel("Board note").fill("Recovered text");
  await b.getByRole("button", { name: "Save note" }).click();
  await b.getByText(/1 on this device/).waitFor();
  assert(await b.getByRole("button", { name: "Save note" }).isDisabled());
  await b.getByLabel("Text note", { exact: true }).fill("Separate note");
  await b.getByRole("button", { name: "Add note" }).click();
  await b.getByText(/2 on this device/).waitFor();
  await b.goto("about:blank");
  await b.context().setOffline(false);
  await b.goto(url + "/#/Documents/" + doc);
  await b.getByRole("button", { name: "Recover mood edits" }).click();
  await a.getByText("Mood Board · Saved · 8", { exact: true }).waitFor();
  assert.equal(
    await a.getByLabel("Board note").first().inputValue(),
    "Recovered text",
  );
  assert.equal(
    await a.getByLabel("Board note").last().inputValue(),
    "Separate note",
  );
} finally {
  await browser.close();
}
