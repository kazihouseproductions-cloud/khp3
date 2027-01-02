import { teamInbox, visibleJobs } from "../../module-threads.mjs";

// Use the same task labels, department membership and initials as the Portal.
// Keep a link to a feedback note separate from the underlying shot task.
export function workDirectory(d,project,rows,links) {
  const tasks=project?[...d.tasks.filter(t=>t.project!==project.id),...rows]:d.tasks;
  const byId=new Map(tasks.filter(t=>!t.restricted).map(t=>[t.id,t]));
  const cards=visibleJobs({...d,tasks},d.day).map(card=>{
    const t=byId.get(card.id);
    return {...card,level:t.record?.level,progress:t.record?.progress??card.progress};
  });
  const linked=new Map();
  for(const row of links){
    if(!row.feedback_id && row.relation!=="primary")continue;
    const t=byId.get(row.task_id);
    if(!t || !project || t.project!==project.id || t.record?.version!==row.task_version)continue;
    const status=t.record.completed_at || (project.done && t.phase===project.done)?"complete":
      ({approved:"approved",pending:"done",returned:"pending"})[t.record.delivery];
    linked.set(row.feedback_id||row.source_id,{
      ...(t.owner&&{assigneeId:t.owner}),
      ...(t.studioSupervisor&&{supervisorId:t.studioSupervisor}),
      ...(t.due&&{uploadDate:t.due}),
      ...(status&&{status}),
    });
  }
  return {
    boardJobs:(department,studio=false)=>cards.filter(c=>department?c.departments.includes(department):studio||c.mine),
    job:id=>cards.find(c=>c.id===id || c.job===id),
    card:item=>{
      if(item.kind!=="Task")return null;
      const card=cards.find(c=>c.id===item.id);
      if(!card)return null;
      const children=tasks.filter(t=>!t.restricted&&t.parent===card.id&&t.project===byId.get(card.id).project);
      return {...card,name:card.title,children:children.map(t=>({title:t.title,done:!!t.record?.completed_at}))};
    },
    boardStatus:id=>linked.get(id),
    projectId:id=>byId.get(id)?.project,
    teamInbox:()=>teamInbox(d),
  };
}

// Project assignment and review results are derived display values. Never replay
// them as a reviewer action merely because the user moved a clip or added a note.
export function projectFeedback(item,work,members){
  if(!work || item.status==="draft")return item;
  const projected={};
  if(!item.assigneeId && work.assigneeId && members.some(m=>m.id===work.assigneeId))projected.assigneeId=work.assigneeId;
  if(work.status && (!item.status||item.status==="pending"))projected.status=work.status;
  if(!Object.keys(projected).length)return item;
  return {...item,...projected,taskDisplay:projected};
}

export function reviewChanges(item,note){
  if(!item.taskDisplay || !note)return item;
  const change={...item};
  for(const [key,value] of Object.entries(item.taskDisplay)){
    if(change[key]===value && (key==="assigneeId"||key==="status"))
      change[key]=key==="status"?note.status??"pending":note.assignee_id;
  }
  delete change.taskDisplay;
  return change;
}
