import {picture,version} from "./media.mjs";
import {storePlan,restorePlan} from "./story-plan.mjs";
import {loadPlan,readPlan} from "./location-plans.mjs";
import * as Y from "yjs";
import {orderedBlocks} from "../../studio/source/modules/writer/app/model";
import {visualInventory} from "../../studio/source/modules/writer/app/visualAssets";
import {translationText} from "../../studio/source/modules/writer/app/languageVersions";
import {cleanFields} from "./writing-plan.mjs";

// Only named production controls with typed server counterparts cross the room.
import {tables} from "./catalog-names.mjs";
const selectionTables=new Set(["propMentions","ignoredSpellingOccurrences","artworkBindings"]);
const field=(doc:Y.Doc,id:string,language?:string):Y.Text|undefined=>
  language ? translationText(doc,id,language) : orderedBlocks(doc).find(b=>b.get("id")===id)?.get("text");

function selection(doc:Y.Doc,a:any){
  if(!a?.from||!a.to)return;
  const start=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(a.from),doc);
  const end=Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(a.to),doc);
  if(!start||!end||start.type!==end.type||start.type!==field(doc,a.blockId,a.language)||start.index>=end.index)return;
  return {start:start.index,end:end.index,quote:a.quote,language:a.language,asset:a.asset,blockId:a.blockId};
}

function rebuild(doc:Y.Doc,a:any){
  if(!a)return;
  const {start,end,...mark}=a;
  const text=field(doc,a.blockId,a.language);
  if(!text||start>=end||end>text.length)return;
  return {...mark,from:Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text,start,0)),
    to:Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text,end,-1))};
}

export function translations(doc:Y.Doc,id:string){
  const values:Record<string,string>={};
  for(const code of doc.getMap("languageVersions").keys()){
    const text=translationText(doc,id,code);
    if(text?.length)values[code]=text.toString();
  }
  return Object.keys(values).length?values:undefined;
}
export function loadTranslations(doc:Y.Doc,id:string,values:Record<string,string>={}){
  for(const code of new Set([...doc.getMap("languageVersions").keys(),...Object.keys(values)])){
    const value=values[code]||"";
    const target=translationText(doc,id,code,!!value);
    if(target&&target.toString()!==value){
      if(target.length)target.delete(0,target.length);
      if(value)target.insert(0,value);
    }
  }
}

function readValue(doc:Y.Doc,name:string,v:any){
  if(name==="planningDrafts"||name==="isolatedCoverage38")return storePlan(v);
  if(name==="picture59"){
    const {src,...rest}=v;
    return {...rest,image:src?version(src):undefined};
  }
  if(name==="plans42")return readPlan(v);
  if(name==="artSections59")return {groups:v.map(({name,files}:any)=>({name,
    files:files.map(({src,video,id,name,at}:any)=>({...version(src),media:video?"video":"image",id,name,at})),
  }))};
  if(name==="artworkBindings")return {...v,anchors:v.anchors.map((a:any)=>selection(doc,a)).filter(Boolean)};
  return selectionTables.has(name)?selection(doc,v):v;
}

function loadValue(doc:Y.Doc,name:string,v:any){
  if(name==="planningDrafts"||name==="isolatedCoverage38")return cleanFields(restorePlan(v));
  if(name==="picture59"){
    const {image,...rest}=v;
    return {...rest,src:image?picture(image):""};
  }
  if(name==="plans42")return cleanFields(loadPlan(v));
  if(name==="artSections59")return v.groups.map(({name,files}:any)=>({name,
    files:files.map((f:any)=>({src:picture(f),id:f.id,name:f.name,at:f.at,video:f.media==="video"})),
  }));
  if(name==="artworkBindings")return {...v,anchors:v.anchors.map((a:any)=>rebuild(doc,a)).filter(Boolean)};
  return selectionTables.has(name)?rebuild(doc,v):v;
}

