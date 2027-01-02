import {audioRack} from "./sound-plan.mjs";
import {library,changeLocation} from "./script-library";
import {loadPlan} from "./location-plans.mjs";
import {cleanFields} from "./writing-plan.mjs";
import {linkedRoom} from "./linked-planning.mjs";
import { sceneBoard, sceneShots, shotRange } from "./scene-links.mjs";
import { cutMarkup, playCut, showReel } from "../../studio/source/modules/previews.mjs";
import { studioMedia } from "../../studio/source/modules/writer/app/studioMedia";
import { workDirectory } from "./work-directory.mjs";
import { allPages } from "../client.mjs";
import { taskView } from "../views.mjs";
import { syncCoverage } from "../../studio/coverage.mjs";
import { sequence37 } from "../../studio/source/modules/Board37";
import { studioRoute } from "../../studio/routes.mjs";
import { flowSummary } from "../../studio/source/modules/flow/flow-summary";
import { timeline } from "./cut-plan.mjs";
import { panelFields,picture } from "./media.mjs";

export function storyboard(content) {
  return {
    scriptName:content.script?.name,scriptRows:content.script?.rows,
    sounds39:audioRack(content.sounds,picture),
    bible39:content.bible39||"",
    scenePlans51:Object.fromEntries(Object.entries(content.scenePlans51||{}).map(([k,v])=>[k,loadPlan(cleanFields(v))])),
    defaultMaps51:cleanFields(content.defaultMaps51||{}),
    fps:content.fps, width:content.width||1280, timeMode:content.timeMode||"Frames", initial40:content.started,
    shots:sequence37(content.shots.map(shot=>({
      heading:"",location:"",tags:[],tagKeys:[],characters:[],camera:"",cameraNotes:"",
      action:"",dialogue:"", ...shot,...shot.direction,
      panels:shot.panels.map(p=>({
        review59:(p.review59||[]).map(r=>({...r,image:r.image?picture(r.image):undefined})),
        id:p.id,call45:p.call45??null,duration:p.frames/content.fps,...panelFields(p),...p.motion,caption:p.caption,camera:p.camera,
      })),
    }))),
  };
}

