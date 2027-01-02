import { studioRoute } from "./studio/routes.mjs";
import { ancestry } from "./organization.mjs";

export const tools = ["Moodboard", "Cutroom", "SceneFlow"];
export const refKey = (r) =>
  JSON.stringify([
    r.kind,
    r.id,
    r.scene,
    r.image,
    r.clip,
    r.at,
    r.feedback,
    r.file,
    r.version,
    r.card,
  ]);
// Use SceneFlow's 24 fps timecode throughout project pages, tasks and discussions.
export const cueTime = (seconds, fps = 24) => {
  const f = Math.max(0, Math.round(seconds * fps));
  return [Math.floor(f / (60 * fps)), Math.floor(f / fps) % 60, f % fps]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};
export const boardRef = (b) => ({ kind: b.type, id: b.id });
export const sceneRef = (b, s) => ({ ...boardRef(b), scene: s.id });
// The source frame, not the original timeline position, survives a re-cut.
export function locateFrame(board, r) {
  if (!r.clip || r.sourceTime == null) return r;
  const shot = board?.shots?.find((s) => s.clip === r.clip);
  const note = board?.notes?.find((n) => n.feedback === r.feedback);
  const sameMedia = (x) => x && x.file === r.file && x.version === r.version;
  if (r.feedback && sameMedia(note) && note.sourceTime === r.sourceTime)
    return note;
  if (
    !r.feedback &&
    sameMedia(shot) &&
    r.sourceTime >= shot.offset &&
    r.sourceTime < shot.offset + shot.length * (shot.speed || 1)
  ) {
    if(shot.fps) {
      const frame=Math.round((r.sourceTime-shot.offset)*shot.fps);
      const previous=Math.round((r.at-shot.start)*shot.fps);
      const index=previous>=0 && previous<Math.round(shot.length*shot.fps) &&
        Math.floor(previous*shot.speed)===frame?previous:Math.ceil(frame/shot.speed);
      if(index<Math.round(shot.length*shot.fps) && Math.floor(index*shot.speed)===frame)
        return moment(board,shot,shot.start+index/shot.fps);
    } else return moment(board, shot, shot.start + r.sourceTime - shot.offset);
  }
  const saved = shot?.takes?.find(sameMedia);
  return { ...r, take: saved?.take ?? r.take, archived: true };
}
export function frameToken(r) {
  return (
    "!" +
    [r.clip, r.file, r.version, r.sourceTime]
      .map((x) => encodeURIComponent(String(x)).replaceAll("~", "%7E"))
      .join("~")
  );
}
export function parseFrame(token) {
  if (!token?.startsWith("!")) return;
  try {
    const [clip, file, v, at] = token
      .slice(1)
      .split("~")
      .map(decodeURIComponent);
    if (
      short(clip) &&
      short(file) &&
      Number.isInteger(+v) &&
      +v > 0 &&
      validTime(+at)
    )
      return { clip, file, version: +v, sourceTime: +at };
  } catch {
    /* A damaged link must not open an unrelated frame. */
  }
}
export function sourceRoute(d, r) {
  const b = d.boards.find((x) => x.id === r.id && x.type === r.kind);
  if (!b) return [];
  if (b.record?.checkpoint_id) {
    const project=b.project;
    if (b.record.kind==="story") return studioRoute({project,flow:b.id,mode:"storyboard"});
    if (b.record.kind==="cut") {
      const point=locateFrame(b,r);
      return studioRoute({project,flow:b.id,...(r.clip&&!point.archived?
        {source:r.clip,at:point.at,anchor:"moment",mode:"view"}:{})});
    }
    const route=studioRoute({project,module:"writer",script:b.id,
      ...(r.scene?{anchor:r.scene}:r.image||r.card?{card:r.image||r.card}:{})});
    if (b.record.kind==="mood")route[0]="Moodboard";
    return route;
  }
  const args = [r.kind, b.project, r.id];
  if (r.scene) args.push(r.scene);
  else if (r.image || r.card) args.push(encodeURIComponent(r.image || r.card));
  else if (r.at != null) {
    const point = locateFrame(b, r);
    args.push(String(point.at));
    if (r.feedback && !point.archived)
      args.push(encodeURIComponent(r.feedback));
    else if (r.clip && r.file) args.push(frameToken(r));
  }
  return args;
}

