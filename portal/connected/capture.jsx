import {useEffect,useImperativeHandle,useRef,useState} from "react";
import {use} from "../shared";
import {Btn} from "../form-controls";
import {usePortalSession} from "../session-ui";
import {deviceWriter,removeEntry,unsealEntry} from "./device-journal.mjs";
import {validDay} from "../task-work.mjs";

export function ShareDraft({draft}){
  const {client}=usePortalSession();
  const {d,send,busy,remote}=use();
  const [review,setReview]=useState(null);
  const [error,fail]=useState("");
  const [checking,wait]=useState(false);
  const request=useRef();
  useEffect(()=>()=>{
    request.current?.abort();
  },[]);
  if(draft.shared)return <small>Shared with leads · {d.people[draft.author]?.name||"Project member"}</small>;
  if(draft.author!==d.user)return null;
  async function preview(){
    const space=d.projects.find(p=>p.id===draft.project)?.space;
    if(!space)return;
    const controller=new AbortController(),{signal}=controller;
    request.current=controller;
    wait(true);
    fail("");
    try{
      const {triage_audience:audience,people}=await client.getTaskOptions(space,{}, {signal});
      if(signal.aborted)return;
      const names=audience.filter(k=>k!==d.user).map(k=>people.find(p=>p.id===k)?.display_name||d.people[k]?.name);
      if(!names.length || names.some(n=>!n))return fail("No other project lead is available.");
      setReview({audience,names,version:draft.version,id:crypto.randomUUID()});
    }catch(e){if(!signal.aborted)fail(remote.problem(e));}
    finally{if(!signal.aborted)wait(false);}
  }
  return <div>
    {!review?<Btn disabled={checking||busy} label={"Share "+draft.title+" with leads"} onClick={preview}>Share with leads</Btn>:
      <div className="stack">
        <small>These leads will see the title, dates and description and can assign this work.</small>
        <strong>{review.names.join(", ")}</strong>
        <div className="row wrap">
          <Btn disabled={busy} onClick={()=>setReview(null)}>Cancel</Btn>
          <Btn disabled={busy} onClick={()=>send({op:"shareDraft",project:draft.project,id:draft.id,
            version:review.version,audience:review.audience},"Shared with leads",null,review.id)}>Confirm sharing</Btn>
        </div>
      </div>}
    {error&&<small role="alert">{error}</small>}
  </div>;
}

const uuid=s=>typeof s==="string"&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(s);
const list=text=>text.split("\n").map(t=>t.trim()).filter(Boolean);
function validCopy(d,v){
  const project=d.projects.find(p=>p.id===v?.project);
  return v && (project||v.project==="") && (v.owner===d.user||project?.participants.includes(v.owner)) &&
    typeof v.grouped==="boolean" && (!v.start||validDay(v.start))&&(!v.due||validDay(v.due))&&
    typeof v.lines==="string"&&typeof v.description==="string"&&v.lines.length<=26000&&v.description.length<=8000;
}

// Store the editable controls and request identifiers. A recovery never
// submits a command. Rebuild any retry from the current, visible form.
function resume(v,requestId,submission){
  if(!submission)return null;
  const {description,project,start,due,grouped,owner}=v,rows=list(v.lines);
  if(!uuid(requestId)||!rows.length)throw Error();
  if(submission.kind==="draft")return {
    signature:JSON.stringify([rows[0],description,project,start,due]),request:requestId
  };
  const {ids,request}=submission;
  if(submission.kind!=="batch"||!uuid(request)||!Array.isArray(ids)||ids.length!==rows.length||!ids.every(uuid))throw Error();
  const correction=submission.correction;
  if(correction && (!uuid(correction.id) || !/^[1-9][0-9]*$/.test(correction.version)))throw Error();
  return {request,signature:JSON.stringify([rows,project,owner,start,due,description,grouped]),
    command:{op:"capture",project,commit:requestId,correction,
      rows:rows.map((title,i)=>({row_id:ids[i],title,brief:description,owner_id:owner,
        start_date:start||null,due_date:due||null,parent_row_id:grouped&&i?ids[0]:null}))}};
}

