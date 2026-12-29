// Resolve a single picture per tagged item. Explicit shot tags take priority over scene defaults.
export function composition37(art,shot,options){
 const groups=[[],[],[]],seen=new Set()
 const tags=new Set((shot.tags||[]).map(v=>v.trim().toLowerCase()))
 const mentioned=[shot.description,shot.dialogue,shot.action,shot.location].filter(Boolean).join(' ').toLowerCase()
 const priority=a=>tags.has(a.name.toLowerCase())?3:mentioned.includes(a.name.toLowerCase())?2:a.here?1:0
 for(const a of [...art].sort((a,b)=>priority(b)-priority(a))){
  if(!priority(a)||!a.url||seen.has(a.name)||shot.excluded?.includes(a.name))continue
  const k=/location|background|set design|environment|backdrop/i.test(a.category)?0:/cast|character/i.test(a.category)?1:/prop/i.test(a.category)?2:-1
  if(k<0||!options.includes(['Background','Characters','Props'][k])||(!k&&groups[0].length))continue
  groups[k].push(a);seen.add(a.name)
 }
 const camera=options.includes('Camera')?String(shot.camera):''
 const close=/Close-up|\bCU\b/i.test(camera),medium=/Medium|OTS|Over the shoulder|\bM\b/i.test(camera)
 return groups.flatMap((group,k)=>group.map((asset,i)=>({
  asset,back:k===0,scale:k===0?1:k===2?.23:close?1.85:medium?1.18:.73,
  x:(i+1)/(group.length+1)-.5,
  y:k===0?0:k===2?.31:(close?.48:medium?.17:.06)+(/High angle|\bHI\b/i.test(camera)?.08:/Low angle|\bLO\b/i.test(camera)?-.08:0)
 })))
}
