import * as Y from "yjs";
import {documentContent,writeDocument} from "../../studio/source/modules/writer/app/documentRichText";
import {blockCuts,writers} from "../../studio/source/modules/writer/app/revisions";
import {orderedBlocks} from "../../studio/source/modules/writer/app/model";
import {referencesOf,treatmentsOf,documentTemplatesOf,writeField} from "../../studio/source/modules/writer/app/treatments";
import {readClips,loadClips} from "./document-clips";
import {readRecords,loadRecords} from "./production-records";
import {readArtwork,loadArtwork} from "./artwork";
import {loadCatalog,readCatalog,translations,loadTranslations} from "./catalog";
import {loadMood,readEmbedded} from "./board";
import {loadMessageImages,readMessageImages} from "./writer-threads";
import {noteRanges} from "../../studio/source/modules/writer/app/feedback";
import {cleanFields} from "./writing-plan.mjs";

const local=["sceneNumber","sceneNumberStart","sceneNumberRemoved","sceneNumberAutomatic",
  "insertedSceneNumber","dualGroup","dualSide","alignment"];
const plain=["sceneTitles","sceneColors","bookmarks","sceneSummaryBindings","beatSheetHeadings"];
const shared=["synopses","sceneMoods","sceneCardInfo"];
const cover=["originalLanguage","author","credit","source","draftDate","contact","copyright",
  "sceneNumberLocked","autoSceneNumbers","initialSceneNumber"];
const messageFields=["id","body","author","authorId","createdAt"];
const noteFields=[...messageFields,"resolved","quote","sceneDiscussion"];
const fields=(target:any,keys:string[])=>Object.fromEntries(keys.filter(k=>target.has(k)).map(k=>[k,target.get(k)]));
function update(map:any,key:string,value:any) {
  if(value==null){if(map.has(key))map.delete(key)}
  else if(JSON.stringify(map.get(key))!==JSON.stringify(value))map.set(key,value);
}

export function scriptEntries(doc:Y.Doc) {
  const images=readMessageImages(doc);
  const notes=new Map<string,unknown[]>(), replies=new Map<string,unknown[]>();
  const blocks=orderedBlocks(doc);
  const texts=new Map<string,Y.Text>(blocks.map(b=>[String(b.get("id")),b.get("text") as Y.Text]));
  for(const response of doc.getArray<Y.Map<any>>("noteReplies").toArray()){
    const thread=response.get("threadId");
    const group=replies.get(thread)||[];
    group.push({...fields(response,messageFields),...images(response.get("id"))});
    replies.set(thread,group);
  }
  for(const item of doc.getArray<Y.Map<any>>("notes").toArray()){
    const linked=item.get("blockId");
    const ranges=noteRanges(doc,item,texts);
    const id=texts.has(linked)?linked:ranges[0]?.blockId||blocks[0]?.get("id");
    if(!id)continue;
    const group=notes.get(id)||[];
    const responses=replies.get(item.get("id"));
    group.push({author:"",createdAt:"",resolved:false,...fields(item,noteFields),...images(item.get("id")),
      ...(ranges.length?{ranges}:{}),...(responses?{replies:responses}:{}),
      ...(!texts.has(linked) && !ranges.length?{detached:true}:{})});
    notes.set(id,group);
  }
  const hasCuts=doc.getMap("revisionCuts").size>0;
  return blocks.map(block=>{
    const id=String(block.get("id"));
    const text=block.get("text") as Y.Text;
    const delta=text.toDelta();
    const info:any=fields(block,local);
    const versions=translations(doc,id);
    if(versions)info.translations=versions;
    for(const name of plain) if(doc.getMap(name).has(id))info[name]=doc.getMap(name).get(id);
    for(const name of shared) if(doc.getMap(name).has(id))info[name]=String(doc.getMap(name).get(id));
    if(notes.has(id))info.notes=notes.get(id);
    if(hasCuts) {
      const cuts=blockCuts(block).map(({key,id,name,color,body,time,offset})=>({key,id,name,color,body,time,at:offset}));
      if(cuts.length)info.cuts=cuts;
    }
    return {kind:"block",id,text:text.toString(),type:block.get("type"),pageBreak:!!block.get("pageBreak"),
      runs:delta.some(run=>Object.keys(run.attributes||{}).length)?delta:[],
      ...(Object.keys(info).length?{info:cleanFields(info)}:{})};
  });
}

