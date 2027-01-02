import {studioExtra,studioRoute} from "../../studio/routes.mjs";

export function momentLink(doc,ref){
  if(!doc.id||!ref?.id||!Number.isFinite(ref.at)||ref.at<0)
    throw Error("Select a saved shot.");
  const query={project:doc.project_id,flow:doc.id,source:ref.id,anchor:"moment",mode:"view",at:ref.at};
  if(ref.rangeEnd!=null){
    const {rangeStart:from,rangeEnd:to}=ref;
    if(!(Number.isFinite(from)&&Number.isFinite(to)&&from>=0&&from<=ref.at&&ref.at<to))
      throw Error("Check the selected range.");
    Object.assign(query,{from,to});
  }
  if(!doc.project_id){
    const {flow,...selection}=query;
    return "#/"+["Module",flow,"View",...studioExtra(selection)].join("/");
  }
  return "#/"+studioRoute(query).join("/");
}

export function addressed(text,destinations){
  const source=text.trim();
  const options=destinations.slice().sort((a,b)=>b.length-a.length);
  for(const name of options){
    const label="#"+name;
    const index=source.lastIndexOf(label);
    if(index<0||index>0&&!/\s/.test(source[index-1]))continue;
    const tail=source.slice(index+label.length);
    if(tail&&!/^\s/.test(tail))continue;
    const before=source.slice(0,index).trim(),after=tail.trim();
    if(/(^|\s)#/.test(before)||/(^|\s)#/.test(after))break;
    return {name,body:[before,after].filter(Boolean).join(" ")};
  }
  if(/(^|\s)#/.test(source))throw Error("Choose one available thread.");
  return {body:source};
}

export function timeTools({doc,selection,q,signal,showCopy}){
  const read=k=>selection.has(k)?Number(selection.get(k)):undefined;
  const text=(ref,body="")=>[body,location.origin+location.pathname+momentLink(doc,ref)].filter(Boolean).join("\n");
  const receipts=new Map();
  return {
    at:read("at"),sharedStart:read("from"),sharedEnd:read("to"),
    destinations:()=>doc.can_post?q.discussionChannels().map(name=>"#"+name):[],
    async copyMoment(ref){await navigator.clipboard.writeText(text(ref));},
    async sendMoment(ref,raw){
      const {name,body}=addressed(raw,doc.can_post?q.discussionChannels():[]);
      const message=text(ref,body);
      if(!name){
        try{await navigator.clipboard.writeText(message);}
        catch{if(!signal.aborted)showCopy(message);}
        return;
      }
      if(signal.aborted||!await q.finish())throw Error("Save the timeline before sending.");
      const key=JSON.stringify([name,message]);
      if(!receipts.has(key))receipts.set(key,crypto.randomUUID());
      await q.postMoment(name,message,receipts.get(key));
      receipts.delete(key);
    },
  };
}
