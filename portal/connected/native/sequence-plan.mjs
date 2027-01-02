// The server accepts a catalog of IDs and names only. Existing placements and
// their verified media pins are always taken from the current document.
const sequenceName=s=>s.name||"Timeline 1";
export function sequences(content){
  const all=[content,...(content.inactive||[])];
  if(!content.sequence_order?.length)return all;
  const lookup=new Map(all.map(s=>[s.id,s]));
  return content.sequence_order.map(id=>lookup.get(id));
}

export function applySequence(content,edit,sequence){
  if(content.id!==edit.id || (content.sequence_version??0)!==edit.version)
    throw Error("The active timeline changed. Reopen the edit.");
  const {id,clips,layers=[],layers_version=0,sounds=[],mix_version=0}=content;
  const active={id,name:sequenceName(content),clips,layers,layers_version,sounds,mix_version};
  const all=new Map([active,...(content.inactive||[])].map(s=>[s.id,s]));
  const order=edit.items.map(s=>s.id);
  const added=order.filter(k=>!all.has(k)),removed=[...all.keys()].filter(k=>!order.includes(k));
  const next=edit.active_id;
  if(!order.includes(next)||added.length+removed.length>1||new Set(order).size!==order.length||
     (added.length&&added[0]!==next)||(edit.duplicate&&!added.length))
    throw Error("Change one timeline at a time.");
  if(added.length)all.set(next,edit.duplicate?{...structuredClone(active),id:next}:
    {id:next,layers:[],layers_version:0,sounds:[],mix_version:0,clips:[]});
  for(const item of edit.items)all.get(item.id).name=item.name;
  const target=all.get(next);
  if(sequence&&target.id!==content.id)for(const c of target.clips)c.version=sequence;
  Object.assign(content,target,{sequence_order:order,inactive:order.filter(k=>k!==next).map(k=>all.get(k))});
  if(sequence)content.sequence_version=sequence;
}

export function sequencePlan(content,project){
  if(!content.id || !project.activeSequenceId || !project.sequences?.length)return;
  const before=sequences(content);
  const items=project.sequences.map(({id,name})=>({id,name:name.trim()}));
  const target=project.activeSequenceId;
  if(items.length>32 || items.some(s=>!s.name||s.name.length>70))
    throw Error("Use up to 32 timelines and names of up to 70 characters.");
  if(target===content.id && items.length===before.length && items.every((item,i)=>
    item.id===before[i].id&&item.name===sequenceName(before[i])))return;
  const duplicate=!before.some(s=>s.id===target) && !!(project.clips.length || project.layers.length>1 ||
    project.layers[0]?.name!=="Timeline 1" || project.layers[0]?.locked || project.layers[0]?.muted ||
    project.layers[0]?.visible===false);
  return {operation:"cut.sequence",id:content.id,version:content.sequence_version??0,active_id:target,items,duplicate};
}

export function shareTake(state,take,sequence){
  for(const timeline of state.inactive||[])for(const c of timeline.clips){
    const linked=c.takes.find(t=>t.id===take.id);
    if(!linked)continue;
    for(const k of ["stage","display_name","review_status","attachments"])linked[k]=structuredClone(take[k]);
    if(sequence)c.version=sequence;
  }
}
