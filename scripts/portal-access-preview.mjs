// Build an offline UI walkthrough outside the served app. Only synthetic data.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const out = resolve(
  process.env.PORTAL_ACCESS_PREVIEW || "portal/dist-qa-access",
);
const { outputFiles } = await build({
  entryPoints: ["portal/frontend-tests/access-fixture.jsx"],
  bundle: true,
  write: false,
  outdir: out,
  minify: true,
  jsx: "automatic",
  external: ["/inter.woff2"],
  define: { "process.env.NODE_ENV": '"production"' },
});
const font = await readFile("portal/media/files/inter-latin-wght-normal.woff2");
const styles = outputFiles
  .find((file) => file.path.endsWith(".css"))
  .text.replaceAll(
    "/inter.woff2",
    "data:font/woff2;base64," + font.toString("base64"),
  );
const script = outputFiles.find((file) => file.path.endsWith(".js")).text;
const file = resolve(out, "KHP3-access.html");
await mkdir(out, { recursive: true });
await writeFile(
  file,
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>KHP Portal · Offline screen preview</title>
<style>${styles}
.sampleBar { padding: 12px; background: #eae9ff; color: #33316c; text-align: center; font-size: 13px; line-height: 1.6; }
.sampleWorkspace { width: min(100%, 690px); margin: 0 auto; padding: 24px 16px; }
.sampleWorkspace > .between { gap: 12px; flex-wrap: wrap; }
.sessionGate { min-height: calc(100dvh - 78px); }
</style></head><body>
<div role="banner" class="sampleBar"><strong>Offline screen preview</strong> · Use test values only.
Sign in with <b>studio</b> and <b>sample</b>.<br>Use <b>sample passphrase</b> for a new password. Refresh to start over.</div>
<div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>
</body></html>`,
);
console.log(file);
