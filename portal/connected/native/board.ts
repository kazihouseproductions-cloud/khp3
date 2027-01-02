import {picture as fileUrl,version} from "./media.mjs";
import {cleanFields} from "./writing-plan.mjs";
import {loadBoardMessages,readBoardMessages,readArt,readDiscussionLinks} from "./writer-threads";
import {frozenCard} from "../../studio/source/modules/writer/app/boardShortcuts";
import {imageInputs} from "../../studio/ai-image.mjs";
import * as Y from "yjs";
import {boardImageOwner, projectPlacements, placements} from "../../studio/source/modules/writer/app/projectBoard";

export const savedOrigin = Object.freeze({});
const clamp = (value:number, low:number, high:number) => Math.max(low,Math.min(high,Math.round(value)));

// Production lists also use repeatable "board-list-entry:..." keys. Keep
// their identity in the frame while reserving a UUID in the shared journal.
const nativeIds=new WeakMap<Y.Doc,Map<string,string>>();
const details="fill typography listContents listSource listStageFilter entryDepartment listOutput listArrangement listOrigin listRepeat key sourceScene scopeScene department fallback seed presentation description color symbol slotLabelled".split(" ");
function snapshot(value:any,convert:(image:any)=>any){
  const entry=({title,description,image}:any)=>({title,...(description&&{description}),...(image&&{image:convert(image)})});
  return {...entry(value),...(value.entries&&{entries:value.entries.map(entry)})};
}
const pointers=["frame","shortcutOf","folder"];
function identities(doc:Y.Doc) {
  if(!nativeIds.has(doc))nativeIds.set(doc,new Map());
  return nativeIds.get(doc)!;
}

export function loadMood(doc:Y.Doc, content:any) {
  const cards = projectPlacements(doc);
  const gallery = doc.getMap("referenceGallery");
  const links = doc.getMap("moodConnections");
  const layout=cleanFields(content.layout||{cards:{},links:[]});
  const local=(id:string)=>layout.cards[id]?.native || id;
  const ids=identities(doc);
  doc.transact(()=>{
    loadBoardMessages(doc,layout,local);
    const releases=doc.getMap("releasedBoardContents");
    releases.clear();
    for(const [id,detail] of Object.entries<any>(layout.cards))if(detail.released?.length)
      releases.set(local(id),detail.released.map((entry:any)=>({
        id:local(entry.id),...(entry.home&&{home:{...entry.home,folder:local(entry.home.folder)}}),
      })));
    const tabs=doc.getMap("boardTabs"),crew=doc.getMap("projectCrew");
    tabs.clear();crew.clear();
    for(const [id,value] of Object.entries(layout.tabs||{}))tabs.set(id,value);
    for(const [id,entry] of Object.entries<any>(layout.crew||{})){
      const {picture,...person}=entry;
      crew.set(id,{...person,id,picture:picture?fileUrl(picture):""});
    }
    const live=new Set(content.nodes.map(n=>local(n.id)));
    for(const [id,item] of [...gallery])if((item as Y.Map<any>).get("owner")===boardImageOwner&&!live.has(id))gallery.delete(id);
    for (const key of [...cards.keys()]) if (!live.has(key)) {
      cards.delete(key);
      ids.delete(key);
    }
    links.clear();
    for (const node of content.nodes) {
      const {rectangle,text,sources} = node;
      const detail=layout.cards[node.id]||{};
      const id=local(node.id);
      if(id!==node.id)ids.set(id,node.id);
      const card = cards.get(id) || new Y.Map();
      if (!cards.has(id)) cards.set(id,card);
      if (node.kind==="generator") {
        card.set("inputOrder",Array.from(node.sources,local));
        const job=parent.qStudio.imageJobs?.[id];
        if (job && !card.has("imageJob") && !node.output) card.set("imageJob",job);
        if (node.output) {
          const q=parent.qStudio;
          const stamp=node.rendered?.every(pin=>content.nodes.find(x=>x.id===pin.id)?.revision===pin.revision);
          void q.outputVersion(node.output).then(version=>{
            if(doc.isDestroyed || cards.get(id)!==card)return;
            doc.transact(()=>{
              card.set("generated",{file:node.output.file_id,version});
              if(stamp)card.set("imageStamp",imageInputs(doc,id).stamp);
            },savedOrigin);
          }).catch(()=>{});
        }
      }
      const picture = node.image;
      const kind = node.kind === "text" ? "note" : node.kind === "image" ? "reference" : node.kind;
      const data:any = {kind, folder:detail.surface||"", ...rectangle};
      if(detail.documentClip){
        data.kind="reference";data.key="@document";data.imageId=detail.documentClip;
      }else if(detail.frozen){
        data.kind="snapshot";data.frozen=snapshot(detail.frozen,fileUrl);
      }
      for(const key of [...card.keys()])if(key.startsWith("snapshot")||key==="frozen")card.delete(key);
      if(detail.work){
        const {kind,id}=detail.work;
        const name=kind==="Task"?"Task unavailable":id==="@studio"?"Studio":id||"My tasks";
        data.deskRef={...detail.work,name};
      }else if(detail.person) data.deskRef={...detail.person,scope:parent.qStudio.scope};
      else if(card.has("deskRef"))card.delete("deskRef");
      for(const key of [...details,...pointers]){
        if(key in detail)data[key]=pointers.includes(key)?local(detail[key]):detail[key];
        else if(card.has(key)&&key!=="folder")card.delete(key);
      }
      for(const key of [...card.keys()]) if(key.startsWith("listOmit:"))card.delete(key);
      for(const hidden of detail.omitted||[])card.set("listOmit:"+hidden,true);
      for (const [k,v] of Object.entries(data)) if (card.get(k)!==v) card.set(k,v);
      if (card.get("text")?.toString() !== (text||"")) card.set("text",new Y.Text(text||""));
      if (picture) {
        const photo = new Y.Map();
        const src = parent.qStudio.picture(picture);
        const meta=detail.photo||{};
        for(const [k,v] of Object.entries({owner:boardImageOwner,src,stage:meta.stage||"Concept",
          name:meta.name||"Reference",added:meta.added||0,titleEdited:meta.title!=null,
          captionEdited:!!meta.caption,titleText:new Y.Text(meta.title||""),captionText:new Y.Text(meta.caption||"")})) photo.set(k,v);
        for(const [key,value] of [["artTextStyles",meta.style],["photoFrames",meta.crop]] as const){
          const store=doc.getMap(key);
          if(value)store.set(id,value);else store.delete(id);
        }
        gallery.set(id,photo);
        card.set("key",boardImageOwner);
        card.set("imageId",id);
      }
      for (const source of sources || []) {
        const from=local(source);
        links.set(JSON.stringify([from,id].sort()),{from,to:id});
      }
    }
    for(const {source,target} of layout.links){
      const from=local(source),to=local(target);
      links.set(JSON.stringify([from,to].sort()),{from,to});
    }
  },savedOrigin);
}

