import { projectFeedback,reviewChanges } from "./work-directory.mjs";
import { picture,version } from "./media.mjs";
import { allPages } from "../client.mjs";

// The original SceneFlow store describes time in seconds. The review service
// uses a half-open integer frame interval on an immutable revision.
export function reviewAnchor(cut, item) {
  const clip=cut.clips.find(c=>c.id===item.clipId);
  const take=clip?.takes.find(t=>t.id===item.versionId && t.id===clip.active);
  if(!take || !clip.visible)throw Error("Select a visible, uploaded take before posting feedback.");
  const span=clip.trim?.take_id===take.id?clip.trim:take;
  const offset=Math.floor(item.sourceTime*cut.fps+1e-6);
  if(!Number.isInteger(offset)||offset<span.first||offset>span.end)
    throw Error("Move the playhead inside this take.");
  const speed=(clip.speed_quarters??4)/4;
  const frames=clip.play_frames??Math.round((span.end-span.first)/speed);
  const local=Math.round((item.timelineTime??-1)*cut.fps)-clip.start;
  const position=local>=0 && local<frames && span.first+Math.floor(local*speed)===offset
    ? local : Math.floor((item.sourceTime*cut.fps-span.first)/speed+1e-6);
  const first=clip.start+Math.max(0,Math.min(position,frames-1));
  return {first,end:first+1,clip_id:clip.id,take_id:take.id};
}

// Keep the editable geometry separate from the rendered preview. Only server
// references can cross the bridge, never object URLs or a local media cache.
export function reviewMarkup(item) {
  const {image,frameImage,audio}=item;
  const tags=item.frameTags??(item.frameTag?[item.frameTag]:[]);
  const labels=item.tagLabels||[],colors=item.colorLabels||[],strokes=item.strokes||[];
  if(item.kind==="text" && !image && !audio && !frameImage && !tags.length &&
    !strokes.length && !colors.length && !labels.length) return null;
  const pin=value=>value?version(value):null;
  return {kind:item.kind,image:pin(image),frame_image:pin(frameImage),audio:pin(audio),
    strokes:strokes.map(({id,points,color,width,shape,text})=>({id,points,color:color??null,width:width??null,shape:shape??null,text:text??null})),
    tags:tags.map(({id,label,x,y,sourcePixelsPerUnit})=>({id:id??null,label,x,y,sourcePixelsPerUnit})),
    labels,colors,baked:!!item.hasBakedAnnotations,captionless:!item.text.trim()};
}

function annotations(mark) {
  if(!mark) return {kind:"text"};
  const fields=row=>Object.fromEntries(Object.entries(row).filter(([,v])=>v!=null));
  return {kind:mark.kind,
    ...(mark.image && {image:picture(mark.image)}),
    ...(mark.audio && {audio:picture(mark.audio)}),
    ...(mark.frame_image && {frameImage:picture(mark.frame_image)}),
    ...(mark.strokes.length && {strokes:mark.strokes.map(fields)}),
    ...(mark.tags.length && {frameTags:mark.tags.map(fields)}),
    ...(mark.labels.length && {tagLabels:mark.labels}),
    ...(mark.colors.length && {colorLabels:mark.colors}),
    ...(mark.baked && {hasBakedAnnotations:true})};
}

export function reviewItem(note,rights,fps) {
  const person=id=>rights.members.find(m=>m.id===id)?.name||"Former reviewer";
  const author=id=>({author:person(id),authorId:id});
  return {
    id:note.id,clipId:note.clip_id,versionId:note.take_id,
    sourceTime:note.source_first/fps,timelineTime:note.first/fps,
    ...(note.assignee_id && {assigneeId:note.assignee_id}),
    ...(note.department && {department:note.department}),
    ...author(note.author),text:note.markup?.captionless?"":note.body,...annotations(note.markup),
    status:note.published_at?(note.status??"pending"):"draft",created:Date.parse(note.created_at),
    ...(note.revert_count && {revertCount:note.revert_count,reverted:note.status==="pending"}),
    replies:note.replies.map(r=>({id:r.id,...author(r.author),text:r.body,createdAt:Date.parse(r.created_at)})),
  };
}

