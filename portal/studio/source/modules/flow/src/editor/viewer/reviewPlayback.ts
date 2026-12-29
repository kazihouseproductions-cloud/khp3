import type { Clip, Feedback, Project } from "../project/types";
import { feedbackTimelineTime } from "../project/workflow.ts";

export function feedbackReviewWindow(
  clip: Clip,
  note: Feedback,
  seconds: number,
) {
  const radius = Math.max(0.25, Number.isFinite(seconds) ? seconds : 3);
  const point = feedbackTimelineTime(note, clip);
  const start = Math.max(clip.start, point - (seconds===0?0:radius));
  const end = Math.min(clip.start + clip.length, point + (seconds===0?1/24:radius));
  return end > start
    ? { start, end, point, feedbackId: note.id, clipId: clip.id }
    : null;
}

export function reviewNotes(
  project: Project,
  clip: Clip | undefined,
  previous: boolean,
) {
  if (!clip) return [];
  return project.feedback.filter(
    (note) =>
      note.clipId === clip.id &&
      note.status !== "draft" &&
      (previous || note.versionId === clip.active),
  );
}

export function nearestReviewNote(
  project: Project,
  clip: Clip | undefined,
  time: number,
  previous: boolean,
  radius = Infinity,
) {
  if (!clip) return undefined;
  return reviewNotes(project, clip, previous)
    .map((note) => ({
      note,
      distance: Math.abs(time - feedbackTimelineTime(note, clip)),
    }))
    .filter((entry) => entry.distance <= radius)
    .sort(
      (a, b) => a.distance - b.distance || a.note.created - b.note.created,
    )[0]?.note;
}

export function comparisonForFeedback(clip: Clip, note?: Feedback) {
  if (clip.versions.length < 2) return null;
  const other =
    note &&
    note.versionId !== clip.active &&
    clip.versions.some((v) => v.id === note.versionId)
      ? note.versionId
      : [...clip.versions]
          .filter((v) => v.id !== clip.active)
          .sort((a, b) => a.created - b.created)
          .at(-1)?.id;
  return other ? { clipId: clip.id, a: other, b: clip.active } : null;
}

export function loopReviewTime(
  next: number,
  window: { start: number; end: number } | null,
) {
  if (!window || next < window.end) return next;
  return (
    window.start +
    ((next - window.end) % Math.max(1 / 24, window.end - window.start))
  );
}

// Loop eligibility is independent of the feedback navigator and comparison.
export function reviewLoopAt(project:Project,clip:Clip|undefined,time:number,seconds:number,
  statuses:readonly string[],selected:string|null,skip:{clipId:string;through:number}|null){
  if(!clip||!statuses.length)return null
  let first=null as ReturnType<typeof feedbackReviewWindow>
  for(const note of project.feedback){
    if(note.clipId!==clip.id||note.status==='draft'||!statuses.includes(note.status))continue
    const range=feedbackReviewWindow(clip,note,seconds)
    if(!range||time<range.start-1e-6||time>=range.end)continue
    if(skip?.clipId===clip.id&&range.point<=skip.through)continue
    if(note.id===selected)return range
    if(!first||range.point<first.point)first=range
  }
  return first
}

export function adjacentFeedback(project:Project,time:number,direction:number,current?:string|null){
  const clips=new Map(project.clips.map(c=>[c.id,c]))
  const notes=project.feedback.flatMap(item=>{
    const clip=clips.get(item.clipId)
    return clip&&item.status!=='draft'?[{item,time:feedbackTimelineTime(item,clip)}]:[]
  }).sort((a,b)=>a.time-b.time||a.item.created-b.item.created)
  const index=notes.findIndex(n=>n.item.id===current)
  if(index>=0)return notes[(index+direction+notes.length)%notes.length]
  return direction>0?notes.find(n=>n.time>time+1e-6)??notes[0]:
    notes.reverse().find(n=>n.time<time-1e-6)??notes[0]
}
