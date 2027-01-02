import {rowFingerprint} from "./cutroom-tasks.mjs";
import {allPages} from "./client.mjs";
import {loadBoards,savePersonal,viewMarker} from "./personal.mjs";
import {messageOptions,taskView} from "./views.mjs";
import {projectPlans,saveProduction} from "./task-plans.mjs";
import {personalPackage,projectPackage,reviewPackage} from "../qboard-exchange.mjs";
import {messageSetting,problem} from "./commands.mjs";

const own="qboard-personal-1";
const allowedId=s=>typeof s==="string"&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const entries=rows=>Object.fromEntries(rows.map(r=>[r.id,r]));
async function personal(client,d,file,signal){
  const [boards,markers,calendars,saved,subscriptions]=await Promise.all([
    loadBoards(client,signal),
    allPages(client.listPersonalMarkers,{},signal),
    client.listCalendars({space_id:d.general},{signal}),
    allPages(client.getSavedItems,{kind:"message"},signal),
    client.getSubscriptions({},{signal}),
  ]);
  const names=new Map(calendars.map(c=>[c.id,c]));
  const available=markers.filter(m=>names.has(m.calendar_id)&&(!m.project_space_id||d.projects.some(p=>p.space===m.project_space_id)));
  const privateMarkers=available.map(m=>{
    const {record,shared,...safe}=viewMarker(m,names.get(m.calendar_id),d);
    return {...safe,zone:record.zone,minutes:record.reminder_minutes};
  });
  const channels=Object.values(d.conversations);
  const flags=messageOptions(channels,[],subscriptions);
  const rules=Object.values(flags.rules).map(({id,source,thread,contains,destination})=>({id,source,thread,contains,destination}));
  const local={...boards,markers:entries(privateMarkers),rules:entries(rules),favorites:flags.favorites,
    saved:Object.fromEntries(saved.map(m=>[m.item_id,true]))};
  const posts=saved.map(m=>({id:m.item_id}));
  if(file){
    for(const id of file.saved||[])if(allowedId(id)&&!local.saved[id])posts.push({id});
    for(const key of Object.keys(d.conversations))posts.push({project:key});
  }
  return {data:{...d,posts},local};
}
async function plans(client,d,id,signal){
  const project=d.projects.find(p=>p.id===id);
  if(!project)throw Error("Select an accessible project.");
  const [tasks,drafts]=await Promise.all([
    allPages(client.listTasks,{project_id:id},signal),
    allPages(client.listDrafts,{space_id:project.space,kind:"task",scope:"mine"},signal),
  ]);
  const views=tasks.map(row=>taskView(row,project));
  const local=projectPlans({drafts:{}},views,true);
  for(const draft of drafts)if(draft.transfer_key)local.drafts[draft.transfer_key]=draft;
  return {data:{...d,tasks:views},local};
}
export async function backup(client,d,project,signal){
  const {data,local}=project?await plans(client,d,project,signal):await personal(client,d,null,signal);
  return project?projectPackage(data,local,project):personalPackage(data,local);
}

// Imported boards get new server and card IDs. Compare their contents after
// removing that difference, including which card belongs to each folder.
function boardSignature(board) {
  const cards=board.cards.map(c=>[JSON.stringify([c.kind,c.title,c.source||"",c.date||"",
    Math.round(c.x),Math.round(c.y)]),c]);
  const byId=new Map(cards.map(([key,c])=>[c.id,key]));
  // With overlapping, indistinguishable cards we cannot safely infer an edge
  // or parent endpoint from appearance alone. Keep their original IDs.
  if(new Set(byId.values()).size!==cards.length) return JSON.stringify([board.id]);
  const names=cards.map(([key,c])=>JSON.stringify([key,byId.get(c.parent)||""])).sort();
  const edges=board.edges.map(e=>JSON.stringify(e.map(id=>byId.get(id)).sort())).sort();
  return JSON.stringify([board.title,board.folder||"",names,edges]);
}

