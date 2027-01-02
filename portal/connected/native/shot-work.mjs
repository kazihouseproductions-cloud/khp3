import {callPlan} from "./call-plan.mjs";
import {allPages} from "../client.mjs";

// The names in the native shot sheet are editable planning fields. Resolve
// them against this project's active roster only at the explicit review step.
export function shotProposal(rows,{project,d,doc,revision_id,policy_version}){
  if(!rows.length||rows.length>100)throw Error("Choose 1 to 100 shots.");
  const items=rows.map(row=>{
    const owners=row.owner?project.participants.filter(id=>d.people[id]?.name===row.owner&&d.people[id]?.active!==false):[];
    if(row.owner&&owners.length!==1)throw Error("Check the assignee for "+row.name+".");
    const phase=project.columns.find(c=>c.label===row.stage&&!c.finish);
    if(row.stage&&!phase)throw Error("Choose an open stage for "+row.name+".");
    if(!doc.can_schedule&&(row.due||row.start||owners.length&&owners[0]!==d.user))
      throw Error("Scheduling access is required for dates or another assignee.");
    return {document_id:doc.id,source_id:row.key,base_version:doc.version,revision_id,
      department:row.route||null,change:{intent:"create",relation:"primary",title:row.name,
        owner_id:owners[0]||(doc.can_schedule?null:d.user),phase_id:phase?.id||null,
        start_date:row.start||null,due_date:row.due||null}};
  });
  return {base_version:policy_version,items};
}

export function planningTasks({client,q,d,project,doc,links,signal,present}){
  const batch=q.batch62;
  q.routes61=()=>{
    const divisions=Array.from(new Set([...d.teams.filter(t=>t.type==="Department").map(t=>t.name),
      ...(project?.departments||[])].filter(n=>n&&n.length<=36)));
    const teams=d.teams.filter(t=>t.type!=="Department"&&t.name.length<=36).map(t=>({value:t.name,label:t.name}));
    if(project&&!divisions.length&&!teams.length)teams.push({value:"Project team",label:project.name+" · Project team"});
    return {divisions,teams,default:divisions.length===1&&!teams.length?divisions[0]:""};
  };
  if(doc.kind==="script"&&project){
    q.canSchedule=doc.can_schedule;
    q.reviewCalls=async destination=>{
      try{
        if(!await q.finish())throw Error("Save the plan before scheduling.");
        const target=links.related("story"),saved=links.planningBase();
        if(!target||!saved)throw Error("Open a linked project storyboard.");
        const file=await client.getDocument(target.id,{signal});
        if((doc.can_schedule?!file.can_schedule:!file.can_edit)||file.project_id!==project.id||file.kind!=="story"||
            saved.generation!==file.generation||saved.sequence!==file.sequence)
          throw Error("Reopen the current storyboard before scheduling.");
        const existing=doc.can_schedule?await allPages(client.listShootCalls.bind(null,file.id),{include_cancelled:true},signal):[];
        const rows=callPlan(saved.content,destination,existing);
        let revision=file.checkpoint_id;
        if(!doc.can_schedule||rows.some(row=>row.proposed)){
          const head=await client.getCheckpoint(file.id,revision,{signal});
          if(head.sequence!==file.sequence||head.generation!==file.generation){
            if(!file.can_edit||q.view)throw Error("An editor needs to save the current storyboard revision before you can publish its calls.");
            revision=(await client.saveRevision(file.id,{generation:file.generation,sequence:file.sequence,label:"Shooting schedule"},{signal})).id;
          }
        }
        signal.throwIfAborted();
        if(!doc.can_schedule)return "Schedule saved for review.";
        present({source:{label:"Shooting calendar"},shooting:{doc:file,revision,rows}});
      }catch(error){
        if(!signal.aborted)present({error:error.status?"Check scheduling rights and the current storyboard.":error.message});
      }
    };
  }
  q.batch62=async(rows,shots,refresh)=>{
    if(!shots)return batch?.(rows);
    try{
      const target=doc.kind==="story"?doc:links.related("story");
      if(!target||!project||q.view||!await q.finish())throw Error("Open and save a project storyboard first.");
      const saved=doc.kind==="story"?q.snapshot():links.planningBase();
      const [file,tools]=await Promise.all([client.getDocument(target.id,{signal}),client.getTools(project.id,{},{signal})]);
      if(!file.can_edit||file.kind!=="story"||file.project_id!==project.id||!saved||
        file.generation!==(saved.generation??doc.generation)||file.sequence!==saved.sequence)
        throw Error("Reopen the current storyboard before planning tasks.");
      const head=await client.getCheckpoint(file.id,file.checkpoint_id,{signal});
      const revision=head.sequence===file.sequence?head:await client.saveRevision(file.id,
        {generation:file.generation,sequence:file.sequence},{signal});
      const body=shotProposal(rows,{project,d,doc:file,revision_id:revision.id,policy_version:tools.policy_version});
      const plan=await client.previewProductionWork(body,{signal});
      signal.throwIfAborted();
      present({doc:file,source:{label:file.title},proposal:{batch:true,plan},
        settle:committed=>{if(committed)refresh?.();}});
    }catch(error){
      if(!signal.aborted)present({error:error.status?"Check task planning access and the latest storyboard.":error.message});
    }
  };
}
