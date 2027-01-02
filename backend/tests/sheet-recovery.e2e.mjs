import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const url = process.argv[2];
const [sheet, name, author, peer] = JSON.parse(readFileSync(0, "utf-8"));
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cookie = (value) =>
    ctx.addCookies([
      { name, value, url, secure: true, httpOnly: true, sameSite: "Strict" },
    ]);
  const path = url + "/#/Sheets/" + sheet;
  const cell = (name) => page.getByRole("textbox", { name, exact: true });
  const text = (value) =>
    page.getByText(value, { exact: true }).first().waitFor();
  const recover = page.getByRole("button", {
    name: "Recover sheet edits",
    exact: true,
  });
  let disconnect,
    drop = false,
    confirm;
  const committed = new Promise((resolve) => {
    confirm = resolve;
  });
  const submitted = [];
  await page.routeWebSocket("**/api/v1/live", (socket) => {
    const server = socket.connectToServer();
    disconnect = async () => {
      await socket.close({ code: 1011 });
      await server.close();
    };
    socket.onMessage((data) => {
      const message = JSON.parse(data);
      if (message.type === "change") submitted.push(message.changeId);
      server.send(data);
    });
    server.onMessage((data) => {
      if (drop) {
        if (JSON.parse(data).type === "accepted") confirm();
        return;
      }
      socket.send(data);
    });
  });
  await cookie(author);
  await page.goto(path);
  await text("Saved · 0");
  await text("Offline editing available");
  await ctx.setOffline(true);
  await disconnect();
  await page.getByText(/^Offline · Last synced/).waitFor();
  await page.getByText("Reconnecting to verify access…").waitFor();
  assert.equal(
    await page.getByRole("navigation", { name: "Workspace" }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "Save revision" }).count(),
    0,
  );
  await cell("A1").fill("Offline drawing");
  await text("Offline · 1 on this device · Not saved to NAS");
  await cell("B1").fill("Second cell");
  await text("Offline · 2 on this device · Not saved to NAS");
  assert.equal(submitted.length, 0);
  await page.goto("about:blank");
  await ctx.setOffline(false);
  await cookie(peer);
  await page.goto(path);
  await text("Saved · 0");
  await text("Offline editing available");
  assert.equal(await recover.count(), 0);
  assert.equal(await cell("A1").inputValue(), "");
  await page.goto("about:blank");
  await cookie(author);
  await page.goto(path);
  await recover.click();
  await text("Saved · 2");
  assert.equal(await cell("A1").inputValue(), "Offline drawing");
  assert.equal(await cell("B1").inputValue(), "Second cell");
  await recover.waitFor({ state: "detached" });
  drop = true;
  await cell("C1").fill("Uncertain reply");
  let timer;
  try {
    await Promise.race([
      committed,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Missing server acknowledgement")),
          15000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  await page.goto("about:blank");
  drop = false;
  await page.goto(path);
  await text("Saved · 3");
  await recover.click();
  await text("All recovered edits were confirmed by the NAS.");
  await text("Saved · 3");
  await recover.waitFor({ state: "detached" });
  assert.equal(await cell("C1").inputValue(), "Uncertain reply");
  assert.equal(submitted.length, 4);
  assert.equal(submitted[2], submitted[3]);
  await page.reload();
  await text("Saved · 3");
  await text("Offline editing available");
  assert.equal(await recover.count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
