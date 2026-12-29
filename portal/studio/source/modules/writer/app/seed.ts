import * as Y from "yjs";
import { makeBlock, blocksOf } from "./model";

const sample: [string, string][][] = [
  [
    ["Scene Heading", "EXT. RADIO TOWER - DUSK"],
    [
      "Action",
      "The last light gathers on a hilltop. A red bulb blinks at the tip of a radio tower. Below it, a single window glows.",
    ],
    [
      "Action",
      "MIRA (28) pushes her bicycle through the long grass. A cassette recorder bumps against the handlebars, ticking with every turn of the wheel.",
    ],
    ["Action", "She stops at the chain-link gate. Listens."],
    ["Character", "MIRA"],
    ["Parenthetical", "(into the recorder)"],
    ["Dialogue", "Six forty-two. Same frequency. Same three notes."],
    [
      "Action",
      "From somewhere beyond the fence comes a burst of static. Then a voice she knows.",
    ],
    ["Character", "VOICE (O.S.)"],
    ["Dialogue", "You took your time."],
    ["Action", "Mira looks up at the tower. The red light goes dark."],
  ],
  [
    ["Scene Heading", "INT. TRANSMITTER ROOM - NIGHT"],
    [
      "Action",
      "Dust hangs over the mixing desk. The clock above it has two minute hands and no hour hand.",
    ],
    ["Character", "MIRA"],
    ["Dialogue", "Hello?"],
    [
      "Action",
      "A reel turns by itself. Mira slips a finger through its hub and feels it pull.",
    ],
  ],
  [
    ["Scene Heading", "EXT. ACCESS ROAD - NIGHT"],
    [
      "Action",
      "Mira runs the bike downhill without getting on. From her recorder, the voice begins to count.",
    ],
    ["Character", "VOICE (V.O.)"],
    ["Dialogue", "Three. Two."],
    ["Action", "The streetlights cut out one by one."],
  ],
  [
    ["Scene Heading", "INT. MIRA’S APARTMENT - DAWN"],
    [
      "Action",
      "A city waking. Mira sets the cassette on her kitchen table beside a box of tapes in her father’s handwriting.",
    ],
    ["Character", "MIRA"],
    ["Dialogue", "Where did you record this?"],
  ],
  [
    ["Scene Heading", "INT. RECORD ARCHIVE - DAY"],
    [
      "Action",
      "Rows of catalog drawers. RAFI, the archivist, holds the cassette up to the window.",
    ],
    ["Character", "RAFI"],
    ["Dialogue", "This station closed before either of us was born."],
  ],
  [
    ["Scene Heading", "EXT. RIVERBANK - EVENING"],
    [
      "Action",
      "Mira and Rafi spread an old broadcast map across an overturned boat. A circle in blue ink marks the opposite shore.",
    ],
    ["Character", "RAFI"],
    ["Dialogue", "There was a ferry here."],
  ],
  [
    ["Scene Heading", "INT. FERRY CABIN - NIGHT"],
    [
      "Action",
      "Rain taps the roof. In the empty captain’s chair sits a portable radio, tuned to the signal.",
    ],
  ],
  [
    ["Scene Heading", "EXT. RADIO TOWER - DAWN"],
    [
      "Action",
      "For the first time, the light at the top of the tower stays steady. Mira presses RECORD.",
    ],
  ],
];
const summaries = [
  "Mira follows a familiar transmission to an abandoned radio tower on the edge of town.",
  "A tape deck inside the station runs without anyone at the controls.",
  "The signal follows Mira as she races back toward town.",
  "Mira compares the new recording with her father’s old tapes.",
  "An archivist recognizes the station on Mira’s cassette.",
  "A broadcast map points Mira and Rafi across the river.",
  "The radio waits in an empty ferry cabin.",
  "Mira returns to the tower with her recorder.",
];
export function sampleDoc() {
  const doc = new Y.Doc();
  doc.transact(() => {
    const meta = doc.getMap("meta");
    meta.set("title", "The Last Signal");
    meta.set("sceneNumbers", true);
    meta.set("reference", "signal");
    meta.set("signalReferenceIntegrated", true);
    const still = new Y.Map<unknown>();
    Object.entries({owner:JSON.stringify(['Locations','RADIO TOWER']),src:'/signal-still.webp',name:'Radio tower at dusk',stage:'Concept',added:0}).forEach(([key,value])=>still.set(key,value));
    doc.getMap('referenceGallery').set('signal-tower-still',still);
    sample.forEach((scene, index) => {
      const id = "signal-scene-" + (index + 1);
      blocksOf(doc).push(
        scene.map(([t, v], j) => makeBlock(t, v, j === 0 ? id : id + "-" + j)),
      );
      doc.getMap("synopses").set(id, new Y.Text(summaries[index]));
    });
  });
  return doc;
}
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
