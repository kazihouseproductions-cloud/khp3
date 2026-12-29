import type {Project} from "../project/types.ts";
import {timelineDraft,commitTimelineDraft,overwriteInterval,frame,end,rippleInsertInterval,checkTracks} from "./timelineEdits.ts";
import {nextShotName} from "./shotNaming.ts";
import {readClipSpec,writeClipSpec} from "../project/clipSpecs.ts";
export function copyShots(p:Project,ids:string[],cut=false){
 const owners=new Set(p.clips.filter(c=>ids.includes(c.id)).map(c=>c.parentId??c.id));
 const clips=p.clips.filter(c=>owners.has(c.parentId??c.id)).sort((a,b)=>a.start-b.start);
 return structuredClone(clips.map(c=>({c,notes:cut?p.feedback.filter(f=>f.clipId===c.id):[],spec:readClipSpec(p,c.id),details:p.shotDetails?.[c.id]??p.shots[c.name]??{}})));
}
export function pasteShots(project:Project,items:ReturnType<typeof copyShots>,time:number,author:string,magnetic:boolean){
 const p=timelineDraft(project);
 const start=frame(time),from=items[0].c.start,duration=frame(Math.max(...items.map(({c})=>end(c)))-from);
 const ids=new Map(items.map(({c})=>[c.id,crypto.randomUUID() as string]));
 const copies=items.map(({c})=>({...structuredClone(c),start:frame(start+c.start-from),edited:Date.now(),editor:author,id:ids.get(c.id)!,parentId:c.parentId?ids.get(c.parentId)!:null}));
 for(const c of copies){
   const lane=p.layers.find(l=>l.id===c.layerId);
   if(!lane||lane.locked)throw Error("The destination layer is missing or locked.");
   if(!magnetic)overwriteInterval(p,c.layerId,c.start,end(c),author);
 }
 if(magnetic)for(const lane of new Set(copies.filter(c=>!c.parentId).map(c=>c.layerId)))rippleInsertInterval(p,lane,start,duration,author);
 const names=new Map<string,string>();
 for(const c of copies.filter(c=>!c.parentId)){
   c.name=nextShotName(p,c.name);names.set(c.id,c.name);p.clips.push(c);p.shots[c.name]={};
 }
 copies.forEach((c,i)=>{
   for(const f of items[i].notes)p.feedback.push({...f,id:p.feedback.some(o=>o.id===f.id)?crypto.randomUUID():f.id,clipId:c.id,timelineTime:frame(c.start+(f.timelineTime??items[i].c.start)-items[i].c.start)});
   if(c.parentId){c.name=names.get(c.parentId)!;p.clips.push(c)}
   (p.shotDetails??={})[c.id]={...items[i].details};writeClipSpec(p,c.id,items[i].spec);
 });checkTracks(p);commitTimelineDraft(project,p);return copies.map(c=>c.id);
}
