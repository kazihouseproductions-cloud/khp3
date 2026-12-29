import type { Clip, DropTarget, Project } from "../project/types";
import {
  insertGapAt,
  checkTracks,
  commitTimelineDraft,
  deleteClips,
  end,
  frame,
  moveClip,
  shotBlocks,
  timelineDraft,
  type ClipDrag,
} from "./timelineEdits.ts";

export type TimelineTool = "select" | "blade" | "slip" | "range";
export type TimelineAction =
  | "seek"
  | "select"
  | "upload"
  | "move"
  | "trim"
  | "command"
  | "layer";
export const mediaDragType = "application/x-sceneflow-media";

export function readMediaDragPayload(
  raw: string,
  readOnly = false,
): string | null {
  if (readOnly) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value &&
      typeof value === "object" &&
      "mediaId" in value &&
      typeof value.mediaId === "string" &&
      value.mediaId.trim()
      ? value.mediaId
      : null;
  } catch {
    return null;
  }
}

export function timelineActionAllowed(
  readOnly: boolean,
  action: TimelineAction,
) {
  return (
    !readOnly || action === "seek" || action === "select" || action === "upload"
  );
}

export function selectFromPlayhead(
  clips: Clip[],
  time: number,
  side: "left" | "right",
) {
  const at = frame(time);
  return clips
    .filter((clip) => (side === "left" ? clip.start < at : end(clip) > at))
    .map((clip) => clip.id);
}

export function deleteTimelineSelection(
  project: Project,
  ids: string[],
  author: string,
  magnetic: boolean,
  readOnly = false,
) {
  if (!timelineActionAllowed(readOnly, "command"))
    throw new Error("Switch to Edit mode to delete clips.");
  const draft = {
    ...project,
    clips: project.clips.map((clip) => ({ ...clip })),
    feedback: [...project.feedback],
  };
  deleteClips(draft, ids);
  if (magnetic) {
    const removed=shotBlocks(project.clips).filter(b=>ids.includes(b.parent.id));
    for(const c of draft.clips){
      const independent=draft.layers.find(l=>l.id===c.layerId)?.independent&&!c.parentId;
      const shift=independent?project.clips.filter(o=>ids.includes(o.id)&&o.layerId===c.layerId&&end(o)<=c.start).reduce((n,o)=>n+o.length,0):removed.filter(b=>b.finish<=c.start).reduce((n,b)=>n+b.finish-b.start,0);
      if(!shift)continue;
      if(draft.layers.find(l=>l.id===c.layerId)?.locked)throw Error("Unlock the affected layers before ripple deleting.");
      c.start=frame(c.start-shift);c.editor=author;c.edited=Date.now();
    }
    checkTracks(draft);
  }
  project.clips = draft.clips;
  project.feedback = draft.feedback;
}

export function magneticDragTarget(
  clips: Clip[],
  drag: ClipDrag,
  layerId: string,
  pointer: number,
): DropTarget | null {
  const blocks = shotBlocks(clips).filter(
    (block) => !drag.shots.has(block.parent.id),
  );
  if (!blocks.length) return { kind: "cell", layerId, time: 0 };
  const next = blocks.find(
    (block) => pointer < (block.start + block.finish) / 2,
  );
  const target = next ?? blocks[blocks.length - 1];
  const side = next ? "left" : "right";
  const clip =
    target.members.find((member) => member.layerId === layerId) ??
    target.parent;
  return {
    kind: "insert",
    layerId,
    clipId: clip.id,
    parentId: layerId === "parent" ? undefined : target.parent.id,
    side,
    time: side === "left" ? target.start : target.finish,
  };
}

/** Snapping assists placement before limiting movement to available space. */
export function freeDragTarget(
  clips: Clip[],
  drag: ClipDrag,
  layerId: string,
  pointer: number,
  scale: number,
  snap: boolean,
  playhead: number,
): DropTarget {
  const source = clips.find((clip) => clip.id === drag.id);
  let time = Math.max(0, frame(pointer - drag.offset));
  if (snap && source) {
    const points = [
      0,
      playhead,
      ...clips
        .filter((clip) => !drag.shots.has(clip.parentId ?? clip.id)&&!drag.shots.has(clip.baseShotId))
        .flatMap((clip) => [clip.start, end(clip)]),
    ];
    const candidates = points
      .flatMap((point) => [point, frame(point - source.length)])
      .filter((point) => point >= 0);
    const nearest = candidates.sort(
      (a, b) => Math.abs(a - time) - Math.abs(b - time),
    )[0];
    if (nearest !== undefined && Math.abs(nearest - time) * scale <= 9)
      time = nearest;
  }
  return { kind: "cell", layerId, time };
}

