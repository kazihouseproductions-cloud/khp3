import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const manifest = readFileSync(new URL("SHA256SUMS.txt", root), "utf8");
let count = 0;
for (const line of manifest.trimEnd().split(/\r?\n/)) {
  const entry = /^([a-f0-9]{64})  (.+)$/.exec(line);
  if (!entry || /(^\/|\\|(^|\/)\.\.(\/|$))/.test(entry[2])) throw Error("Malformed manifest line");
  const file = new URL(entry[2].split("/").map(encodeURIComponent).join("/"), root);
  if (createHash("sha256").update(readFileSync(file)).digest("hex") !== entry[1])
    throw Error("File differs from the handoff: " + entry[2]);
  count++;
}
console.log("Verified " + count + " original files.");