export function readCatalog(doc:Y.Doc,result:Record<string,any>){
  for(const name of tables){
    if(name==="documentReferenceClips")continue;
    const entries=doc.getMap(name);
    if(!entries.size)continue;
    const values=cleanFields(Object.fromEntries([...entries].map(([k,v])=>[k,readValue(doc,name,v)])));
    if(Object.keys(values).length)result["catalog/"+name]={kind:"catalog",name,values};
  }
  const tags=doc.getArray<Y.Map<any>>("breakdownTags").toArray().map(t=>({
    id:t.get("id"),sceneId:t.get("sceneId"),category:t.get("category"),name:t.get("name"),
    blockId:t.get("blockId"),anchor:selection(doc,t.get("anchor")),
  }));
  if(tags.length)result.breakdown={kind:"breakdown",tags};
  for(const [id,value] of doc.getMap<any>("productionSources"))result[id]=value;
}

export function loadCatalog(doc:Y.Doc,materials:Record<string,any>={},anchors=false){
  for(const name of tables){
    if(name==="documentReferenceClips"||selectionTables.has(name)!==anchors)continue;
    const entries=doc.getMap<any>(name);
    const values=cleanFields(materials["catalog/"+name]?.values||{});
    for(const key of [...entries.keys()])if(!Object.hasOwn(values,key))entries.delete(key);
    for(const [key,value] of Object.entries(values)){
      const item=loadValue(doc,name,value);
      if(item==null)entries.delete(key);
      else if(JSON.stringify(entries.get(key))!==JSON.stringify(item))entries.set(key,item);
    }
  }
  if(!anchors){
    const sources=doc.getMap("productionSources");
    sources.clear();
    for(const [id,value] of Object.entries(materials))if(value?.kind==="item")sources.set(id,cleanFields(value));
    return;
  }
  const tags=doc.getArray<Y.Map<any>>("breakdownTags");
  if(tags.length)tags.delete(0,tags.length);
  for(const {anchor,...data} of materials.breakdown?.tags||[]){
    const tag=new Y.Map<any>();
    for(const [key,value] of Object.entries(cleanFields(data)))tag.set(key,value);
    const range=rebuild(doc,anchor);
    if(range)tag.set("anchor",range);
    tags.push([tag]);
  }
}

// Allocate a source only when this item needs a work link. No task or
// permission is implied by a department name or an assignment cell.
export function bindProduction(doc:Y.Doc,q:any){
  const reels=doc.getMap<any>("productionReels");
  q.reelEntry=(key:string)=>[...reels].find(([,r])=>r.key===key);
  q.setReel=(key:string,patch:any)=>{
    const [id,current]=q.reelEntry(key)||[crypto.randomUUID(),{kind:"reel",key,width:1280,fit:"Fit",seconds:3}];
    reels.set(id,cleanFields({...current,...patch}));
  };
  const sources=doc.getMap<any>("productionSources");
  q.productionItem=(key:string)=>visualInventory(doc).items.get(key);
  q.pinPictureTask=(row:any)=>{
    if(!row.id||!row.name?.trim()||q.view)throw Error("Name the selected picture box.");
    // Picture59 creates the sheet rows in this same Yjs transaction. The
    // visual inventory will refresh only after the transaction completes.
    const key=row.taskOnly60?"picture59/"+row.id:row.key;
    if(!key)throw Error("Choose a production item for each box.");
    const [id]=[...sources].find(([,v])=>v.key===key)||[crypto.randomUUID()];
    sources.set(id,{kind:"item",key,label:row.name.trim(),department:row.dept||"Picture"});
    return id;
  };
  q.pinItem=(key:string)=>{
    const item=q.productionItem(key);
    if(!item||q.view)throw Error("Choose an editable breakdown item.");
    if(item.category==="Scene")return item.id;
    const [id]=[...sources].find(([,v])=>v.key===key)||[crypto.randomUUID()];
    const next={kind:"item",key,label:item.name,department:item.category};
    const prior=sources.get(id);
    if(prior?.label!==item.name||prior?.department!==item.category)sources.set(id,next);
    return id;
  };
}