export function describe(d, r) {
  const b = d.boards.find((x) => x.id === r.id && x.type === r.kind);
  const file = d.files.find(
    (f) => f.id === (r.kind === "File" ? r.id : r.file),
  );
  const scene = b?.scenes?.find((x) => x.id === r.scene);
  const pinned = r.card && b?.pins?.find((x) => x.card === r.card)?.target;
  const cardTitle =
    pinned &&
    (pinned.kind === "Task"
      ? d.tasks.find((t) => t.id === pinned.id)?.title
      : pinned.shot ||
        d.boards
          .find((x) => x.id === pinned.id)
          ?.scenes?.find((x) => x.id === pinned.scene)?.heading);
  const target = locateFrame(b, r);
  const detail =
    scene?.heading ||
    (r.card && (cardTitle || "Linked card")) ||
    (r.at != null
      ? [
          target.shot,
          target.take && "V" + target.take,
          target.archived
            ? "Saved frame " + cueTime(r.sourceTime)
            : cueTime(target.at),
        ]
          .filter(Boolean)
          .join(" · ")
      : r.image
        ? file?.name
        : "");
  const title = b?.name || file?.name || "Unavailable";
  return {
    b,
    file,
    scene,
    title,
    detail,
    label: [title, detail].filter(Boolean).join(" · "),
  };
}

const short = (s) => typeof s === "string" && s !== "" && s.length <= 160;
const validTime = (t) => Number.isFinite(t) && t >= 0 && t <= 604800;
function media(files, key) {
  if (typeof key !== "string") return;
  const [id, v] = key.split(":"),
    version = Number(v);
  const file = files.find((f) => f.id === id);
  if (file && Number.isInteger(version) && file.versions[version - 1])
    return { file: id, version };
}

// Describe saved content without sending the editor's canvas or embedded recordings to every page.
export function boardSummary(b, doc, allFiles) {
  if (b.type === "Cutroom") return {};
  const files = allFiles.filter((f) => f.project === b.project);
  const initial = b.items
    .map((k) => files.find((f) => f.id === k))
    .filter(Boolean);
  if (b.type === "Moodboard") {
    const items =
      doc?.present?.items ??
      initial
        .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f.name))
        .map((f) => ({
          id: "ref-" + f.id,
          image: { assetVersionId: f.id + ":1" },
        }));
    const images = items.flatMap((i) => {
      const source = media(files, i?.image?.assetVersionId);
      return short(i?.id) && source ? [{ image: i.id, ...source }] : [];
    });
    return { images };
  }
  const f = initial.find((f) => f.versions[0]?.src === "spin.mp4");
  const clips =
    doc?.project?.clips ??
    (f
      ? [
          {
            id: "clip1",
            name: "01_010",
            start: 0,
            length: 3,
            offset: 0,
            active: "v1",
            versions: [{ id: "v1", mediaId: f.id + ":1" }],
          },
        ]
      : []);
  const shots = [],
    notes = [];
  for (const c of clips) {
    if (
      !short(c?.id) ||
      !Array.isArray(c.versions) ||
      ![c.start, c.length, c.offset].every(validTime)
    )
      continue;
    const shot = short(c.name) ? c.name : "Shot";
    const takes = c.versions.flatMap((v, i) => {
      const file = media(files, v?.mediaId);
      return file && short(v.id)
        ? [
            {
              ...file,
              take: i + 1,
              key: v.id,
              stage: short(v.stage) ? v.stage : "Not Set",
              author: short(v.author) ? v.author : "",
              duration: validTime(v.duration) ? v.duration : c.length,
            },
          ]
        : [];
    });
    const source = takes.find((t) => t.key === c.active);
    if (source)
      shots.push({
        clip: c.id,
        shot,
        start: c.start,
        length: c.length,
        offset: c.offset,
        ...source,
        takes,
      });
    if (!Array.isArray(doc?.project?.feedback)) continue;
    for (const n of doc.project.feedback) {
      if (
        !short(n?.id) ||
        n.clipId !== c.id ||
        !validTime(n.sourceTime) ||
        n.status === "draft"
      )
        continue;
      const src = takes.find((t) => t.key === n.versionId);
      const tags = (Array.isArray(n.frameTags) ? n.frameTags : [n.frameTag])
        .map((t) => t?.label)
        .filter(short)
        .slice(0, 6);
      if (src)
        notes.push({
          clip: c.id,
          shot,
          feedback: n.id,
          note:
            (typeof n.text === "string" && n.text.trim().slice(0, 1000)) ||
            tags.join(", ") ||
            { drawing: "Drawing", voice: "Voice note" }[n.kind] ||
            "Frame note",
          status: ["pending", "done", "approved"].includes(n.status)
            ? n.status
            : "pending",
          reverted: !!n.reverted,
          at: Math.max(0, c.start + n.sourceTime - c.offset),
          sourceTime: n.sourceTime,
          ...src,
        });
    }
  }
  return {
    shots: shots.sort((a, b) => a.start - b.start),
    notes: notes.sort((a, b) => a.at - b.at),
  };
}

