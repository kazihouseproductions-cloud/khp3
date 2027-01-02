import * as Y from "yjs";
import { makeBlock, blocksOf } from "./model";

export function emptyDoc(title: string, template = 'Screenplay') {
  const doc = new Y.Doc();
  doc.getMap("meta").set("title", title);
  doc.getMap("meta").set("sceneNumbers", true);
  const blocks = [makeBlock("Scene Heading", "INT. ")];
  if (template === "Television episode") {
    blocks.unshift(makeBlock("New Act", "TEASER"));
    blocks.push(makeBlock("End of Act", "END OF TEASER"), makeBlock("New Act", "ACT ONE"), makeBlock("Scene Heading", "INT. "));
    blocks[3].set("pageBreak",true);
  }
  blocksOf(doc).push(blocks);
  return doc;
}
