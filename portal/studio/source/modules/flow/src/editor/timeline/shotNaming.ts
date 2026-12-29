import type { Project } from "../project/types.ts";

function codeParts(name: string) {
  const match = name
    .trim()
    .match(/^(?:scene\s*)?(\d+[a-z]*)\s*[-_]\s*(\d+)(?:\s+([a-z]+))?$/i);
  return match
    ? {
        scene: match[1].replace(/^0+(?=\d)/, "").toUpperCase(),
        shot: Number(match[2]),
        suffix: match[3]?.toUpperCase() ?? "",
      }
    : null;
}
function codeKey(name: string) {
  const parts = codeParts(name);
  return parts
    ? `${parts.scene}_${parts.shot}${parts.suffix ? ` ${parts.suffix}` : ""}`
    : name.trim().toUpperCase();
}
function occupied(project: Pick<Project, "clips" | "shots">) {
  return new Set(
    [
      ...project.clips.map((clip) => clip.name),
      ...Object.keys(project.shots),
    ].map(codeKey),
  );
}

/** Preserve a cut's scene/shot identity, giving each subsequent segment B, C, … AA. */
export function splitShotName(
  project: Pick<Project, "clips" | "shots">,
  original: string,
  bladeId?: string,
) {
  const names = occupied(project);
  const source = bladeId && project.clips.find((c) => c.id === bladeId),
    parts = codeParts(original);
  if (source && parts) {
    const next = project.clips
      .filter((c) => c.layerId === source.layerId && c.start > source.start)
      .sort((a, b) => a.start - b.start)[0];
    const candidate = parts.scene + "_" + (parts.shot + 1);
    if (
      (!next || codeParts(next.name)?.scene !== parts.scene) &&
      !names.has(candidate)
    )
      return candidate;
  }
  const base = original.trim().replace(/\s+[a-z]+$/i, "");
  for (let index = 2; ; index++) {
    let n = index,
      suffix = "";
    while (n > 0) {
      n--;
      suffix = String.fromCharCode(65 + (n % 26)) + suffix;
      n = Math.floor(n / 26);
    }
    const name = `${base} ${suffix}`;
    if (!names.has(codeKey(name))) return name;
  }
}

/** Sources acquire the next shot code in the destination scene, independently of filenames. */
export function nextShotName(
  project: Pick<Project, "clips" | "shots">,
  neighbor?: string,
) {
  const names = occupied(project);
  const parents = project.clips
    .filter((clip) => clip.layerId === "parent")
    .sort((a, b) => a.start - b.start);
  const scene =
    codeParts(neighbor ?? parents.at(-1)?.name ?? "1_0")?.scene ?? "1";
  let shot =
    Math.max(
      0,
      ...[
        ...project.clips.map((clip) => clip.name),
        ...Object.keys(project.shots),
      ]
        .map(codeParts)
        .filter((parts) => parts?.scene === scene)
        .map((parts) => parts!.shot),
    ) + 1;
  while (names.has(`${scene}_${shot}`)) shot++;
  return `${scene}_${shot}`;
}

export function resequenceShots(
  project: Project,
  ids: readonly string[],
  scene: number | string,
  first: number,
  mode = "skip",
  suffix = "",
) {
  if (
    !/^([1-9]\d*)[a-z]*$/i.test(String(scene)) ||
    !Number.isInteger(first) ||
    first < 1
  )
    throw Error("Use positive whole numbers for the scene and first shot.");
  const selected = new Set(ids);
  const owners = new Set(
    project.clips
      .filter((clip) => selected.has(clip.id))
      .map((clip) => clip.parentId ?? clip.id),
  );
  const parents = project.clips
    .filter((clip) => !clip.parentId && owners.has(clip.id))
    .sort((a, b) => a.start - b.start);
  if (!parents.length) throw Error("Select the shots to sequence.");
  scene = String(scene).toUpperCase();
  if (mode === "previous" || mode === "continue" || mode === "new") {
    const prev = project.clips
      .filter(
        (c) =>
          !c.parentId &&
          c.layerId === parents[0].layerId &&
          c.start < parents[0].start,
      )
      .sort((a, b) => b.start - a.start)[0];
    const parts = codeParts(prev?.name ?? "");
    if (parts) {
      scene = parts.scene;
      first = parts.shot + 1;
    }
    if (mode === "new") {
      scene = String(
        Math.max(
          0,
          ...project.clips.map((c) =>
            parseInt(codeParts(c.name)?.scene ?? "0"),
          ),
        ) + 1,
      );
      first = 1;
    }
  }
  const affected = project.clips.filter((clip) =>
    owners.has(clip.parentId ?? clip.id),
  );
  const locked = project.layers.find(
    (layer) =>
      layer.locked && affected.some((clip) => clip.layerId === layer.id),
  );
  if (locked)
    throw Error(`Unlock ${locked.name} before sequencing these shots.`);
  const used = new Set(
    project.clips
      .filter((clip) => !owners.has(clip.parentId ?? clip.id))
      .map((clip) => codeKey(clip.name)),
  );
  let previousScene = "";
  if (mode === "reset") {
    const previous = project.clips
      .filter(
        (c) =>
          !c.parentId &&
          c.layerId === parents[0].layerId &&
          c.start < parents[0].start,
      )
      .sort((a, b) => b.start - a.start)[0];
    const prior = codeParts(previous?.name ?? "");
    const initial = codeParts(parents[0].name)?.scene;
    scene = prior
      ? prior.scene === initial
        ? prior.scene
        : String(parseInt(prior.scene) + 1)
      : "1";
    first = prior && prior.scene === initial ? prior.shot + 1 : 1;
  }
  let number = first;
  const changes = new Map<string, { before: string; after: string }>();
  for (const parent of parents) {
    if (mode === "reset") {
      const original = codeParts(parent.name)?.scene ?? "unknown";
      if (previousScene && original !== previousScene) {
        scene = String(parseInt(scene) + 1);
        number = 1;
      }
      previousScene = original;
    }
    if (mode === "skip") while (used.has(scene + "_" + number)) number++;
    const base =
      scene +
      "_" +
      number++ +
      (mode === "manual" && suffix.trim()
        ? " " + suffix.trim().toUpperCase()
        : "");
    if (
      (mode === "reset" || mode === "continue" || mode === "manual") &&
      used.has(base)
    )
      throw Error(
        "Shot " +
          base +
          " already exists. Select a different starting code or include that shot.",
      );
    let next = base;
    for (let i = 1; used.has(next); i++) {
      let n = i,
        suffix = "";
      while (n) {
        n--;
        suffix = String.fromCharCode(65 + (n % 26)) + suffix;
        n = Math.floor(n / 26);
      }
      next = base + " " + suffix;
    }
    used.add(next);
    changes.set(parent.id, { before: parent.name, after: next });
  }
  const shotData = { ...project.shots };
  for (const clip of affected) {
    const next = changes.get(clip.parentId ?? clip.id);
    if (next && (clip.layerId === "parent" || clip.name === next.before))
      clip.name = next.after;
  }
  for (const { before, after } of changes.values())
    project.shots[after] = { ...(shotData[before] ?? {}) };
  for (const { before } of changes.values())
    if (!project.clips.some((clip) => clip.name === before))
      delete project.shots[before];
}
