import assert from "node:assert/strict";
import test from "node:test";
import {proposedWeek, schedules, memberPlanning} from "../../portal/connected/schedules.mjs";

const start="2026-12-28",end="2027-01-03";
const day="2027-01-01";
const active={person_id:"a",day,kind:"work",start:"09:00",end:"18:00"};
const other={person_id:"b",day,kind:"absence"};
const plan={rows:[active,other]};

test("the original hours form keeps other members and days on edit, absence and clear",()=>{
  const value={person:"a",date:day,start:"08:15",end:"17:15"};
  assert.deepEqual(proposedWeek(plan,value),[{...active,start:"08:15",end:"17:15"},other]);
  assert.deepEqual(proposedWeek(plan,{...value,absent:true}),[{...other,person_id:"a"},other]);
  assert.deepEqual(proposedWeek(plan,{...value,clear:true}),[other]);
  assert.throws(()=>proposedWeek(plan,{...value,end:"08:00"}),/end time/);
  assert.equal(plan.rows[0].start,"09:00");
});

test("overlaid divisions request personal published hours once and working copies only for current leads",async()=>{
  const requests=[];
  const client={
    getDivision:async id=>({division_id:id,can_plan_shifts:id==="lead",people:[{id:"a"},{id:"b"}]}),
    listPlannedShifts:async query=>{
      requests.push(query);
      if(!query.division_id)return {rows:[{...active,division_id:"team"},{...other,division_id:"hidden"}]};
      return {rows:[{...other,division_id:"lead"}],weeks:[{week:start,version:"4",has_draft:true}],policy_version:"12"};
    },
  };
  const result=await schedules(client,["lead","team","also"],start,end);
  assert.deepEqual(requests,[{start,end},{division_id:"lead",start,end,state:"working"}]);
  assert.equal(result.lead.plan.draft,true);
  assert.deepEqual(result.lead.plan.rows,[other]);
  assert.equal(result.lead.shifts["b/"+day].absent,true);
  assert.equal(result.team.plan,null);
  assert.equal(result.team.shifts["a/"+day].start,"09:00");
  assert.deepEqual(result.also.shifts,{});
  assert.equal(result.hidden,undefined);
});

test("restricted notes and changes retain the correct dates and authors",async()=>{
  const entry={recorded_at:"2027-01-02T12:00:00Z",day,author:"lead"};
  const client={listStaffNotes:async()=>({rows:[{...entry,text:"Artist check"}]}),
    getShiftChanges:async()=>[{...entry,value:null},{...entry,state:"draft",value:other},{...entry,value:active}]};
  const data=await memberPlanning(client,"division","b");
  assert.equal(data.staffNotes[0].text,"Artist check");
  assert.deepEqual(data.shiftChanges.map(r=>r.value),["Cleared","Draft · Absent","09:00 – 18:00"]);
  assert.ok(data.shiftChanges.every(r=>r.person==="b"&&r.by==="lead"&&r.date===day));
});