export function CaptureRecovery({value,restore,pending,controls,disabled}){
  const {client}=usePortalSession();
  const {d,remote,refresh}=use();
  const [entries,show]=useState([]);
  const [state,status]=useState("");
  const [reviewing,wait]=useState(false);
  const storage=useRef(),serial=useRef(0),active=useRef(),restored=useRef();
  const scope={kind:"capture",target_id:d.general};
  const encoded=JSON.stringify(value);
  const protect=remote.allowOffline;
  useEffect(()=>{
    const controller=new AbortController(),{signal}=controller;
    active.current=controller;
    storage.current=deviceWriter(client,scope,signal).then(writer=>{
      if(!signal.aborted){
        show(writer.entries);
        protect(location.hash);
      }
      return writer;
    }).catch(()=>null);
    return ()=>{controller.abort();protect(null);serial.current++;};
  },[client,d.general,protect]);
  async function store(content,requestId){
    const index=++serial.current;
    const session=active.current;
    if(content)status("Saving device copy…");
    try{
      const writer=await storage.current;
      if(!writer)throw Error();
      if(content&&new TextEncoder().encode(JSON.stringify(content)).length>115000)throw Error();
      await writer.save(content,requestId);
      if(index===serial.current&&!session.signal.aborted)
        status(!content?"":requestId?"Checking submission…":"Saved on this device");
      return true;
    }catch{
      if(index===serial.current&&!session.signal.aborted)
        status(content?"Device copy unavailable. Save online before leaving.":"");
      return false;
    }
  }
  useEffect(()=>{
    if(disabled)return;
    if(restored.current===encoded){
      restored.current=null;
      return;
    }
    const form=JSON.parse(encoded);
    void store(form.lines.trim()||form.description.trim()?{form}:null);
  },[encoded]);
  useImperativeHandle(controls,()=>({
    saving(kind,requestId,lines,task){
      return store({form:{...value,lines},submission:{kind,request:task?.request,correction:task?.command.correction,ids:task?.command.rows.map(row=>row.row_id)}},requestId);
    },
    clear:()=>store(null),
  }));
  async function forget(row){
    await removeEntry(row);
    show(rows=>rows.filter(old=>old.id!==row.id));
  }
  async function review(row){
    const {signal}=active.current;
    wait(true);
    try{
      const {value:{content:copy,requestId}}=await unsealEntry(client,scope,row,signal);
      const {form,submission}=copy;
      if(!validCopy(d,form))throw Error();
      let retry=resume(form,requestId,submission);
      if(submission){
        try{
          const saved=await client.getReceipt(requestId,{signal});
          if(!(submission.kind==="batch"?saved.batch_id:saved.draft_id))throw Error();
          form.lines=submission.kind==="batch"?"":list(form.lines).slice(1).join("\n");
          retry=null;
          refresh();
          if(!form.lines){
            await forget(row);
            status("Already saved in Portal.");
            return;
          }
        }catch(e){if(e.status!==404)throw e;}
      }
      signal.throwIfAborted();
      if(!await store(retry?copy:{form},retry?requestId:undefined))throw Error();
      signal.throwIfAborted();
      pending.current=retry;
      restored.current=JSON.stringify(form);
      restore(form);
      await forget(row);
    }catch{
      if(!signal.aborted)status("Could not recover this copy. Reconnect and check your access.");
    }finally{if(!signal.aborted)wait(false);}
  }
  if(!state&&!entries.length)return null;
  return <div className="stack">
    {entries.map((row,i)=><div className="row wrap" key={row.id}>
      <small>Quick capture · device copy {i+1}</small>
      <Btn disabled={disabled||reviewing||!!value.lines.trim()||!!value.description.trim()} onClick={()=>review(row)}>Recover draft</Btn>
      <Btn disabled={disabled||reviewing} onClick={()=>forget(row).catch(()=>status("Could not clear the device copy."))}>Discard device copy</Btn>
    </div>)}
    {state&&<small role="status">{state}</small>}
  </div>;
}