export function moment(b, shot, at = shot.start) {
  const { clip, file, version } = shot;
  return {
    ...boardRef(b),
    clip,
    file,
    version,
    shot: shot.shot,
    take: shot.take,
    at,
    sourceTime: shot.fps ?
      shot.offset + Math.floor(Math.round((at-shot.start)*shot.fps)*shot.speed)/shot.fps :
      shot.offset + at - shot.start,
  };
}

function checked(test) {
  if (!test) throw Error("Choose an available reference from this project.");
}

export function resolveReference(v, project, r, parentFiles = false) {
  checked(r && typeof r.id === "string");
  const { kind, id } = r;
  if (kind === "File") {
    const p = v.projects.find((x) => x.id === project);
    const f = v.files.find((x) => x.id === id);
    checked(
      parentFiles &&
        f &&
        ancestry(v.projects, p).some((x) => x.id === f.project),
    );
    const version = r.version ?? f.versions.length;
    checked(Number.isInteger(version) && f.versions[version - 1]);
    return { kind, id, version };
  }
  const b = v.boards.find(
    (x) => x.project === project && x.id === id && x.type === kind,
  );
  checked(b && tools.includes(kind));
  if (r.scene != null) {
    checked(kind === "Cutroom" && b.scenes.some((s) => s.id === r.scene));
    return { kind, id, scene: r.scene };
  }
  if (r.image != null) {
    const image = b.images?.find((i) => i.image === r.image);
    checked(
      image &&
        (r.file == null || image.file === r.file) &&
        (r.version == null || image.version === r.version),
    );
    return { kind, id, ...image };
  }
  if (r.feedback != null) {
    const note = b.notes?.find((n) => n.feedback === r.feedback);
    checked(note);
    return { kind, id, ...note };
  }
  if (r.at != null || r.clip != null) {
    const c = b.shots?.find((x) => x.clip === r.clip);
    checked(
      c &&
        validTime(r.at) &&
        r.at >= c.start &&
        r.at < c.start + c.length &&
        (r.sourceTime == null || Number.isFinite(r.sourceTime)) &&
        (r.version == null || r.version === c.version) &&
        (r.file == null || r.file === c.file),
    );
    return moment(b, c, r.at);
  }
  return { kind, id };
}

