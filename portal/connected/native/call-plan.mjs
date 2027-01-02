import {bookings45,minutes41} from "../../studio/source/modules/schedule41.js";

// Derive proposals from the saved storyboard, never from transient drag state.
// A missing booking only offers a withdrawal. No calendar writes happen here.
export function callPlan(story,calendar,existing){
  const published=new Map(existing.map(c=>[c.source_id,c]));
  const shots=story.shots.map(s=>({...s,...s.direction}));
  const pending=[];
  const calls=calendar?bookings45(shots):[];
  calls.sort((a,b)=>a.shootDay.localeCompare(b.shootDay)||a.shootStart-b.shootStart);
  for(const [index,shot] of calls.entries()){
    const id=shot.id,current=published.get(id);
    published.delete(id);
    const clock=n=>String(n).padStart(2,"0");
    const proposed={
      calendar_id:calendar==="@"?null:calendar,
      day:shot.shootDay, wall_time:clock(Math.floor(shot.shootStart/60))+":"+clock(shot.shootStart%60),
      zone:"Asia/Dhaka",minutes:minutes41(shot),
      shoot_order:Number.isSafeInteger(shot.shootOrder)&&shot.shootOrder>0?shot.shootOrder:index+1,
    };
    if(current&&!current.cancelled&&Object.entries(proposed).every(([key,value])=>(current[key]??null)===value))continue;
    const label=["Scene "+shot.scene,shot.description,shot.parent45?"Panel "+shot.letter:"Shot"].filter(Boolean).join(" · ");
    pending.push({id,current,proposed,label});
  }
  for(const current of published.values())if(!current.cancelled)
    pending.push({id:current.source_id,current,label:[current.kind,current.label].filter(Boolean).join(" · ")});
  return pending;
}
