import {sheetSession} from "../sheet-session.mjs";
import {liveDocument} from "./live-document.mjs";
import {writingPlan} from "./writing-plan.mjs";
import {storyPlan} from "./story-plan.mjs";

// The main Studio socket can join only one room. Attach a second room just
// while editing a linked storyboard or a source map, using the same session and
// lease protocol. Each linked document has its own generation and sequence.
export async function linkedRoom(client,project,file,base,signal,kind="story"){
  const title=kind==="story"?"storyboard":"screenplay";
  const [doc,tools]=await Promise.all([
    client.getDocument(file.id,{signal}),client.getTools(project.id,{},{signal}),
  ]);
  if(doc.kind!==kind || doc.project_id!==project.id || !doc.can_edit)
    throw Error("Editing access to the linked "+title+" is required.");
  if(base.generation!==doc.generation || base.sequence!==doc.sequence)
    throw Error("The linked "+title+" changed. Reopen the plan to check it.");
  const connection_id=crypto.randomUUID();
  const {ticket}=await client.createLiveTicket({connection_id},{signal});
  signal.throwIfAborted();
  const url=new URL("/api/v1/live",location.origin);
  url.protocol=location.protocol==="https:"?"wss:":"ws:";
  const socket=new WebSocket(url);
  let receive,closed=false,editor,state;
  const transport={
    subscribeSheet(handler){receive=handler;return ()=>{receive=undefined;};},
    sendSheet(event){
      if(socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>524288)return false;
      socket.send(JSON.stringify(event));return true;
    },
  };
  let start,fail;
  const ready=new Promise((resolve,reject)=>{start=resolve;fail=reject;});
  const timer=setTimeout(()=>close("The linked "+title+" did not respond."),20000);
  function close(reason){
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    signal.removeEventListener("abort",abort);
    fail(Error(reason||"The linked "+title+" connection closed."));
    editor?.close();
    socket.close();
  }
  const abort=()=>close();
  signal.addEventListener("abort",abort,{once:true});
  socket.onclose=abort;
  socket.onopen=()=>socket.send(JSON.stringify({kind:"connect",connection_id,ticket,policy_version:tools.policy_version}));
  socket.onmessage=event=>{
    if(closed)return;
    const msg=JSON.parse(event.data);
    if(msg.type)receive?.(msg);
    else if(msg.kind==="ready")receive?.({type:"connected"});
    else if(["session.closed","policy.changed","resync"].includes(msg.kind))close("Access changed. Check the linked "+title+" again.");
  };
  editor=sheetSession(transport,doc,base,value=>{
    state=value;
    if(value.denied||value.conflict||(value.live&&!value.canEdit))close("The linked "+title+" is unavailable for editing.");
    else if(value.live){clearTimeout(timer);start();}
  });
  await ready;
  let head=doc.checkpoint_id;
  const adapter=liveDocument({current:editor},base,kind==="story"?storyPlan:writingPlan);
  adapter.panelImage=async(edit,sequence,change_id)=>{
    if(!doc.can_bind)throw Error("Storyboard upload access is required.");
    const {generation}=doc;
    const snapshot=await client.getCheckpoint(doc.id,head,{signal});
    if(!snapshot.content.shots.some(s=>s.panels.some(p=>p.id===edit.id))){
      head=(await client.saveRevision(doc.id,{generation,sequence},{signal})).id;
    }
    const {id:source_id,file_id,version_id,artwork,slot}=edit;
    await client.bindMedia(doc.id,{slot,source_id,file_id,version_id,artwork,generation,sequence,
      revision_id:head,change_id},{signal,requestId:change_id});
  };
  return {
    close,
    get closed(){return closed;},
    async save(data){
      if(closed||!state?.canEdit)throw Error("Reconnect to the linked "+title+" before editing.");
      await adapter.commit({...data,documentId:doc.id});
      return {...editor.snapshot(),generation:doc.generation};
    },
  };
}
