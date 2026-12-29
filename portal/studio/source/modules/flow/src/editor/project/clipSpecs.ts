import type { Clip, JsonValue, Project } from "./types.ts";

export type ClipSpec = {
  scale: number;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  cropTop: number;
  cropBottom: number;
  cropLeft: number;
  cropRight: number;
  transition46: number;

  fadeIn: number;
  fadeOut: number;
};
export const defaultClipSpec: ClipSpec = {
  scale: 100,
  x: 0,
  y: 0,
  rotation: 0,
  opacity: 100,
  cropTop: 0,
  cropBottom: 0,
  cropLeft: 0,
  cropRight: 0,
  transition46: 0,

  fadeIn: 0,
  fadeOut: 0,
};
const bounds: Record<keyof ClipSpec, [number, number]> = {
  scale: [1, 800],
  x: [-200, 200],
  y: [-200, 200],
  rotation: [-360, 360],
  opacity: [0, 100],
  cropTop: [0, 99],
  cropBottom: [0, 99],
  cropLeft: [0, 99],
  cropRight: [0, 99],
  transition46: [0, 5],

  fadeIn: [0, 30],
  fadeOut: [0, 30],
};
export function sanitizeClipSpec(value: unknown): ClipSpec {
  const input =
    value && typeof value === "object" ? (value as Partial<ClipSpec>) : {};
  return Object.fromEntries(
    Object.entries(defaultClipSpec).map(([key, fallback]) => {
      const field = key as keyof ClipSpec;
      const number = Number(input[field] ?? fallback);
      return [
        key,
        Number.isFinite(number)
          ? Math.max(bounds[field][0], Math.min(bounds[field][1], number))
          : fallback,
      ];
    }),
  ) as ClipSpec;
}
export function clipSpecKey(
  project: Pick<Project, "activeSequenceId">,
  clipId: string,
) {
  return `${project.activeSequenceId ?? "main"}:${clipId}`;
}
export function clipSpecsMap(project: Project): Record<string, JsonValue> {
  const value = project.workspaceSettings?.clipSpecs;
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}
export function readClipSpec(
  project: Project | undefined,
  clipId: string | undefined,
): ClipSpec {
  if (!project || !clipId) return { ...defaultClipSpec };
  return sanitizeClipSpec(clipSpecsMap(project)[clipSpecKey(project, clipId)]);
}
export function writeClipSpec(
  project: Project,
  clipId: string,
  spec: ClipSpec,
) {
  project.workspaceSettings ??= {};
  project.workspaceSettings.clipSpecs = {
    ...clipSpecsMap(project),
    [clipSpecKey(project, clipId)]: sanitizeClipSpec(spec),
  };
}
export function copyClipSpec(project: Project, from: string, to: string) {
  const value = clipSpecsMap(project)[clipSpecKey(project, from)];
  if (value) writeClipSpec(project, to, sanitizeClipSpec(value));
}
export function copySequenceSpecs(project: Project, from: string, to: string) {
  const map = { ...clipSpecsMap(project) };
  for (const [key, value] of Object.entries(map))
    if (key.startsWith(`${from}:`))
      map[`${to}:${key.slice(from.length + 1)}`] = structuredClone(value);
  if (Object.keys(map).length) {
    project.workspaceSettings ??= {};
    project.workspaceSettings.clipSpecs = map;
  }
}
export function clipOpacity(
  spec: ClipSpec,
  clip: Pick<Clip, "start" | "length">,
  time: number,
): number {
  if(spec.transition46>=2)return spec.opacity/100;
  const elapsed = Math.max(0, time - clip.start);
  const remaining = Math.max(0, clip.start + clip.length - time);
  const fadeIn = Math.min(spec.fadeIn, clip.length / 2);
  const fadeOut = Math.min(spec.fadeOut, clip.length / 2);
  return (
    (spec.opacity / 100) *
    Math.min(
      1,
      fadeIn ? elapsed / fadeIn : 1,
      fadeOut ? remaining / fadeOut : 1,
    )
  );
}
export function clipVideoStyle(
  spec: ClipSpec,
  clip: Pick<Clip, "start" | "length">,
  time: number,
) {
  return {
    clipPath: 'inset('+[spec.cropTop,spec.cropRight,spec.cropBottom,spec.cropLeft].map(v=>(v||0)+'%').join(' ')+')',
    maskImage:(()=>{
      const t=spec.transition46
      if(!t||t<2)return undefined
      const a=Math.min(1,Math.max(0,clipOpacity({...spec,opacity:100,transition46:0},clip,time)))
      if(a>=1)return undefined
      if(t<=3)return 'linear-gradient(to '+(t===2?'left':'right')+',black '+a*100+'%,transparent '+a*100+'%)'
      return t===4?'radial-gradient(circle farthest-corner,black '+a*100+'%,transparent '+a*100+'%)':'radial-gradient(circle farthest-corner,transparent '+(1-a)*100+'%,black '+(1-a)*100+'%)'
    })(),
    transform: `translate(${spec.x}%, ${spec.y}%) rotate(${spec.rotation}deg) scale(${spec.scale / 100})`,
    transformOrigin: "50% 50%",
    opacity: clipOpacity(spec, clip, time),
  };
}
