import { applySequence, sequences, sequencePlan } from "./sequence-plan.mjs";
import { filesForTake, planFiles } from "./take-files.mjs";
import { version } from "./media.mjs";
import { audioRack, mixPlan } from "./sound-plan.mjs";
import { shotInfo } from "./shot-info.mjs";

export function trackSettings({clips,layers}) {
  if(layers?.length)return layers;
  return Array.from({length:1+Math.max(0,...clips.map(c=>c.track))},(_,i)=>({
    id:i?"track-"+i:"parent",
    name:clips.some(c=>c.track===i && c.takes.some(t=>t.title))?"Title":"Timeline "+(i+1),
    visible:true,locked:false,muted:false,
  }));
}

const lane=({id,name,visible,locked,muted})=>({id,name,visible:visible!==false,locked:!!locked,muted:!!muted});

export function applyLayers(state,op,sequence) {
  const previous=trackSettings(state);
  const order=op.layers.map(l=>l.id);
  for(const clip of state.clips){
    const index=order.indexOf(previous[clip.track]?.id);
    if(index<0)throw Error("A removed layer still contains a shot.");
    if(clip.track!==index){
      clip.track=index;
      if(sequence)clip.version=sequence;
    }
  }
  state.layers=op.layers;
  if(sequence)state.layers_version=sequence;
}

export function timeline(content,title,picture,people={},feedback=()=>[]) {
  const all=sequences(content);
  const snapshots=all.map(s=>({
    id:s.id,name:s.name||"Timeline 1",...placements(s,content.fps,picture,people),
    feedback:feedback({...s,fps:content.fps}),
  }));
  const active=snapshots.find(s=>s.id===content.id);
  const clipSpecs=Object.fromEntries(all.flatMap(s=>s.clips.filter(c=>c.details)
    .map(c=>[(s.id||"main")+":"+c.id,c.details.spec])));
  const {layers,clips,sounds39,shots,shotDetails,feedback:notes}=structuredClone(active);
  return {title,layers,clips,sounds39,shots,shotDetails,feedback:notes,activity:[],workspaceSettings:{clipSpecs},
    ...(content.id&&{activeSequenceId:content.id,sequences:snapshots})};
}

function placements(content,fps,picture,people) {
  const {clips}=content;
  const layers=trackSettings(content).map((l,i)=>({...lane(l),...(i?{independent:true}:{})}));
  return {
    layers,sounds39:audioRack(content.sounds,picture),
    shots:Object.fromEntries(clips.map(c=>[c.label,shotInfo(c.info)])),
    shotDetails:Object.fromEntries(clips.map(c=>[c.id,shotInfo(c.info)])),
    clips:clips.map(c=>{
      const take=c.takes.find(t=>t.id===c.active);
      const span=c.trim?.take_id===take?.id && take ? c.trim : take;
      const speed=(c.speed_quarters??4)/4;
      return {
        id:c.id,name:c.label,layerId:layers[c.track].id,parentId:null,
        ...(c.layout?.parent_id&&{baseShotId:c.layout.parent_id}),
        ...(c.layout?.group_id&&{groupId:c.layout.group_id}),
        ...(c.layout?.anchor_frame!=null&&{anchorOffset:c.layout.anchor_frame/fps}),
        ...(c.layout?.spacer&&{spacer:true}),
        ...(take?.title&&{title59:take.title}),
        ...(c.audio?.muted && {silent39:true}),
        ...(c.audio?.take_id && {soundId:c.audio.take_id}),
        ...(c.audio && c.audio.gain!==1 && {gain39:c.audio.gain}),
        start:c.start/fps,offset:span?span.first/fps:0,speed,
        length:span?(c.play_frames??Math.round((span.end-span.first)/speed))/fps:(c.details?.length||fps)/fps,
        placeholder59:!take&&!c.layout?.spacer,hidden:!c.visible,edited:0,editor:"",active:c.active||"",
        versions:c.takes.map(t=>({
          ...filesForTake(t.attachments,picture),
          id:t.id,filename:t.filename||c.label,mediaId:picture(t),stage:t.stage||"Not Set",thumbnail:"",
          frameRate:fps,width:t.movie.width,height:t.movie.height,duration:t.movie.frames/fps,
          author:people[t.actor]?.name||"",created:t.created_ms??0,
          ...(t.actor && {authorId:t.actor}),
          ...(t.display_name && {displayName:t.display_name}),
          ...(t.review_status && {reviewStatus:t.review_status}),
          ...(t.submitted_ms && {submittedAt:t.submitted_ms}),
          ...(t.timing_pending && {timingPending:true}),
          ...(t.placement && {originalPlacement:{
            start:t.placement.start/fps,offset:t.placement.first/fps,
            length:(t.placement.end-t.placement.first)/fps,
          }}),
        })),
      };
    }),
  };
}

