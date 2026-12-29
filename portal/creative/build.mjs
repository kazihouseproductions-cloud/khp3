import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("../", import.meta.url));
const dist = process.env.PORTAL_BUILD || "dist";
for (const key of ["mood", "scene"]) {
  execFileSync(
    process.execPath,
    [
      "node_modules/@tailwindcss/cli/dist/index.mjs",
      "-i",
      "creative/" + key + "/base.css",
      "-o",
      dist + "/" + key + "-base.css",
      "--minify",
    ],
    { cwd, stdio: "pipe" },
  );
}
await build({
  absWorkingDir: cwd,
  entryPoints: ["creative/mood.jsx", "creative/scene.jsx"],
  inject: process.argv.includes("--web-demo") ? ["./demo-client.mjs"] : [],
  external: ["/inter.woff2", "/design/*"],
  jsx: "automatic",
  format: "esm",
  bundle: true,
  outdir: dist,
  minify: true,
});
