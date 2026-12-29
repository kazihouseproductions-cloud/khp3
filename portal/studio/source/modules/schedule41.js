export const minutes41=s=>Math.max(1,Math.round(+s.shootMinutes||60))
export const clock41=n=>((Math.floor(n/60)%12)||12)+':'+String(n%60).padStart(2,'0')+(n%1440<720?'a':'p')
export const ordered41=shots=>[...shots].sort((a,b)=>(a.shootOrder||Infinity)-(b.shootOrder||Infinity))
export function place41(shots,id,at,day,minutes){
 const source=shots.find(s=>s.id===id)
 if(!source)return null
 const item={...source,shootStart:at,shootDay:at==null?'':day,shootMinutes:minutes??minutes41(source)}
 if(at!=null&&(at<0||at+minutes41(item)>1440))return null
 const next=shots.map(s=>s.id===id?item:s)
 const order=ordered41(next).sort((a,b)=>a.shootStart==null?Number(b.shootStart!=null):b.shootStart==null?-1:a.shootDay.localeCompare(b.shootDay)||a.shootStart-b.shootStart)
 return next.map(s=>({...s,shootOrder:order.indexOf(s)+1}))
}

export function conflicts42(shots,s){
 return s.shootStart==null?[]:shots.filter(t=>t.id!==s.id&&t.shootDay===s.shootDay&&t.shootStart!=null&&t.shootStart<s.shootStart+minutes41(s)&&s.shootStart<t.shootStart+minutes41(t))
}

// A panel booking leaves its shot's main call time intact.
export function bookings45(shots){
 return shots.flatMap(s=>[s,...s.panels?.flatMap((p,i)=>p.call45?[{...s,...p.call45,id:p.id,parent45:s.id,letter:String.fromCharCode(65+i)}]:[])||[]]).filter(s=>s.shootDay&&s.shootStart!=null)
}
export function book45(shots,selection,day,at){
 let next=shots,minute=at
 const {kind,ids}=selection
 for(const s of shots){
  if(kind==='panel'){
   for(const p of s.panels||[])if(ids.includes(p.id)){
    const n=p.call45?.shootMinutes||Math.max(1,Math.ceil(minutes41(s)/s.panels.length))
    if(minute!=null&&minute+n>1440)return null
    const call45=minute==null?null:{shootDay:day,shootStart:minute,shootMinutes:n}
    next=next.map(a=>a.id!==s.id?a:{...a,panels:a.panels.map(b=>b.id===p.id?{...b,call45}:b)})
    if(minute!=null)minute+=n
   }
  }else if(ids.includes(kind==='scene'?s.scene:s.id)){
   next=place41(next,s.id,minute,day)
   if(!next)return null
   if(minute!=null)minute+=minutes41(s)
  }
 }
 return next
}
