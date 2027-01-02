// Route and layout coverage complements the detailed desk, members and AI tests.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { demoPage } from "./demo-page.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const output = process.env.PORTAL_BUILD;
assert.ok(output, "Set PORTAL_BUILD to an isolated --web-demo build.");
const routes = [
  "My tasks",
  "My tasks/Review",
  "My tasks/Complete",
  "My tasks/Sheet",
  "My tasks/Week",
  "Projects",
  "Projects/head",
  "Taskboard/head",
  ...["Directory", "People", "Tasks", "Files", "Thread", "Projects"].map(
    (tab) => "Projects/head/" + tab,
  ),
  ...[
    "Progress",
    "Breakdown",
    "Shot list",
    "Episodes",
    "Org chart",
    "Gallery",
    "Player",
    "Calendar",
  ].map((tab) => "Projects/head/Production/" + tab),
  "Divisions",
  "Divisions/Animation",
  "Divisions/Animation/People",
  "Divisions/Animation/Work calendar",
  "Members",
  "Members/nt",
  "Messages",
  "Notifications",
  "Calendar",
  "Resources",
  "Resources/Library",
  "Resources/Compare",
  "Resources/Personal boards",
  "Resources/Creative files",
  "Cutroom",
  "Cutroom/General/Files",
  "SceneFlow",
  "SceneFlow/Shared",
  "Canvas",
  "Attendance",
  "Reports",
  "Profile",
  "Profile/My team",
  "Settings",
  ...[
    "Users",
    "Departments",
    "Roles",
    "Access",
    "Reporting",
    "Activity",
    "Supervisor",
  ].map((tab) => "Admin/" + tab),
];
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.setDefaultTimeout(5500);
  const visit = await demoPage(page, output);
  page.on("pageerror", (e) => errors.push(page.url() + " " + e.message));
  for (const width of [1366, 375]) {
    await page.setViewportSize({ width, height: 820 });
    for (const path of routes) {
      await visit("th", path);
      const main = page.locator("main .content").first();
      await main.waitFor();
      const result = await main.evaluate(async (el) => {
        await document.fonts.ready;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        const main = el.closest("main");
        return {
          text: el.innerText.trim().slice(0, 120),
          pageOverflow: document.documentElement.scrollWidth - innerWidth,
          mainOverflow: main.scrollWidth - main.clientWidth,
        };
      });
      if (
        !result.text ||
        result.text.includes("This record is unavailable.") ||
        result.pageOverflow > 1 ||
        result.mainOverflow > 1
      )
        errors.push({ path, width, ...result });
    }
    console.log(
      routes.length + " reference routes checked at " + width + "px.",
    );
  }
  for (const path of ["Admin/Users", "Accounts", "Projects/missing"]) {
    await visit("lk", path);
    await page
      .locator("main")
      .getByText(/This record is unavailable/)
      .waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("Restricted Admin, cashbook and missing project links passed.");
} finally {
  await browser.close();
}
