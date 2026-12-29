import { cpSync, statSync, writeFileSync } from "node:fs";
import { createDemo } from "../portal/browser-demo.mjs";
import { library } from "../portal/seed.mjs";
import { shell, embedded } from "../portal/studio/http.mjs";
import { mediaTable } from "../portal/studio/records.mjs";

// The Node server normally serves these public files alongside the bundles.
// Keep the server and local store out of the static deployment.
for (const [source, target] of [
  ["portal/index.html", "index.html"],
  ["portal/media/files/inter-latin-wght-normal.woff2", "inter.woff2"],
  [
    "portal/media/files/inter-latin-wght-normal.woff2",
    "fonts/InterVariable.woff2",
  ],
  ["portal/creative/design", "design"],
  ["portal/studio/theme.css", "studio-theme.css"],
  ["portal/studio/source/modules/type", "type"],
  ["portal/studio/thumbnail.mjs", "pdf-reader/thumbnail.mjs"],
  ["portal/studio/source/src/pdf/pdf.min.mjs", "pdf.min.mjs"],
  ["portal/studio/source/src/pdf/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["licenses", "licenses"],
  ["portal/media/LICENSE", "licenses/inter.txt"],
  ["portal/studio/source/src/pdf/LICENSE", "licenses/pdf.txt"],
]) {
  cpSync(source, `portal/dist/${target}`, { recursive: true });
}

// Only include the handoff's synthetic fixtures. Never read portal/data.
const demo = createDemo();
const names = new Set([
  "alif.jpg",
  "stage.jpg",
  "mayapur.jpg",
  "cover.jpg",
  ...library.map((item) => item.src),
  ...demo.files.flatMap((f) => f.versions.map((v) => v.src)),
]);
const sizes = {};
for (const file of names) {
  if (!/^[a-z0-9-]+\.(jpg|png|mp4|blend)$/.test(file))
    throw Error("Unexpected sample asset: " + file);
  cpSync("portal/media/" + file, "portal/dist/" + file);
  sizes[file] = statSync("portal/dist/" + file).size;
}
writeFileSync("portal/dist/demo-assets.json", JSON.stringify(sizes));
// The embedded editors use stable version URLs rather than filenames.
for (const [path, ref] of mediaTable(demo.files)) {
  const file = demo.files.find((f) => f.id === ref.id);
  cpSync(
    "portal/dist/" + file.versions[ref.version - 1].src,
    "portal/dist" + path,
  );
}
writeFileSync("portal/dist/studio.html", shell);
for (const kind of ["writer", "flow"])
  writeFileSync("portal/dist/" + kind + ".html", embedded(kind));
writeFileSync(
  "portal/dist/editor.html",
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/mood-base.css"><link rel="stylesheet" href="/mood.css">
<title>Moodboard</title></head><body><div id="editor"></div>
<script type="module" src="/mood.js"></script></body></html>`,
);
