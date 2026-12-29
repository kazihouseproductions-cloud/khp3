// Offline maintainer commands. Keep invitation output outside the store and deployment tree.
import { database } from "./service.mjs";
import {
  openSync,
  closeSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  existsSync,
} from "node:fs";
import { join, isAbsolute } from "node:path";
import { backup } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
const [command, arg, output] = process.argv.slice(2),
  dir = process.env.PORTAL_STORE;
if (command === "new-token") {
  writeFileSync(arg, randomBytes(36).toString("base64url") + "\n", {
    flag: "wx",
    mode: 0o600,
  });
} else if (command === "backup") {
  if (!isAbsolute(arg) || existsSync(arg))
    throw Error("Choose a new absolute backup path.");
  const store = database(dir);
  mkdirSync(arg, { mode: 0o700 });
  await backup(store.db, join(arg, "portal.sqlite"));
  const snap = database(arg);
  let files = 0;
  for (const f of snap.load().files)
    for (const v of f.versions) {
      if (!/^[a-f0-9-]{36}$/.test(v.src))
        throw Error("Unexpected media reference.");
      copyFileSync(join(dir, v.src), join(arg, v.src));
      const b = readFileSync(join(arg, v.src));
      if (
        b.length !== v.size ||
        !v.checksum ||
        createHash("sha256").update(b).digest("hex") !== v.checksum
      )
        throw Error(
          "Revision integrity failed. Discard this incomplete snapshot.",
        );
      files++;
    }
  if (snap.db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw Error("Backup integrity failed.");
  snap.db.close();
  store.db.close();
  console.log(
    "Snapshot complete with " +
      files +
      " file versions. Protect this directory.",
  );
} else if (["init", "reset"].includes(command) && arg && output) {
  const store = database(dir, command === "init");
  const fd = openSync(output, "wx", 0o600);
  try {
    const invites =
      command === "init"
        ? store.init(
            JSON.parse(readFileSync(arg, "utf8").replace(/^\uFEFF/, "")),
          )
        : [store.issue(store.load(), arg, "offline", true)];
    writeFileSync(fd, JSON.stringify(invites, null, 2) + "\n");
    console.log(
      "Private codes saved. Share each code separately. They expire in 24 hours.",
    );
  } finally {
    closeSync(fd);
    store.db.close();
  }
} else
  throw Error(
    "Use init roster.json invitations.json, reset PERSON_UUID invitation.json, backup ABSOLUTE_DIRECTORY or new-token FILE.",
  );
