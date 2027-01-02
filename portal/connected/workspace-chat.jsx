import {useEffect,useRef,useState} from "react";
import {usePortalSession,accessProblem} from "../session-ui";
import {ctx,use} from "../shared";
import {Btn,Field} from "../form-controls";
import {taskChange,withoutProject} from "../ai-workspace.mjs";
import {taskView} from "./views.mjs";
import {commit,problem} from "./commands.mjs";
import {DraftChat,Preferences} from "./assistant";

function Options({change,openDraft}){
  const {chat:{caps}}=use();
  return <>
    {!!caps.chat_models.length&&<Btn className="ghost" onClick={openDraft}>Draft an idea</Btn>}
    {caps.exact&&<Field label="Search scope">
      <select value={caps.project_id||"*"} onChange={event=>change(event.target.value)}>
        <option value="*">All accessible projects</option>
        {caps.projects.map(p=><option key={p.id} value={p.id}>{p.path}</option>)}
      </select>
    </Field>}
  </>;
}

function Settings({mode}){
  const {chat:{caps,signal,close}}=use();
  const [review,setReview]=useState(null);
  const [error,warn]=useState("");
  return <div className="aiMemory">
    {mode==="draft"&&caps.chat_models.length?
      <DraftChat caps={caps} signal={signal} reset={close} disabled={false}/>:
      <Preferences opened caps={caps} signal={signal} review={review} setReview={setReview} warn={warn}/>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}

const invalid=message=>Object.assign(new Error(message),{status:409});

// Use the original conversation, suggestions, source links and editable task
// reviews. The general model has its own empty composer and receives no scope.
export function WorkspaceChat({View,...props}){
  const {client}=usePortalSession();
  const outer=use();
  const {scope,close}=props;
  const [session,setSession]=useState(null);
  const [error,fail]=useState("");
  const opener=useRef();
  const project_id=scope==="*"?undefined:scope;
  const {remote}=outer;
  useEffect(()=>{
    const controller=new AbortController(),{signal}=controller;
    let panel;
    const end=()=>{
      if(!panel)return;
      const panel_id=panel;
      panel=null;
      client.askAssistant({panel_id,action:"close"}).catch(()=>{});
    };
    (async()=>{
      const caps=await client.getAiCapabilities({project_id},{signal});
      panel=caps.panel_id;
      if(signal.aborted)return end();
      if(caps.version!==1||project_id!== (caps.project_id||undefined))throw invalid("Check the selected project.");
      const data=await remote.read("#/Projects"+(project_id?"/"+project_id:""),signal);
      if(signal.aborted)return;
      const cited=new Map();
      setSession({caps,signal,data:{...data,assistantAccess:{...caps,cited}},end});
    })().catch(e=>{
      end();
      if(!signal.aborted)fail(accessProblem(e));
    });
    return ()=>{controller.abort();end()};
  },[client,project_id,remote]);
  useEffect(()=>{
    opener.current?.querySelector("textarea,button")?.focus({preventScroll:true});
  },[session]);
  if(error)return <div className="aiScroll" role="alert">{error}</div>;
  if(!session)return <div className="aiScroll" role="status">Checking current access…</div>;
  const {data,caps,signal,end}=session;
  const {panel_id}=caps;
  const current=data.projects.find(p=>p.id===project_id);
  async function authorized(fn){
    try{return await fn()}
    catch(e){
      if(!signal.aborted&&[401,403,404,410].includes(e.status))close();
      throw Object.assign(Error(e.code==="sensitive_query"?"Leave private information out of questions.":problem(e)),{status:e.status||503});
    }
  }
  const chat={
    caps,signal,close,Options,Settings,refresh:outer.refresh,
    request(path,body){
      if(path.startsWith("conversations/")&&path.endsWith("/delete")){
        end();
        return Promise.resolve();
      }
      if(path!=="turns"||!body?.question||body.intent)throw invalid("Choose an available assistant action.");
      return authorized(async()=>{
        const question=withoutProject(body.question,current)||body.question;
        const selected=body.selection?.kind==="task"?body.selection:undefined;
        const snapshot=selected&&(data.assistantAccess.cited.get(selected.id)||data.tasks.find(t=>t.id===selected.id));
        if(selected&&(!snapshot||snapshot.project!==selected.project))throw invalid("Choose a current task.");
        if(current&&/^(?:(?:show|read|open)(?: me)? )?(?:the )?(?:project )?brief[.?!]?$/i.test(question)){
          const project=await client.getProject(project_id,{signal});
          return {answer:project.description||"This project has no brief yet.",checkedAt:Date.now(),
            sources:[{kind:"brief",id:project_id,project:project_id}]};
        }
        const answer=await client.askAssistant({panel_id,question,
          task_id:selected?.id,task_version:selected?.version??snapshot?.record.version},{signal});
        const rows=answer.citations||[];
        const refs=await Promise.all(rows.map(async row=>{
          const project=data.projects.find(p=>p.id===row.project_id);
          if(!project||(project_id&&project.id!==project_id))throw invalid("Project access changed.");
          const task=await client.getTask(row.task_id,{signal});
          if(task.version!==row.version||task.project_id!==row.project_id)throw invalid("The task changed. Ask again.");
          data.assistantAccess.cited.set(task.id,taskView(task,project));
          return {kind:"task",project:project.id,id:task.id,version:task.version};
        }));
        const clarify=refs.length>0&&["clarify","sources"].includes(answer.kind);
        return {answer:clarify&&answer.kind==="clarify"?undefined:answer.text,checkedAt:Date.parse(answer.as_of),partial:answer.more,
          sources:clarify?[]:refs,choices:clarify?refs.map(selection=>({selection})):undefined};
      });
    },
    confirm:review=>authorized(async()=>{
      if(!current||review.project!==current.id||!["create","assign"].includes(review.intent))
        throw invalid("Choose one project for this action.");
      const options={requestId:review.requestId,signal};
      let result;
      if(review.intent==="assign"){
        const task=data.tasks.find(t=>t.id===review.task&&t.project===current.id);
        if(!task||task.owner!==review.oldOwner||!task.record.can_edit)throw invalid("Check the current task assignment.");
        const saved=await client.setAssignment(task.id,{
          base_version:task.record.version,owner_id:review.owner,
          helper_ids:task.record.helper_ids.filter(id=>id!==review.owner),
        },options);
        data.assistantAccess.cited.delete(saved.id);
        result={tasks:data.tasks.map(t=>t.id===saved.id?taskView(saved,current):t)};
      }else{
        const action=taskChange(data,review,review.requestId);
        result=await commit(client,data,action,{signal,request:review.requestId});
      }
      signal.throwIfAborted();
      setSession({...session,data:{...data,...result,contentRev:data.contentRev+1}});
      outer.refresh();
      return result;
    }),
  };
  return <ctx.Provider value={{...outer,d:data,chat}}>
    <div style={{display:"contents"}} ref={opener}><View {...props}/></div>
  </ctx.Provider>;
}
