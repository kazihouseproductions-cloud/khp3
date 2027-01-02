import { weeksFor } from "../calendar.mjs";
import { allPages } from "./client.mjs";

export async function readDesk(client,d,signal){
  const [page,pid,tab,sub]=d.parts;
  const week=weeksFor(d.day,"Week")[0][0];
  if(page==="My tasks" && (pid==="Week" || sub==="Week")){
    const desk=await client.getMyDesk({week},{signal});
    return {planReviews:desk.incoming.filter(r=>r.kind==="plan")};
  }
  if(page!=="Admin" || !d.viewer.manage || (pid!=="Supervisor" && (pid || d.viewer.admin)))return {};
  const queue=({Review:"reviews",Handoffs:"handoffs",Plan:"plan",Workload:"workload"})[tab||"Review"];
  if(!queue)return {};
  const rows=await allPages(client.getSupervision,{week,queue},signal);
  return {
    planReviews:rows.filter(r=>r.kind==="plan"),
    queueIds:new Set(rows.filter(r=>r.kind==="task").map(r=>r.id)),
    workload:queue==="workload"?Object.fromEntries(rows.map(r=>[r.id,r.count])):null,
  };
}

export async function decidePlan(client,d,action,options){
  const plan=action.plan;
  if (!plan.can_decide || !d.planReviews?.some(r=>r.id===plan.id))
    throw Object.assign(new Error("Reopen this plan to check the latest request."),{display:true});
  await client.decideReview(plan.review_id,{
    plan_id:plan.id,base_version:plan.version,ticket_version:plan.review_version,
    decision:action.approve?"approve":"return",response:action.note.trim() || null,
  },options);
  return {planReviews:d.planReviews.filter(r=>r.id!==plan.id)};
}
