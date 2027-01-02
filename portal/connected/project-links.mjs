import { allPages } from "./client.mjs";
import { moment, refKey } from "../creative-links.mjs";
import { projectPanels } from "../production.mjs";

function reject(message) {
  throw Object.assign(new Error(message), {display:true});
}

const key = pin => [pin.document_id,pin.revision_id,pin.source_id].join("/");
function media(d,project,row) {
  const file=d.files.find(f=>f.id===row.file_id && f.project===project);
  const index=file?.versions.findIndex(v=>v.id===row.version_id);
  return index>=0 ? {file:file.id,version:index+1} : null;
}

// Retain old media placements for existing pins only. Pickers always use
// the saved head that the user saw, never an uncheckpointed edit.
export function sourceIndex(d,project,rows) {
  const boards=new Map(d.boards.filter(b=>b.project===project).map(b=>[b.id,b]));
  const index=new Map();
  for (const row of rows) {
    const b=boards.get(row.document_id);
    if(!b)continue;
    const current=b.record.checkpoint_id===row.revision_id;
    if(row.kind==="script"){
      const scene={id:row.source_id,heading:row.label||"Untitled scene",refs:[]};
      if(current)b.scenes.push(scene);
      index.set(key(row),{scene:scene.id});
    }else if(row.kind==="mood"){
      const file=media(d,project,row);
      if(!file)continue;
      const image={image:row.source_id,...file};
      if(current)b.images.push(image);
      index.set(key(row),image);
    }else if(row.kind==="cut"){
      const takes=row.takes.flatMap(t=>{
        const file=media(d,project,t);
        return file?[{...file,take:t.position,key:t.id,stage:t.stage,duration:t.end/row.fps}]:[];
      });
      const active=takes.find(t=>t.key===row.active);
      if(!active)continue;
      const shot={...active,clip:row.source_id,shot:row.label,start:row.first_frame/row.fps,
        length:(row.end_frame-row.first_frame)/row.fps,fps:row.fps,speed:row.speed_quarters/4,
        offset:(row.offset??row.takes.find(t=>t.id===row.active).first)/row.fps,takes};
      if(current)b.shots.push(shot);
      index.set(key(row),shot);
    }
  }
  return index;
}

function resolve(d,project,pin,label,index) {
  if(pin.kind==="file"){
    const file=media(d,project,pin);
    return file&&{kind:"File",id:file.file,version:file.version};
  }
  const b=d.boards.find(b=>b.project===project && b.id===pin.document_id);
  if(!b)return;
  const ref={kind:b.type,id:b.id,pin};
  if(!pin.source_id)return ref;
  const source=index.get(key(pin));
  if(!source)return {...ref,sourceLabel:label,archived:true};
  if(source.clip)return {...ref,...moment(b,source,pin.frame==null?source.start:pin.frame/source.fps)};
  return {...ref,...source,...(source.scene && !b.scenes.some(s=>s.id===source.scene)?{sourceLabel:label}:{})};
}

export function projectLinks(d,project,rows,index=d.sourceIndex) {
  const connections=[],pins={};
  for(const row of rows){
    const from=resolve(d,project,row.start,row.start_label,index);
    if(!from || row.removed)continue;
    if(row.end.kind==="task"){
      (pins[row.end.task_id]??=[]).push({...from,connection:row.id,linkVersion:row.version,canEdit:row.can_edit});
      continue;
    }
    const to=resolve(d,project,row.end,row.end_label,index);
    if(!to)continue;
    connections.push({project,id:row.id,from,to,record:row,caption:row.caption,
      category:row.category[0].toUpperCase()+row.category.slice(1),by:row.can_edit?d.user:null});
  }
  return {connections,pins};
}

const list=(client,project,signal,filter={})=>
  allPages((q,o)=>client.listConnections(project,q,o),filter,signal);

