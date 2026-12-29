export const people = {
  aa: {
    name: "Arif Ahmed",
    role: "Executive",
    team: "Production",
    mode: "Studio",
  },
  nt: {
    name: "Nadia Tariq",
    role: "Artist",
    team: "Animation",
    mode: "Studio",
  },
  si: { name: "Samiul Islam", role: "Artist", team: "Animation", mode: "WFH" },
  lk: { name: "Lina Karim", role: "Freelancer", team: "Paint", mode: "Remote" },
  rm: {
    name: "Rafi Mahmud",
    role: "Fabricator",
    team: "Fabrication",
    mode: "Studio",
  },
  th: {
    name: "Tariq Hasan",
    role: "Admin",
    team: "Production",
    mode: "Studio",
  },
};
export const day = (d = Date.now()) =>
  new Date(+d + 21600000).toISOString().slice(0, 10);
export const offset = (n) => day(Date.now() + 86400000 * n);
export const simple = ["To do", "In progress", "Completed"];
export const full = [
  "Backlog",
  "Blocking",
  "Animation",
  "Review",
  "Submitted",
  "Completed",
];
export const library = ["portrait", "sheet", "study", "cover"]
  .map((file, i) => ({
    id: "lib" + i,
    name: [
      "Alif portrait.jpg",
      "Alif model sheet.jpg",
      "Head clay study.jpg",
      "Turntable key art.jpg",
    ][i],
    src: file + ".jpg",
    folder: [
      "Characters/Alif",
      "Characters/Alif",
      "Props/Sculpture",
      "Episodes/Lighting",
    ][i],
    type: "Image",
  }))
  .concat(
    {
      id: "lib4",
      name: "Alif source.blend",
      src: "alif.blend",
      folder: "Characters/Alif",
      type: "Design",
    },
    {
      id: "lib5",
      name: "Studio turntable.mp4",
      src: "spin.mp4",
      folder: "Episodes/Lighting",
      type: "Video",
    },
  );