export function loadScriptInfo(doc:Y.Doc,entries:any[]) {
  const cuts=doc.getMap("revisionCuts"), notes=doc.getArray<Y.Map<unknown>>("notes");
  const active=new Set(entries.map(r=>r.id));
  for(const name of [...plain,...shared]) {
    const items=doc.getMap(name);
    for(const id of items.keys()) if(!active.has(id))items.delete(id);
  }
  cuts.clear();
  if(notes.length)notes.delete(0,notes.length);
  const replies=doc.getArray<Y.Map<unknown>>("noteReplies");
  if(replies.length)replies.delete(0,replies.length);
  const blocks=orderedBlocks(doc);
  const texts=new Map<string,Y.Text>(blocks.map(b=>[String(b.get("id")),b.get("text") as Y.Text]));
  entries.forEach(({id,info},index)=>{
    const block=blocks[index], value=cleanFields(info||{});
    loadTranslations(doc,id,value.translations);
    for(const key of local)update(block,key,value[key]);
    for(const key of plain)update(doc.getMap(key),id,value[key]);
    for(const key of shared){
      const map=doc.getMap(key);
      if(value[key]==null)update(map,id,null);
      else if(String(map.get(id)??"")!==value[key] || !map.has(id))writeField(map,id,value[key]);
    }
    for(const note of value.notes||[]){
      loadMessageImages(doc,note);
      const {ranges,replies:responses,detached,images:_,...data}=note;
      const item=new Y.Map<unknown>();
      for(const [k,v] of Object.entries({...data,blockId:detached?"":id}))item.set(k,v);
      // Positions from an earlier Y.Doc cannot be decoded in this room.
      // Rebuild relative anchors against the actual rehydrated Y.Text values.
      const parts=(ranges||[]).flatMap(({blockId,start,end})=>{
        const text=texts.get(blockId);
        if(!text)return [];
        const at=(index:number,assoc:number)=>Y.encodeRelativePosition(
          Y.createRelativePositionFromTypeIndex(text,Math.min(text.length,index),assoc));
        return [{blockId,rangeStart:at(start,0),rangeEnd:at(end,-1)}];
      });
      if(parts.length){
        item.set("rangeStart",parts[0].rangeStart);
        item.set("rangeEnd",parts[0].rangeEnd);
        if(parts.length>1)item.set("parts",parts);
      }
      notes.push([item]);
      for(const response of responses||[]){
        loadMessageImages(doc,response);
        const row=new Y.Map<unknown>();
        for(const [k,v] of Object.entries({...response,threadId:data.id}))if(k!=="images")row.set(k,v);
        replies.push([row]);
      }
    }
    for(const {key,at,...rest} of value.cuts||[]){
      const body=block.get("text") as Y.Text;
      const point=Y.createRelativePositionFromTypeIndex(body,Math.min(body.length,at),-1);
      cuts.set(key,{...rest,at,block:id,anchor:Y.encodeRelativePosition(point)});
    }
  });
}

const stores=(doc:Y.Doc)=>[referencesOf(doc),treatmentsOf(doc),documentTemplatesOf(doc)];
const text=(row:Y.Map<any>,key:string)=>String(row.get(key)??"");
export function readMaterials(doc:Y.Doc,title:string,primary="",profiles=true) {
  const result:Record<string,any>={};
  const meta=doc.getMap("meta"),layout:any=fields(meta,cover);
  if(meta.has("title") && meta.get("title")!==title)layout.title=meta.get("title");
  if(meta.get("sceneNumbers")===false)layout.sceneNumbers=false;
  if(doc.getMap("sceneNaming").has("source"))layout.sceneNaming=doc.getMap("sceneNaming").get("source");
  if(doc.getMap("summarySettings").has("source"))layout.summarySource=doc.getMap("summarySettings").get("source");
  if(profiles){readCatalog(doc,result);readClips(doc,result);readArtwork(doc,result);readRecords(doc,result);}
  const board=profiles?readEmbedded(doc):undefined;
  if(board)layout.board=board;
  if(Object.keys(layout).length)result.layout={kind:"layout",...layout};
  if(profiles)for(const [id,{name,on,color}] of writers(doc)){
    result[id]={kind:"revision",name,on,color};
  }
  stores(doc).forEach((store,index)=>{
    for(const [id,row] of store){
      if(primary===id)continue;
      const template=index===2, plan=index===1||row.get("kind")==="treatment";
      const value={title:text(row,"title"),rank:Number(row.get("rank")||0)};
      if(plan){
        const scenes=Array.from((row.get("scenes") as Y.Map<Y.Map<any>>).entries()).map(([key,scene])=>({
          id:key,rank:Number(scene.get("rank")||0),title:text(scene,"title"),synopsis:text(scene,"synopsis"),
          ...(scene.has("info")?{info:text(scene,"info")} : {}),...(scene.get("color")?{color:scene.get("color")} : {}),
        }));
        result[id]={...value,kind:template?"treatment-template":"treatment",overview:text(row,"overview"),scenes};
      }else if(row.get("kind")==="pdf"){
        const file=row.get("pdfFile");
        if(!file)throw Error("This attachment needs a verified project file.");
        result[id]={...value,kind:"pdf",file,pdfHash:row.get("pdfHash"),pdfBytes:row.get("pdfBytes")};
      }else if(["link","google"].includes(row.get("kind"))){
        result[id]={...value,kind:row.get("kind"),url:text(row,"url")};
      }else if(row.get("kind")==="slides"){
        const slides=Array.from({length:Number(row.get("rows"))||1},(_,i)=>({
          title:text(row,"slideTitle"+i),body:text(row,"slideBody"+i),
        }));
        result[id]={...value,kind:"slides",slides};
      }else if(row.get("kind")==="sheet"){
        const rows=Number(row.get("rows"))||5,cols=Number(row.get("cols"))||3;
        const indices=Array.from({length:cols},(_,i)=>i);
        const headings=indices.map(i=>text(row,"heading"+i));
        const order=[...new Set([...(row.get("order39")||[]),...indices])];
        const cells:Record<string,string>={};
        for(const key of row.keys())if(key.startsWith("cell/")&&row.get(key))cells[key.slice(5)]=text(row,key);
        result[id]={...value,kind:"sheet",rows,headings,order,cells};
      }else{
        const body=row.get("body");
        if(!(body instanceof Y.Text))
          throw Error("This attachment needs a verified project file.");
        result[id]={...value,kind:template?"document-template":"reference",body:documentContent(body)};
      }
    }
  });
  return cleanFields(result);
}

