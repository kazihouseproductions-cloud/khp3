import type {Project,Clip} from "../project/types"
const primary=(p:Project)=>p.clips.filter(c=>c.layerId==="parent").sort((a,b)=>a.start-b.start)
const pin=(c:Clip)=>Math.min(Math.max(0,c.anchorOffset||0),Math.max(0,c.length-.001))
function atPoint(bases:Clip[],at:number){
 return bases.find(b=>at>=b.start&&at<b.start+b.length)??bases.findLast(b=>b.start<=at)??bases[0]
}
export function lower(project:Project,c:Clip){
 if(c.layerId==="parent")return
 return atPoint(primary(project),c.start+pin(c))
}
// Keep deliberate empty shots. Empty intervals on the primary storyline close.
export function follow(before:Project,next:Project){
 const previous=new Map(before.clips.map(c=>[c.id,c]))
 const bases=primary(next),oldBases=primary(before)
 if(!bases.length){
  if(next.clips.length)throw Error("Place a shot or blank on Timeline 1 first.")
  return
 }
 next.allowOverlap=true
 for(const l of next.layers)if(l.id!=='parent')l.independent=true
 const same=before.activeSequenceId===next.activeSequenceId
 let end=0
 for(const b of bases){
  if(Math.abs(b.start-end)>.0001&&next.layers.find(l=>l.id==="parent")?.locked)throw Error("Unlock Timeline 1 to close the space.")
  b.start=end;end+=b.length
 }
 const current=new Map(bases.map(b=>[b.id,b]))
 for(const c of next.clips){
  if(c.layerId==="parent")continue
  c.parentId=null
  const old=same&&previous.get(c.id)
  let start=c.start
  if(old&&old.layerId===c.layerId&&old.anchorOffset===c.anchorOffset){
   const from=atPoint(oldBases,old.start+pin(old))
   const to=from&&current.get(from.id)
   if(to&&from&&old.start===start&&(to.start!==from.start||to.length!==from.length)){
    const offset=Math.max(0,Math.min(to.length-.001,old.start+pin(old)-from.start))
    start=to.start+offset-pin(c)
    if(start<0)c.anchorOffset=Math.max(0,pin(c)+start)
   }
  }
  start=Math.min(Math.max(0,start),Math.max(0,end-.001))
  if(start+pin(c)>=end)c.anchorOffset=Math.max(0,end-.001-start)
  if(old&&Math.abs(start-old.start)>.0001&&next.layers.find(l=>l.id===c.layerId)?.locked)throw Error("Unlock the connected track first.")
  c.start=start
  c.baseShotId=atPoint(bases,start+pin(c)).id
 }
 for(const f of next.feedback||[]){
  const c=next.clips.find(c=>c.id===f.clipId)
  if(c&&f.versionId===c.active&&Number.isFinite(f.sourceTime))f.timelineTime=c.start+(f.sourceTime-c.offset)/(c.speed||1)
 }
}
