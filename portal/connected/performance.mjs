import { scoreAttempts } from "../desk-data.mjs";

const percent=n=>n==null?"—":n+"%";
const totals=r=>({average:percent(r.original_average),adjusted:percent(r.average),count:r.count});

function draftFor(task){
  const last=task.scoring.at(-1);
  const rule=last?.round_id===task.attempts.at(-1)?.round_id ? last : null;
  const log=task.scoring.map(r=>({at:Date.parse(r.created_at),by:r.actor,note:r.reason,final:r.result}));
  return {record:task,due:rule?.scoring_due || "",override:rule?.override ?? "",
    exclude:task.attempts.filter(a=>a.score===null).map(a=>a.round_id),log};
}

// The original form previews the same exclusions, last scoring deadline and
// final override as FastAPI. Retain independent, earlier attempt adjustments.
export function deliveryRow(t,draft,original=false){
  const attempts=draft.record.attempts;
  const {values}=scoreAttempts(attempts.map(a=>({id:a.round_id,date:a.submitted,due:a.due})),original?{}:draft);
  for(const [i,value] of values.entries()){
    const a=attempts[i];
    if(original){
      value.value=a.original;
    } else if(!draft.due || i!==values.length-1){
      value.value=a.score ?? [...a.adjustments].reverse().find(r=>r.previous!=null)?.previous ?? a.original;
    }
  }
  const included=values.filter(r=>!r.excluded);
  const automatic=included.length?Math.round(included.reduce((n,r)=>n+r.value,0)/included.length):null;
  const final=!original && draft.override!=null && draft.override!==""?Number(draft.override):automatic;
  return {t,values,automatic,final};
}

export function performanceView(d,info){
  const person=info.person_id;
  const summaries={...d.summaries,[person]:{...d.summaries[person],...totals(info)}};
  const ratings={...d.workspace.ratings,[person]:info.ratings.map(r=>({
    by:r.actor,score:r.score,at:Date.parse(r.created_at),note:r.reason,
  }))};
  const scores=Object.fromEntries(info.tasks.map(t=>[t.task_id,draftFor(t)]));
  return {summaries,performance:{...d.performance,[person]:info},workspace:{...d.workspace,ratings,scores}};
}

export async function staffView(client,d,rows,signal){
  const [page,pid,,sub]=d.parts;
  const eligible=rows.filter(m=>m.staff);
  const candidates=eligible.map(m=>m.id);
  const person=page==="Admin" ? (candidates.includes(sub)?sub:candidates.find(k=>k!==d.user)||d.user)
    : page==="Members"?pid:d.user;
  const compare=page==="Admin"||page==="Profile"||page==="Projects"||page==="Divisions";
  const ids=compare ? candidates : candidates.filter(id=>id===person);
  for(const m of eligible){
    if(!ids.includes(m.id))continue;
    const s=m.staff;
    d.summaries[m.id]={average:"—",count:0,shift:s.contract==="Remote"?null:{
      state:s.state,mode:s.mode,days:s.days,minutes:s.minutes,lastDay:s.last_day,
    }};
  }
  if(!ids.length)return;
  const detail=page==="My tasks"||page==="Admin"||page==="Members"||page==="Profile";
  if(detail && ids.includes(person)){
    const [report,attendance]=await Promise.all([
      client.getPerformance(person,{},{signal}),
      page==="Members" ? client.getAttendanceSummary(person,{signal}).catch(e=>{
        if(![403,404].includes(e.status))throw e;
        return null;
      }) : null,
    ]);
    if(attendance && d.summaries[person].shift)d.summaries[person].shift.finished=attendance.finished;
    Object.assign(d,performanceView(d,report));
  }
  const rest=ids.filter(id=>!d.performance?.[id]);
  for(let i=0;i<rest.length;i+=20){
    const group=rest.slice(i,i+20);
    const data=group.length>1?await client.comparePerformance({person_ids:group},{signal}):
      [await client.getPerformance(group[0],{},{signal})];
    for(const row of data)Object.assign(d.summaries[row.person_id],totals(row));
  }
}

export async function saveScore(client,d,a,options){
  const person=a.person;
  const info=d.performance?.[person];
  if(!info)throw Object.assign(new Error("Reopen the performance record."),{display:true});
  const reason=a.reason.trim();
  if(!a.task){
    return performanceView(d,await client.recordRating(person,{
      effective:d.day,score:a.value.score,reason,base_version:info.version,
    },options));
  }
  const task=a.value.record;
  if(a.attempt){
    await client.adjustScore(a.task,{
      task_version:task.task_version,base_version:a.attempt.version,round_id:a.attempt.round_id,
      kind:a.attempt.kind,value:a.attempt.kind==="override"?Number(a.attempt.value):null,reason,
    },options);
    return performanceView(d,await client.getPerformance(person,{},{signal:options.signal}));
  }
  const next=await client.adjustFinalScore(a.task,{
    person_id:person,task_version:task.task_version,base_version:task.scoring_version,
    rounds:Object.fromEntries(task.attempts.map(r=>[r.round_id,r.version])),
    excluded:a.value.exclude || [],scoring_due:a.value.due || null,
    override:a.value.override==null || a.value.override===""?null:Number(a.value.override),reason,
  },options);
  return performanceView(d,next);
}
