import { resolve } from "node:path";

// Serve only the selected synthetic build. Never navigate to a live Portal.
export async function demoPage(page, output) {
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
  return visit;
}
