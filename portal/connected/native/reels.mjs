import {picture} from "./media.mjs";
import {studioRoute} from "../../studio/routes.mjs";
import {cutMarkup,playCut} from "../../studio/source/modules/previews.mjs";
import {studioMedia} from "../../studio/source/modules/writer/app/studioMedia";
import {timeline} from "./cut-plan.mjs";
import {flowSummary} from "../../studio/source/modules/flow/flow-summary";
import {uploadEditorMedia} from "../commands.mjs";

const ticket=id=>"khp.reel."+id;
export function reelServices({doc,d,project,client,signal,go,selection}){
  const receipts=new Map();
  return {
    async roll59(){
      if(doc.kind!=="cut"||this.view||!project)return;
      const item=selection.get("item"),source=selection.get("script");
      if(!source||!item||sessionStorage.getItem(ticket(doc.id))!==source+"/"+item)return;
      const info=await client.getDocument(source,{signal});
      if(info.kind!=="script"||info.project_id!==project.id)return;
      const {content}=await client.getDocumentContent(source,{signal});
      const roll=content.materials?.[item];
      if(roll?.kind!=="reel"||roll.flow!==doc.id)return;
      sessionStorage.removeItem(ticket(doc.id));
      const files=roll.files.map(f=>({...f,type:f.media+"/",url:picture(f),by:this.actor}));
      return {...roll,files};
    },
    bts59(key,title,host,write){
      const q=this;
      const writable=doc.kind==="script"&&project&&write&&q.canUpload&&!q.view;
      const read=()=>q.reelEntry?.(key)||[];
      const link=(id,item)=>studioRoute({project:project.id,flow:id,script:doc.id,item,mode:"edit"});
      const message=t=>{const target=host.querySelector("[role=status]");if(target)target.textContent=t;};
      function show(){
        if(signal.aborted||!host.isConnected)return;
        const [item,roll]=read();
        const files=roll?.files||[],flow=roll?.flow;
        const reelLink=flow&&project?"#/"+link(flow,item).join("/"):"";
        host.innerHTML='<div class="bts59">'+(writable?'<label title="Upload photos or videos">＋ Media<input type="file" hidden multiple accept="image/*,video/*"></label><label>Camera<input type="file" hidden capture="environment" accept="image/*"></label>':'')+'<small role="status"></small></div><div class="btsgrid">'+files.map(f=>f.media==='video'?'<video preload="metadata" controls playsinline src="'+picture(f)+'"></video>':'<a target="_blank" rel="noopener" href="'+picture(f)+'"><img loading="lazy" alt="" src="'+picture(f)+'"></a>').join('')+'</div>'+(reelLink?'<a target="_blank" rel="noopener" data-reel href="'+reelLink+'">Open SceneFlow ↗</a> <button type="button" data-preview>Play here</button>':files.length&&writable?'<div class="bts59"><label>Still seconds <input type="number" min="1" max="5" value="3" style="width:48px"></label><select aria-label="Framing"><option>Fit</option><option>Fill</option></select><select aria-label="Resolution"><option>1280</option><option>1920</option><option>720</option></select><button type="button" data-build>Make SceneFlow timeline</button></div>':'')
        for(const [index,node] of [...host.querySelectorAll(".btsgrid img,.btsgrid video")].entries())if(node.tagName==="IMG")node.alt=files[index].name;
        for(const input of host.querySelectorAll("[type=file]"))input.onchange=async()=>{
          const pins=[];
          try{
            for(const file of input.files){
              if(!/^(image|video)\//.test(file.type))throw Error("Choose photos or videos");
              message("Uploading "+file.name);
              const pin=await uploadEditorMedia(client,d,doc,project,file,signal);
              const info=await client.getFileVersion(pin.file_id,pin.version_id,{signal});
              if(!info.still&&!info.movie)throw Error("The file did not pass inspection.");
              pins.push({...pin,id:crypto.randomUUID(),name:file.name,at:Date.now(),media:info.still?"image":"video"});
            }
            const [,latest]=read();
            q.setReel(key,{files:[...(latest?.files||[]),...pins]});
            if(!await q.finish())throw Error("Check unsaved attachments.");
            show();
          }catch(e){if(!signal.aborted)message(e.status?"Check project and upload access.":e.message);}
        };
        const build=host.querySelector("[data-build]");
        if(build)build.onclick=async()=>{
          build.disabled=true;
          try{
            const [fit,width]=host.querySelectorAll("select");
            const seconds=Math.round(Math.max(1,Math.min(5,+host.querySelector("[type=number]").value||3)));
            if(!await q.finish())throw Error("Save the document first.");
            if(!receipts.has(key))receipts.set(key,crypto.randomUUID());
            const cut=await client.createDocument(doc.space_id,{kind:"cut",title:title.slice(0,110)+" · BTS"},
              {signal,requestId:receipts.get(key)});
            signal.throwIfAborted();
            q.setReel(key,{flow:cut.id,fit:fit.value,width:+width.value,seconds});
            if(!await q.finish())throw Error("Check the saved reel before continuing.");
            sessionStorage.setItem(ticket(cut.id),doc.id+"/"+item);
            go(...link(cut.id,item));
          }catch(e){if(!signal.aborted)message(e.status?"SceneFlow editing access is required.":e.message);}
          finally{build.disabled=false;}
        };
        const open=host.querySelector("a[data-reel]");
        if(open&&writable)open.onclick=event=>{
          event.preventDefault();
          sessionStorage.setItem(ticket(flow),doc.id+"/"+item);
          go(...link(flow,item));
        };
        const play=host.querySelector("[data-preview]");
        if(play)play.onclick=async()=>{
          const old=host.querySelector(".cut35");
          if(old){old.remove();play.textContent="Play here";return;}
          try{
            const {content}=await client.getDocumentContent(flow,{signal});
            const saved=timeline(content,title,picture);
            host.insertAdjacentHTML("beforeend",cutMarkup({at:0,rangeStart:0,rangeEnd:Math.max(...saved.clips.map(c=>c.start+c.length),0)}));
            playCut(host.lastElementChild,{saved:{project:saved},shots:flowSummary(saved).shots},studioMedia);
            play.textContent="Close";
          }catch{message("Timeline unavailable.");}
        };
      }
      show();
      q.frame?.addEventListener("khp:refresh",show);
      return ()=>q.frame?.removeEventListener("khp:refresh",show);
    },
  };
}
