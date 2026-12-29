import { people, offset, simple, full } from "./seed.mjs";
import { apply, can, view } from "./model.mjs";
import { updates } from "./updates.mjs";

// Add examples once per preview store. Keep user-created records and the original
// projects intact, even if a second preview is started against the same store.
export function addExamples(d) {
  if (d.examples?.productionWeek) return false;
  const now = Date.now(),
    ago = (minutes) => now - 60000 * minutes;
  const exists = (a, k) => a.some((x) => x.id === k);
  const project = (id) => d.projects.find((p) => p.id === id);
  const folder = (key, name, parent, phases, members) => {
    if (
      !project(parent) ||
      project(key) ||
      d.projects.some((p) => p.parent === parent && p.name === name)
    )
      return;
    d.projects.push({
      id: key,
      name,
      parent,
      phases: [...phases],
      done: phases.at(-1),
      members: members.split(" "),
    });
  };
  folder("river-seq", "River crossing", "may", full, "nt si");
  folder(
    "landing",
    "Shot 014 · Landing",
    "river-seq",
    ["Layout", "Blocking", "Polish", "Review", "Final"],
    "nt si",
  );
  folder(
    "camp",
    "Forest camp",
    "may",
    ["Brief", "Keyframes", "Review", "Final"],
    "si nt",
  );
  folder(
    "projection",
    "Projection tests",
    "stage",
    ["Planning", "Setup", "Rehearsal", "Signed off"],
    "rm si",
  );
  folder("rehearsal", "Dress rehearsal", "stage", simple, "rm si");
  folder(
    "reel",
    "Showreel",
    "web",
    ["Selects", "Edit", "Sound", "Review", "Published"],
    "si nt",
  );
  folder("sound-bed", "Location ambience", "audio", simple, "nt");
  folder(
    "finishes",
    "Finish samples",
    "paint",
    ["Swatches", "Client review", "Approved"],
    "lk",
  );
  const files = [
    ["character-poses", "alif", "Pose_guide.jpg", "nt", "sheet.jpg"],
    ["character-still", "alif", "Character_cover.jpg", "aa", "portrait.jpg"],
    ["clay-ref", "prop", "Sculpt_study.png", "rm", "clay.png"],
    ["clearance", "test", "Clearance_side.png", "rm", "side.png"],
    ["blink-front", "head", "Blink_front.png", "nt", "front.png"],
    ["blink-motion", "head", "Blink_timing.mp4", "si", "spin.mp4"],
    ["fur-test", "paint", "Muzzle_tones.jpg", "lk", "portrait.jpg"],
    ["coat", "finishes", "Coat_comparison.png", "lk", "clay.png", "front.png"],
    ["paint-close", "finishes", "Warm_finish.jpg", "aa", "portrait.jpg"],
    ["socket-profile", "eye", "Eye_profile.png", "rm", "side.png"],
    ["river-light", "river-seq", "Boat_lighting.jpg", "si", "mayapur.jpg"],
    ["boat-position", "landing", "Landing_layout.jpg", "nt", "mayapur.jpg"],
    ["camp-key", "camp", "Camp_palette.jpg", "si", "mayapur.jpg"],
    ["wall", "projection", "Screen_alignment.jpg", "si", "stage.jpg"],
    ["stage-plan", "rehearsal", "Stage_positions.jpg", "rm", "stage.jpg"],
    ["site-hero", "web", "Character_hero.png", "nt", "hero.png"],
    ["studio-select", "web", "Showreel_poster.jpg", "si", "cover.jpg"],
    ["reel-cut", "reel", "Turntable_cut.mp4", "si", "spin.mp4"],
    [
      "reel-still",
      "reel",
      "Poster_select.png",
      "nt",
      "frame016.png",
      "frame036.png",
      "hero.png",
    ],
    ["cue-ref", "sound-bed", "River_cue.jpg", "nt", "mayapur.jpg"],
  ];
  for (const [id, p, name, owner, ...versions] of files) {
    if (
      !can(project(p), owner) ||
      exists(d.files, id) ||
      d.files.some((f) => f.project === p && f.name === name)
    )
      continue;
    const notify = ["clearance", "studio-select", "coat"].includes(id);
    d.files.push({
      id,
      name,
      project: p,
      versions: versions.map((src, i) => ({
        owner,
        src,
        at: ago((notify ? 26 : 1750) + 1440 * (versions.length - i - 1)),
        ...(notify && i === versions.length - 1
          ? { notice: "file/" + id + "/" + i }
          : {}),
      })),
    });
  }
  const boards = [
    [
      "poses",
      "alif",
      "Character poses",
      "nt",
      "character-poses character-still",
    ],
    ["blink-cues", "head", "Facial timing", "nt", "blink-motion", "SceneFlow"],
    [
      "finishes-board",
      "finishes",
      "Warm and cool samples",
      "lk",
      "coat paint-close",
    ],
    ["river-mood", "river-seq", "River light studies", "si", "river-light"],
    ["may-colors", "may", "Dusk palette", "nt", "river"],
    ["screen-map", "stage", "Projection map", "rm", "theatre"],
    [
      "site-direction",
      "web",
      "Homepage direction",
      "th",
      "site-hero studio-select",
    ],
    ["edit-review", "reel", "Showreel review", "si", "reel-cut", "SceneFlow"],
    ["posters", "reel", "Poster selects", "nt", "reel-still"],
  ];
  for (const [id, p, name, owner, ids, type = "Moodboard"] of boards) {
    const items = ids
      .split(" ")
      .filter((k) => d.files.some((f) => f.id === k && f.project === p));
    if (items.length && can(project(p), owner) && !exists(d.boards, id))
      d.boards.push({ id, name, owner, items, type, project: p });
  }
  const newTasks = new Map();
  function task(
    id,
    p,
    title,
    owner,
    phase,
    deadline,
    description,
    file = "",
    priority = "Normal",
    blocked = "",
  ) {
    const folder = project(p);
    if (!can(folder, owner) || !folder.phases[phase] || exists(d.tasks, id))
      return;
    const f = d.files.find((f) => f.project === p && f.id === file);
    const t = {
      id,
      project: p,
      title,
      owner,
      phase: folder.phases[phase],
      due: offset(deadline),
      start: offset(Math.min(deadline - 2, Math.max(0, deadline - 6))),
      description,
      priority,
      blocked,
      file: f?.id || "",
      version: f?.versions.length || null,
      checks: [],
      review: "",
      history: [
        {
          kind: "Assigned work",
          by: owner === "aa" ? "th" : "aa",
          text: "Assigned to " + people[owner].name,
          at: ago(4600),
        },
      ],
    };
    d.tasks.push(t);
    newTasks.set(id, t);
    return t;
  }
  task(
    "pose-check",
    "alif",
    "Review the hero pose",
    "th",
    3,
    1,
    "Compare the shoulder and hand silhouettes with the approved model sheet.",
    "character-poses",
    "High",
  );
  task(
    "fit-check",
    "prop",
    "Photograph the assembled head",
    "rm",
    1,
    3,
    "Take matched front and side views before priming.",
    "clay-ref",
  );
  task(
    "blink-pass",
    "head",
    "Polish the blink timing",
    "nt",
    2,
    1,
    "Check the hold before the second blink. Send a short comparison clip.",
    "blink-motion",
    "High",
  );
  task(
    "eye-fit",
    "eye",
    "Confirm socket depth",
    "rm",
    1,
    1,
    "Check the latest print against the profile and note any rubbing.",
    "socket-profile",
    "High",
    "Waiting for the resin test to cure",
  );
  task(
    "iris-signoff",
    "test",
    "Sign off the side clearance",
    "th",
    0,
    2,
    "Review the side photo with Fabrication before the final print.",
    "clearance",
  );
  task(
    "fur-approval",
    "paint",
    "Prepare two muzzle options",
    "lk",
    1,
    2,
    "Keep the nose neutral. Compare both options on the same lighting setup.",
    "fur-test",
  );
  task(
    "finish-review",
    "finishes",
    "Compare matte and satin finishes",
    "lk",
    1,
    3,
    "Show the two finishes in a consistent camera angle.",
    "coat",
  );
  task(
    "paint-final",
    "finishes",
    "Photograph the warm swatch",
    "lk",
    2,
    -1,
    "Retain the chosen finish in the palette board.",
    "paint-close",
  );
  task(
    "boat-color",
    "river-seq",
    "Match the river reflections",
    "si",
    3,
    1,
    "Keep the rim light warm and the reflection soft.",
    "river-light",
    "High",
  );
  task(
    "boat-continuity",
    "river-seq",
    "Check continuity between shots 12 and 14",
    "nt",
    1,
    4,
    "Keep screen direction consistent on the cut.",
    "river-light",
  );
  task(
    "landing-polish",
    "landing",
    "Polish the landing pose",
    "nt",
    2,
    2,
    "Plant the left foot before the boat rocks back.",
    "boat-position",
    "High",
  );
  task(
    "landing-check",
    "landing",
    "Review the cut into shot 15",
    "aa",
    0,
    5,
    "Check the last eight frames and approve the camera handoff.",
  );
  task(
    "camp-layout",
    "camp",
    "Collect forest color references",
    "si",
    3,
    -2,
    "Gather warm and cool alternatives for the camp entrance.",
    "camp-key",
  );
  task(
    "camp-paint",
    "camp",
    "Paint the forest entrance",
    "si",
    1,
    -1,
    "Keep the path legible in silhouette and add a second layer of depth.",
    "camp-key",
    "High",
  );
  task(
    "camp-pass",
    "camp",
    "Plan the camera drift",
    "nt",
    0,
    8,
    "Check the foreground clearance with layout.",
  );
  task(
    "wall-align",
    "projection",
    "Align the projection on stage left",
    "rm",
    1,
    0,
    "Confirm the left marker from the rear row and record the offset.",
    "wall",
    "High",
  );
  task(
    "wall-cue",
    "projection",
    "Rehearse the reveal cue",
    "si",
    0,
    2,
    "Wait for the line before the first fade.",
    "wall",
  );
  task(
    "dress-notes",
    "rehearsal",
    "Publish rehearsal notes",
    "th",
    1,
    0,
    "Confirm light changes, sound cues and the call sheet with each lead.",
    "stage-plan",
    "High",
  );
  task(
    "line-check",
    "rehearsal",
    "Run the final cue check",
    "aa",
    0,
    3,
    "Run the cue stack once with the cast.",
  );
  task(
    "site-copy",
    "web",
    "Caption the homepage artwork",
    "nt",
    2,
    6,
    "Add the project name and studio credit for each still.",
    "site-hero",
  );
  task(
    "poster-selection",
    "reel",
    "Select a showreel poster",
    "nt",
    3,
    1,
    "Select a readable still and leave space for the title.",
    "reel-still",
    "High",
  );
  task(
    "edit-reel",
    "reel",
    "Trim the turntable insert",
    "si",
    1,
    3,
    "Cut on the head turn and leave twelve frames for the transition.",
    "reel-cut",
  );
  task(
    "publish-reel",
    "reel",
    "Check release credits",
    "aa",
    0,
    9,
    "Check spellings against the approved contributor list.",
  );
  task(
    "river-fx",
    "sound-bed",
    "Mark river ambience cues",
    "nt",
    1,
    5,
    "Note where to bring up water and birds under the dialogue.",
    "cue-ref",
  );
  task(
    "foley",
    "sound-bed",
    "Schedule the foley recording",
    "aa",
    0,
    13,
    "Book an afternoon for footsteps and cloth.",
  );
  const steps = {
    "blink-pass": [
      ["Compare frames 48 and 52", true],
      ["Check the blink at full speed", false],
      ["Share timing notes", false],
    ],
    "wall-align": [
      ["Set left and right marks", true],
      ["Check the back row", false],
    ],
    "dress-notes": [
      ["Collect department notes", true],
      ["Confirm the call time", false],
      ["Send final cues to Production", false],
    ],
    "landing-polish": [
      ["Check weight shift", true],
      ["Lock the planted foot", false],
    ],
    "poster-selection": [
      ["Check title clearance", true],
      ["Export the final still", true],
    ],
    "finish-review": [
      ["Compare front angles", true],
      ["Add the paint code", false],
    ],
  };
  for (const [id, checks] of Object.entries(steps))
    if (newTasks.has(id)) newTasks.get(id).checks = checks;
  function act(id, u, minutes, op, action) {
    const t = newTasks.get(id);
    if (t) apply(d, u, { op, task: id, ...action }, ago(minutes));
  }
  function submit(id, by, m, note, version) {
    const t = newTasks.get(id);
    if (!t?.file) return;
    act(id, by, m, "review", { status: "Submitted", note, version });
  }
  function decision(id, by, m, status, note) {
    if (newTasks.get(id)?.review === "Submitted")
      act(id, by, m, "review", { status, note });
  }
  submit("poster-selection", "nt", 1540, "First crop for the title card.", 1);
  decision(
    "poster-selection",
    "aa",
    1480,
    "Changes requested",
    "Leave more room above the head for the title.",
  );
  submit(
    "poster-selection",
    "nt",
    38,
    "Wider crop with clear space above the hair.",
    3,
  );
  submit(
    "boat-color",
    "si",
    113,
    "Warm rim with cooler water. Ready for dailies.",
  );
  decision(
    "boat-color",
    "aa",
    101,
    "Changes requested",
    "Keep the warm rim. Soften its reflection under the bow.",
  );
  submit("paint-final", "lk", 1660, "Warm neutral in the final setup.");
  decision(
    "paint-final",
    "th",
    1530,
    "Approved",
    "Keep this as the warm reference.",
  );
  submit("fur-approval", "lk", 86, "Two lighting options for the muzzle.");
  decision(
    "fur-approval",
    "aa",
    64,
    "Changes requested",
    "Reduce the orange around the nose and send another pass.",
  );
  submit("blink-pass", "nt", 110, "A shorter hold on the return.");
  decision(
    "blink-pass",
    "aa",
    47,
    "Changes requested",
    "Let the eyelids settle for two more frames before the turn.",
  );
  act("eye-fit", "rm", 31, "extension", {
    status: "Requested",
    to: offset(3),
    reason: "The resin sample needs a second cure before I can check the fit.",
  });
  act("landing-polish", "nt", 181, "extension", {
    status: "Requested",
    to: offset(4),
    reason: "Layout delivered a new camera move. I need a second pass.",
  });
  act("landing-polish", "aa", 90, "extension", {
    status: "Approved",
    requestId: newTasks.get("landing-polish")?.extensions[0].id,
    reason: "Use the extra time to check the landing at full speed.",
  });
  const addedPosts = new Set(),
    addedReports = new Set(),
    recentPosts = new Set();
  function post(channel, user, minutes, text, taskId, links = [], parent) {
    if (!channel.includes(":") && !can(project(channel), user)) return;
    if (
      taskId &&
      !d.tasks.some((t) => t.id === taskId && t.project === channel)
    )
      return;
    const valid = links.filter((l) => {
      const records =
        l.kind === "Task" ? d.tasks : l.kind === "File" ? d.files : d.boards;
      return records.some((r) => r.id === l.id && r.project === channel);
    });
    apply(
      d,
      user,
      {
        op: "post",
        project: channel,
        taskId,
        text,
        parent,
        replyTo: parent,
        links: valid,
      },
      ago(minutes),
    );
    const id = d.posts.at(-1).id;
    addedPosts.add(id);
    if (minutes < 60) recentPosts.add(id);
    return id;
  }
  const link = (kind, id, version) => ({ kind, id, version });
  const thread = post(
    "head",
    "aa",
    155,
    "@Nadia Tariq try holding the eye closed for two frames. Check the turnaround before posting another pass.",
    "t0",
    [link("Moodboard", "b1"), link("File", "sheet", 1)],
  );
  if (thread) {
    post(
      "head",
      "nt",
      99,
      "The front angle works. The far eyelid still drifts in profile.",
      "t0",
      [],
      thread,
    );
    post(
      "head",
      "si",
      35,
      "@Tariq Hasan could you check the turn at frame 52? I marked the timing here.",
      "t0",
      [link("SceneFlow", "b2")],
      thread,
    );
  }
  post(
    "head",
    "aa",
    21,
    "@Nadia Tariq please compare this pass with the eyelid task before resubmitting.",
    "blink-pass",
    [link("Task", "t0"), link("SceneFlow", "blink-cues")],
  );
  post(
    "head",
    "rm",
    93,
    "The side profile is ready. I’ve marked where the ear base meets the head.",
    "t2",
    [link("File", "blink-front")],
  );
  post(
    "prop",
    "aa",
    152,
    "Use the same camera distance for both sides.",
    "fit-check",
    [link("File", "clay-ref")],
  );
  post(
    "alif",
    "nt",
    182,
    "I’ve put the pose guide and the character still on the board.",
    null,
    [link("Moodboard", "poses")],
  );
  post(
    "paint",
    "lk",
    121,
    "Attached the warmer test and the original reference.",
    "fur-approval",
    [link("File", "fur-test"), link("Moodboard", "b3")],
  );
  post(
    "finishes",
    "aa",
    29,
    "@Lina Karim please add a side view before we send this to production.",
    "finish-review",
    [link("Moodboard", "finishes-board")],
  );
  post(
    "eye",
    "rm",
    71,
    "I’ll run the fit check after the second cure.",
    "eye-fit",
    [link("File", "socket-profile")],
  );
  post(
    "test",
    "rm",
    105,
    "There is a small gap above the iris. The latest print moves freely.",
    "iris-signoff",
  );
  post(
    "river-seq",
    "aa",
    45,
    "@Samiul Islam look at the light under the bow in the dusk pass.",
    "boat-color",
    [link("Moodboard", "river-mood")],
  );
  post(
    "landing",
    "nt",
    14,
    "@Arif Ahmed the new camera is in. Shall I hold the landing for two more frames?",
    "landing-polish",
    [link("File", "boat-position")],
  );
  post(
    "camp",
    "nt",
    89,
    "A darker foreground would bring the path forward.",
    "camp-paint",
  );
  post(
    "projection",
    "si",
    17,
    "@Rafi Mahmud we can use the center aisle for the rear-row check.",
    "wall-align",
    [link("File", "wall")],
  );
  post(
    "rehearsal",
    "rm",
    11,
    "@Tariq Hasan I’ve checked the set marks. Can you confirm the cast call time?",
    null,
    [link("Task", "dress-notes")],
  );
  post(
    "stage",
    "th",
    189,
    "Bring the updated stage positions to rehearsal.",
    null,
    [link("Moodboard", "screen-map")],
  );
  post(
    "web",
    "si",
    161,
    "The homepage board now includes the mobile poster.",
    null,
    [link("Moodboard", "site-direction")],
  );
  post(
    "reel",
    "nt",
    41,
    "The third crop leaves room for the title. I’ve pinned it for review.",
    "poster-selection",
    [link("File", "reel-still", 3), link("Moodboard", "posters")],
  );
  post(
    "reel",
    "aa",
    76,
    "Check the cut against the cue and use the notes in SceneFlow.",
    "edit-reel",
    [link("SceneFlow", "edit-review")],
  );
  post(
    "sound-bed",
    "aa",
    147,
    "Keep the background subtle during dialogue.",
    "river-fx",
    [link("File", "cue-ref")],
  );
  post(
    "audio",
    "nt",
    100,
    "I’ve separated the water cues from the footsteps. The ambience pass is in Location ambience.",
  );
  for (const [channel, author, m, body] of [
    [
      "team:Animation",
      "nt",
      85,
      "Could everyone bring a ten-frame preview to dailies?",
    ],
    ["team:Fabrication", "rm", 68, "The next cure window starts after lunch."],
    [
      "team:Paint",
      "aa",
      71,
      "Let’s collect the chosen swatches in Finish samples.",
    ],
    [
      "team:character",
      "aa",
      155,
      "Keep the turnaround and the fit check together for the next review.",
    ],
    [
      "dm:aa:th",
      "aa",
      25,
      "The new poster is ready for sign-off. Please check the title clearance.",
    ],
    [
      "dm:aa:lk",
      "lk",
      183,
      "I’ll send the second paint pass before the next check-in.",
    ],
    [
      "dm:nt:si",
      "si",
      60,
      "I left the river lighting reference in River crossing.",
    ],
    [
      "dm:aa:rm",
      "aa",
      210,
      "Please log the projector issue with the equipment details.",
    ],
  ])
    if (
      channel.startsWith("dm:") ||
      view(d, author).teams.some((x) => "team:" + x.id === channel)
    )
      post(channel, author, m, body);
  // Give each example a real workflow with the same recipients and validation
  // as a manually created request.
  function request(u, minutes, type, reason, fields, actions = []) {
    apply(
      d,
      u,
      {
        op: "report",
        type,
        reason,
        date: offset(0),
        ...fields,
        request: crypto.randomUUID(),
      },
      ago(minutes),
    );
    const r = d.reports[0];
    addedReports.add(r.id);
    for (const [by, m, status, note] of actions)
      apply(d, by, { op: "decision", id: r.id, status, note }, ago(m));
  }
  request(
    "nt",
    1730,
    "Leave",
    "Family travel. The camera handoff is covered.",
    { date: offset(7), end: offset(8), leaveType: "Casual" },
    [["aa", 1440, "Approved", "Samiul will handle the camera handoff."]],
  );
  request(
    "aa",
    1310,
    "Equipment",
    "The preview display flickered during review.",
    { equipment: "Review monitor 02" },
    [
      ["th", 1100, "In review"],
      [
        "th",
        1020,
        "Resolved",
        "The display cable was replaced and the test ran cleanly.",
      ],
    ],
  );
  request(
    "rm",
    253,
    "Equipment",
    "The left edge loses focus after warm-up.",
    { equipment: "Stage projector", task: newTasks.get("wall-align")?.id },
    [
      ["aa", 195, "In review"],
      ["aa", 165, "Escalated", "A spare unit needs studio approval."],
    ],
  );
  request(
    "si",
    138,
    "Attendance correction",
    "Yesterday’s remote checkout is missing. Please verify the end of the shift.",
    { date: offset(-1) },
    [
      [
        "th",
        92,
        "Needs information",
        "What time did your session end in Dhaka?",
      ],
    ],
  );
  request(
    "lk",
    77,
    "Bug report",
    "I can open the board but the first preview appears blank until I refresh.",
    {
      system: "Moodboard",
      summary: "First preview is blank",
      task: newTasks.get("finish-review")?.id,
    },
  );
  request(
    "th",
    62,
    "Early leave",
    "Off-site review after the production meeting.",
    { date: offset(2), time: "16:00" },
  );
  request("nt", 36, "Leave", "I’ll finish the landing pass before the break.", {
    date: offset(11),
    end: offset(11),
    leaveType: "Casual",
  });
  request("aa", 18, "Leave", "The department has confirmed review coverage.", {
    date: offset(9),
    end: offset(10),
    leaveType: "Casual",
  });
  for (const user of ["nt", "si", "rm", "aa", "th"]) {
    const remote = user === "si",
      source = remote ? "WFH" : "Device";
    const oldest = Math.min(
      now,
      ...d.events.filter((e) => e.user === user).map((e) => e.at),
    );
    for (let k = 12; k > 0; k--) {
      const workDate = offset(-k);
      const start =
        Date.parse(workDate + "T09:30:00+06:00") + ((k * 7) % 23) * 60000;
      const end = start + (460 + ((k * 11) % 62)) * 60000;
      if (end >= oldest || new Date(start).getUTCDay() === 5) continue;
      for (const dir of ["IN", "OUT"]) {
        const at = dir === "IN" ? start : end;
        d.events.push({
          id: "sample-" + user + "-" + workDate + "-" + dir,
          user,
          workDate,
          at,
          received: at,
          dir,
          mode: remote ? "WFH" : "Studio",
          source,
        });
      }
    }
  }
  d.events.sort((a, b) => a.at - b.at);
  // Historic examples are already read. Keep the new scenarios and any existing
  // unread messages visible. Actionable reviews remain until a decision is made.
  for (const user of Object.keys(people)) {
    const old = updates(view(d, user)).filter(
      (r) =>
        (!r.action && newTasks.has(r.task) && !r.comment && r.at < ago(300)) ||
        ((r.post || r.comment) &&
          d.posts.some(
            (m) =>
              m.id === r.id && addedPosts.has(m.id) && !recentPosts.has(m.id),
          )) ||
        (r.request && addedReports.has(r.request) && r.at < ago(600)),
    );
    d.read[user] = [
      ...new Set([...(d.read[user] || []), ...old.map((r) => r.id)]),
    ];
  }
  d.examples = { ...d.examples, productionWeek: 1 };
  d.contentRev = ++d.rev;
  return true;
}
