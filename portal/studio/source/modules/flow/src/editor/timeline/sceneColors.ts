import { shotCode } from "../project/workflow";

const palette = [
  "#477ec4",
  "#db9254",
  "#9876c4",
  "#4c9b86",
  "#c46d89",
  "#849c53",
  "#649db0",
];

export function sceneLabel(clipName: string) {
  const code = shotCode(clipName);
  return code.shot ? `Scene ${code.scene}` : "Unnumbered scene";
}

export function sceneColor(scene: string, overrides: Record<string, string> = {}) {
  if (overrides[scene]) return overrides[scene];
  const value = scene.trim().replace(/^scene\s*/i, "");
  const parsed = Number(value);
  const number = Number.isFinite(parsed)
    ? Math.max(0, Math.trunc(parsed) - 1)
    : [...value].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  if (number < palette.length) return palette[number];
  // Additional scene numbers get stable colors without cycling the first seven.
  const hash = Math.imul(number, 0x9e3779b1);
  const channels = [16, 8, 0].map((shift) =>
    (72 + ((hash >>> shift) & 127)).toString(16),
  );
  return `#${channels.join("")}`;
}
