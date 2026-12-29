import { cpSync } from "node:fs";

// The Node server normally serves these public files alongside the bundles.
// Keep the server, local store and project media out of the static deployment.
for (const [source, target] of [
  ["portal/index.html", "index.html"],
  ["portal/media/files/inter-latin-wght-normal.woff2", "inter.woff2"],
  ["portal/media/files/inter-latin-wght-normal.woff2", "fonts/InterVariable.woff2"],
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
