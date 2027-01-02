import { addDays } from "../calendar.mjs";

const mapping = row => ({
  id:row.id, reader:row.reader_id, pin:row.pin, user:row.person_id, hold:!row.person_id,
  start:row.start, end:row.stop==="9999-12-31" ? "" : addDays(row.stop,-1),
});

export function readerRecords({assignments, history}, punches) {
  return {
    assignments: assignments.map(mapping),
    history: history.map(row=>({
      id:row.id, reader:row.reader_id, by:row.actor, at:Date.parse(row.recorded_at),
      pin:row.pin, action:row.action, reason:row.reason,
      after:row.start ? mapping(row) : null, punchAt:row.instant && Date.parse(row.instant),
    })),
    evidence: punches.map(({reader,record})=>{
      const resolved=record.decision==="confirm" || record.decision==="exclude";
      const issue = !record.assignment_id ? "Unassigned PIN" : !record.person_id ? "PIN on hold" :
        !record.direction ? "Direction unverified" : "Needs review";
      return {id:record.id,reader,record,user:record.person_id,at:Date.parse(record.instant),
        code:record.raw_state,pin:record.pin,resolved,
        issue:resolved ? "" : [issue,...record.reasons.map(v=>v.replaceAll("_"," "))].join(" · "),
        override:!resolved ? "" : record.decision==="exclude" ? "Ignore" :
          record.direction+" · "+(record.automatic ? "Automatic" : "Confirmed")};
    }).sort((a,b)=>b.at-a.at),
  };
}

export function readerChange({reader,fields,prior,user,row,dir}) {
  if (row) return {kind:"punch",reader_id:reader.id,event_id:row.id,
    base_version:row.record.version,previous:row.record.decision_id,action:dir,reason:fields.reason};
  const hold=user==="hold";
  return {kind:hold ? "hold" : "mapping",reader_id:reader.id,base_version:reader.version,
    pin:prior?.pin || fields.pin,person_id:hold ? null : user,assignment_id:prior?.id || null,
    start:fields.start,end:fields.end ? addDays(fields.end,1) : "9999-12-31",reason:fields.reason};
}