export function snappedCutTime(
  clip: Clip,
  pointer: number,
  playhead: number,
  scale: number,
  snap: boolean,
) {
  let time = frame(Math.max(clip.start, Math.min(end(clip), pointer)));
  if (snap) {
    const near = [clip.start, end(clip), playhead]
      .filter((at) => at >= clip.start && at <= end(clip))
      .sort((a, b) => Math.abs(a - time) - Math.abs(b - time))[0];
    if (near !== undefined && Math.abs(near - time) * scale <= 18) time = near;
  }
  return time;
}

/** A bin drop always inserts a source; it never replaces the version under its center. */
export function mediaDragTarget(
  clips: Clip[],
  layerId: string,
  pointer: number,
  magnetic: boolean,
  readOnly = false,
): DropTarget | null {
  if (readOnly || !Number.isFinite(pointer)) return null;
  const time = Math.max(0, frame(pointer));
  const gap = clips.findLast(
    (clip) =>
      clip.layerId === layerId &&
      !clip.versions.length &&
      clip.start <= time &&
      time < end(clip),
  );
  if (gap)
    return {
      kind: "version",
      layerId,
      time: gap.start,
      clipId: gap.id,
      ...(gap.parentId ? { parentId: gap.parentId } : {}),
    };
  if (magnetic && layerId==='parent')
    return magneticDragTarget(
      clips,
      { id: "", ids: [], shots: new Set(), offset: 0 },
      layerId,
      time,
    );
  const parent = shotBlocks(clips).findLast(
    (block) => block.start <= time && time < block.finish,
  )?.parent;
  return {
    kind: "cell",
    layerId,
    time,
    ...(layerId !== "parent" && parent ? { parentId: parent.id } : {}),
  };
}