export function visibleReferences(d, tasks, files, boards) {
  return Object.fromEntries(
    tasks.flatMap((t) => {
      const refs = d.taskReferences?.[t.id]?.filter((r) =>
        r.kind === "File"
          ? files.some((f) => f.id === r.id)
          : !boards || boards.some((b) => b.id === r.id),
      );
      return refs?.length ? [[t.id, refs]] : [];
    }),
  );
}
export function references(v, project, input, previous = [], task = false) {
  checked(Array.isArray(input) && input.length <= 40);
  const refs = input.map((r) => {
    checked(r && typeof r === "object");
    const stored = previous.find((x) => refKey(x) === refKey(r));
    const result = stored || resolveReference(v, project, r, task);
    checked(task || ["Moodboard", "SceneFlow"].includes(result.kind));
    return result;
  });
  return [...new Map(refs.map((r) => [refKey(r), r])).values()];
}
export function setTaskRefs(d, v, t, input) {
  const visible = v.taskReferences[t.id] || [];
  const hidden = (d.taskReferences?.[t.id] || []).filter(
    (r) => !visible.includes(r),
  );
  const refs = references(v, t.project, input, visible, true);
  d.taskReferences ??= {};
  d.taskReferences[t.id] = [...hidden, ...refs];
}

export function addCreativeExamples(d) {
  if (d.examples?.creativeLinks) return;
  const updated = d.boards.find((b) => b.id === "b2")?.updated || Date.now();
  const mood = (id) => ({ kind: "Moodboard", id });
  const script = (id, project, name, scenes) => {
    if (
      !d.projects.some((p) => p.id === project) ||
      d.boards.some((b) => b.id === id)
    )
      return;
    d.boards.push({
      type: "Cutroom",
      id,
      project,
      name,
      owner: "aa",
      updated,
      items: [],
      revision: 1,
      count: scenes.length,
      scenes: scenes.map(([heading, body, refs], i) => ({
        id: "scene-" + (i + 1),
        heading,
        body,
        refs: refs.filter((r) =>
          d.boards.some((b) => b.id === r.id && b.project === project),
        ),
      })),
    });
  };
  const blink = d.boards.find((b) => b.id === "b2");
  const shot = blink && boardSummary(blink, d.documents?.b2, d.files).shots[0];
  const cue =
    shot && moment(blink, shot, shot.start + Math.min(52 / 24, shot.length));
  script("head-script", "head", "The first blink", [
    [
      "01 · A sound off screen",
      "The head turns toward a soft knock. Keep the ears still until the eyes find the source.",
      [mood("b1")],
    ],
    [
      "02 · The blink",
      "Hold the gaze for two frames. The upper lid leads the blink, then the lower lid follows. Let the eyes settle before the turn.",
      [mood("b1"), ...(cue ? [cue] : [])],
    ],
    [
      "03 · Settle",
      "The head comes to rest. Hold on the expression before cutting away.",
      [{ kind: "SceneFlow", id: "blink-cues" }],
    ],
  ]);
  script("river-script", "may", "River crossing", [
    [
      "01 · At the bank",
      "A boat slips out of the reeds. Hold the warm reflection on the water.",
      [mood("may-colors")],
    ],
    [
      "02 · Crossing",
      "Follow the boat until it disappears behind the trees.",
      [],
    ],
  ]);
  d.taskReferences ??= {};
  if (
    d.tasks.some((t) => t.id === "t0" && t.project === "head") &&
    d.boards.some((b) => b.id === "head-script")
  )
    d.taskReferences.t0 ??= [
      { kind: "Cutroom", id: "head-script", scene: "scene-2" },
    ];
  if (d.tasks.some((t) => t.id === "t1" && t.project === "head") && cue)
    d.taskReferences.t1 ??= [cue];
  if (
    d.tasks.some((t) => t.id === "t17" && t.project === "may") &&
    d.boards.some((b) => b.id === "river-script")
  )
    d.taskReferences.t17 ??= [
      { kind: "Cutroom", id: "river-script", scene: "scene-2" },
    ];
  d.examples = { ...d.examples, creativeLinks: true };
}
