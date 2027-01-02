import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const url = process.argv[2];
const [task, chat, name, artist, peer] = JSON.parse(readFileSync(0, "utf-8"));
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const cookie = (value) =>
    context.addCookies([
      { name, value, url, secure: true, httpOnly: true, sameSite: "Strict" },
    ]);
  let writes = 0;
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (
      req.method() === "PATCH" ||
      (req.method() === "POST" && req.url().endsWith("/messages"))
    )
      writes++;
    if (req.url().endsWith("/device-journal")) {
      const fields = Object.keys(req.postDataJSON());
      assert(
        fields.every((k) =>
          ["kind", "target_id", "instance_id", "wrapped"].includes(k),
        ),
      );
    }
  });
  const text = (label) =>
    page.getByText(label, { exact: true }).first().waitFor();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const visit = async (path) => {
    const key = page.waitForResponse(
      (r) => r.url().endsWith("/device-journal") && r.status() === 200,
    );
    await page.goto(url + "/#/" + path);
    await key;
  };
  await cookie(artist);
  await visit("Tasks/" + task);
  await context.setOffline(true);
  await page.getByLabel("Title", { exact: true }).fill("Offline sky");
  await text("Saved on this device · not submitted");
  await button("Save changes").click();
  assert.equal(writes, 0);
  const records = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open("khp3-pending");
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const req = opening.result
            .transaction("edits")
            .objectStore("edits")
            .getAll();
          req.onsuccess = () =>
            resolve(req.result.map((row) => Object.keys(row).sort()));
          req.onerror = () => reject(req.error);
        };
      }),
  );
  assert.deepEqual(records, [
    ["ciphertext", "id", "iv", "locator", "revision", "wrapped"],
  ]);
  await page.goto("about:blank");
  await context.setOffline(false);
  await cookie(peer);
  await visit("Tasks/" + task);
  await page.getByLabel("Title", { exact: true }).fill("Other draft");
  await text("Saved on this device · not submitted");
  assert.equal(await button("Review device draft").count(), 0);
  await page.goto("about:blank");
  await cookie(artist);
  await visit("Tasks/" + task);
  await button("Review device draft").click();
  await page
    .getByText(/Offline sky/)
    .first()
    .waitFor();
  assert.equal(writes, 0);
  await button("Submit device changes").click();
  await page
    .getByRole("heading", { name: "Offline sky", exact: true })
    .waitFor();
  assert.equal(writes, 1);
  const original = await context.newPage();
  original.setDefaultTimeout(15000);
  await original.goto(url + "/#/Messages/" + chat);
  await original.getByLabel("Message", { exact: true }).fill("New timing");
  await original
    .getByText("Saved on this device · not submitted", { exact: true })
    .waitFor();
  await visit("Messages/" + chat);
  await button("Review device draft").click();
  await text("New timing");
  await page
    .getByText(/^Send to /)
    .first()
    .waitFor();
  assert.equal(writes, 1);
  const path = "**/conversations/*/messages";
  let requestId;
  await page.route(path, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    requestId = route.request().headers()["x-request-id"];
    const reply = await route.fetch();
    assert.equal(reply.status(), 201);
    await route.abort();
  });
  await button("Send device draft").click();
  await page.getByText(/^Unable to confirm the draft/).waitFor();
  await page.reload();
  await button("Review device draft").click();
  await text("The earlier submission was confirmed.");
  assert.equal(writes, 2);
  // A second tab may still have the exact draft open. Its explicit send must
  // have the same command identity. PostgreSQL should still contain one post.
  assert(requestId);
  const replay = original.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/messages"),
  );
  await original.getByRole("button", { name: "Send", exact: true }).click();
  const result = await replay;
  assert.equal(result.request().headers()["x-request-id"], requestId);
  assert.equal(result.status(), 201);
  await original.close();
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", { value: null }),
  );
  await page.reload();
  await page.getByLabel("Message", { exact: true }).fill("Unstored words");
  await text("Unsaved · Only in this tab");
  assert.equal(writes, 2);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
