// A fresh fixture every time. Never read a working data folder.
import { addReaderExamples } from "../portal/attendance.mjs";
import { addStaffExamples } from "../portal/staff.mjs";
import { seed } from "../portal/seed.mjs";
import { addExamples } from "../portal/examples.mjs";
import { addCreativeExamples } from "../portal/creative-links.mjs";
import { addProductionExamples } from "../portal/production-examples.mjs";
import { addPictureExamples } from "../portal/picture.mjs";
import { initialOrganization, personKeys } from "../portal/organization.mjs";
import { view } from "../portal/model.mjs";
import { statSync } from "node:fs";

const data = seed();
addExamples(data);
addCreativeExamples(data);
addProductionExamples(data);
data.organization = initialOrganization(data.teams);
addPictureExamples(data);
addStaffExamples(data);
addReaderExamples(data);
const id = process.argv[2] || "nt";
if (!personKeys(data.organization).includes(id))
  throw Error(
    "Choose a sample user: " + personKeys(data.organization).join(", "),
  );
const snapshot = view(data, id);
const bytes = (src) =>
  statSync(new URL("../portal/media/" + src, import.meta.url)).size;
for (const f of snapshot.files)
  for (const v of f.versions) v.size ||= bytes(v.src);
snapshot.library = snapshot.library.map((item) => ({
  ...item,
  size: bytes(item.src),
}));
console.log(JSON.stringify(snapshot, null, 2));