export async function reviewTransfer(client,d,file,project,signal){
  const general=file?.format===own;
  if(general&&file.user!==d.user)throw Error("This backup belongs to another account.");
  const {data,local}=general?await personal(client,d,file,signal):await plans(client,d,project,signal);
  const result=reviewPackage(data,local,file,project);
  const versions=[];
  const boards=new Set(Object.values(local.boards||{}).map(boardSignature));
  const changes=[], labels=[];
  for(const [i,change] of result.changes.entries()){
    const [kind,key,value]=change;
    const label=result.labels[i];
    let issue="";
    if(kind==="drafts"){
      const fingerprint=await rowFingerprint(project,"qboard",{key});
      if(Object.hasOwn(local.drafts,fingerprint))issue="already saved";
      else if(value.plan.cost!==""&&value.plan.cost!=null)issue="set the estimate after assignment";
      else if(value.title.length>240)issue="title exceeds 240 characters";
      else value.transferKey=fingerprint;
    }
    if(kind==="plans"){
      const task=data.tasks.find(t=>t.id===key);
      if(!task?.record.can_edit || task.record.ticket)issue="current task cannot be changed";
      else if(value.cost!=="" && value.cost!=null&&!task.record.estimate_version)issue="estimate access required";
      else versions.push([key,task.record.version,task.record.estimate_version]);
    }
    if(kind==="markers"){
      const same=Object.values(local.markers).some(m=>m.date===value.date&&m.time===value.time&&m.title===value.title&&m.calendar===value.calendar&&m.project===value.project);
      if(same)issue="already saved";
    }
    if(kind==="boards"){
      if(value.cards.some(c=>!["Note","Folder","Date"].includes(c.kind)&&!allowedId(c.source)))
        issue="a linked record is unavailable";
      else if(boards.has(boardSignature(value)))issue="already saved";
    }
    if(kind==="favorites"&&!Object.hasOwn(d.conversations,key))issue="conversation unavailable";
    if(kind==="rules"&&(!Object.hasOwn(d.conversations,value.source)||(value.destination&&!Object.hasOwn(d.conversations,value.destination))))issue="alert destination unavailable";
    if(issue){ result.skipped.push(label+" · "+issue); continue; }
    changes.push(change);
    labels.push(label);
  }
  return {changes,labels,skipped:result.skipped,versions,data,local};
}
function boardBody(board){
  const ids=new Map(board.cards.map(c=>[c.id,crypto.randomUUID()]));
  return {title:board.title,folder:board.folder||"",
    cards:board.cards.map(c=>({id:ids.get(c.id),title:c.title,kind:c.kind.toLowerCase(),
      source_id:c.source||null,parent_id:ids.get(c.parent)||null,day:c.date||null,
      x:Math.round(c.x),y:Math.round(c.y)})),
    edges:board.edges.map(([a,b])=>({a:ids.get(a),b:ids.get(b)}))};
}
export async function restoreTransfer(client,review,attempts,signal){
  const {data,local,changes,labels}=review;
  for(const [index,change] of changes.entries()){
    signal.throwIfAborted();
    const [kind,key,value]=change;
    const signature=JSON.stringify(change);
    const step=attempts.get(signature)||{requestId:crypto.randomUUID()};
    if(step.saved)continue;
    attempts.set(signature,step);
    const options={requestId:step.requestId,signal};
    try{
      if(kind==="boards"){
        step.body??=boardBody(value);
        await client.createBoard(step.body,options);
      }else if(kind==="markers"){
        await savePersonal(client,{...data,workspace:{...data.workspace,...local}},[change],options);
      }else if(kind==="drafts"){
        const project=data.projects.find(p=>p.id===value.project);
        const {type,stage,level,color,hours,seconds,progress,helpers,parent}=value.plan;
        await client.createDraft({space_id:project.space,kind:"task",text:value.title,brief:value.description,
          start_date:value.start||null,due_date:value.due||null,transfer_key:value.transferKey,
          plan:{type:type||null,level:level||null,stage:stage||null,stage_color:color,
            estimated_hours:hours===""?null:+hours,footage:seconds===""?null:+seconds,
            progress_override:progress===""?null:+progress,contributors:helpers,parent_id:parent||null}},options);
      }else if(kind==="plans"){
        const task=data.tasks.find(t=>t.id===key);
        await saveProduction(client,data,task,{op:"savePlan",draft:value,
          reviewer:task.record.plan_delegate||"",ends:task.record.plan_delegate_end},options);
      }else{
        await messageSetting(client,data,change,options,true);
      }
      step.saved=true;
    }catch(error){
      throw Error("Stopped at "+labels[index]+". "+problem(error)+" Review the remaining records before retrying.");
    }
  }
}
