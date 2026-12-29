import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export function storeRevision(dir, d, key, bytes) {
  const version = d.files
    .find((f) => f.versions.at(-1)?.src === key)
    ?.versions.at(-1);
  if (!version || version.size !== bytes.length || !/^[a-f0-9-]{36}$/.test(key))
    throw Error("Invalid file revision.");
  version.checksum = createHash("sha256").update(bytes).digest("hex");
  writeFileSync(join(dir, key), bytes, {
    flag: "wx",
    flush: true,
    mode: 0o600,
  });
}