export function seed() {
  const now = Date.now(),
    ago = (m) => now - 60000 * m;
  const projects = [
    ["alif", "Alif", "", full, "nt rm"],
    ["prop", "Prop", "alif", simple, "nt rm"],
    ["head", "Head", "prop", full, "nt si rm"],
    ["paint", "Paint", "head", simple, "lk"],
    ["eye", "Eye System", "head", simple, "nt rm"],
    ["test", "Test", "eye", simple, "rm"],
    ["may", "Adventures in Mayapur", "", full, "nt si"],
    ["stage", "Dream Stage", "", simple, "rm si"],
    [
      "web",
      "Studio Website",
      "",
      ["Backlog", "Design", "Development", "Review", "Completed"],
      "nt si",
    ],
    ["audio", "Sound Design", "", [], "nt"],
  ].map(([id, name, parent, phases, members]) => ({
    id,
    name,
    parent,
    phases: [...phases],
    done: phases.at(-1),
    members: members.split(" "),
  }));
  const tasks = [
    [
      "head",
      "Refine eyelid blink animation",
      "nt",
      2,
      0,
      "Match the eye shapes on the model sheet. Check the silhouette from both sides.",
      "sheet",
    ],
    [
      "head",
      "Review head turnaround",
      "aa",
      3,
      0,
      "Check the cheek volume at the three-quarter angle.",
      "spin",
    ],
    [
      "head",
      "Adjust ear placement",
      "rm",
      1,
      1,
      "Check the ear bases against the sculpt.",
      "model",
    ],
    [
      "head",
      "Export expression sheet",
      "si",
      4,
      2,
      "Prepare the final reference sheet for Paint.",
      "sheet",
    ],
    [
      "head",
      "Finalize base sculpt",
      "aa",
      5,
      -1,
      "Keep a clean copy of the sculpt.",
      "model",
    ],
    [
      "paint",
      "Match the muzzle colors",
      "lk",
      1,
      1,
      "Use the approved sample in Paint.",
      "swatch",
    ],
    ["paint", "Deliver the fur palette", "lk", 0, 3],
    ["eye", "Print eye socket test", "rm", 1, 2],
    ["test", "Check iris clearance", "rm", 0, 2],
    ["alif", "Approve character silhouette", "aa", 5, -2],
    ["alif", "Block the opening camera move", "nt", 1, 4],
    ["prop", "Review armature tolerances", "rm", 1, 1],
    ["web", "Lay out the project directory", "si", 1, 4],
    ["web", "Review showreel cut", "aa", 3, 3],
    ["web", "Deliver homepage artwork", "nt", 4, -1],
    [
      "may",
      "Approve the river sequence",
      "aa",
      3,
      0,
      "Review the sunset lighting and the position of the boat.",
      "river",
    ],
    [
      "stage",
      "Finalize stage lighting cues",
      "aa",
      1,
      1,
      "Confirm the reveal with the production team.",
      "theatre",
    ],
    ["may", "Block the boat crossing", "nt", 1, 3],
    ["may", "Paint the sunset keyframe", "si", 5, -1],
    ["stage", "Confirm the set layout", "rm", 2, -2],
    ["stage", "Prepare projection tests", "si", 0, 4],
    ["head", "Send sculpt notes to Paint", "aa", 2, 0],
    ["may", "Prepare animatic feedback", "aa", 2, 1],
    ["stage", "Schedule the technical rehearsal", "aa", 0, 2],
  ].map(([project, title, owner, p, d, description = "", file = ""], i) => ({
    id: "t" + i,
    project,
    title,
    owner,
    phase: projects.find((x) => x.id == project).phases[p],
    start: offset(d - 2),
    due: offset(d),
    priority: i < 2 ? "High" : "Normal",
    description,
    file,
    version: file ? 1 : null,
    blocked: i === 7 ? "Waiting for the print bed" : "",
    checks:
      i === 0
        ? [
            ["Match the front view", true],
            ["Review frames 48–56", false],
          ]
        : [],
    history: [],
    review: i === 3 ? "Submitted" : i === 4 ? "Approved" : "",
  }));
  const files = [
    ["model", "Alif_Head.blend", "alif.blend", "nt"],
    ["spin", "Turnaround.mp4", "spin.mp4", "si"],
    ["sheet", "Model_Sheet.jpg", "sheet.jpg", "nt"],
    ["photo", "Lookdev.jpg", "portrait.jpg", "aa"],
    ["swatch", "Paint_reference.jpg", "portrait.jpg", "nt", "paint"],
    ["socket", "Socket_fit.jpg", "study.jpg", "rm", "eye"],
  ].map(([id, name, src, owner, project = "head"], i) => ({
    id,
    project,
    name,
    versions: [{ src, owner, at: ago(12 + i * 32) }],
  }));
  for (const [id, project, name, src, owner] of [
    ["river", "may", "River_Sunset.jpg", "mayapur.jpg", "nt"],
    ["theatre", "stage", "Stage_Concept.jpg", "stage.jpg", "rm"],
  ])
    files.push({ id, name, project, versions: [{ src, owner, at: ago(40) }] });
  const posts = [
    [
      "head",
      "nt",
      "The new head sculpt is ready. I softened the cheeks and adjusted the ears. How does the silhouette read?",
      52,
      "model",
      "t1",
    ],
    [
      "head",
      "aa",
      "The profile looks good. Let’s check the blink against the front view.",
      42,
      "",
      "",
      "m0",
    ],
    ["head", "si", "I’ll include that in the next pass.", 38, "", "", "m0"],
    [
      "head",
      "si",
      "Uploaded the turnaround for review. Take a look at the ear shape around frame 48.",
      21,
      "spin",
      "t1",
    ],
    [
      "paint",
      "aa",
      "Please match the warm tones in the reference. Share a sample here before the final pass.",
      24,
      "swatch",
      "t5",
    ],
    [
      "eye",
      "rm",
      "The first test piece is ready for a fit check.",
      76,
      "socket",
    ],
    [
      "alif",
      "nt",
      "I’ve blocked the opening shot. Please review before we move to animation.",
      90,
    ],
    [
      "may",
      "nt",
      "@Tariq Hasan The sunset lighting pass is ready for review.",
      5,
      "river",
      "t15",
    ],
    [
      "stage",
      "rm",
      "Updated the stage lighting layout for rehearsal.",
      32,
      "theatre",
      "t16",
    ],
    [
      "team:Production",
      "th",
      "Let’s check the review queue before dailies.",
      140,
    ],
    ["dm:aa:nt", "nt", "Ready for review when you are.", 57],
  ].map(([project, author, text, m, file = "", task = "", parent = ""], i) => ({
    id: "m" + i,
    author,
    project,
    text,
    at: ago(m),
    file,
    task,
    parent,
    version: file ? 1 : null,
  }));
  tasks[16].owner = "th";
  tasks[21].owner = "th";
  tasks[23].owner = "th";
  return {
    rev: 1,
    projects,
    tasks,
    files,
    posts,
    read: { th: ["m0", "m1", "m4", "m5", "m6", "m9"] },
    refs: [{ project: "paint", asset: "lib0" }],
    reports: [],
    prefs: { th: { stars: ["alif", "stage"] } },
    events: ["aa", "nt", "rm", "th"].map((user, i) => ({
      id: "p" + i,
      user,
      at: ago(
        Math.min(
          125 + i * 12,
          Math.floor(((now + 21600000) % 86400000) / 60000),
        ),
      ),
      dir: "IN",
      source: "Device",
    })),
    delayed: false,
    boards: [
      {
        id: "b1",
        name: "Head studies",
        project: "head",
        type: "Moodboard",
        items: ["photo", "sheet", "model"],
      },
      {
        id: "b2",
        name: "Blink & turn",
        project: "head",
        type: "SceneFlow",
        items: ["spin"],
      },
      {
        id: "b3",
        name: "Surface colors",
        project: "paint",
        type: "Moodboard",
        items: ["swatch"],
      },
    ],
    changes: {},
  };
}
