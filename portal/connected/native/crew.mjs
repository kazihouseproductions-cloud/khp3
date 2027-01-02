import { drawOrgChart } from "../../studio/source/modules/previews.mjs";

// Personal crew entries live in the document. A directory listing or a
// freelancer card never grants project access or permission to assign work.
export function projectDirectory(d,project){
  const participants=new Set(project?.participants||[d.user]);
  const departments=d.teams.filter(t=>t.type==="Department");
  const directory=Object.entries(d.people).flatMap(([id,p])=>{
    if(!p.name||p.active===false)return [];
    const groups=departments.filter(g=>g.members.includes(id)).map(g=>g.name);
    return (groups.length?groups:[""]).map(department=>({
      id,name:p.name,department,position:p.role||"",picture:"",project:participants.has(id),
    }));
  });
  const parts=[];
  for(const group of departments){
    const names=group.members.filter(id=>participants.has(id)&&d.people[id]?.active!==false).map(id=>d.people[id]?.name).filter(Boolean);
    if(names.length)parts.push({name:group.name,members:names,
      lead:d.people[group.leads.find(id=>participants.has(id))]?.name||""});
  }
  const rest=directory.filter(p=>p.project&&!p.department).map(p=>p.name);
  if(rest.length)parts.push({name:"Project team",members:rest});
  const boss=d.people[project?.summary?.supervisor_id]?.name||"";
  return {directory,chart:{name:project?.name||"General",boss,parts}};
}

export function crewServices({d,project,client,links,signal,mark,doc,share}){
  const {directory,chart}=projectDirectory(d,project);
  const inflight=new Map();
  return {
    members:()=>directory,
    code45:name=>directory.some(p=>p.name===name)?
      name.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join("").toUpperCase():"",
    org45:raw=>raw?chart:drawOrgChart(project?.id||"General",chart),
    shareOrg45:()=>share(),
    async assign45(taskId,name){
      const matches=new Set(directory.filter(p=>p.project&&p.name===name).map(p=>p.id));
      const task=this.jobs().find(t=>t.id===taskId)?.record;
      if(!project||this.view||!doc.can_schedule||!task?.can_edit||matches.size!==1){
        mark("Choose a linked Portal member and a task you can assign.");
        return;
      }
      const [person]=matches;
      const ids=[task.owner_id,...task.helper_ids].filter(Boolean);
      if(ids.includes(person)){mark("Already assigned");return;}
      const receipt=taskId+"/"+task.version+"/"+person;
      if(!inflight.has(receipt))inflight.set(receipt,crypto.randomUUID());
      try{
        await client.setAssignment(taskId,{
          base_version:task.version,owner_id:task.owner_id||person,
          helper_ids:task.owner_id?[...task.helper_ids,person]:task.helper_ids,
        },{signal,requestId:inflight.get(receipt)});
        await links.reloadWork();
        if(!signal.aborted){
          window.dispatchEvent(new Event("assign46"));
          mark("Assigned "+name);
        }
      }catch(error){
        if(signal.aborted)return;
        await links.reloadWork();
        mark(error.status===409?"The task changed. Check its assignment.":"Check permission to assign this member.");
      }
    },
  };
}