/** Keep each linked shot intact; validate every displaced layer before committing. */
export function liftClip(project:Project,id:string,author:string){
 const c=project.clips.find(c=>c.id===id)
 if(!c||c.layerId!=="parent"||!c.versions.length)throw Error("Select a primary shot")
 const blank={id:crypto.randomUUID(),name:"Blank",layerId:"parent",parentId:null,start:c.start,length:c.length,offset:0,versions:[],active:"",edited:Date.now(),editor:author,spacer:true}
 const draft=timelineDraft(project)
 draft.clips.push(blank)
 moveTimelineSelection(draft,id,{kind:"new-layer",time:c.start,layerId:project.layers.at(-1)!.id},author,[id],true,false)
 project.clips=draft.clips;project.layers=draft.layers;project.allowOverlap=true
}
export function moveTimelineSelection(
  project: Project,
  id: string,
  target: DropTarget,
  author: string,
  selection: readonly string[] = [id],
  magnetic = true,
  readOnly = false,
) {
  if (!timelineActionAllowed(readOnly, "move"))
    throw new Error("Switch to Edit mode to move clips.");
  if (!Number.isFinite(target.time))
    throw new Error("Choose a position on the timeline.");
  const draft = timelineDraft(project);
  const source=draft.clips.find(c=>c.id===id);
  if(!source)throw Error("Clip unavailable.");
  const isIndependent=draft.layers.find(l=>l.id===source.layerId)?.independent;
  // Older projects may still have explicit parent/child blocks until the first
  // magnetic edit migrates them to independent tracks with attachment points.
  const legacyBlock=!isIndependent&&source.layerId===target.layerId&&target.kind!=="new-layer"&&
    (source.parentId||draft.clips.some(c=>c.parentId===source.id));
  if(legacyBlock&&!magnetic&&!project.allowOverlap){
    const ids=new Set([...selection,id]);
    const blocks=shotBlocks(draft.clips)
    const moving=blocks.filter(block=>block.members.some(c=>ids.has(c.id)))
    let delta=frame(target.time-source.start)
    for(const block of moving)for(const other of blocks){
      if(moving.includes(other))continue
      if(other.start>=block.finish)delta=Math.min(delta,other.start-block.finish)
      if(other.finish<=block.start)delta=Math.max(delta,other.finish-block.start)
    }
    moveClip(draft,id,{...target,time:source.start+delta},author,selection,false)
    draft.allowOverlap=project.allowOverlap
  }else if((source.layerId!=="parent"&&!legacyBlock)||!magnetic||target.kind==="new-layer"||source.layerId!==target.layerId||isIndependent){
    const chosen=new Set([...selection,id]);
    const moving=draft.clips.filter(c=>chosen.has(c.id));
    const creating=target.kind==="new-layer";
    let lane=draft.layers.find(l=>l.id===target.layerId);
    if(!lane)throw Error("Missing destination.");
    if(creating){
      const idx=draft.layers.indexOf(lane);
      lane={id:crypto.randomUUID(),name:"Timeline "+(draft.layers.length+1),visible:true,locked:false,independent:true};
      draft.layers.splice(idx+1,0,lane);
    }
    if(lane.locked||moving.some(c=>draft.layers.find(l=>l.id===c.layerId)?.locked))throw Error("Unlock the affected layers before moving.");
    const from=source.layerId;
    if(lane.id!=="parent"&&lane.id!==from)lane.independent=true;
    const destinations=moving.map(c=>c.layerId===from?lane!.id:c.layerId);
    const delta=Math.max(-Math.min(...moving.map(c=>c.start)),frame(target.time-source.start))
    if(lane.id==='parent'&&from!=='parent'){
      const base=draft.clips.filter(c=>c.layerId==='parent'&&!chosen.has(c.id)).sort((a,b)=>a.start-b.start)
      const slot=base.find(b=>target.time<b.start+b.length/2)
      let pos=slot?.start??(base.length?end(base.at(-1)!):0)
      const lifted=moving.filter(c=>c.layerId===from).sort((a,b)=>a.start-b.start)
      const span=lifted.reduce((n,c)=>n+c.length,0)
      for(const b of base)if(b.start>=pos){if(draft.layers.find(l=>l.id==='parent')?.locked)throw Error("Unlock Timeline 1 first.");b.start+=span}
      for(const c of lifted){Object.assign(c,{start:pos,layerId:'parent',parentId:null,editor:author,edited:Date.now()});pos+=c.length}
    }else{
      moving.forEach((c,i)=>Object.assign(c,{layerId:destinations[i],parentId:null,start:frame(c.start+delta),editor:author,edited:Date.now()}))
      if(!draft.clips.some(c=>c.layerId==='parent'))insertGapAt(draft,0,Math.max(...draft.clips.map(end)),author)
      draft.clips=[...draft.clips.filter(c=>!moving.includes(c)),...moving].filter((c,i,all)=>all.findIndex(o=>o.id===c.id)===i)
    }
    draft.allowOverlap=true
    checkTracks(draft);
  } else {
    const lead = project.clips.find((clip) => clip.id === id);
    if (!lead) throw new Error("The dragged clip is unavailable.");
    const selected = new Set([...selection, id]);
    const original = shotBlocks(project.clips);
    const moving = original.filter((block) =>
      block.members.some((clip) => selected.has(clip.id)),
    );
    const remaining = original.filter((block) => !moving.includes(block));
    const destination = remaining.findIndex(
      (block) =>
        block.parent.id === target.parentId ||
        block.members.some((clip) => clip.id === target.clipId),
    );
    let insertion =
      destination < 0
        ? remaining.findIndex(
            (block) => target.time < (block.start + block.finish) / 2,
          )
        : destination + (target.side === "right" ? 1 : 0);
    if (insertion < 0) insertion = remaining.length;
    const order = [
      ...remaining.slice(0, insertion),
      ...moving,
      ...remaining.slice(insertion),
    ];

    // Reuse the existing layer constraints without changing the shot's time yet.
    moveClip(
      draft,
      id,
      {
        kind:"cell",
        layerId: target.layerId,
        time: lead.start,
      },
      author,
      selection,
      false,
    );
    const blocks = new Map(
      shotBlocks(draft.clips).map((block) => [block.parent.id, block]),
    );
    const positions: { clip: Clip; start: number }[] = [];
    const gaps=original.map((b,i)=>Math.max(0,frame(b.start-(original[i-1]?.finish??0))));
    let cursor = 0;
    for (const [index,item] of order.entries()) {
      cursor=frame(cursor+gaps[index]);
      const block = blocks.get(item.parent.id);
      if (!block) throw new Error("A linked shot is unavailable.");
      const delta = frame(cursor - block.start);
      for (const clip of block.members) {
        if (
          delta &&
          draft.layers.find((layer) => layer.id === clip.layerId)?.locked
        )
          throw new Error("Unlock the affected layers before ripple editing.");
        positions.push({ clip, start: frame(clip.start + delta) });
      }
      cursor = frame(cursor + block.finish - block.start);
    }
    for (const { clip, start } of positions) {
      if (clip.start !== start)
        Object.assign(clip, { start, editor: author, edited: Date.now() });
    }
    draft.allowOverlap = project.allowOverlap;
    checkTracks(draft);
  }
  commitTimelineDraft(project, draft);
}
