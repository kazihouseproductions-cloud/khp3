import * as Y from "yjs";
import {clipsOf, referenceSource} from "../../studio/source/modules/writer/app/documentReferenceClips";
import {treatmentScenes} from "../../studio/source/modules/writer/app/treatments";
import {cleanFields} from "./writing-plan.mjs";

const name="documentReferenceClips";
const bindings=(doc:Y.Doc)=>doc.getMap<boolean>("documentClipItemLinks");
function sourceText(doc:Y.Doc,clip:any) {
  const source=referenceSource(doc,clip.sourceId);
  const row=source&&clip.section?treatmentScenes(source)?.get(clip.section):source;
  const text=clip.field&&row?.get(clip.field);
  if(text instanceof Y.Text)return text;
}

// Yjs anchors only identify positions in one live instance. Keep offsets
// alongside the original quote so a removed source remains readable.
export function readClips(doc:Y.Doc,result:Record<string,any>){
  const clips=clipsOf(doc);
  if(!clips.size)return;
  const items=new Map<string,string[]>();
  for(const key of bindings(doc).keys()){
    const [id,asset]=JSON.parse(key);
    if(!items.has(id))items.set(id,[]);
    items.get(id)!.push(asset);
  }
  const values=Object.fromEntries(Array.from(clips,([id,{startAnchor,endAnchor,...clip}])=>{
    const value:any={...clip,owners:(items.get(id)||[]).sort()};
    const text=sourceText(doc,clip);
    if(text&&startAnchor&&endAnchor){
      const from=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(startAnchor),doc);
      const to=Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(endAnchor),doc);
      if(from?.type===text&&to?.type===text&&from.index<to.index){
        value.start=from.index;
        value.end=to.index;
      }
    }
    return [id,value];
  }));
  result["catalog/"+name]={kind:"catalog",name,values};
}

export function loadClips(doc:Y.Doc,materials:Record<string,any>){
  const clips=clipsOf(doc),links=bindings(doc);
  links.clear();clips.clear();
  for(const [id,raw] of Object.entries(materials["catalog/"+name]?.values||{})){
    const {owners,start,end,...clip}=cleanFields(raw);
    const text=sourceText(doc,clip);
    if(text&&start!=null&&end!=null&&end<=text.length){
      clip.startAnchor=Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,start));
      clip.endAnchor=Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text,end,-1));
    }
    clips.set(id,clip);
    for(const owner of owners)links.set(JSON.stringify([id,owner]),true);
  }
}
