// Build the two Studio Desk editors from source, isolated from Portal's React tree.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("./", import.meta.url));
const outdir = resolve(root, "..", process.env.PORTAL_BUILD || "dist");
const source = (f) => readFileSync(resolve(root, "source", f), "utf8");
await build({
  absWorkingDir: resolve(root, "source"),
  entryPoints: {
    writer: "modules/writer/main.tsx",
    flow: "modules/flow/main.tsx",
  },
  resolveExtensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
  bundle: true,
  minify: true,
  format: "esm",
  outdir,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_KHP_PREVIEW_SAME_ORIGIN": '"true"',
    "process.env": "{}",
  },
  external: ["/type/*", "/fonts/*", "/design/*", "/brand/*"],
});
const features =
  "positions62 desk planning chat month workflow supervision resources company reader interactions views conversation studioFeed studioTools workspace production panels revision organization mood directory artwork office studio suite files connected play35 projects35 dash35 chat35 studio36".split(
    " ",
  );
const host = source("src/app.js").replace(
  "/* FEATURE_MODULES */",
  () =>
    features.map((name) => source("src/" + name + ".js")).join("\n") +
    "\n" +
    readFileSync(resolve(root, "host.js"), "utf8"),
);
await build({
  stdin: {
    contents: 'import { deskCut, cutMarkup, playCut, showReel, drawOrgChart } from "./source/modules/previews.mjs";\n' + host,
    loader: "js",
    sourcefile: "studio-host.js",
    resolveDir: root,
  },
  bundle: true,
  inject: process.argv.includes("--web-demo")
    ? [resolve(root, "../demo-client.mjs")]
    : [],
  minify: true,
  target: "es2022",
  outfile: resolve(outdir, "studio.js"),
  format: "iife",
});
const css = [
  "style",
  "suite",
  "play35",
  "projects35",
  "dash35",
  "chat35",
  "task35",
  "studio36",
]
  .map((k) => source("src/" + k + ".css"))
  .join("\n");
writeFileSync(
  resolve(outdir, "studio.css"),
  css + "\n" + readFileSync(resolve(root, "host.css"), "utf8"),
);
