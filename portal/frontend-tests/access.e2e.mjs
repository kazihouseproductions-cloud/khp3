// Run after npm run preview:access. This page cannot reach a service.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const out = resolve(
  process.env.PORTAL_ACCESS_PREVIEW || "portal/dist-qa-access",
);
const url = pathToFileURL(resolve(out, "KHP3-access.html")).href;
const browser = await chromium.launch({
  channel: process.env.PORTAL_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 780 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (/^https?:/.test(req.url())) errors.push("Outbound request");
  });
  const open = (scenario) =>
    page.goto(url + "?case=" + scenario + "&as=ignore#/Projects/example");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const fill = (label, value) =>
    page.getByLabel(label, { exact: true }).fill(value);
  const text = (value) =>
    page.getByText(value, { exact: true }).first().waitFor();
  const title = (name) =>
    page.getByRole("heading", { name, exact: true }).waitFor();
  const calls = () => page.evaluate(() => window.accessFixture.calls);
  const shot = async (name) => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (process.env.PORTAL_QA_SHOTS)
      await page.screenshot({
        path: resolve(out, name + ".png"),
        fullPage: true,
      });
  };
  async function signIn(scenario) {
    await open(scenario);
    await fill("Username", "studio");
    await fill("Password", "sample");
    await click("Sign in");
  }
  async function enter(scenario) {
    await signIn(scenario);
    if (scenario !== "active") {
      await fill("New password", "sample passphrase");
      await fill("Confirm password", "sample passphrase");
      await click("Save and continue");
    }
    await title("Account security");
    await text("This device");
  }
  await open("offline");
  await click("Check sign-in again");
  await title("Sign in");
  assert.equal(new URL(page.url()).searchParams.has("as"), false);
  await shot("sign-in");
  await fill("Username", "invalid");
  await fill("Password", "invalid");
  await click("Show password");
  await click("Hide password");
  await click("Sign in");
  await text("We couldn’t sign you in. Check your username and password.");
  assert.equal(
    await page.getByLabel("Password", { exact: true }).inputValue(),
    "",
  );
  await page.getByText("Forgot your password?").click();
  await page.getByText(/NAS operator/).waitFor();
  await signIn("lost");
  await title("Set your password");
  await shot("replace");
  assert.deepEqual(await calls(), ["session", "login", "session"]);
  await fill("New password", "shorter");
  await fill("Confirm password", "shorter");
  await click("Save and continue");
  await text("Use 8 to 200 characters.");
  await fill("New password", "sample passphrase");
  await click("Save and continue");
  await text("The passwords don’t match.");
  await fill("Confirm password", "sample passphrase");
  await click("Save and continue");
  await text("This device");
  assert.deepEqual(await calls(), [
    "session",
    "login",
    "session",
    "replace",
    "session",
    "bootstrap",
    "devices",
  ]);
  assert.equal(new URL(page.url()).hash, "#/Projects/example");
  await shot("security-phone");
  await click("Sign out Safari · iPhone");
  await text("Device signed out.");
  await click("Sign out other devices");
  await text("Other devices signed out.");
  await click("Change username");
  await fill("Current password", "sample passphrase");
  await fill("New username", "studio-new");
  await click("Save username");
  await text("studio-new");
  await click("Change password");
  await fill("Current password", "sample passphrase");
  await fill("New password", "another passphrase");
  await fill("Confirm password", "another passphrase");
  await click("Save password");
  await text("Password changed. Other devices signed out.");
  await click("Sign out");
  await title("Sign in");
  await enter("lost-logout");
  await click("Sign out");
  await click("Retry sign out");
  await title("Sign in");
  assert.equal(
    (await calls()).filter((call) => call === "bootstrap").length,
    1,
  );
  await signIn("temporary");
  await title("Set your password");
  await click("Sign out");
  await title("Sign in");
  assert.equal((await calls()).includes("bootstrap"), false);
  console.log(
    "Anonymous, change-only, lost response, security, devices, deep link and sign-out passed.",
  );

  await enter("directory-offline");
  await click("New project");
  await fill("Name", "No grants");
  assert.equal((await calls()).includes("members"), false);
  await page
    .getByRole("combobox", { name: "Assign people or departments" })
    .click();
  await text("Couldn’t load assignment options.");
  await click("Create");
  await click("Confirm project");
  await text("Project created.");
  await enter("stale");
  await click("New project");
  await fill("Name", "Sample project");
  const assign = page.getByRole("combobox", {
    name: "Assign people or departments",
  });
  await assign.fill("Sound");
  await page.getByRole("option", { name: /Sound/ }).waitFor();
  await assign.press("Enter");
  await click("Create");
  await title("Create Sample project");
  await fill("Your current password", "sample passphrase");
  await click("Confirm project");
  await text("A new review is required.");
  await click("Back to editing");
  assert.equal(
    await page.getByLabel("Name", { exact: true }).inputValue(),
    "Sample project",
  );
  await page.getByLabel("Inside").selectOption("child");
  await text("Remove unavailable selections before creating.");
  await click("Remove Unavailable");
  await click("Create");
  await click("Confirm project");
  await text("Project created.");
  await click("Episodes");
  await fill("Seasons", "50");
  await fill("Episodes per season", "10");
  assert.ok(
    await page.getByRole("button", { name: "Review structure" }).isDisabled(),
  );
  await fill("Seasons", "2");
  await click("Review structure");
  await text("2 seasons · 10 episodes each");
  await click("Generate seasons");
  await text("Series structure saved.");
  await page.setViewportSize({ width: 1120, height: 810 });
  await click("Add user");
  async function add() {
    await fill("Username", "new.sample");
    await fill("Display name", "Sample artist");
    await page.getByLabel("Access role").selectOption("artist");
    await page.getByLabel("Work mode").selectOption("Remote");
    await click("Review changes");
    await fill("Your current password", "sample passphrase");
    await click("Create account");
  }
  await shot("account-create");
  await add();
  await text("sample-only-credential");
  await click("Done");
  assert.equal(await page.getByText("sample-only-credential").count(), 0);
  await click("Recovery");
  await fill("Reason for reset", "Verified in person");
  await page.getByRole("checkbox").check();
  await click("Review reset");
  await fill("Your current password", "sample passphrase");
  await click("Issue temporary password");
  await text("sample-only-credential");
  await page.evaluate(() => window.accessFixture.expire());
  await title("Sign in");
  assert.equal(await page.getByText("sample-only-credential").count(), 0);
  await enter("receipt");
  await click("Add user");
  await add();
  await click("Check result");
  await page.getByText(/cannot be shown again/).waitFor();
  assert.equal((await calls()).filter((name) => name === "account").length, 1);
  for (const scenario of ["protected", "suspended"]) {
    await enter(scenario);
    await click("Recovery");
    await page
      .getByText(
        scenario === "protected"
          ? /Only the NAS operator/
          : /Suspended accounts/,
      )
      .waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 0);
  }
  await enter("active");
  await shot("security");
  await open("mismatch");
  await fill("Username", "studio");
  await fill("Password", "sample");
  await click("Sign in");
  await fill("New password", "sample passphrase");
  await fill("Confirm password", "sample passphrase");
  await click("Save and continue");
  await text("Your account changed. Check your sign-in again.");
  assert.equal((await calls()).includes("devices"), false);
  assert.deepEqual(errors, []);
  console.log(
    "Review drift, scoped project creation, one-use display, receipt, recovery and identity checks passed.",
  );
} finally {
  await browser.close();
}
