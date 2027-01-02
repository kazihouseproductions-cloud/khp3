import { allPages } from "./client.mjs";
import { studioRoute } from "../studio/routes.mjs";

const identity = row => JSON.stringify([row.project,row.board,row.category,row.id]);

export {route as placementRoute};

function route(project,board,kind,source) {
  const panel=source.kind==="panel", id=source.source_id || source.id;
  if(kind==="mood"){
    const route=studioRoute({project,module:"writer",script:board,card:id});
    route[0]="Moodboard";
    return route;
  }
  if (kind==="script"&&source.kind==="asset")return studioRoute({project,module:"writer",script:board,item:id});
  if (kind==="script") return studioRoute({project,module:"writer",script:board,anchor:id});
  const selection=kind==="story" ? {
    mode:"storyboard", shot:panel ? source.parent_id : id, ...(panel && {panel:id}),
  } : {source:id,at:source.first_frame/source.fps};
  return studioRoute({project,flow:board,...selection});
}

export function taskOrigin(task) {
  const sources=task.creative_sources||[];
  if (!sources.length) return {};
  const source=sources.find(row=>row.available) || sources[0];
  const studioSource={board:source.document_id,item:source.source_id,title:task.title,unavailable:!source.available,
    route:route(task.project_id,source.document_id,source.document_kind,source)};
  const workKeys=sources.map(row=>identity({project:task.project_id,board:row.document_id,
    category:row.kind==="asset"?"Breakdown":row.kind==="card"?"Mood board":row.kind==="scene"?"Scenes":row.kind==="panel"?"Storyboard":"Shots",id:row.source_id}));
  return {studioSource,workKeys};
}

export function sourceItems(board, sources, links) {
  const doc=board.record;
  const assigned=new Map();
  for (const link of links) {
    if (!assigned.has(link.source_id)) assigned.set(link.source_id,[]);
    assigned.get(link.source_id).push(link.task_id);
  }
  return sources.map(source => {
    const panel=source.kind==="panel";
    const title=source.label?.trim().split("\n")[0];
    const name=title || (source.kind==="scene" ? "Scene " : panel ? "Panel " : "Shot ")+(source.position+1);
    const at=source.first_frame/source.fps;
    const row={category:source.kind==="asset"?"Breakdown":source.kind==="scene"?"Scenes":panel?"Storyboard":"Shots",name,description:source.label,
      project:board.project,board:board.id,id:source.id,anchor:source.id,shot:source.parent_id,at,
      route:route(board.project,board.id,doc.kind,source),
      canPlan:doc.can_edit, taskIds:assigned.get(source.id)||[],
      revision:source.revision_id,documentVersion:doc.version};
    return {...row,key:identity(row)};
  });
}

export async function productionItems(client,d,signal) {
  const boards=d.boards.filter(b=>["story","cut","script"].includes(b.record?.kind)&&b.project);
  const production={...d.production},byBoard=new Map();
  for(const task of d.tasks) {
    for(const link of task.record.creative_sources||[]) {
      if(!byBoard.has(link.document_id)) byBoard.set(link.document_id,[]);
      byBoard.get(link.document_id).push({source_id:link.source_id,task_id:task.id});
    }
  }
  for(const p of d.projectScope)
    production[p.id]={...production[p.id],items:[],jobs:{}};
  // Resolve links against the stable source id even after a later revision.
  // Only fetch the indexed occurrences. Art, footage and scripts stay in Studio.
  for(let start=0;start<boards.length;start+=3) {
    const pages=await Promise.all(boards.slice(start,start+3).map(async board=>{
      const sources=await allPages((query,options)=>client.listSources(board.id,query,options),
        {revision_id:board.record.checkpoint_id},signal);
      const links=byBoard.get(board.id)||[];
      return sourceItems(board,sources,links);
    }));
    for(const row of pages.flat()) production[row.project].items.push(row);
  }
  for(const task of d.tasks)
    production[task.project].jobs[task.id]={parent:task.parent,team:task.record.type||""};
  return {tasks:d.tasks,production};
}

export function productionProposal(d,work) {
  const items=work.map(selection=>{
    const project=d.projects.find(p=>p.id===selection.project);
    const source=d.production[project?.id]?.items.find(item=>item.key===selection.key);
    const row=source || (d.pictures||[]).filter(b=>b.project===project?.id).flatMap(b=>b.items.map(i=>({
      project:b.project,board:"picture:"+b.file+":"+b.version,id:i.id,category:i.category,
      file:b.file,version:b.version,revision:b.revision,canPlan:d.viewer.manage,taskIds:i.task?[i.task]:[],
    }))).find(i=>identity(i)===selection.key);
    if (!row?.canPlan || row.taskIds.length)
      throw Object.assign(Error("Reopen the production sheet to check this item."),{display:true});
    const task=d.tasks.find(t=>t.project===project.id && t.id===selection.task);
    const phase=project.columns.find(col=>col.label===selection.phase && !col.finish);
    if(selection.task ? !task?.record.can_edit : !phase)
      throw Object.assign(Error("Choose an editable task or an open stage."),{display:true});
    const change=task ? {intent:"link",relation:"related",task_id:task.id,task_version:task.record.version} :
      {intent:"create",relation:"primary",title:selection.title,owner_id:selection.owner,
        phase_id:phase.id,start_date:selection.start||null,due_date:selection.due||null};
    if(row.file) {
      const version=d.files.find(f=>f.project===row.project && f.id===row.file)?.versions[row.version-1];
      if(!version?.still)throw Object.assign(Error("Reopen the saved project image."),{display:true});
      return {base_version:String(row.revision),file_id:row.file,version_id:version.id,area_id:row.id,change};
    }
    return {base_version:row.documentVersion,document_id:row.board,revision_id:row.revision,source_id:row.id,change};
  });
  const policy=d.boards.find(board=>board.id===items[0]?.document_id)?.record.policy_version;
  return {base_version:policy || d.orgVersion,items};
}