export function cutPlan(content,{project}) {
  const edit=sequencePlan(content,project);
  if(!edit)return placementPlan(content,project);
  // A user can type a shot detail and switch before the autosave timer fires.
  // Flush the outgoing snapshot, then change timelines without deleting its clips.
  const previous=project.sequences.find(s=>s.id===content.id);
  const prior=previous && edit.active_id!==content.id ? placementPlan(content,{
    ...previous,activeSequenceId:content.id,workspaceSettings:project.workspaceSettings,
  }):[];
  const target=structuredClone(content);
  applySequence(target,edit);
  if(prior.length&&edit.duplicate)return [...prior,edit];
  return [...prior,edit,...placementPlan(target,project)];
}

function placementPlan(content,project) {
  const edits=[],downstream=[],structure=[];
  const layers=project.layers.map(lane),previous=trackSettings(content);
  if(layers.length>4)throw Error("This cut supports four video tracks.");
  if(JSON.stringify(previous.map(lane))!==JSON.stringify(layers)){
    const operation={operation:"cut.layers",id:content.id,version:content.layers_version??0,layers};
    const retained=content.clips.filter(c=>project.clips.some(p=>p.id===c.id));
    for(const clip of content.clips)if(!retained.includes(clip))
      structure.push({operation:"clip.remove",id:clip.id});
    // Reindex every existing lane together before creating or moving shots.
    content={...content,layers:previous,clips:retained.map(c=>({...c}))};
    // Undoing a lift keeps the same take. Move it off the outgoing lane
    // before removing that lane, after removing the temporary blank.
    for(const clip of content.clips){
      if(layers.some(l=>l.id===previous[clip.track]?.id))continue;
      const target=project.clips.find(c=>c.id===clip.id);
      const track=previous.findIndex(l=>l.id===target?.layerId);
      if(track<0)throw Error("Move the shot to a saved layer first.");
      clip.track=track;
      clip.start=Math.round(target.start*content.fps);
      structure.push({operation:"clip.move",id:clip.id,start:clip.start,track});
    }
    applyLayers(content,operation);
    structure.push(operation);
  }
  for (const clip of project.clips) {
    const {id,name,active,hidden,layerId}=clip;
    const saved=content.clips.find(c=>c.id===id);
    const track=project.layers.findIndex(l=>l.id===layerId),start=Math.round(clip.start*content.fps);
    if (track<0 || track>3) throw new Error("This cut supports four video tracks.");
    const speed=clip.speed??1,rate=speed*4,frames=Math.round(clip.length*content.fps);
    if(![1,2,3,4,5,6,8,12,16].includes(rate) || frames<1)throw Error("Choose a valid clip speed and length.");
    const changedRate=rate!==(saved?.speed_quarters??4);
    const timing=rate!==4||changedRate?{speed_quarters:rate,play_frames:frames}:{};
    const first=Math.round(clip.offset*content.fps);
    const sourceEnd=(original)=>{
      // Keep the whole selected source interval through rate rounding.
      const span=original.end-original.first;
      if(first===original.first && (Math.round(span/speed)===frames ||
         (!changedRate && saved?.active===active && saved?.play_frames===frames)))return original.end;
      return first+Math.ceil(frames*speed-1e-8);
    };
    if (!saved) edits.push({operation:"clip.append",id,label:name,start,track});
    else {
      const take=active && saved.active===active && saved.takes.find(t=>t.id===active);
      const span=take && (saved.trim?.take_id===active ? saved.trim : take);
      const end=span && sourceEnd(span);
      const trimmed=span && (span.first!==first || span.end!==end || (saved.play_frames && saved.play_frames!==frames));
      if (trimmed && !(first>=take.first && first<end && end<=take.end))
        throw new Error("Keep the trim inside the selected take.");
      if (track!==saved.track || start!==saved.start || trimmed || (span && changedRate)) {
        const move={operation:"clip.move",id,start,track,...(span?timing:{}),
          ...(trimmed ? {trim:{take_id:active,first,end}} : {})};
        if(start>saved.start && track===saved.track && !trimmed && !changedRate)downstream.push(move);
        else edits.push(move);
      }
    }
    const spec=project.workspaceSettings?.clipSpecs?.[(project.activeSequenceId||"main")+":"+id];
    const length=saved?.active?saved.details?.length||24:Math.max(1,Math.round(clip.length*content.fps));
    if (saved && saved.label!==name || (saved?.details?.length||24)!==length ||
       spec && Object.keys(spec).some(k=>spec[k]!==saved?.details?.spec?.[k]))
      edits.push({operation:"clip.details",id,label:name,details:{length,spec:spec||{}}});
    const info=shotInfo(project.shotDetails?.[id]??project.shots?.[name]);
    if(JSON.stringify(info)!==JSON.stringify(shotInfo(saved?.info)))
      edits.push({operation:"clip.info",id,info});
    const layout={parent_id:track?(clip.baseShotId||clip.parentId||null):null,group_id:clip.groupId||null,spacer:!!clip.spacer};
    if(track&&clip.anchorOffset!=null)layout.anchor_frame=Math.max(0,Math.round(clip.anchorOffset*content.fps));
    if((layout.anchor_frame??null)!==(saved?.layout?.anchor_frame??null) || layout.parent_id!==(saved?.layout?.parent_id??null) || layout.group_id!==(saved?.layout?.group_id??null) ||
       layout.spacer!==!!saved?.layout?.spacer)
      edits.push({operation:"clip.layout",id,layout});
    if ((saved?.visible ?? true)===!!hidden) edits.push({operation:"clip.visible",id,visible:!hidden});
    for(const v of clip.versions) {
      const current=saved?.takes.find(t=>t.id===v.id);
      const stage=v.stage?.trim()||"Not Set";
      const timing_pending=!!v.timingPending;
      const display_name=v.displayName?.trim()||null;
      const review_status=v.reviewStatus||"pending";
      if(current){
        if(stage!==(current.stage||"Not Set") || display_name!==(current.display_name||null) ||
          review_status!==(current.review_status||"pending") || timing_pending!==!!current.timing_pending)
          edits.push({operation:"take.details",id,take_id:v.id,stage,display_name,review_status,timing_pending});
        edits.push(...planFiles(id,current,v));
        continue;
      }
      const pos=v.originalPlacement;
      const placement=pos?{
        start:Math.round(pos.start*content.fps),
        first:Math.round(pos.offset*content.fps),
        end:Math.round((pos.offset+pos.length)*content.fps),
      }:null;
      const end=Math.round(v.duration*content.fps);
      if(placement && (placement.first<0 || placement.first>=placement.end || placement.end>end))
        throw new Error("Keep this take's placement inside the uploaded footage.");
      edits.push({operation:"take.append",id,changeId:v.id,...version(v.mediaId),
        first:0,end,placement,stage,submitted:review_status==="done",timing_pending,
        ...(v.splitFrom?{split_from:v.splitFrom}:v.id===active && clip.title59?{title:clip.title59}:{})});
    }
    const gain=clip.gain39??1, muted=!!clip.silent39, take_id=muted?null:clip.soundId||null;
    if (take_id && !clip.versions.some(v=>v.id===take_id))throw Error("Select an available audio version.");
    if (gain!==(saved?.audio?.gain??1) || muted!==!!saved?.audio?.muted || take_id!==(saved?.audio?.take_id??null))
      edits.push({operation:"clip.audio",id,audio:{gain,muted,take_id}});
    if (active && saved?.active!==active) {
      const version=clip.versions.find(v=>v.id===active);
      if(!version)throw Error("Select an available take.");
      const target=saved?.takes.find(t=>t.id===active)??{first:0,end:Math.round(version.duration*content.fps)};
      const end=sourceEnd(target);
      if(!(target.first<=first && first<end && end<=target.end))
        throw new Error("Keep the trim inside the selected take.");
      edits.push({operation:"clip.select",id,take_id:active,...timing,
        ...(first!==target.first || end!==target.end ? {trim:{take_id:active,first,end}} : {})});
    }
  }
  for (const {id} of content.clips) if (!project.clips.some(c=>c.id===id)) edits.push({operation:"clip.remove",id});
  edits.push(...mixPlan(content,project));
  // Open space at the far edge before extending a magnetic clip.
  // The room checks occupied intervals after each operation. Reserve new
  // blank IDs for anchors first, then occupy the gap after the take moves.
  const blanks=new Set(edits.filter(e=>e.operation==="clip.layout"&&e.layout.spacer).map(e=>e.id));
  const reserve=[],rest=[],occupy=[];
  for(const edit of edits){
    if(blanks.has(edit.id)&&edit.operation==="clip.append")reserve.push(edit);
    else if(blanks.has(edit.id)&&edit.operation==="clip.layout")occupy.push(edit);
    else rest.push(edit);
  }
  return [...structure,...reserve,...downstream.sort((a,b)=>b.start-a.start),...rest,...occupy];
}