export function loadMaterials(doc:Y.Doc,title:string,materials:Record<string,any>={},primary="") {
  const layout=cleanFields(materials.layout||{}),meta=doc.getMap("meta");
  loadCatalog(doc,materials);
  loadMood(doc,layout.board||{nodes:[]});
  loadArtwork(doc,materials);
  loadRecords(doc,materials);
  for(const key of cover)update(meta,key,layout[key]);
  update(meta,"title",layout.title??title);
  update(meta,"sceneNumbers",layout.sceneNumbers!==false);
  update(doc.getMap("sceneNaming"),"source",layout.sceneNaming);
  update(doc.getMap("summarySettings"),"source",layout.summarySource);
  const collections=stores(doc), profiles=writers(doc);
  for(const list of [...collections,profiles])for(const id of list.keys())
    if(id!==primary&&!Object.hasOwn(materials,id))list.delete(id);
  const setText=(row:Y.Map<any>,key:string,value:string)=>{
    if(!row.has(key))row.set(key,new Y.Text(value));
    else if(text(row,key)!==value)writeField(row,key,value);
  };
  for(const [id,raw] of Object.entries(materials)){
    const value=cleanFields(raw);
    if(id==="layout"||["breakdown","catalog","item","artwork","reel","beat","dialogue","shooting"].includes(value.kind))continue;
    if(value.kind==="revision"){
      const {name,on,color}=value;
      update(profiles,id,{id,name,on,color});
      continue;
    }
    const template=value.kind.endsWith("-template"),treatment=value.kind.startsWith("treatment");
    const list=collections[template?2:treatment?1:0];
    if(!list.has(id))list.set(id,new Y.Map());
    const row=list.get(id)!;
    setText(row,"title",value.title);
    update(row,"rank",value.rank);
    if(template)update(row,"kind",treatment?"treatment":"document");
    if(treatment){
      setText(row,"overview",value.overview);
      if(!row.has("scenes"))row.set("scenes",new Y.Map());
      const scenes=row.get("scenes") as Y.Map<Y.Map<unknown>>;
      const alive=new Set(value.scenes.map(s=>s.id));
      for(const key of scenes.keys())if(!alive.has(key))scenes.delete(key);
      for(const scene of value.scenes){
        if(!scenes.has(scene.id))scenes.set(scene.id,new Y.Map());
        const target=scenes.get(scene.id)!;
        setText(target,"title",scene.title);
        setText(target,"synopsis",scene.synopsis);
        if(scene.info!=null)setText(target,"info",scene.info);else update(target,"info",null);
        for(const key of ["rank","color"])update(target,key,scene[key]);
      }
    }else if(value.kind==="pdf"){
      if(!row.has("body"))row.set("body",new Y.Text());
      update(row,"kind","pdf");
      update(row,"pdfFile",value.file);
      update(row,"pdfHash",value.pdfHash);
      update(row,"pdfBytes",value.pdfBytes);
      update(row,"pdfChunks",Math.ceil(value.pdfBytes/(192*1024)));
    }else if(["sheet","slides","link","google"].includes(value.kind)){
      if(!row.has("body"))row.set("body",new Y.Text());
      update(row,"kind",value.kind);
      if(value.kind==="sheet"){
        update(row,"rows",value.rows);
        update(row,"cols",value.headings.length);
        update(row,"order39",value.order);
        value.headings.forEach((heading,i)=>update(row,"heading"+i,heading));
        for(const key of row.keys())if(key.startsWith("cell/")&&!Object.hasOwn(value.cells,key.slice(5)))row.delete(key);
        for(const [address,cell] of Object.entries(value.cells))update(row,"cell/"+address,cell);
      }else if(value.kind==="slides"){
        update(row,"rows",value.slides.length);
        value.slides.forEach((slide,i)=>{
          update(row,"slideTitle"+i,slide.title);
          update(row,"slideBody"+i,slide.body);
        });
      }else update(row,"url",value.url);
    }else{
      if(!row.has("body"))row.set("body",new Y.Text());
      writeDocument(row.get("body") as Y.Text,value.body);
    }
  }
  loadClips(doc,materials);
}
