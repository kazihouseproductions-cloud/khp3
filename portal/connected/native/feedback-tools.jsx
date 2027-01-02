import { useLayoutEffect, useRef, useState } from "react";
import { accessProblem, usePortalSession } from "../../session-ui";
import { Btn } from "../../form-controls";
import { useCommand } from "../tasks";
import { feedbackBatch } from "./feedback-batch.mjs";

// Keep the menu in the Portal so it can open at the pointer even near the
// edge of a small SceneFlow viewport. Frame clicks close it, too.
export function FeedbackMenu({bridge,point,close}) {
  const host=useRef(null);
  const [count,setCount]=useState(bridge.picked.size);
  useLayoutEffect(()=>{
    const menu=host.current, frame=bridge.frame;
    if(!frame)return;
    const place=()=>{
      const rect=frame.frameElement.getBoundingClientRect(), bounds=window.visualViewport;
      const top=bounds?.offsetTop||0,bottom=top+(bounds?.height||innerHeight);
      const x=rect.left+point.x,y=rect.top+point.y,h=menu.offsetHeight;
      menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,x))+"px";
      menu.style.top=Math.max(top+8,Math.min(bottom-h-8,y+5+h<=bottom?y+5:y-h-5))+"px";
    };
    const away=e=>{if(!menu.contains(e.target))close();};
    const escape=e=>{if(e.key==="Escape")close();};
    menu.showPopover();
    place();
    const resize=new ResizeObserver(place);
    resize.observe(menu);
    window.visualViewport?.addEventListener("resize",place);
    for(const doc of [document,frame.document]){
      doc.addEventListener("pointerdown",away,true);
      doc.addEventListener("keydown",escape,true);
    }
    return ()=>{
      resize.disconnect();
      window.visualViewport?.removeEventListener("resize",place);
      for(const doc of [document,frame.document]){
        doc.removeEventListener("pointerdown",away,true);
        doc.removeEventListener("keydown",escape,true);
      }
    };
  },[bridge,point]);
  function select(all){
    bridge.picked.clear();
    if(all)for(const row of bridge.review.list(bridge.read())){
      if(row.status!=="draft")bridge.picked.add(row.id);
    }
    bridge.paintSelection();
    setCount(bridge.picked.size);
  }
  if(point.lift)return <div className="deskPop deskContextMenu" aria-label="Timeline" role="group" ref={host} popover="manual">
    <button type="button" className="tab" disabled={bridge.view} onClick={()=>{close();point.lift();}}>Lift from timeline</button>
  </div>;
  const readonly=bridge.view || !bridge.canComment;
  return <div className="deskPop deskContextMenu" aria-label="Feedback" role="group" ref={host} popover="manual">
    <button type="button" className="primary" disabled={readonly||!count}
      onClick={()=>{close();bridge.sendSelected();}}>Send selected as tasks ({count})</button>
    <button type="button" className="tab" onClick={()=>select(true)}>Select all feedback</button>
    <button type="button" className="tab" onClick={()=>select(false)}>Clear selection</button>
    <button type="button" className="tab" disabled={readonly}
      onClick={()=>{close();bridge.sendSelected({existing:point.id});}}>Link existing task</button>
    <button type="button" className="tab"
      onClick={()=>{close();bridge.copyFeedback(point.id);}}>Copy feedback link</button>
    <button type="button" className="tab" disabled={readonly}
      onClick={()=>{close();bridge.sendSelected({session:true});}}>Finish session</button>
  </div>;
}

export function FeedbackPolicy({review,policy,rights,jobs,close}){
  const [mode,select]=useState(policy.mode);
  const [saving,busy]=useState(false);
  const [failure,warn]=useState("");
  async function decide(job,cancel){
    if(saving)return;
    busy(true);warn("");
    try{await review.decideTask(job,cancel);close();}
    catch(error){if(error.name!=="AbortError")warn(error.status===409 ?
      "The task or feedback changed. Reopen Finish session to check it." : accessProblem(error));}
    finally{busy(false);}
  }
  return <form className="stack" onSubmit={async e=>{
    e.preventDefault();
    if(saving)return;
    busy(true);warn("");
    try{await review.setPolicy(mode,policy.version);close();}
    catch(error){if(error.name!=="AbortError")warn(error.status===409 ?
      "The setting changed. Reopen the session to check the current mode." : accessProblem(error));}
    finally{busy(false);}
  }}>
    <label>Send new feedback
      <select name="delivery" value={mode} disabled={saving} onChange={e=>select(e.target.value)}>
        <option value="hour">After 1 hour</option>
        <option value="immediate">Immediately</option>
        <option value="manual">Manually</option>
      </select>
    </label>
    <small>{mode==="manual"?"Choose which feedback to turn into tasks yourself.":
      rights.assign?"Once saved, new project-wide feedback creates correction tasks for the selected assignee or stays unassigned.":
        "Once saved, new project-wide feedback creates correction tasks for you unless someone else is assigned."}
      {" "}Saving this setting sends nothing. Existing scheduled tasks keep their delivery time.</small>
    {jobs.map(job=><section key={job.job_id} className="qReview stack">
      <strong>Frame {job.first} · Scheduled for {new Date(job.due).toLocaleString()}</strong>
      <p>{job.body}</p>
      <div className="row wrap">
        <Btn disabled={saving} onClick={()=>decide(job,false)}>Send now</Btn>
        <Btn disabled={saving} onClick={()=>decide(job,true)}>Cancel scheduled task</Btn>
      </div>
    </section>)}
    <button type="submit" disabled={saving} className="tab">Save setting &amp; close</button>
    {failure&&<p role="alert">{failure}</p>}
  </form>;
}