// The scene log is a projection of committed Studio changes. Neither the
// frame nor its local undo history is the authority for authorship.
export function timelineActivity(rows,clips,people) {
  const names=new Map(clips.map(c=>[c.id,c.label]));
  return rows.flatMap(row=>{
    const edit=row.accepted?.value;
    if (!edit?.id) return [];
    const clipId=edit.id;
    const label=edit.label||names.get(clipId)||"shot";
    const messages={
      "cut.layers":"Updated timeline layers",
      "cut.mix":"Updated audio tracks",
      "clip.append":"Inserted Shot",
      "clip.move":(edit.trim?"Trimmed ":edit.speed_quarters?"Retimed ":"Moved ")+label,
      "clip.details":"Adjusted "+label,
      "clip.audio":"Changed audio for "+label,
      "clip.info":"Updated shot information for "+label,
      "clip.layout":"Changed the position or grouping of "+label,
      "clip.remove":"Removed shot",
      "clip.visible":(edit.visible?"Showed ":"Hid ")+label,
      "clip.select":"Selected a take for "+label,
      "take.append":"Uploaded a take for "+label,
      "take.details":"Updated a take for "+label,
      "take.files":"Updated project files for "+label,
    };
    const message=messages[edit.operation];
    if (!message) return [];
    return [{id:row.id,revision:row.sequence,clipId:names.has(clipId)?clipId:undefined,
      created:Date.parse(row.created_at),authorId:row.actor,author:people[row.actor]?.name||"Project member",
      action:edit.operation==="take.append"?"Uploaded":edit.operation==="clip.remove"?"Removed":"Edited",
      message}];
  });
}
