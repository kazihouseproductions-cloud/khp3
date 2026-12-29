export const letterColor=i=>['#13824d','#c63b47','#296ccd','#9045bb','#ae5c05','#148584'][i%6]
export const shotColor=i=>'hsl('+((i*137.508+203)%360)+' 59% 36%)'
export function planPage(count,land,cols,gap,detail,one){
 const w=land?1080:760,h=land?760:1080
 const space=h-73
 const room=c=>((w-44-(c-1)*gap)/c-14)*9/16+35+detail
 const capacity=c=>Math.max(1,Math.floor((space+gap)/(room(c)+gap)))
 if(one){cols=1;while(cols<Math.ceil(Math.sqrt(count)*2+1)&&cols*capacity(cols)<count)cols++}
 const rows=one?Math.max(1,Math.ceil(count/cols)):capacity(cols)
 return {rows,cols,w,h}
}
export function selected40(shots,sel){
 const chosen=new Set(sel.ids)
 return shots.flatMap(s=>sel.kind==='panel'?s.panels.filter(p=>chosen.has(p.id)).map(p=>p.id):
 chosen.has(sel.kind==='shot'?s.id:s.scene)?s.panels.map(p=>p.id):[])
}
export function resize40(shots,keys,delta,fps){
 const panels=shots.flatMap(s=>s.panels).filter(p=>keys.includes(p.id))
 const lengths=panels.map(p=>Math.max(1,Math.round(p.duration*fps)))
 const sum=lengths.reduce((n,v)=>n+v,0),target=Math.max(panels.length,sum+delta)
 let at=0,total=0
 const times=new Map()
 panels.forEach((p,i)=>{
  at+=lengths[i]
  const end=Math.min(target-(panels.length-1-i),Math.max(total+1,Math.round(at*target/sum)))
  times.set(p.id,(end-total)/fps);total=end
 })
 return shots.map(s=>({...s,panels:s.panels.map(p=>times.has(p.id)?{...p,duration:times.get(p.id)}:p)}))
}
export function reorder40(list,sel,to,panel,after){
 const moving=s=>sel.ids.includes(sel.kind==='scene'?s.scene:s.id)
 const dest=list.find(s=>s.id===to)
 if(!dest)return list
 if(sel.kind==='panel'){
  const parts=list.flatMap(s=>s.panels.filter(moving))
  if(parts.some(p=>p.id===panel))return list
  return list.map(s=>{
   const a=s.panels.filter(p=>!moving(p))
   if(s===dest)a.splice(panel?a.findIndex(p=>p.id===panel)+Number(after):a.length,0,...parts)
   return {...s,panels:a}
  }).filter(s=>s.panels.length)
 }
 if(moving(dest))return list
 const rest=list.filter(s=>!moving(s)),block=list.filter(moving)
 if(sel.kind==='shot'){
  rest.splice(rest.indexOf(dest)+Number(after),0,...block.map(s=>s.scene===dest.scene?s:{...s,scene:dest.scene,sceneId:dest.sceneId,heading:dest.heading,location:dest.location}))
 }else rest.splice(after?rest.findLastIndex(s=>s.scene===dest.scene)+1:rest.findIndex(s=>s.scene===dest.scene),0,...block)
 return rest
}
