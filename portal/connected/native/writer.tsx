import "../../studio/source/modules/writer/app/globals.css";
import {createRoot} from "react-dom/client";
import Studio from "../../studio/source/modules/writer/app/Studio";
import {emptyDoc} from "../../studio/source/modules/writer/app/empty";
import {addReference, referencesOf} from "../../studio/source/modules/writer/app/treatments";
import "../../studio/theme.css";

const q = window.parent.qStudio;
if (!q || q.frame !== window || q.family !== "writer") throw new Error("Open a Portal document.");
const doc = emptyDoc(q.title);
window.boardDoc = doc;
import {bindWriter,loadMood,readMood} from "./board";
import {openWriting} from "./cutroom";
if (q.writing) openWriting(doc,q);
else if (q.board) {
  loadMood(doc,q.read());
  window.boardOpen = () => bindWriter(doc,q,loadMood,readMood);
} else {
const key = addReference(doc, q.title + " · Sheets");
referencesOf(doc).get(key)!.set("kind","sheet");
doc.getMap("starter42").set("sheets",key);
q.referenceId = key;
window.boardOpen = () => {
  const focus = (event: FocusEvent) => q.focus(event.target);
  document.addEventListener("focusin", focus);
  return () => document.removeEventListener("focusin", focus);
};
}
const root = createRoot(document.getElementById("editor")!);
root.render(<Studio />);
q.dispose = () => {
  root.unmount();
  doc.destroy();
};

import "./project-pdf.css";