// Only project files already visible in this session are candidates. Each
// selection rechecks the current document with FastAPI.
export function references(client,doc,project,d,go,signal,previous) {
  const boards=project ? d.boards.filter(b=>b.project===project.id) : Object.values(d.catalog.files);
  const siblings=boards.filter(b=>b.id!==doc.id && b.record && (project ||
    (doc.group_id && b.record.group_id===doc.group_id && b.record.space_id===doc.space_id)));
  const related=kind=>{
    const files=siblings.filter(b=>b.record.kind===kind);
    const group=doc.group_id && files.find(b=>b.record.group_id===doc.group_id);
    return group || files.find(b=>b.id===previous) || files[0];
  };
  const scripts=siblings.filter(b=>b.record.kind==="script");
  const empty=()=>({rows:[],items:[]});
  let script=empty(), board=null, shots=[], playable, generation=0;
  async function checkpoint(file) {
    return (await client.getDocumentContent(file.id,{signal})).content;
  }
  let calendars=[];
  let storyBase,linked,saveQueue=Promise.resolve(),pending=0,planFailure="";
  async function savePlan(data){
    const file=related("story");
    if(!project||doc.kind!=="script")throw Error("Open a project screenplay to edit its storyboard.");
    if(!file||!storyBase)throw Error("Open or create a project storyboard before planning a shot.");
    if(!linked||linked.closed)linked=await linkedRoom(client,project,file,storyBase,signal);
    const result=await linked.save(data);
    signal.throwIfAborted();
    storyBase=result;
    board=storyboard(result.content);
    planFailure="";
    window.dispatchEvent(new Event("storychange"));
  }
  function submitPlan(data){
    const value=structuredClone(data);
    pending++;
    const job=saveQueue.then(()=>savePlan(value)).catch(error=>{
      linked?.close();
      planFailure=error.status?"Check storyboard access and the current revision.":error.message;
      throw Error(planFailure);
    }).finally(()=>{pending--;});
    saveQueue=job.catch(()=>{});
    return job;
  }
  const planning=doc.kind==="script"?{
    dest42:()=>calendars.map(c=>[c.id,c.label]),
    hasStoryboard:()=>!!project&&!!related("story"),
    saveStory(data){
      if(this.view)return Promise.reject(Error("This screenplay is read only."));
      const job=submitPlan(data);
      job.catch(e=>{if(!signal.aborted)this.failed(e.message);});
      return job;
    },
    async flushStory(){await saveQueue;return !planFailure;},
    pendingStory:()=>!!pending,
    sources46:()=>siblings.filter(b=>b.record.kind==="story"&&b.id!==related("story")?.id).map(b=>[b.id,b.name]),
    async fetch46(id){
      const source=siblings.find(b=>b.id===id&&b.record.kind==="story");
      if(!source)throw Error("Choose an available project storyboard.");
      return storyboard(await checkpoint(source));
    },
  }:{};
  const screenplayBases=new Map();
  let maps=Promise.resolve(),mapPending=0;
  async function loadBible(id) {
    const file=scripts.find(b=>b.id===id);
    if (!file) throw new Error("The requested script is unavailable.");
    const data=await client.getDocumentContent(file.id,{signal});
    signal.throwIfAborted();
    const value=library(file.name,data.content);
    screenplayBases.set(file.id,{data,value});
    return value;
  }
  const mapFile=id=>id?scripts.find(b=>b.id===id):related("script");
  async function saveMap(id,key,patch){
    const file=mapFile(id);
    const base=screenplayBases.get(file?.id);
    if(!project||!file?.record.can_edit||!base)throw Error("Open a linked screenplay with edit access.");
    if(key!=="global46"&&!patch.created49&&!base.value.items.some(item=>item.assetKey===key))
      throw Error("Choose a location in the linked screenplay.");
    const room=await linkedRoom(client,project,file,base.data,signal,"script");
    try{
      const next=changeLocation(base.data.content,key,patch);
      const data=await room.save(next);
      signal.throwIfAborted();
      const value=library(file.name,data.content);
      screenplayBases.set(file.id,{data,value});
      if(related("script")?.id===file.id){
        script=value;
        window.dispatchEvent(new Event("scriptchange"));
      }
      window.dispatchEvent(new CustomEvent("linkedmap50",{detail:file.id}));
    }finally{room.close();}
  }
  let work=[], storyWork=[], jobs=d.tasks.filter(t=>t.project===project?.id), ready=false, refresh=0;
  let directory=workDirectory(d,project,jobs,work), initialWork;
  async function reloadWork() {
    if (!project) return;
    const current=++refresh;
    try {
      const story=doc.kind==="script"&&related("story");
      const [links,tasks,shots]=await Promise.all([
        ["story","cut","script","mood"].includes(doc.kind)?allPages(client.listSourceWork.bind(null,doc.id),{},signal):[],
        allPages(client.listTasks,{project_id:project.id},signal),
        story?allPages(client.listSourceWork.bind(null,story.id),{},signal):[],
      ]);
      if (signal.aborted || current!==refresh) return;
      work=links;
      storyWork=story?shots:doc.kind==="story"?work:[];
      jobs=tasks.map(t=>{
        const item=taskView(t,project);
        const checked=item.checks.filter(c=>c[1]).length;
        return {...item,stage:item.phase,status:item.review||item.phase,
          progress:item.checks.length ? Math.round(100*checked/item.checks.length) : 0};
      });
      directory=workDirectory(d,project,jobs,work);
      ready=true;
    } catch {
      if (current!==refresh) return;
      work=[];storyWork=[];jobs=[];ready=false;directory=workDirectory(d,project,jobs,work);
    }
    if (!signal.aborted) window.dispatchEvent(new Event("khp:work"));
  }
  const primary=id=>work.find(w=>!w.feedback_id && w.source_id===id && w.relation==="primary");
  async function reload(){
    initialWork=reloadWork();
    const token=++generation;
    const source=related("script"), story=related("story"), cut=related("cut");
    if (!project && !doc.group_id) return;
    if(project && cut && doc.kind==="script"){
      const data=await checkpoint(cut).then(content=>{
        const saved=timeline(content,cut.name,picture);
        return {saved:{project:saved},shots:flowSummary(saved).shots.map(s=>({...s,
          href:"#/"+studioRoute({project:project.id,flow:cut.id,source:s.id,at:s.start}).join("/"),
        }))};
      }).catch(()=>null);
      if(signal.aborted||generation!==token)return;
      playable=data;
      shots=data?.shots||[];
      window.dispatchEvent(new Event("storychange"));
    }
    if (source && ["story","cut"].includes(doc.kind)) {
      script=await loadBible(source.id).catch(()=>({...empty(),failed:true}));
      if (!signal.aborted) window.dispatchEvent(new Event("scriptchange"));
    }
    if (story && ["script","mood","cut"].includes(doc.kind)) {
      const [data,destinations]=await Promise.all([
        client.getDocumentContent(story.id,{signal}).catch(()=>null),
        doc.kind==="script"?client.listCalendars({space_id:doc.space_id},{signal}).catch(()=>[]):[],
      ]);
      if(generation===token&&!signal.aborted)
        calendars=destinations.filter(c=>c.scope==="project"&&!c.archived&&c.space_id===doc.space_id);
      if(signal.aborted||generation!==token||pending)return;
      if(linked && (!data||data.generation!==storyBase?.generation||data.sequence!==storyBase?.sequence))linked.close();
      storyBase=data;
      board=data?storyboard(data.content):null;
      window.dispatchEvent(new Event("storychange"));
    }
  }
  function open(file) {
    if (project) go(file.type,project.id,file.id);
    else go("Module",file.id);
  }
  return {
    reload,related,reloadWork,primary,
    planningBase:()=>storyBase,
    storyEditable:()=>!!project&&!!storyBase&&!!related("story")?.record.can_edit,
    services:{
      ...planning,
      mapRights50(id){return !this.view&&!!project&&!!mapFile(id)?.record.can_edit&&!!screenplayBases.get(mapFile(id)?.id);},
      writeMap46(key,changes,_encode,id){
        if(!this.mapRights50(id))return Promise.reject(Error("Cutroom editing access is required."));
        const patch=structuredClone(changes);
        mapPending++;
        const job=maps.then(()=>saveMap(id,key,patch)).finally(()=>{mapPending--;});
        maps=job.catch(()=>{});
        return job;
      },
      pendingMaps:()=>!!mapPending,flushMaps:()=>maps,
      initialWork:()=>initialWork,
      shotsFor(id,number){
        if(doc.kind!=="script")return [];
        return sceneShots(shots,this.read().entries,id,number,this.story());
      },
      scene38(el,id,number){
        const range=shotRange(this.shotsFor(id,number),playable?.saved.project.activeSequenceId);
        if(!range){el.textContent="No linked footage";return;}
        el.innerHTML=cutMarkup(range);
        playCut(el.firstChild,playable,studioMedia);
      },
      storyMaster(id){
        const shot=this.story()?.shots.find(s=>s.sceneId===id&&s.panels.some(p=>studioMedia(p.image)));
        const art=shot?.panels.filter(p=>studioMedia(p.image))||[];
        return (art.find(p=>p.id===shot.masterPanelId)||art[0])?.image||"";
      },
      panel46(id){return this.story()?.shots.flatMap(s=>s.panels).find(p=>p.id===id);},
      renderStory(el,opts){
        const story=related("story");
        const link=(_,shot="",panel="",mode="storyboard")=>"#/"+studioRoute({
          project:project?.id,flow:story?.id,mode,shot,panel,source:doc.id,
        }).join("/");
        return showReel(el,this.story(),null,{...opts,view:!story||!board},link,studioMedia);
      },
      workReady:()=>ready,
      boardJobs:(...args)=>directory.boardJobs(...args),
      job:id=>directory.job(id),
      card:item=>directory.card(item),
      reference(item){if(item.kind==="Task"&&directory.card(item))this.showJob(item.id);},
      teamInbox:()=>directory.teamInbox(),
      boardStatus:id=>directory.boardStatus(id),
      feedbackTask:id=>work.find(row=>row.feedback_id===id),
      jobs:()=>jobs,
      openTask62(id){this.showJob(id);},
      sheetJobs62(){
        return storyWork.filter(s=>s.relation==="primary"&&!s.feedback_id).flatMap(s=>{
          const t=jobs.find(row=>row.id===s.task_id&&row.record.version===s.task_version&&!row.restricted);
          return t?[{id:t.id,source:s.source_id,owner:d.people[t.owner]?.name||"",stage:t.phase,
            progress:t.progress,status:t.status,due:t.due,start:t.start,route:t.record.type||"",
            assigned:t.assigned||""}]:[];
        });
      },
      hasTask:id=>!!primary(id),
      task:id=>{const t=primary(id);return t && {...t,id:t.task_id,name:t.title,owner:t.owner_id};},
      workSource(key){
        if(key.startsWith("boardCard/")){
          const id=key.slice(10);
          return Object.entries(this.read().layout?.cards||{}).find(([,detail])=>detail.native===id)?.[0]||id;
        }
        if(key.startsWith("scene/"))return key.slice(6);
        const item=this.productionItem?.(key);
        if(item?.category==="Scene")return item.id;
        return Object.entries(this.read().materials||{}).find(([,v])=>v.kind==="item"&&v.key===key)?.[0]||key;
      },
      available59(key){return jobs.filter(t=>t.record.can_edit &&
        !work.some(w=>w.task_id===t.id && this.workSource(key)===w.source_id)).map(t=>({
        id:t.id,title:t.title,bound:t.record.creative_sources?.some(s=>s.relation==="primary"),
      }));},
      related(key){
        const id=this.workSource(key);
        return work.filter(w=>w.source_id===id && !w.feedback_id).flatMap(w=>{
          const job=directory.job(w.task_id);
          return job?[{...w,...job,id:w.task_id,name:w.title,role:w.relation==="primary"?"Primary":"Related"}]:[];
        });
      },
      showJob:id=>{
        const job=directory.job(id), target=job&&directory.projectId(job.id);
        if(target)go("Projects",target,"Task",job.id);
      },
      scripts(){return [{id:"device-"+doc.id,title:this.title || doc.title},...scripts.map(b=>({id:"device-"+b.id,title:b.name}))];},
      openScript:key=>{const item=scripts.find(b=>b.id===key||"device-"+b.id===key); if (item) open(item);},
      syncCoverage71:data=>syncCoverage(data,script),
      storySnapshot59() { return this.story() || {shots:[]}; },
      script:()=>script,
      story(){return doc.kind==="script"?sceneBoard(board,this.read().entries):board;},
      bibles:()=>scripts.map(({id,name})=>({id,name})),loadBible,
    },
  };
}
