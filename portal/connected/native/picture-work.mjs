export function pictureProposal(rows,{d,doc,project,q,pin,group,parent,policy_version,links}){
  const seen=new Set();
  const {divisions,teams}=q.routes61();
  const routes=new Set([...divisions,...teams.map(t=>t.value)]);
  const assign=(row)=>{
    if(row.project62&&row.project62!==project.id)throw Error("Choose the project that owns this picture.");
    const matches=row.who?project.participants.filter(id=>d.people[id]?.name===row.who):[];
    if(row.who&&matches.length!==1)throw Error("Check the assignment for "+row.name+".");
    const owner_id=matches[0]||(doc.can_schedule?null:d.user);
    if(!doc.can_schedule&&(row.due||owner_id!==d.user))throw Error("Scheduling access is required for dates or another assignee.");
    if(!routes.has(row.route))throw Error("Choose an available division or team.");
    return owner_id;
  };
  const items=rows.map(row=>{
    const source_id=q.workSource(row.taskOnly60?"picture59/"+row.id:row.key);
    if(!source_id)throw Error("Save each box before approving.");
    const relation=seen.has(source_id)||links.primary(source_id)?"related":"primary";
    seen.add(source_id);
    const hours=row.hours===""||row.hours==null?null:Number(row.hours);
    if(hours!==null&&(!Number.isFinite(hours)||hours<0||hours>100000))throw Error("Check the estimated hours.");
    return {...pin,source_id,department:row.route,estimated_hours:hours,
      change:{intent:"create",title:row.name.trim(),owner_id:assign(row),due_date:row.due||null,relation}};
  });
  const scene_plan={picture:true,...(group&&{parent_title:group,parent_owner_id:assign(parent),
    parent_due:parent.due||null,parent_department:parent.route})};
  return {base_version:policy_version,items,scene_plan};
}

export function pictureTasks({q,doc,project,d,client,signal,links,review,accessProblem}){
  return {
    projects62:()=>project?[{id:project.id,title:project.name}]:[],
    async makePicture(rows,group,receipt,parent){
      if(!project||!rows.length||rows.length>100||doc.kind!=="script")
        throw Error("Choose up to 100 boxes in a project screenplay.");
      const first=rows[0];
      return review(first.taskOnly60?"picture59/"+first.id:first.key,async pin=>{
        const {policy_version}=await client.getTools(project.id,{},{signal});
        const body=pictureProposal(rows,{q,d,doc,project,pin,links,group,parent,policy_version});
        const plan=await client.previewProductionWork(body,{signal});
        return {batch:true,plan,receipt};
      },true);
    },
    async undoItems60(receipts){
      const [entry]=receipts;
      if(!entry||receipts.length!==1||q.view||!await q.finish())return false;
      try{
        const {review_id,base_version,confirmation_id}=entry;
        await client.undoPictureWork(review_id,{base_version,confirmation_id},{signal,requestId:entry.undoId});
        await links.reloadWork();
        return true;
      }catch(error){
        if(!signal.aborted)q.failed(error.status?accessProblem(error):"Check the approval before trying again.");
        return false;
      }
    },
  };
}
