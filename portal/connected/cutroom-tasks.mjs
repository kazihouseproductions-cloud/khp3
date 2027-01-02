import { cutroomKey } from "../cutroom-file.mjs";
import { allPages } from "./client.mjs";
import { taskView } from "./views.mjs";
import { reopenAncestors } from "./task-plans.mjs";

function check(condition,message){
  if(!condition)throw Object.assign(new Error(message),{display:true});
}

export async function rowFingerprint(project,docId,row){
  const bytes=new TextEncoder().encode(cutroomKey(project,row,docId));
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return Array.from(hash,byte=>byte.toString(16).padStart(2,"0")).join("");
}

// A signed-in desk can be filtered to the current contributor. Resolve the
// project's import links separately so a reassigned row stays linked.
export async function readImportLinks(client,project,source,signal){
  const records=await allPages(client.listTasks,{project_id:project.id,origin:"cutroom"},signal);
  const saved=new Map(records.map(t=>[t.cutroom_key,t]));
  const entries=new Map();
  for(let i=0;i<source.tasks.length;i+=64){
    signal.throwIfAborted();
    await Promise.all(source.tasks.slice(i,i+64).map(async row=>{
      const key=await rowFingerprint(project.id,source.documentId,row);
      const record=saved.get(key);
      entries.set(row.key,{key,task:record?taskView(record,project):undefined});
    }));
  }
  return entries;
}

export async function importRow(client,project,link,patch,requests,signal){
  const options=step=>({requestId:requests[step]??=crypto.randomUUID(),signal});
  const view=row=>{
    check(row.project_id===project.id&&row.cutroom_key===link.key,"Check this project's linked task.");
    return taskView(row,project);
  };
  let old=link.task?.record;
  if(!old){
    const created=await client.createTask(project.space,{
      cutroom_key:link.key,title:patch.title,owner_id:patch.owner,due_date:patch.due||null,
    },options("create"));
    return view(created);
  }
  const done=patch.phase===project.done;
  if(old.completed_at){
    if(done)return view(old);
    const ancestors=await reopenAncestors(client,[],old,signal);
    check(!ancestors.length,"Reopen the completed parent from the task before importing this change.");
    old=await client.reopenTask(old.id,{base_version:old.version,reason:"Reopened from Cutroom import",ancestors},options("reopen"));
  }
  const edit={};
  if(old.title!==patch.title)edit.changes={title:patch.title};
  if(old.owner_id!==patch.owner)edit.assignment={
    owner_id:patch.owner,helper_ids:old.helper_ids.filter(k=>k!==patch.owner),
  };
  if(patch.due&&old.due_date!==patch.due)
    edit.schedule={proposed_start:old.start_date,proposed_due:patch.due};
  const changes=Object.keys(edit).length>0;
  if(changes){
    old=await client.editTask(old.id,{...edit,base_version:old.version,expected_cutroom_key:link.key},options("edit"));
  }
  if(done&&old.delivery==="approved"){
    const children=await allPages(client.listTasks,{project_id:project.id,parent_id:old.id},signal);
    old=await client.completeTask(old.id,{
      base_version:old.version,round_id:old.round_id,child_ids:children.map(t=>t.id)
    },options("finish"));
  }
  return view(old);
}
