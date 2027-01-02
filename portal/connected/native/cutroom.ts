import * as Y from "yjs";
import {loadMaterials,loadScriptInfo,readMaterials,scriptEntries} from "./materials";
import {blocksOf,makeBlock,slotsOf} from "../../studio/source/modules/writer/app/model";
import {documentContent,writeDocument} from "../../studio/source/modules/writer/app/documentRichText";
import {addReference,referencesOf} from "../../studio/source/modules/writer/app/treatments";
import {bindProduction,loadCatalog} from "./catalog";
import {bindWriter,savedOrigin} from "./board";

export function hydrateBlocks(doc:Y.Doc,entries:any[],materials:any){
  const blocks=blocksOf(doc);
  const order=slotsOf(doc);
  if (order.length)order.delete(0,order.length);
  for(const block of blocks.toArray())if(block.has("orderToken"))block.delete("orderToken");
  // Keep existing Y.Text instances alive across remote keystrokes.
  let i=0;
  for(const row of entries){
    if (i===blocks.length || blocks.get(i).get("id")!==row.id) {
      const index=blocks.toArray().findIndex((b,n)=>n>i&&b.get("id")===row.id);
      if(index!==-1)blocks.delete(i,index-i);
      else blocks.insert(i,[makeBlock(row.type,row.text,row.id)]);
    }
    const current=blocks.get(i++);
    if (current.get("type")!==row.type) current.set("type",row.type);
    if (!!current.get("pageBreak")!==!!row.pageBreak) current.set("pageBreak",!!row.pageBreak);
    writeDocument(current.get("text") as Y.Text,[{
      runs:row.runs?.length ? row.runs : [{insert:row.text}],
    }]);
  }
  if(blocks.length>i) blocks.delete(i,blocks.length-i);
  loadScriptInfo(doc,entries);
  loadCatalog(doc,materials,true);
}

export function openWriting(doc:Y.Doc,q:any) {
  const script=q.mode==="script", word=q.mode==="word";
  const key=script?"":addReference(doc,q.title+" · "+(word?"Word":"Slides"));
  const reference=referencesOf(doc).get(key);
  if (reference) {
    reference.set("kind",q.mode);
    doc.getMap("starter42").set(q.mode,key);
  }
  const ids:string[]=[];
  const identify=(i:number) => ids[i] ||= crypto.randomUUID();
  const load=(_:Y.Doc,{entries,materials}:any) => doc.transact(()=>{
    loadMaterials(doc,q.title,materials,key);

    ids.splice(0,ids.length,...entries.map(r=>r.id));
    if(script){
      hydrateBlocks(doc,entries,materials);
    }else if(word) {
      writeDocument(reference!.get("body") as Y.Text,entries.map(row=>({
        runs:row.runs,align:row.align||undefined,list:row.list||undefined,
      })));
    }else{
      reference!.set("rows",entries.length);
      entries.forEach((r,i)=>{
        reference!.set("slideTitle"+i,r.title);
        reference!.set("slideBody"+i,r.body);
      });
    }
  },savedOrigin);
  function readEntries() {
    if(script)return scriptEntries(doc);
    if(word) return documentContent(reference!.get("body") as Y.Text).map((p,i)=>({
      kind:"paragraph",id:identify(i),...p,
    }));
    return Array.from({length:Number(reference!.get("rows"))||1},(_,i)=>({
      kind:"slide",id:identify(i),title:reference!.get("slideTitle"+i)||"",body:reference!.get("slideBody"+i)||"",
    }));
  }
  const read=()=>({entries:readEntries(),materials:readMaterials(doc,q.title,key)});
  q.importScreenplay=(title:string,source:Y.Doc)=>q.copyStudio71(title,source===doc?null:{
    format:"script/1",entries:scriptEntries(source),materials:readMaterials(source,title,"",false),
  });
  if(script)bindProduction(doc,q);
  load(doc,q.read());
  window.boardOpen=()=>bindWriter(doc,q,load,read);
}
