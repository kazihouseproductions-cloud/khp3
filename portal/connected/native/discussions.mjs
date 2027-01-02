import {allPages} from "../client.mjs";
import {teamRoute,isTeamRoute} from "../../studio/team-routes.mjs";

// Only explicit destinations are eligible. Never fall back from a missing
// team to the whole project. A board-only reply has no chat side effects.
export function editorDiscussions({client,doc,d,finish,signal,problem}){
  const project=doc.project_id;
  const routes=new Map(),history=new Map(),receipts=new Map();
  // A shared document cannot subscribe a collaborator to outbound messages.
  // Explicit channel choices live only in this open, signed-in editor.
  const selected=new Map();
  const eligible=project&&doc.can_edit&&doc.can_post;
  const projectName="Project Messages";
  async function load(){
    if(!project || !["mood","script","cut"].includes(doc.kind) || signal.aborted)return;
    const [rooms,teams]=await Promise.all([
      allPages(client.listConversations,{type:"project",project_id:project},signal),
      allPages(client.listConversations,{type:"team"},signal),
    ]);
    if(signal.aborted)return;
    routes.clear();
    const room=rooms.find(c=>c.project_id===project&&c.kind==="project");
    if(room)routes.set(projectName,room);
    for(const row of teams)if(row.kind==="team"&&row.team_id)
      routes.set(teamRoute({id:row.team_id,name:row.name}),row);
    window.dispatchEvent(new Event("assign46"));
  }
  void load().catch(()=>routes.clear());
  const teamRouteOnly=name=>!!project&&isTeamRoute(name);
  const teamOnly=names=>names.length>0&&names.every(teamRouteOnly);
  function log(key,receive=[]){
    if(!project||signal.aborted)return [];
    return receive.flatMap(name=>{
      const channel=routes.get(name);
      if(!channel)return [];
      const cached=history.get(channel.id);
      if(!cached || Date.now()-cached.at>12000){
        history.set(channel.id,{at:Date.now(),rows:cached?.rows||[]});
        client.listMessages(channel.id,{limit:100},{signal}).then(result=>{
          if(signal.aborted)return;
          const rows=result.rows.filter(m=>!m.retracted && m.text).map(m=>({
            id:m.id,by:d.people[m.author]?.name||"Project member",text:m.text,channel:name,
          }));
          history.set(channel.id,{at:Date.now(),rows});
          window.dispatchEvent(new Event("assign46"));
        }).catch(()=>history.delete(channel.id));
      }
      return cached?.rows||[];
    });
  }
  return {
    threads(key){
      const category=this.productionItem?.(key)?.category;
      return selected.get(key)||selected.get("department/"+category)||[];
    },
    editThreads(key,department=false){
      if(!eligible)return problem("Sharing access is required to post to Messages.");
      const target=department?"department/"+key:key;
      this.openThreads({name:department?key:this.productionItem?.(key)?.name||doc.title,
        department,selected:selected.get(target)||[],channels:this.discussionChannels(),
        save(names){
          if(department&&!names.length)selected.delete(target);
          else selected.set(target,names.length?names:["Item only"]);
          window.dispatchEvent(new Event("assign46"));
        }});
    },
    threadSetup(category){this.editThreads(category,true);},
    projectMessages:!!eligible,
    writerDocument:doc.id,
    boardSharing:new Set(),teamOnly,teamRoute:teamRouteOnly,log,
    discussionChannels:()=>[...routes].filter(([,r])=>r.can_send).map(([name])=>name),
    async postMoment(name,text,requestId){
      const channel=routes.get(name);
      if(!eligible||doc.kind!=="cut"||!channel?.can_send)throw Error("Choose an available thread.");
      try{
        await client.sendMessage(channel.id,{text,audience:channel.audience,document_ids:[doc.id]},{signal,requestId});
        history.delete(channel.id);
      }catch{throw Error("Check sharing access and the selected thread’s audience.");}
    },
    async discuss(key,body,id,images,names=[]){
      if(!names.length)return true;
      const privatePost=teamOnly(names);
      try{
        if(!eligible || signal.aborted)throw Error("Sharing access is required.");
        if(doc.kind==="script"&&names.some(name=>!this.threads(key).includes(name)))throw Error("Check the selected threads before sharing.");
        if(privatePost && images.length)throw Error("Add private team attachments in Messages.");
        if(!privatePost&&!await finish())throw Error("Save the board before sharing.");
        const targets=Array.from(new Set(names),name=>routes.get(name));
        if(targets.some(t=>!t?.can_send))throw Error("Check the selected conversations.");
        for(const channel of targets){
          const key=id+"/"+channel.id;
          if(!receipts.has(key))receipts.set(key,crypto.randomUUID());
          const payload={text:body.trim()||"Shared a board reference",audience:channel.audience,
            ...(!privatePost&&{document_ids:[doc.id]})};
          await client.sendMessage(channel.id,payload,{signal,requestId:receipts.get(key)});
          history.delete(channel.id);
        }
        return true;
      }catch(error){
        if(!signal.aborted)problem(error.status?"Check sharing access and the selected audience in Messages.":error.message);
        return false;
      }
    },
  };
}
