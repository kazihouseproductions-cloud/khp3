import type { Clip, Feedback, Version } from "../project/types";

export type VersionDisplay = "off" | "latest" | "all" | "stages" | "both";
export type FeedbackMarkerMode =
  | "author"
  | "recipient"
  | "department"
  | "status"
  | "all";
export type HighlightStyle = "color" | "dim" | "pop" | "desaturate";
export type TimelinePerson = { id: string; name: string };
export type VersionTile = {
  clip: Clip;
  version: Version;
  number: number;
  start: number;
  length: number;
};

/**
 * Rows are returned from top to bottom, anchored independently to each shot.
 * A shot's oldest version is always in the row next to its primary clip.
 * Intentional overlaps stay at the same depth, just as their primary clips do.
 */
export function versionLaneRows(
  clips: Clip[],
  display: VersionDisplay,
  stage = "all",
): VersionTile[][] {
  if (display === "off") return [];
  const rows: VersionTile[][] = [];
  const groups = [...clips]
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
    .map((clip) => {
      const versions = clip.versions
        .map((version, index) => ({ version, number: index + 1 }))
        .sort(
          (a, b) =>
            a.version.created - b.version.created || a.number - b.number,
        );
      const filtered =
        stage === "all"
          ? versions
          : versions.filter((item) => item.version.stage === stage);
      const latestStage = new Map<string, (typeof filtered)[number]>();
      if (display === "stages")
        for (const item of filtered)
          latestStage.set(item.version.stage || "Not Set", item);
      return {
        clip,
        versions:
          display === "latest"
            ? filtered.slice(-1)
            : display === "stages"
              ? [...latestStage.values()].sort(
                  (a, b) =>
                    a.version.created - b.version.created ||
                    a.number - b.number,
                )
              : filtered,
      };
    });
  const depth = Math.max(0, ...groups.map((group) => group.versions.length));
  for (let index = 0; index < depth; index++)
    for (const { clip, versions } of groups) {
      const item = versions[index];
      if (!item) continue;
      const tile = { clip, ...item, start: clip.start, length: clip.length };
      (rows[index] ??= []).push(tile);
    }
  return rows.filter((row) => row.length).reverse();
}

/** Department is shown by the ring; the person colour remains the avatar fill. */
export function feedbackDepartmentColor(department?: string) {
  const code = (department || "GEN").trim().toUpperCase();
  if (/^(ANM|ANI|ANIMATION)/.test(code)) return "#a679e8";
  if (/^(ART|DES|DESIGN)/.test(code)) return "#e99750";
  if (/^(EDT|EDI|EDIT)/.test(code)) return "#50a5d8";
  if (/^(CAM|CIN)/.test(code)) return "#e47798";
  if (/^(LGT|LIG)/.test(code)) return "#d3b344";
  if (/^(SND|AUD|SOU)/.test(code)) return "#50b2a5";
  return "#91a0b1";
}

export function timelineHighlight(
  id: string,
  highlighted: ReadonlySet<string>,
  styles: readonly HighlightStyle[],
  legacyDim = false,
) {
  const matched = highlighted.has(id);
  return {
    color: matched && styles.includes("color"),
    dim:
      highlighted.size > 0 && !matched && (legacyDim || styles.includes("dim")),
    pop: matched && styles.includes("pop"),
  };
}

export function feedbackPeople(
  item: Feedback,
  clips: Clip[],
  directory: readonly TimelinePerson[] = [],
) {
  const clip = clips.find((entry) => entry.id === item.clipId);
  const version = clip?.versions.find((entry) => entry.id === item.versionId);
  const recipient = item.assigneeId
    ? (directory.find((person) => person.id === item.assigneeId)?.name ??
      "Assignee")
    : item.department || "Unassigned";
  return { sender: item.author, recipient };
}

export function horizontalTimelineWheel(
  deltaX: number,
  deltaY: number,
  shift: boolean,
  verticalOverflow: boolean,
) {
  return shift || Math.abs(deltaX) > Math.abs(deltaY) || !verticalOverflow;
}

export function stackVersions(c:Clip,display:VersionDisplay){
 const versions=[...c.versions].sort((a,b)=>a.created-b.created);
 if(display==="stages")return [...new Map(versions.map(v=>[v.stage,v])).values()];
 if(display==="both")return [...new Set(versions.map(v=>v.stage))].flatMap(stage=>versions.filter(v=>v.stage===stage));
 return versions;
}
