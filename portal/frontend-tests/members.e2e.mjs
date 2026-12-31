// Run against a separate --web-demo build. Only the in-browser sample data is used.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const output = process.env.PORTAL_BUILD;
assert.ok(output, "Set PORTAL_BUILD to the --web-demo build directory.");
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
  headless: true,
});
const errors = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(4500);
  const origin = "https://portal.test/";
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const file = url.pathname.slice(1);
    if (url.origin + "/" !== origin) return route.abort();
    if (!file) return route.fulfill({ path: resolve("portal/index.html") });
    if (file === "inter.woff2")
      return route.fulfill({
        path: resolve("portal/media/files/inter-latin-wght-normal.woff2"),
      });
    if (file === "demo-assets.json") return route.fulfill({ json: {} });
    if (["main.css", "main.js"].includes(file))
      return route.fulfill({ path: resolve(output, file) });
    return route.fulfill({ status: 204 });
  });
  const visit = async (user, route = "") =>
    page.goto(origin + "?as=" + user + "#/" + route);
  const profile = page.getByRole("heading", {
    name: "Nadia Tariq",
    exact: true,
    level: 1,
  });
  const checkWidth = async () =>
    assert.ok(
      await page.evaluate(() =>
        [document.documentElement, document.querySelector("main")].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
    );
  await visit("lk", "My tasks");
  await page
    .locator("aside")
    .getByRole("button", { name: "Members", exact: true })
    .click();
  await page.getByRole("button", { name: "All departments" }).waitFor();
  await page.getByRole("button", { name: "Animation", exact: true }).click();
  await page
    .getByRole("heading", { name: /Artist/ })
    .first()
    .waitFor();
  await page.getByRole("searchbox", { name: "Search members" }).fill("Nadia");
  await page.locator("main .memberRow[href='#/Members/nt']").click();
  await profile.waitFor();
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.match(await page.locator("main").innerText(), /10 ongoing tasks/i);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /Refine eyelid|Deliver homepage/,
  );
  assert.equal(await page.locator("main .projectLocation a").count(), 0);
  await page.goBack();
  const filter = page.getByRole("searchbox", { name: "Search members" });
  await filter.waitFor();
  assert.equal(await filter.inputValue(), "Nadia");
  await page.locator("main .memberRow[href='#/Members/nt']").press("Enter");
  await profile.waitFor();
  await page.getByRole("button", { name: "Message", exact: true }).click();
  await page.waitForURL("**#/Messages/dm:lk:nt");
  const inbox = page.locator(".discussion");
  await inbox.locator("textarea").last().fill("Directory test message");
  await inbox.getByRole("button", { name: "Send", exact: true }).click();
  await inbox.getByText("Directory test message", { exact: true }).waitFor();
  await page.locator("main h2 a[href='#/Members/nt']").click();
  await profile.waitFor();
  await page.setViewportSize({ width: 360, height: 800 });
  await checkWidth();
  await visit("th", "Members");
  await page.getByRole("heading", { name: "Members", exact: true }).waitFor();
  await checkWidth();
  await page.locator("main .memberRow[href='#/Members/nt']").click();
  await profile.waitFor();
  await checkWidth();
  assert.equal(await page.locator(".memberWorkRow").count(), 10);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /Deliver homepage artwork/,
  );
  const task = page
    .locator(".memberWorkRow")
    .filter({ hasText: "Refine eyelid" });
  await task.locator(".projectLocation a").last().click();
  await page.waitForURL("**#/Projects/head");
  await page.locator('.projectTabs .active[data-page="Overview"]').waitFor();
  await page.goBack();
  await task.getByRole("button", { name: /Open Head directory/ }).click();
  await page.waitForURL("**#/Projects/head/Directory");
  await page.locator('.projectTabs .active[data-page="Directory"]').waitFor();
  await page.setViewportSize({ width: 1360, height: 900 });
  await visit("th", "Projects");
  await page.locator(".faces a[href='#/Members/nt']").first().click();
  await profile.waitFor();
  await visit("th", "Projects/head/People");
  await page
    .locator(".spLine .spFill")
    .filter({ hasText: "Nadia Tariq" })
    .first()
    .click();
  await page.waitForURL("**#/Members/nt/p:head");
  await profile.waitFor();
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await visit("th", "Divisions/Animation/People");
  await page
    .locator(".spLine .memberPhoto[href='#/Members/nt/d:Animation']")
    .first()
    .click();
  await profile.waitFor();
  await page.getByRole("heading", { name: "Lead notes" }).waitFor();
  await visit("th", "My tasks");
  const search = page.getByLabel("Search projects, members and work");
  await search.fill("Nadia Tariq");
  await page
    .getByRole("option", { name: /Nadia Tariq.*Member/ })
    .first()
    .waitFor();
  await search.press("Enter");
  await profile.waitFor();
  await page
    .locator(".memberWorkRow")
    .filter({ hasText: "Refine eyelid" })
    .getByRole("button", { name: "Refine eyelid blink animation" })
    .click();
  await page.waitForURL("**#/Projects/head/Task/**");
  await page
    .locator(".metaList .memberPhoto[href='#/Members/nt']")
    .first()
    .click();
  await profile.waitFor();
  await visit("nt", "Messages/dm:lk:nt");
  await page
    .locator(".directChannel .memberPhoto[href='#/Members/lk']")
    .click();
  await page.getByRole("heading", { name: "Lina Karim", level: 1 }).waitFor();
  await page.goBack();
  await page
    .locator(".post")
    .filter({ hasText: "Directory test message" })
    .locator("strong a[href='#/Members/lk']")
    .click();
  await page.getByRole("heading", { name: "Lina Karim", level: 1 }).waitFor();
  const changeStaff = async (key, label, value) => {
    await visit("th", "Admin/Users/" + key);
    await page.locator("main").getByLabel(label).selectOption(value);
    await page
      .getByRole("button", { name: "Review changes", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirm changes", exact: true })
      .click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
  };
  await changeStaff("si", "Access role", "supervisor");
  await changeStaff("lk", "Reports to", "si");
  await visit("si", "Members/lk");
  await page.getByRole("heading", { name: "Lina Karim", level: 1 }).waitFor();
  assert.equal(await page.locator(".memberWorkRow").count(), 4);
  await page
    .locator(".memberWorkRow a[href='#/Projects/paint']")
    .first()
    .click();
  await page.waitForURL("**#/Projects/paint");
  await page.locator('.projectTabs .active[data-page="Overview"]').waitFor();
  await changeStaff("lk", "Reports to", "aa");
  await visit("si", "Members/lk");
  await page.getByRole("heading", { name: "Lina Karim", level: 1 }).waitFor();
  assert.equal(await page.locator(".memberWorkRow").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Members, department filters, private and visible tasks, profiles, direct messages, project links, supervisor grants, revocation and narrow screens passed.",
  );
} finally {
  await browser.close();
}
