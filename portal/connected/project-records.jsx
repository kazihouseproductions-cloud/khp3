import { useEffect, useState } from "react";
import { use, Btn } from "../shared";
import { usePortalSession, accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";
import { ProjectPlans, PlanSheet } from "./plans";
import { Progress, Credits, Gallery } from "./production";
import { Delegations } from "./task-reviews";
import { PublishedBrief } from "./workflow";

// Load the original project's supplemental records only when a section opens.
async function records(client,project,kind,planId,signal){
  const options={signal};
  const id=project.id;
  const members=()=>allPages((q,o)=>client.getProjectPeople(id,q,o),{},signal);
  if(kind==="brief") return {brief:await client.getBrief(id,{},options)};
  if(kind==="gallery")return {gallery:await allPages((q,o)=>client.getGallery(id,q,o),{},signal)};
  if(kind==="plan") {
    const plan=await client.getPlan(planId,options);
    if(plan.project_id!==id || plan.space_id!==project.space_id)throw Object.assign(new Error(),{status:404});
    const [people,choices,tasks]=await Promise.all([members(),client.getTaskOptions(plan.space_id,{},options),
      allPages(client.listTasks,{space_id:plan.space_id,status:"open"},signal)]);
    return {plan,people,choices,tasks};
  }
  if(kind==="authority"){
    const [people,rows]=await Promise.all([members(),allPages((q,o)=>client.listDelegations(id,q,o),{},signal)]);
    return {people,rows,names:new Map(people.map(p=>[p.id,p.display_name]))};
  }
  return {people:await members()};
}

function Authority({data,id,refresh}){
  const {session}=usePortalSession();
  const {submit,notice,blocked}=useCommand(refresh);
  return <fieldset className="stack" disabled={blocked}>
    {notice}
    <Delegations {...data} people={data.people.filter(p=>p.id!==session.person_id)} project={id} submit={submit} expanded/>
  </fieldset>;
}

function RecordBody({project,kind,planId}) {
  const {client}=usePortalSession();
  const {d,go,refresh:reload}=use();
  const [state,set]=useState(null), [version,bump]=useState(0);
  useEffect(()=>{
    const ctl=new AbortController();
    set(null);
    records(client,project,kind,planId,ctl.signal).then(data=>{
      if(!ctl.signal.aborted)set({data});
    }).catch(e=>{if(!ctl.signal.aborted)set({error:accessProblem(e)});});
    return ()=>ctl.abort();
  },[client,project,kind,planId,version]);
  function refresh(){
    bump(v=>v+1);
    if(kind==="plan") reload();
  }
  if(!state)return <small role="status">Loading…</small>;
  if(state.error)return <p role="alert">{state.error} <Btn onClick={refresh}>Retry</Btn></p>;
  const {data}=state;
  if(kind==="brief")return <PublishedBrief project={project} brief={data.brief} refresh={refresh} expanded/>;
  if(kind==="gallery")return <Gallery project={project} files={d.files.filter(f=>f.project===project.id)}
      gallery={data.gallery} refresh={refresh}/>;
  if(kind==="credits")return <Credits project={project} tasks={d.tasks.filter(t=>t.project===project.id)} people={data.people}/>;
  if(kind==="authority")return <Authority data={data} id={project.id} refresh={refresh}/>;
  if(kind==="plan")return <PlanSheet {...data} viewer={d.viewer} refresh={refresh}
    close={()=>go("Projects",project.id,"Production","Progress")}
    onTask={id=>go("Projects",project.id,"Task",id)}/>;
  return <Progress project={project} people={data.people}/>;
}

function Section({title,kind,project}) {
  const [open,expand]=useState(false);
  return <details className="panel box" onToggle={e=>expand(e.currentTarget.open)}>
    <summary>{title}</summary>
    {open && <div className="stack section"><RecordBody project={project} kind={kind}/></div>}
  </details>;
}

export function ProjectRecords({project:p,section}){
  const {d,go}=use();
  const project=p?.record || p?.summary;
  if(!project)return null;
  if(section==="Overview")return <Section project={project} kind="brief" title="Project brief"/>;
  if(section==="Player" || section==="Gallery")return <Section project={project} kind="gallery" title="Pinned versions and project cover"/>;
  if(section!=="Progress")return null;
  const selected=d.parts[4];
  return <div className="spStack section">
    {selected && <div className="panel box stack" key={selected}>
      <RecordBody project={project} kind="plan" planId={selected}/>
    </div>}
    <div className="panel box"><ProjectPlans project={project} selected={selected}
      onPlan={id=>go("Projects",project.id,"Production","Progress",id)}/></div>
    <Section project={project} kind="totals" title="Approved production totals"/>
    <Section project={project} kind="credits" title="Project and task credits"/>
    {d.viewer.manage && !project.archived && <Section project={project} kind="authority" title="Review authority"/>}
  </div>;
}
