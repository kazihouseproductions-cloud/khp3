import { allPages } from "./client.mjs";

const projectDay = row => ({
  person:row.person_id, date:row.day, absent:row.kind==="absence",
  ...(row.kind==="work" ? { start:row.start, end:row.end } : {}),
});

export async function schedules(client, teams, start, end, signal) {
  const options = {signal};
  const rosters = await Promise.all(teams.map(id => client.getDivision(id,options)));
  const mine = rosters.some(team=>!team.can_plan_shifts)
    ? await client.listPlannedShifts({start,end},options) : null;
  const plans = await Promise.all(rosters.map(async team=>{
    const id = team.division_id;
    const schedule = team.can_plan_shifts
      ? await client.listPlannedShifts({division_id:id,start,end,state:"working"},options)
      : mine;
    const rows = schedule.rows.filter(r=>r.division_id===id);
    const shifts = Object.fromEntries(rows.map(r=>[r.person_id+"/"+r.day,projectDay(r)]));
    const head = team.can_plan_shifts && schedule.weeks.find(w=>w.week===start);
    return [id,{ members:team.people.map(person=>person.id), shifts,
      plan:head ? {division:id,week:start,version:head.version,policy:schedule.policy_version,
        draft:head.has_draft,rows:rows.map(({person_id,day,kind,start,end})=>
          ({person_id,day,kind,...(kind==="work"?{start,end}:{})}))} : null }];
  }));
  return Object.fromEntries(plans);
}

export function proposedWeek(plan,value) {
  const {person,date,clear,absent,start,end}=value;
  if (!clear && !absent && (!start || !end || start>=end))
    throw Object.assign(new Error("Choose an end time after the start time."),{display:true});
  const rows = plan.rows.filter(r=>r.person_id!==person || r.day!==date);
  if(!clear)rows.push({person_id:person,day:date,...(absent ? {kind:"absence"} : {kind:"work",start,end})});
  return rows.sort((a,b)=>a.day.localeCompare(b.day)||a.person_id.localeCompare(b.person_id));
}

export async function hoursFor(client,day,signal,scope) {
  const result=[];
  // Other people's shifts are available only to leads of that division.
  // A team dashboard always displays published hours.
  for(const division_id of scope?.teams || [undefined]){
    const schedule=await client.listPlannedShifts({start:day,end:day,division_id},{signal});
    for(const row of schedule.rows){
      if(!scope || row.person_id===scope.person)
        result.push({...projectDay(row),division:row.division_id});
    }
  }
  return result;
}

export async function memberPlanning(client,division,person,signal){
  const [notes,changes]=await Promise.all([
    allPages((q,o)=>client.listStaffNotes(division,person,q,o),{},signal),
    client.getShiftChanges(division,person,{signal}),
  ]);
  return {
    staffNotes:notes.map(n=>({id:n.id,person,by:n.author,at:Date.parse(n.recorded_at),date:n.day,text:n.text})),
    shiftChanges:changes.map(row=>({
      person,date:row.day,by:row.author,at:Date.parse(row.recorded_at),
      value:(row.state==="draft"?"Draft · ":"")+(!row.value?"Cleared":
        row.value.kind==="absence"?"Absent":row.value.start+" – "+row.value.end),
    })),
  };
}