export function FeedbackBatch({bridge,doc,entries,close}){
  const {client,session}=usePortalSession();
  const [pending,wait]=useState(false);
  const [problem,warn]=useState("");
  const [review,show]=useState(null);
  const [picked,pick]=useState(()=>entries.map(()=>true));
  const [group,select]=useState("Shot");
  const {submit,notice,blocked}=useCommand(()=>{
    bridge.picked.clear();
    bridge.paintSelection();
    void bridge.reloadWork();
    close();
  });
  const rights=doc.review;
  const names=rights.members.filter(p=>rights.assign||p.id===session.person_id);
  const departments=Array.from(new Set([...bridge.teams,...entries.map(e=>e.department).filter(Boolean)]));
  const person=(name,label,empty,selected="",enabled=true)=>(
    <label>{label}<select name={name} aria-label={label} defaultValue={selected} disabled={!enabled||!rights.assign}>
      <option value="">{empty}</option>
      {names.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
    </select></label>);
  const team=(name,label,empty,selected="")=>(
    <label>{label}<select name={name} aria-label={label} defaultValue={selected}>
      <option value="">{empty}</option>
      {departments.map(t=><option value={t} key={t}>{t}</option>)}
    </select></label>);
  async function preview(e){
    e.preventDefault();
    if(blocked||pending||review)return;
    const values=new FormData(e.currentTarget);
    wait(true);warn("");
    try{
      const {policy_version}=await client.getTools(doc.project_id,{});
      const plan=feedbackBatch(doc,entries,values,session.person_id,policy_version);
      show(await client.previewProductionWork(plan));
    }catch(error){warn(error.status?accessProblem(error):error.message);}
    finally{wait(false);}
  }
  return <>
    <form className="stack" onSubmit={preview} hidden={!!review}>
      <fieldset disabled={blocked||pending||!!review} className="stack">
        <label><input type="checkbox" checked={picked.every(Boolean)}
          onChange={e=>pick(entries.map(()=>e.target.checked))}/> Select all · {entries.length}</label>
        <div className="two">
          <label>Group by<select name="group" value={group} onChange={e=>select(e.target.value)}>
            {["Shot","Scene","Individual"].map(name=><option key={name}>{name}</option>)}
          </select></label>
          {person("lead","Group owner","First assignee","",group!=="Individual")}
        </div>
        <div className="two">{person("batch","Assign selected","Keep individual")}{team("department","Department","Keep individual")}</div>
        <div className="two">
          <label>Start<input type="date" name="start" disabled={!rights.assign}/></label>
          <label>Due<input type="date" name="due" disabled={!rights.assign}/></label>
        </div>
        {person("supervisor","Supervisor","Project default")}
        {entries.map((item,i)=><section className="qReview" key={item.id}>
          <label><input type="checkbox" name={"pick"+i} checked={picked[i]}
            onChange={e=>pick(picked.map((yes,n)=>n===i?e.target.checked:yes))}/>
            {" "}{item.source.label} · Frame {item.frame} · {item.title}</label>
          <div className="two">{person("who"+i,"Assign "+(i+1),"Unassigned",rights.assign?item.owner||"":session.person_id)}
            {team("team"+i,"Department "+(i+1),"General",item.department||"")}</div>
        </section>)}
        <Btn type="submit" className="primary" disabled={!picked.some(Boolean)}>Send selected tasks</Btn>
      </fieldset>
    </form>
    {problem&&<p role="alert">{problem}</p>}
    {review&&<section className="stack">
      <h3>{review.title}</h3>
      <ul>{review.effects.map((effect,i)=><li key={i}>{effect}</li>)}</ul>
      <div className="row wrap">
        <Btn disabled={blocked} onClick={()=>show(null)}>Back</Btn>
        <Btn className="primary" disabled={blocked} onClick={()=>submit(opts=>client.commitProductionWork(
          review.review_id,{base_version:review.base_version},opts))}>Confirm work links</Btn>
      </div>
    </section>}
    {notice}
  </>;
}