export async function readLinks(client,d,project,signal) {
  const [sources,rows]=await Promise.all([
    allPages((q,o)=>client.listConnectionSources(project,q,o),{},signal),
    list(client,project,signal),
  ]);
  const index=sourceIndex(d,project,sources);
  for(const [key,item] of index)d.sourceIndex.set(key,item);
  return projectLinks(d,project,rows,index);
}

export async function taskLinks(client,d,task,signal) {
  if(!d.sourceIndex || !client.listConnections || !task.project_id ||
     !d.boards.some(b=>b.project===task.project_id))return [];
  const rows=await list(client,task.project_id,signal,{task_id:task.id});
  return projectLinks(d,task.project_id,rows).pins[task.id]||[];
}

export function sourcePin(d,project,r) {
  const b=d.boards.find(b=>b.id===r.id && b.project===project && b.type===r.kind);
  if(!b?.record.checkpoint_id)reject("Choose a saved source in this project.");
  if(r.pin)return r.pin;
  const source_id=r.scene||r.image||r.clip||r.card||null;
  const pin={kind:"source",document_id:b.id,revision_id:b.record.checkpoint_id,source_id};
  if(r.clip){
    const shot=b.shots.find(c=>c.clip===r.clip);
    if(!shot || r.file!==shot.file || r.version!==shot.version || !Number.isFinite(r.at))
      reject("Open the current cut to select this frame.");
    pin.frame=Math.round(r.at*shot.fps);
    if(r.sourceTime!=null && Math.abs(moment(b,shot,r.at).sourceTime-r.sourceTime)>1e-6)
      reject("The clip moved. Choose the frame again.");
  }
  return pin;
}

export function pinChanges(d,project,task,requested) {
  const previous=(d.taskReferences?.[task?.id]||[]).filter(r=>r.connection);
  const keyOf=r=>r.connection||refKey(r);
  const chosen=new Map((requested||[]).filter(r=>r.kind!=="File").map(r=>[keyOf(r),r]));
  const changes={add:[],remove:[]};
  for(const r of previous){
    if(!chosen.delete(r.connection)){
      if(!r.canEdit)reject("Only an editor of this reference can remove it.");
      changes.remove.push({id:r.connection,version:r.linkVersion});
    }
  }
  for (const r of chosen.values()) {
    if(r.connection)reject("Reopen this task to check its current references.");
    changes.add.push(sourcePin(d,project,r));
  }
  return changes;
}

export async function changeLink(client,d,project,a,options){
  if(!project)reject("Reopen this project.");
  const id=project.id;
  if(a.op==="connectWork"){
    const start=sourcePin(d,id,a.from);
    const file=a.to.kind==="File" && d.files.find(f=>f.id===a.to.id && f.project===id);
    const end=file?{kind:"file",file_id:file.id,version_id:file.versions[a.to.version-1]?.id}:sourcePin(d,id,a.to);
    await client.createConnection(id,{start,end,category:a.category.toLowerCase(),caption:a.caption},options);
  }else{
    const current=d.connections.find(c=>c.project===id && c.id===a.id)?.record;
    if(!current?.can_edit)reject("Reopen this project to check your editing access.");
    const base_version=current.version;
    if(a.op==="disconnectWork")await client.removeConnection(current.id,{base_version},options);
    else{
      const edit={base_version,caption:a.caption??current.caption};
      if(a.op==="movePanel"){
        const panels=projectPanels(d,id),i=panels.findIndex(p=>p.id===current.id);
        const neighbor=d.connections.find(c=>c.id===panels[i+a.step]?.id)?.record;
        if(i<0 || !neighbor)reject("Reopen the storyboard to check the panel order.");
        edit.neighbor={id:neighbor.id,version:neighbor.version,step:a.step};
      }
      await client.editConnection(current.id,edit,options);
    }
  }
  const next=projectLinks(d,id,await list(client,id,options.signal));
  return {connections:[...d.connections.filter(c=>c.project!==id),...next.connections]};
}