export function readMood(doc:Y.Doc) {
  const ids=identities(doc);
  const remote=(id:string)=>{
    if(!id?.startsWith("board-"))return id;
    if(!ids.has(id))ids.set(id,crypto.randomUUID());
    return ids.get(id)!;
  };
  const discussions=readBoardMessages(doc);
  const releases=doc.getMap<any[]>("releasedBoardContents");
  const cards=placements(doc).map(c=>{
    const row=projectPlacements(doc).get(c.id)!;
    const detail:any={discussion:discussions(c.id)};
    const members=releases.get(c.id)?.filter(item=>projectPlacements(doc).has(item.id));
    if(members?.length)detail.released=members.map(({id,home})=>({
      id:remote(id),...(home&&{home:{...home,folder:remote(home.folder)}}),
    }));
    const ref=row.get("deskRef") as any;
    if(ref?.kind==="Person"||ref?.kind==="Crew")detail.person={kind:ref.kind,id:ref.id,name:ref.name};
    if(ref?.kind==="Task")detail.work={kind:ref.kind,id:ref.id};
    if(ref?.kind==="Task list")detail.work={kind:ref.kind,id:ref.id,view:ref.view||"Immediate",simple:!!ref.simple};
    if(c.kind==="reference"&&c.key==="@document")detail.documentClip=c.imageId;
    if(c.kind==="snapshot"){
      const frozen=frozenCard(doc,c.id);
      if(!frozen)throw Error("Open the source to make a snapshot.");
      detail.frozen=snapshot(frozen,version);
    }
    if(c.kind==="reference"&&c.imageId&&!detail.documentClip){
      const image=doc.getMap<Y.Map<unknown>>("referenceGallery").get(c.imageId);
      if(image){
        const title=image.get("titleText")?.toString()||"";
        detail.photo=cleanFields({name:image.get("name")||"Reference",stage:image.get("stage")||"Concept",
          title:title||image.get("titleEdited")?title:undefined,caption:image.get("captionText")?.toString()||"",
          added:Math.floor(Number(image.get("added")||0)),style:doc.getMap("artTextStyles").get(c.imageId),
          crop:doc.getMap("photoFrames").get(c.imageId)});
      }
    }
    if(remote(c.id)!==c.id)detail.native=c.id;
    for(const key of details) {
      if(row.has(key)&&!(key==="key"&&c.kind==="reference"))detail[key]=row.get(key);
    }
    const omitted=[...row.keys()].filter(k=>k.startsWith("listOmit:")&&row.get(k)).map(k=>k.slice(9)).sort();
    if(omitted.length)detail.omitted=omitted;
    for(const key of pointers)if(row.get(key)){
      const target=String(row.get(key));
      if(key==="folder" && (target.startsWith("desk/")||target.startsWith("board-")&&!projectPlacements(doc).has(target)))detail.surface=target;
      else detail[key]=remote(target);
    }
    return {
      id:remote(c.id),kind:detail.documentClip||detail.frozen?"asset":c.kind,text:detail.work?detail.work.kind:c.text,detail,
      order:(row.get("inputOrder") as string[]|undefined)?.map(remote),
      src:c.imageId ? doc.getMap<Y.Map<unknown>>("referenceGallery").get(c.imageId)?.get("src") : undefined,
      rectangle:{x:clamp(c.x,0,16000),y:clamp(c.y,0,16000),
        width:clamp(c.width,112,1200),height:clamp(c.height||180,82,1400)},
    };
  });
  const links=[...doc.getMap<{from:string;to:string}>("moodConnections").values()].map(({from,to})=>({from:remote(from),to:remote(to)}));
  const tabs=Object.fromEntries(doc.getMap("boardTabs"));
  const crew=Object.fromEntries(Array.from(doc.getMap<any>("projectCrew"),([id,row])=>[id,{
    name:row.name,department:row.department,position:row.position,profile:row.profile,
    picture:row.picture?version(row.picture):undefined,
  }]));
  return {cards,links,...readDiscussionLinks(doc),...readArt(doc),...(discussions("")?{discussions:discussions("")}:{}),...(Object.keys(tabs).length?{tabs}:{}),...(Object.keys(crew).length?{crew}:{})};
}