// Keep the historical pin immutable. A split can put its source frame in
// another occurrence of the same verified take on the current timeline.
export function reviewPlacement(cut,note){
  let original;
  for(const clip of cut.clips){
    const take=clip.takes.find(t=>t.id===note.take_id || t.split_chain?.includes(note.take_id));
    if(!take)continue;
    const ids={clipId:clip.id,versionId:take.id};
    if(clip.id===note.clip_id && take.id===note.take_id)original=ids;
    const picture=clip.takes.find(t=>t.id===clip.active);
    if(!picture)continue;
    const span=clip.trim?.take_id===picture.id?clip.trim:picture;
    const source=note.source_first-(take.placement?.first??0)+(picture.placement?.first??0);
    if(source<span.first || source>=span.end)continue;
    const rate=(clip.speed_quarters??4)/4;
    const length=clip.play_frames??Math.round((span.end-span.first)/rate);
    const previous=note.first-clip.start;
    const local=previous>=0 && previous<length && span.first+Math.floor(previous*rate)===source
      ? previous:Math.min(length-1,Math.ceil((source-span.first)/rate));
    return {...ids,timelineTime:(clip.start+local)/cut.fps};
  }
  return original;
}

export function cutReview(client,doc,actor,signal,refreshWork=()=>{}) {
  const rights=doc.review, notes=new Map(), pending=new Map(), replies=new Set();
  const removals=new Set(),published=new Set();
  let dispatch=rights?.dispatch;
  const bases=n=>({base_version:n.version,base_status_version:n.status_version??"1"});
  let edits=0, revoked=false;
  const request=(key)=>{
    if(!pending.has(key))pending.set(key,crypto.randomUUID());
    return {signal,requestId:pending.get(key)};
  };
  async function checkpoint(sequence) {
    const current=await client.getDocument(doc.id,{signal});
    if(current.generation!==doc.generation || current.sequence!==sequence)
      throw Error("The cut changed. Reopen before posting feedback.");
    const saved=await client.getCheckpoint(doc.id,current.checkpoint_id,{signal});
    if(saved.sequence===sequence)return saved.id;
    return (await client.saveRevision(doc.id,{generation:doc.generation,sequence},
      request("revision/"+sequence))).id;
  }
  return {
    note(id){return notes.get(id);},
    session(){return [...published].filter(id=>notes.has(id));},
    async setPolicy(mode,base_version){
      if(revoked || !rights?.comment)throw Error("Review comment access is required.");
      dispatch=await client.setDispatchPolicy(doc.id,{mode,base_version},
        request("dispatch/"+base_version+"/"+mode));
      return dispatch;
    },
    async scheduled(){
      if(revoked || !rights?.comment)throw Error("Review comment access is required.");
      return allPages(client.listPendingCorrections.bind(null,doc.id),{},signal);
    },
    async decideTask(job,cancel){
      if(revoked || !rights?.comment)throw Error("Review comment access is required.");
      const act=cancel?"cancelDispatch":"dispatchFeedback";
      const delivery=await client[act](job.id,{job_id:job.job_id,base_version:job.version},
        request([act,job.id,job.job_id,job.version].join("/")));
      if(delivery.state==="delivered")await refreshWork();
      return delivery;
    },
    requestRemoval(id){removals.add(id);},
    revoke(){
      const ids=new Set(notes.keys());
      revoked=true;
      notes.clear();
      pending.clear();
      replies.clear();
      removals.clear();
      published.clear();
      return ids;
    },
    async load(accept=()=>true){
      if(!rights || revoked || signal?.aborted)return false;
      const generation=edits;
      const rows=await allPages(client.listFeedback.bind(null,doc.id),{},signal);
      if(revoked || signal?.aborted || generation!==edits || !accept())return false;
      // A new card keeps the editor ID it was issued before FastAPI gave the
      // record a permanent ID. Incoming replies do not bump the note version.
      const local=new Map(Array.from(notes,([id,note])=>[note.id,id]));
      const incoming=new Map();
      const changed=new Set();
      for(const note of rows)if(note.clip_id&&note.take_id){
        const id=local.get(note.id)??note.id;
        const old=notes.get(id);
        if(!old || old.version!==note.version || old.status_version!==note.status_version ||
           old.replies.length!==note.replies.length ||
           note.replies.some((reply,i)=>old.replies[i]?.id!==reply.id))changed.add(id);
        incoming.set(id,note);
      }
      for(const id of notes.keys())if(!incoming.has(id))changed.add(id);
      if(!changed.size)return false;
      for(const id of changed){
        const note=incoming.get(id);
        if(!note){notes.delete(id);continue;}
        notes.set(id,note);
        for(const reply of note.replies)replies.add(reply.id);
      }
      return changed;
    },
    list(cut,lookup){
      return [...notes].flatMap(([id,n])=>{
        const anchor=reviewPlacement(cut,n);
        return anchor?[projectFeedback({...reviewItem(n,rights,cut.fps),id,...anchor},lookup?.(n.id),rights.members)]:[];
      });
    },
    async save(items,cut,sequence){
      edits++;
      let pin;
      for(const display of items){
        const id=display.id;
        let note=notes.get(id);
        const item=reviewChanges(display,note);
        const markup=reviewMarkup(item);
        const body=item.text.trim() || (item.audio?"Voice message":item.image?"Frame annotation":"");
        const assignment={assignee_id:item.assigneeId||null,department:item.department?.trim()||null};
        const changed=!note || (note.assignee_id??null)!==assignment.assignee_id ||
          (note.department??null)!==assignment.department || note.body!==body || JSON.stringify(markup)!==
          JSON.stringify(reviewMarkup(reviewItem(note,rights,cut.fps)));
        const added=(item.replies||[]).filter(r=>!replies.has(r.id));
        const publish=item.status!=="draft"&&!note?.published_at;
        const decide=item.status!=="draft" && item.status!==(note?.status??"pending");
        if(!changed && !publish && !added.length && !decide)continue;
        if(!note && item.status==="draft" && !body)continue;
        if(revoked || !rights?.comment) throw Error("You need review comment access.");
        if(!body)throw Error("Enter feedback or attach a frame or recording.");
        if(changed && assignment.assignee_id &&
           (!rights.members.some(m=>m.id===assignment.assignee_id) ||
            (note?.published_at && !note.audience.includes(assignment.assignee_id))))
          throw Error("Choose a current reviewer in the feedback audience.");
        // An untouched preference is never consent to create project tasks.
        // The author has to save an automatic mode for this particular cut.
        const task=publish && !!doc.can_edit && !!rights.project_delivery &&
          Number(dispatch.version)>0 && ["immediate","hour"].includes(dispatch.mode) &&
          (rights.assign || !assignment.assignee_id || assignment.assignee_id===actor) &&
          (!note || note.category!=="question");
        const category=task?"correction":note?.category||"note";
        if(!note){
          const span=reviewAnchor(cut,item);
          pin??=await checkpoint(sequence);
          note=await client.createFeedback(doc.id,{...span,revision_id:pin,category,body,markup,...assignment},request("draft/"+id));
          notes.set(id,note);
        } else if(changed || (task && note.category!==category)){
          note=await client.editFeedback(note.id,{base_version:note.version,category,body,markup,...assignment},
            request("edit/"+id+"/"+note.version+"/"+JSON.stringify([category,body,markup,assignment])));
          notes.set(id,note);
        }
        if(publish){
          const delivery=await client.publishFeedback(note.id,{
            base_version:note.version,mode:dispatch.mode,intent:task?"task":"note",
            audience:rights.members.map(m=>m.id),
            assignee:task?(rights.assign?assignment.assignee_id:actor):null,conversation_id:null,
          },request("publish/"+id+"/"+note.version));
          published.add(id);
          note={...note,version:delivery.version,audience:rights.members.map(m=>m.id),published_at:new Date().toISOString()};
          notes.set(id,note);
          if(delivery.state==="delivered" && task)await refreshWork();
        }
        if(decide){
          note=await client.setFeedbackStatus(note.id,{...bases(note),status:item.status},
            request(["status",id,note.version,note.status_version,item.status].join("/")));
          notes.set(id,note);
        }
        for(const reply of added){
          note=await client.replyFeedback(note.id,{base_version:note.version,body:reply.text},
            request("reply/"+reply.id));
          notes.set(id,note);
          replies.add(reply.id);
          for(const value of note.replies)replies.add(value.id);
        }
      }
      // A filtered or trimmed timeline is never an instruction to erase notes.
      // Only a successful edit from one of the two Remove controls queues this.
      for(const id of removals){
        if(items.some(item=>item.id===id))continue;
        const note=notes.get(id);
        if(note){
          if(revoked || !rights?.comment || note.author!==actor)throw Error("Only the author can remove this feedback.");
          await client.removeFeedback(note.id,bases(note),
            request(["remove",id,note.version,note.status_version].join("/")));
          notes.delete(id);
        }
        removals.delete(id);
      }
    },
  };
}
