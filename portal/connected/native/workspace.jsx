import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { shotCode } from "../../studio/source/modules/flow/src/editor/project/workflow";
import { FeedbackMenu, FeedbackPolicy, FeedbackBatch } from "./feedback-tools";
import { cutReview } from "./frame-feedback.mjs";
import { localGenerator } from "./generation.mjs";
import {timeTools} from "./time-links.mjs";
import { timelineActivity } from "./cut-plan.mjs";
import {sketch} from "./sketch.mjs";
import {ShootReview} from "./shoot-review";
import {planningTasks} from "./shot-work.mjs";
import { sceneTasks, ConfirmItemWork, WriterSchedule, WriterThreads } from "./item-work";
import { SourceWork } from "../source-work";
import { accessProblem } from "../../session-ui";
import { references } from "./references";
import { reelServices } from "./reels.mjs";
import { crewServices } from "./crew.mjs";
import { editorDiscussions } from "./discussions.mjs";
import { studioRoute, studioExtra, studioSelection } from "../../studio/routes.mjs";
import { picture } from "./media.mjs";
import { uploadEditorMedia } from "../commands.mjs";
import { usePortalSession } from "../../session-ui";
import { use } from "../../shared";
import { Btn } from "../../form-controls";

// Only this tab's mounted editor can see its bridge. The iframe has its
// own document for focus, styles, key handlers and editor undo history.
export function NativeWorkspace({ Header, doc, state, status, binding, children, onRename }) {
  const { d, go, sub } = use();
  const { client } = usePortalSession();
  const [draft, mark] = useState("");
  const [point,setPoint]=useState(null);
  const [share, setShare] = useState(null);
  const [work, setWork] = useState(null);
  const [copied, copyStatus] = useState("");
  const iframe = useRef(null);
  const dialog = useRef(null);
  const bridge = useRef(null);
  const [problem, failed] = useState("");
  const family = ["story","cut"].includes(doc.kind) ? "flow" : "writer";
  const open = () => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  };
  const files = async () => {
    if (await bridge.current?.finish() !== false) open();
  };
  useLayoutEffect(() => {
    const frame = iframe.current;
    const template = document.getElementById("khp-" + family);
    const home = () => doc.project_id ? go("Projects",doc.project_id) :
      go(family === "flow" ? "SceneFlow" : doc.kind === "mood" ? "Canvas" : "Cutroom");
    if (!template) { failed("The editor is unavailable. Reload the Portal."); return; }
    const project = d.projects.find(p => p.id === doc.project_id);
    const ids = project?.participants || [d.user];
    const names = ids.map(id => d.people[id]?.name).filter(Boolean);
    const artwork=new Set();
    let flushing;
    const finish = () => {
      if (!flushing) flushing = Promise.resolve().then(async () => {
        while(artwork.size)await q.waitArtwork();
        await q.flushMaps?.();
        if (await q.flushStory?.() === false || await q.flushNative?.() === false) return false;
        await q.flushDevice?.();
        return !q.dirty;
      }).catch(() => false).then(ok => {
        if (!ok) mark("Unsaved · Check the editor");
        return ok;
      }).finally(() => { flushing = null; });
      return flushing;
    };

    const cancel=new AbortController();
    const {signal}=cancel;
    const selection=studioSelection(sub);
    const links=references(client,doc,project,d,go,signal,selection.get("source"));
    const seconds=k=>Math.min(4*3600,Math.max(0,Number(selection.get(k))||0));
    const flowRoute=query=>{
      if(project)return studioRoute(query);
      const {flow,...selection}=query;
      const mode={animatic:"Animatic",storyboard:"Storyboard",review:"Feedback",view:"View"}[query.mode]||"Edit";
      return ["Module",flow,mode,...studioExtra(selection)];
    };
    const storyRoute=(shot="",panel="",animatic=false,at=0,range)=>{
      const query={project:doc.project_id,flow:doc.id,mode:animatic?"animatic":"storyboard"};
      if (shot) query.shot=shot;
      if (panel) query.panel=panel;
      if (at) query.at=String(at);
      if (range) [query.from,query.to]=range.map(String);
      return flowRoute(query);
    };
    let head=doc.checkpoint_id;
    let version=doc.version, rename;
    const picked=new Set();
    const q = {
      picked,
      pick(id,active){if(active)picked.add(id);else picked.delete(id);},
      feedbackAudience(item) {
        const note=q.review?.note(item.id);
        if(!note?.published_at)return "Draft";
        return doc.review?.members.filter(person=>note.audience.includes(person.id)).map(person=>person.name).join(", ");
      },
      paintSelection(){
        frame.contentDocument?.querySelectorAll(".rv-card[data-feedback]").forEach(card=>
          card.toggleAttribute("data-picked",picked.has(card.dataset.feedback)));
      },
      liftMenu(x,y,lift){
        if(q.view||doc.kind!=="cut")return;
        setPoint({x,y,lift:()=>{if(!signal.aborted&&!q.view)lift();}});
      },
      feedbackMenu(id,x,y){
        picked.add(id);q.paintSelection();
        setPoint({id,x,y});
      },
      async copyFeedback(id){
        const note=q.review?.note(id);
        if(!note?.published_at || !project)return;
        const query={project:project.id,flow:doc.id,source:note.id,mode:"review",anchor:"feedback"};
        const url=location.origin+location.pathname+"#/"+studioRoute(query).join("/");
        try{
          await navigator.clipboard.writeText(url);
          if(!signal.aborted)mark("Link copied");
        }catch{
          if(!signal.aborted){
            setShare({name:"Feedback",link:()=>url});copyStatus("");open();
          }
        }
      },
      async sendSelected({existing,session=false}={}){
        if(!await finish()||signal.aborted)return;
        const ids=existing?[existing]:session?q.review.session():Array.from(picked);
        try {
          const fresh=await client.getDocument(doc.id,{signal});
          if(!fresh.can_edit||!fresh.review?.comment)throw Error("Review and Edit access are required.");
          await links.reloadWork();
          if(signal.aborted)return;
          if(!q.workReady())throw Error("Could not check existing tasks. Reopen the file.");
          const scheduled=session?await q.review.scheduled():[];
          const notes=ids.map(id=>q.review.note(id)).filter(note=>note?.published_at &&
            (note.author===d.user || fresh.review.assign) && !q.feedbackTask(note.id) && !scheduled.some(j=>j.id===note.id));
          if(!notes.length && !session)throw Error("No unsent feedback selected.");
          // A project task is visible beyond the cut when its audience is
          // narrower. Never use a restricted thread as the suggested title.
          if(notes.length && (!fresh.review.project_delivery || notes.some(note=>
            fresh.review.members.some(person=>!note.audience.includes(person.id)))))
            throw Error("Only feedback published to the whole project can become a project task.");
          const entries=await Promise.all(notes.map(async note=>{
            const source=await client.getSource(doc.id,note.clip_id,{revision_id:note.revision_id},{signal});
            const primary=links.primary(note.clip_id);
            const parent=q.jobs().find(job=>job.id===primary?.task_id && job.record.can_edit);
            return {source,scene:shotCode(source.label).scene,
              title:note.body.slice(0,240),id:note.id,frame:note.first,version:note.version,
              owner:note.assignee_id,department:note.department,
              parent:parent&&{id:parent.id,version:parent.record.version}};
          }));
          if(signal.aborted)return;
          setWork({doc:fresh,entries,scheduled,existing:!!existing,policy:!existing && fresh.review.dispatch});
        } catch(error) {
          if(signal.aborted)return;
          setWork({error:error.status?accessProblem(error):error.message});
        }
        open();
      },
      switchFlow(target,mode) {
        const file = links.related(target);
        if (!file) { files(); return; }
        const query={project:project?.id,flow:file.id,source:doc.id,
          mode:target==="story" ? (q.animaticMode || mode==="animatic" ? "animatic":"storyboard") : mode||"edit"};
        if (target==="story" && q.storyFocus?.shot) {
          query.shot=q.storyFocus.shot;
          if (q.storyFocus.panel) query.panel=q.storyFocus.panel;
        }
        go(...flowRoute(query));
      },
      requestedPane:doc.kind==="script" && ["coverage","shotlist","picture breakdown","studio inventory","organizer","outline","departments"].includes(selection.get("mode"))?selection.get("mode"):null,
      requestedShot:doc.kind==="script"&&selection.get("mode")==="coverage"?selection.get("shot"):"",
      requestedItem:doc.kind==="script"?selection.get("item"):"",
      anchor:doc.kind==="script" ? selection.get("anchor") || "" : "",
      requestedMode:doc.kind==="cut" && state.canEdit ?
        (["edit","review","view","upload"].includes(selection.get("mode")) ? selection.get("mode") : "edit") : "view",
      animaticMode:doc.kind==="story" && selection.get("mode")==="animatic",
      storyFocus:doc.kind==="story" ? {shot:selection.get("shot")||"",panel:selection.get("panel")||"",
        at:seconds("at"),rangeStart:seconds("from"),rangeEnd:seconds("to")} : undefined,
      link:()=>location.href,
      openStory(shot,panel,mode) {
        if(doc.kind==="story")go(...storyRoute(shot,panel,mode==="animatic"));
        else if(links.related("story"))
          go(...flowRoute({project:project?.id,flow:links.related("story").id,source:doc.id,
            mode:mode==="animatic"?"animatic":"storyboard",shot:shot||"",panel:panel||""}));
        else q.switchFlow("story",mode);
      },
      async shot(id) {
        if (!project || !await finish() || signal.aborted) return;
        try {
          const fresh=await client.getDocument(doc.id,{signal});
          if (fresh.generation!==doc.generation || fresh.sequence!==q.snapshot().sequence)
            throw new Error("The timeline has changed. Reload before linking.");
          await links.reloadWork();
          if (signal.aborted) return;
          const linked=links.primary(id);
          if (linked) { q.showJob(linked.task_id);return; }
          if (!fresh.can_edit || q.view) return;
          const saved=await client.getCheckpoint(doc.id,fresh.checkpoint_id,{signal});
          let source;
          if (saved.sequence===fresh.sequence) {
            try {
              source=await client.getSource(doc.id,id,{revision_id:saved.id},{signal});
            } catch (error) { if (error.status!==404) throw error; }
          }
          // Earlier cut revisions lacked a shot index. Save once for those
          // and whenever the latest acknowledged edit is newer than the pin.
          if (!source) {
            const {generation,sequence}=fresh;
            const revision=await client.saveRevision(doc.id,{generation,sequence},{signal});
            source=await client.getSource(doc.id,id,{revision_id:revision.id},{signal});
          }
          if (signal.aborted) return;
          setWork({doc:fresh,source});
          open();
        } catch(error) {
          if (!signal.aborted) {setWork({error:error.status?accessProblem(error):error.message});open();}
        }
      },
      reloadWork:links.reloadWork,
      actorId:d.user,
      async activityPage(cursor,request) {
        const current=AbortSignal.any([signal,request]);
        const result=await client.getValueHistory(doc.id,{limit:100,cursor},{signal:current});
        current.throwIfAborted();
        return {rows:timelineActivity(result.rows,q.read().clips,d.people),next:result.next_cursor};
      },
      picture,
      async uploadComment(blob){
        if(!["mood","script"].includes(doc.kind) || q.view || !doc.can_bind)
          throw Error("Comment images need project and editor upload access.");
        return picture(await uploadEditorMedia(client,d,doc,project,blob,signal,true));
      },
      async uploadFeedback(blob,attempt) {
        if(doc.kind!=="cut" || q.view || !q.canComment)throw Error("Review comment access is required.");
        const current=attempt?AbortSignal.any([signal,attempt]):signal;
        return picture(await uploadEditorMedia(client,d,doc,project,blob,current,true));
      },
      async uploadAttachments(files){
        if(doc.kind!=="cut" || q.view || !q.canUpload)throw Error("Adding files requires Edit and Upload access.");
        const ids=[];
        for(const file of files){
          const pin=await uploadEditorMedia(client,d,doc,project,file,signal);
          ids.push(picture(pin));
        }
        return ids;
      },
      async uploadSound(file){
        if(!["cut","story"].includes(doc.kind)||q.view||!q.canUpload)throw Error("Adding a sound requires Edit and Upload access.");
        if(!file.type.startsWith("audio/"))throw Error("Choose an audio file.");
        const pin=await uploadEditorMedia(client,d,doc,project,file,signal);
        const {sound}=await client.getFileVersion(pin.file_id,pin.version_id,{signal});
        if(!sound)throw Error("The audio did not pass inspection. Choose a mono or stereo track.");
        return {url:picture(pin),sound,duration:sound.samples/48000};
      },
      async uploadTitle(movie,clipId){
        if(doc.kind!=="cut" || q.view || !q.canUpload)throw Error("Creating a title requires Edit and Upload access.");
        let predecessor=null;
        if(clipId){
          const clip=q.read().clips.find(c=>c.id===clipId);
          const take=clip?.takes.find(t=>t.id===clip.active);
          if(!take?.title)throw Error("Reopen the title before saving.");
          const current=await client.getFile(take.file_id,{signal});
          if(current.space_id!==doc.space_id)throw Error("Reopen this project before saving.");
          // Editing an older title branches from its saved take. A newer
          // version of this file must never be overwritten as a side effect.
          if(current.head===take.version_id)predecessor=current;
        }
        const file=new File([movie],predecessor?.name||"Title-"+crypto.randomUUID()+".still.webm",{type:movie.type});
        const pin=await uploadEditorMedia(client,d,doc,project,file,signal,false,predecessor);
        const info=await client.getFileVersion(pin.file_id,pin.version_id,{signal});
        if(info.movie?.container!=="webm" || !info.movie.alpha || info.movie.frames!==120)
          throw Error("The title did not pass transparency and timing checks.");
        return picture(pin);
      },
      trackArtwork(task){
        artwork.add(task);
        task.then(()=>artwork.delete(task),()=>artwork.delete(task));
      },
      waitArtwork:()=>Promise.all([...artwork]),
      pdfAssets(){
        const template=document.getElementById("khp-pdf");
        if(!template)throw Error("PDF reader unavailable. Reload Portal.");
        return [...template.content.querySelectorAll("link")].map(el=>new URL(el.getAttribute("href"),location.origin).href);
      },
      async uploadPDF(file){
        if(q.view||doc.kind!=="script")throw Error("Choose an editable project screenplay.");
        const task=uploadEditorMedia(client,d,doc,project,file,signal);
        q.trackArtwork(task);
        return task;
      },
      async readPDF(pin,hash,size){
        const response=await fetch(picture(pin),{signal,credentials:"same-origin",redirect:"error"});
        if(!response.ok)throw Error("PDF unavailable. Check project file access.");
        const data=await response.arrayBuffer();
        if(data.byteLength!==size||data.byteLength>33554432)throw Error("Unexpected PDF size.");
        const sum=await crypto.subtle.digest("SHA-256",data);
        signal.throwIfAborted();
        if(Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,"0")).join("")!==hash)
          throw Error("The document could not be verified.");
        return data;
      },
      async uploadSection(file){
        if(q.view || doc.kind!=="script")throw Error("This file is read only.");
        const pin=await uploadEditorMedia(client,d,doc,project,file,signal);
        const info=await client.getFileVersion(pin.file_id,pin.version_id,{signal});
        if(file.type.startsWith("video/")?!info.movie:!info.still)throw Error("Check the media format.");
        return picture(pin);
      },
      async uploadModel(file){
        if(q.view||!["script","story"].includes(doc.kind)||file.size>32000000||!/[.](obj|xyz|ply)$/i.test(file.name))
          throw Error("Choose an OBJ, XYZ or ASCII PLY under 32 MB.");
        const source=new File([file],file.name,{type:"application/octet-stream"});
        return picture(await uploadEditorMedia(client,d,doc,project,source,signal));
      },
      async upload(blob,attempt) {
        if (q.view) throw new Error("This file is read only.");
        const current = attempt ? AbortSignal.any([signal,attempt]) : signal;
        const pin=await uploadEditorMedia(client,d,doc,project,blob,current);
        const info=await client.getFileVersion(pin.file_id,pin.version_id,{signal:current});
        if (doc.kind==="cut" ? !info.movie : !info.still) throw new Error("The uploaded version did not pass media inspection.");
        return picture(pin);
      },
      takeAuthors:Object.fromEntries(ids.map(id=>[id,{name:d.people[id]?.name}])),
      async take({id,file_id,version_id,first,end,stage,placement,submitted,timing_pending,title,split_from},clip_version,change_id) {
        if (!doc.can_bind || q.view) throw new Error("Uploading takes requires Edit and Upload access.");
        const {movie}=await client.getFileVersion(file_id,version_id,{signal});
        if (!movie || first<0 || first>=end || end>movie.frames) throw new Error("Check the source frame range.");
        await client.createTake(doc.id,id,{clip_version,generation:doc.generation,change_id,
          first,end,file_id,version_id,stage,placement,submitted,timing_pending,...(title && {title}),...(split_from && {split_from}),alpha:movie.alpha?"straight":"opaque"},{signal,requestId:change_id});
      },
      async panelImage(edit,sequence,change_id) {
        if (!doc.can_bind || q.view) throw new Error("Panel artwork requires upload permission.");
        const {generation}=doc;
        const snapshot=await client.getCheckpoint(doc.id,head,{signal});
        if (!snapshot.content.shots.some(s=>s.panels.some(p=>p.id===edit.id))) {
          // Media bindings require a versioned source, including for a new
          // panel created by this gesture. Capture the current order first.
          const saved=await client.saveRevision(doc.id,{generation,sequence},{signal});
          head=saved.id;
        }
        const {id:source_id,file_id,version_id,artwork,slot}=edit;
        await client.bindMedia(doc.id,{slot,source_id,file_id,version_id,
          artwork,generation,sequence,revision_id:head,change_id},{signal,requestId:change_id});
      },
      failed(message) { if (bridge.current===q) mark("Unsaved · "+message); },
      finish, setDirty(value) {
        q.dirty = value;
        if (bridge.current === q) mark(value ? "Editing…" : "");
      },
      canExport:!!doc.can_export,
      canExportFeedback:!!doc.can_export && !!doc.review?.export,
      async prepareExport(kind,clips,attempt){
        if(doc.kind!=="cut" || !q.canExport || (kind==="feedback" && !q.canExportFeedback))
          throw Error("Export access is required for this file.");
        const current=AbortSignal.any([signal,attempt]);
        const {sequence,content}=q.snapshot();
        const feedback=kind==="feedback"?q.review.list(content).filter(item=>item.status!=="draft"):[];
        if(kind==="feedback" && !feedback.length)throw Error("There is no published feedback to export.");
        const notes=feedback.map(item=>{
          const note=q.review.note(item.id);
          return {id:note.id,version:note.version,status_version:note.status_version,replies:note.replies.length};
        });
        const requestId=crypto.randomUUID();
        const body={kind,generation:doc.generation,sequence,clips:kind==="selected"?clips:[],notes};
        async function check(){
          current.throwIfAborted();
          if(bridge.current!==q || q.dirty || q.snapshot().sequence!==sequence)
            throw Error("The timeline changed. Start the export again.");
          try{
            await client.checkMediaExport(doc.id,body,{requestId,signal:current});
          }catch(error){
            if(current.aborted)current.throwIfAborted();
            throw Error(error.status===409?"The cut or its feedback changed. Reopen it before exporting.":accessProblem(error));
          }
          current.throwIfAborted();
        }
        await check();
        // The exported dataset references permanent note IDs, even for a
        // just-published card whose mounted UI still has its temporary ID.
        return {check,sequence,feedback:feedback.map((item,i)=>({...item,id:notes[i].id}))};
      },
      canUpload:!!doc.can_bind && !!state.canEdit,
      documentKey:doc.id, title:doc.title, family, frame:frame.contentWindow,
      scope:project ? "p:" + project.id : "General", actor:d.people[d.user].name,
      people:names, departments:d.teams.filter(t=>t.type==="Department").map(t=>t.name),
      teams:d.teams.filter(t=>t.type==="Department").map(t=>t.name), resources42:[], home, revisions:files,
      ...editorDiscussions({client,doc,d,finish,signal,problem:failed}),
      ...reelServices({doc,d,project,client,signal,go,selection}),
      ...crewServices({d,project,client,links,signal,mark,doc,share(){
        if(!project){mark("Open a project to share its chart.");return;}
        const url=location.origin+location.pathname+"#/Projects/"+project.id+"/Production/Org%20chart";
        setShare({name:"Org chart",link:()=>url});copyStatus("");open();
      }}),
      openThreads(threads){setWork({threads});open();},
      search:()=>go("Resources"), closeDock:()=>{},
      flush:finish,status,
      async renameScript(title){
        if(doc.kind!=="script" || q.view || !onRename)throw Error("Edit access is required to rename a screenplay.");
        if(!title.trim() || title.length>120)throw Error("Use a title with 1 to 120 characters.");
        if(!await finish() || signal.aborted)throw Error("Save pending edits before renaming this screenplay.");
        if(title===q.title)return;
        if(rename?.title!==title)rename={title,requestId:crypto.randomUUID()};
        try{
          const saved=await client.editDocumentInfo(doc.id,{title,base_version:version},
            {signal,requestId:rename.requestId});
          if(signal.aborted)return;
          version=saved.version;
          q.title=saved.title;
          rename=null;
          onRename({id:doc.id,title:saved.title,version});
        }catch(error){
          if(error.status===409)throw Error("The file changed. Reopen it to check the current title.");
          throw Error(accessProblem(error));
        }
      },
      async copyStudio71(title,screenplay) {
        if(!q.writing)return files();
        if(!await finish() || signal.aborted)throw Error("Save pending edits before creating another document.");
        const space_id=doc.space_id;
        const name=String(title).trim();
        if(!name || name.length>120)throw Error("Use a title with 1 to 120 characters.");
        let created;
        try {
          if(screenplay){
            if(new TextEncoder().encode(JSON.stringify(screenplay)).length>1048576)
              throw Error("This screenplay exceeds the one-megabyte Studio revision limit.");
            created=await client.createDocument(space_id,{kind:"script",title:name,screenplay},{signal});
          }else{
            const {sequence}=q.snapshot();
            const fresh=await client.getDocument(doc.id,{signal});
            if(fresh.generation!==doc.generation || fresh.sequence!==sequence)
              throw Error("This document changed. Reopen it before making a copy.");
            const checkpoint=await client.getCheckpoint(doc.id,fresh.checkpoint_id,{signal});
            const revision=checkpoint.sequence===sequence ? checkpoint :
              await client.saveRevision(doc.id,{generation:fresh.generation,sequence},{signal});
            created=await client.copyDocument(doc.id,{space_id,title:name,revision_id:revision.id},{signal});
          }
        }catch(error){
          if(error.status===413 || error.code==="checkpoint_limit")throw Error("This screenplay exceeds the Studio revision limit.");
          if(error.status)throw Error(accessProblem(error));
          throw error;
        }
        if (!signal.aborted) {
          if (project)go("Cutroom",project.id,created.id);
          else go("Module",created.id);
        }
      },
      async share(request){
        if(doc.kind==="mood"&&request){
          if(!await finish())return;
          const {name,card,folder,mode}=request;
          const options={card:card||"",folder:folder||"",boardMode:mode||"Freeform",board:selection.get("board")||"main"};
          const route=project?studioRoute({project:project.id,module:"writer",script:doc.id,...options}):
            ["Module",doc.id,"Board",...studioExtra(options)];
          if(project)route[0]="Moodboard";
          const url=location.origin+location.pathname+"#/"+route.join("/");
          setShare({name:name||doc.title,link:()=>url});copyStatus("");open();return;
        }
        if(doc.kind==="script"&&request?.shot){
          if(!project)return mark("Open a project screenplay to share a shot.");
          if(!await finish())return;
          const {shot,panel,detached,name}=request;
          const file=links.related("story");
          if(!detached&&(!file||!q.story()?.shots.some(row=>row.id===shot)))
            return mark("Save this shot on the storyboard before sharing.");
          const route=studioRoute(detached?
            {project:project.id,module:"writer",script:doc.id,mode:"coverage",shot}:
            {project:project.id,flow:file.id,mode:"storyboard",shot,panel:panel||""});
          const url=location.origin+location.pathname+"#/"+route.join("/");
          setShare({name:name||"Shot",link:()=>url});copyStatus("");open();return;
        }
        if(doc.kind!=="story" || !request?.shot) return files();
        if(!await finish())return;
        const {shot,panel,animatic,at,ranges,name}=request;
        const link=range=>location.origin+location.pathname+"#/"+storyRoute(shot,panel,animatic,at,range).join("/");
        copyStatus("");
        setShare({name,ranges,link});
        open();
      },
      activity:()=>{}, destinations:()=>[], ...links.services, ...binding,
    };
    if(doc.kind==="script")Object.defineProperty(q,"storyReadOnly",{get:()=>q.view||!links.storyEditable()});
    if(["script","mood"].includes(doc.kind))Object.assign(q,sceneTasks({q,client,doc,project,d,signal,finish,links,
      present:data=>{setWork(data);open();},
    }));
    if(["script","story"].includes(doc.kind))planningTasks({client,q,d,project,doc,links,signal,
      present:data=>{setWork(data);open();},
    });
    if(doc.kind==="cut"){
      Object.assign(q,timeTools({doc,selection,q,signal,showCopy:message=>{
        setShare({name:"Timecode",link:()=>message});copyStatus("");open();
      }}));
      q.openSource=selection.get("source");
      // A deep link selects an edit on entry. Once the user switches timelines,
      // reopening that tab should return to the newly saved edit.
      q.clearSource=()=>{
        if(!q.openSource||signal.aborted)return;
        q.openSource=undefined;
        q.source=q.at=q.sharedStart=q.sharedEnd=undefined;
        if(location.hash.split("/")[project?3:2]!==doc.id)return;
        const next=new URLSearchParams(selection);
        for(const key of ["source","anchor","at","from","to"])next.delete(key);
        next.set("project",doc.project_id);
        next.set("flow",doc.id);
        history.replaceState(history.state,"","#/"+flowRoute(Object.fromEntries(next)).join("/"));
      };
      q.source=selection.get("anchor")==="feedback"||selection.has("at")?q.openSource:undefined;
      q.review=cutReview(client,doc,d.user,signal,links.reloadWork);
      q.reviewers=doc.review?.members??[{id:d.user,name:q.actor}];
      q.canComment=!!doc.review?.comment;
      q.canApprove=!!doc.review?.approve;
      q.canComplete=!!doc.review?.complete;
    }
    if (doc.kind==="mood") {
      const target=selection.get("card");
      if(target)selection.set("card",q.read().layout?.cards?.[target]?.native||target);
      q.boardQuery=selection.toString();
      if(project)q.openProjectCard=async(_source,card,action,src)=>{
        if(action!=="Breakdown"||!card||!await finish())return;
        try{
          const {nodes,layout}=q.read();
          const node=nodes.find(row=>(layout?.cards?.[row.id]?.native||row.id)===card);
          if(!node?.image||picture(node.image)!==src)throw Error("The selected picture has changed. Reopen it.");
          const pin=node.image;
          const file=await client.getFileVersion(pin.file_id,pin.version_id,{signal});
          if(!file.still)throw Error("Choose an inspected picture.");
          if(!signal.aborted)go("Projects",project.id,"File",pin.file_id,[file.number,"",doc.id,node.id].join("~"));
        }catch(error){
          if(!signal.aborted){setWork({error:error.status?accessProblem(error):error.message});open();}
        }
      };
      q.moodAI=localGenerator(q,doc,client,signal);
      q.imageJobs=doc.image_jobs;
      q.outputVersion=async pin=>(await client.getFileVersion(pin.file_id,pin.version_id,{signal})).number;
    }
    window.quickSketch59=(accept,url)=>{
      if(q.view||!q.canUpload){failed("Upload permission is required to add a sketch.");return;}
      return sketch(accept,url,signal,failed);
    };
    bridge.current = window.qStudio = q;
    q.refreshSources=links.reload;
    void links.reload();
    const release = client.guardFrame(next => {
      if (!q.dirty&&!q.pendingStory?.()&&!q.pendingMaps?.()&&!artwork.size) return true;
      if (!flushing) void finish().then(ok => {
        if (ok && bridge.current === q && client.canLeaveDocument(next)) next();
      });
      return false;
    });
    const prevent = e => { if(q.dirty||q.pendingStory?.()||q.pendingMaps?.()||artwork.size) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload",prevent);
    const onLoad = () => {
      if (!frame.contentDocument?.querySelector("#editor")) return;
      if (!q.dispose) failed("The editor could not open. Reload the Portal.");
    };
    frame.addEventListener("load", onLoad);
    // Template resources are generated by the protected build. User text is
    // passed as data on the bridge, never interpolated into the frame markup.
    frame.srcdoc = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      template.innerHTML + '</head><body><div id="editor"></div></body></html>';
    return () => {
      frame.removeEventListener("load", onLoad);
      cancel.abort();
      release();
      window.removeEventListener("beforeunload",prevent);
      q.dispose?.();
      q.cleanup?.();
      if (window.qStudio === q) {delete window.qStudio;delete window.quickSketch59;}
      bridge.current = null;
      q.frame = null;
    };
  },[doc.id, family]);
  useLayoutEffect(() => {
    const q = bridge.current;
    if (!q) return;
    Object.assign(q, binding, { status });
    q.received?.(state);
    if (q.dispose) q.frame.dispatchEvent(new q.frame.Event("khp:document"));
  },[binding,status,state]);
  useEffect(() => {
    if (state.leaving || state.conflict || state.recovering || state.device?.error ||
      state.recoveryMessage || state.device?.entries?.length) open();
  },[state.leaving, state.conflict, state.recovering, state.device?.error,
    state.recoveryMessage, state.device?.entries?.length]);
  return <div className="nativeStudio">
    <Header doc={doc} status={state.pending || !state.live ? status : draft || status} files={files}
      retry={async()=>{
        const q=bridge.current;
        if (await q?.finish()===false) return;
        await q?.refreshSources();
        if (q===bridge.current) client.refreshEditor();
      }} />
    {problem && <p role="alert">{problem}</p>}
    <iframe title={family === "writer" ? "Cutroom" : "SceneFlow"} ref={iframe} />
    {point && bridge.current && <FeedbackMenu bridge={bridge.current} point={point} close={()=>setPoint(null)}/>}
    <dialog ref={dialog} className="nativeFiles" aria-label={share?"Share":"File"} onClose={()=>{work?.settle?.(null);setShare(null);setWork(null);}} onCancel={event=>{
      if (state.leaving) event.preventDefault();
    }}>
      <div className="modal stack">
        <div className="between modhead"><h2>{work?.source ? work.source.label : work?.entries ? (work.existing?"Link task":"Send feedback as tasks?") : share?"Share · "+share.name:doc.title}</h2>
          <Btn disabled={state.leaving} onClick={()=>dialog.current.close()}>Close</Btn></div>
        {work && !state.leaving && !state.conflict ?
          work.error ? <p role="alert">{work.error}</p> :
          work.shooting ? <ShootReview shooting={work.shooting} close={()=>dialog.current.close()}/> :
          work.dates ? <WriterSchedule dates={work.dates} close={()=>dialog.current.close()}/> :
          work.threads ? <WriterThreads threads={work.threads} close={()=>dialog.current.close()}/> :
          work.proposal ? <ConfirmItemWork work={work} reload={()=>bridge.current?.reloadWork()} close={()=>dialog.current?.close()}/> :
          work.entries ? <>
            {work.policy && <FeedbackPolicy review={bridge.current.review} policy={work.policy} rights={work.doc.review} jobs={work.scheduled}
              close={()=>dialog.current?.close()}/>}
            {!work.entries.length && !work.scheduled.length && <p>No unsent feedback.</p>}
            {!!work.entries.length && !work.existing && <FeedbackBatch bridge={bridge.current}
              doc={work.doc} entries={work.entries} close={()=>dialog.current?.close()}/>}
            {work.existing && work.entries.map(item=><section key={item.id} className="stack">
              <strong>{item.source.label} · Frame {item.frame}{item.department && " · "+item.department}</strong>
              <p>{item.title}</p>
              <SourceWork doc={work.doc} source={item.source} taskTitle={item.title}
                feedback={item} existingOnly={work.existing} expanded onChange={()=>bridge.current?.reloadWork()} />
            </section>)}
          </> :
          <SourceWork expanded {...work} onChange={()=>bridge.current?.reloadWork()}/> :
          share && !state.leaving && !state.conflict ? <form className="stack" onSubmit={async event=>{
          event.preventDefault();
          const target=event.currentTarget.elements.namedItem("link");
          try { await navigator.clipboard.writeText(target.value); copyStatus("Copied"); }
          catch { target.select(); copyStatus("Press Ctrl+C to copy the selected link."); }
        }}>
          {share.ranges && <select aria-label="Range" onChange={e=>{
            setShare({...share,range:share.ranges[e.target.value]});copyStatus("");
          }}>
            <option value="">At playhead</option>
            {Object.keys(share.ranges).map(k=><option key={k}>{k}</option>)}
          </select>}
          <input name="link" aria-label="Link" value={share.link(share.range)} readOnly onFocus={e=>e.target.select()} />
          <button type="submit" className="tab">Copy link</button>
          <span role="status">{copied}</span>
        </form> : children}
      </div>
    </dialog>
  </div>;
}