// Embedded boards share the writer's revision, with the same card types,
// image pins and links as a standalone board. They have no separate job log.
export function readEmbedded(doc:Y.Doc) {
  const {cards,links,...extra}=readMood(doc);
  if(!cards.length&&!Object.keys(extra).length)return;
  const nodes=cards.map(c=>({
    id:c.id,rectangle:c.rectangle,revision:1,
    kind:c.kind==="note"?"text":c.kind==="reference"?"image":c.kind,
    ...(c.kind==="reference"?{image:version(c.src)}:{text:c.text||""}),sources:[],
  }));
  return {nodes,layout:{...extra,cards:Object.fromEntries(cards.map(c=>[c.id,c.detail])),
    links:links.map(({from,to})=>({source:from,target:to}))}};
}

// The frame owns Yjs objects. Only typed values and stable IDs cross into
// the Portal client. Never publish a new transaction while hydrating.
export function bindWriter(doc:Y.Doc, q:any, load:any, read:any) {
  let serial=0, synced=0, timer:number, saving:Promise<boolean>|undefined;
  const receive = () => {
    if (synced === serial) load(doc,q.read());
  };
  const save = async () => {
    clearTimeout(timer);
    if (saving) return saving;
    if (synced===serial || q.view) return true;
    saving = (async()=>{
      while (synced!==serial) {
        const mark=serial;
        await q.commit(read(doc));
        synced=mark;
      }
      q.finishWriting?.();
      q.setDirty(false);
      return true;
    })().catch(e=>{
      q.failed(e.message);
      return false;
    }).finally(()=>{ saving=undefined });
    return saving;
  };
  const changed = (transaction:Y.Transaction) => {
    if (transaction.origin===savedOrigin || q.view || !transaction.changedParentTypes.size) return;
    serial++; q.setDirty(true); clearTimeout(timer); timer=window.setTimeout(save,450);
  };
  q.flushNative=save;
  window.addEventListener("khp:refresh",receive);
  doc.on("afterTransaction",changed);
  return ()=>{
    clearTimeout(timer);
    doc.off("afterTransaction",changed);
    window.removeEventListener("khp:refresh",receive);
    delete q.flushNative;
  };
}
