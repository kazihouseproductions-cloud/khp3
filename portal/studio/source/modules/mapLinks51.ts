// Shared between planning coverage and the storyboard.
export const sceneKey51=s=>s.sceneId?'id/'+s.sceneId:'number/'+String(s.scene)
export function mapKey51(s){return 'scene51/'+sceneKey51(s)}
export function linked51(s,fields){
 const row={...s,...fields}
 const notes=String(s.cameraNotes||'').split(/,\s*/).filter(Boolean)
 for(const [k,prefix] of [['angle42','Angle '],['zone50','Zone ']]){
  if(!(k in fields))continue
  const prev=k==='zone50'?(s.zone50||(s.angle42?.kind==='zone'?s.angle42:null)):s.angle42
  if(prev){const index=notes.indexOf(prefix+prev.name);if(index!==-1)notes.splice(index,1)}
  if(fields[k]&&!notes.includes(prefix+fields[k].name))notes.push(prefix+fields[k].name)
 }
 row.cameraNotes=notes.join(', ')
 return row
}
export function apply51(data,shot,fields,whole=false){
 const key=sceneKey51(shot)
 const next={...data,shots:data.shots.map(t=>(whole?sceneKey51(t)===key:t.id===shot.id)?linked51(t,{...fields,mapped51:true}):t)}
 if(whole)next.defaultMaps51={...data.defaultMaps51,[key]:{...data.defaultMaps51?.[key],...fields}}
 return next
}
export function inherit51(data){
 if(!data.defaultMaps51)return data
 return {...data,shots:data.shots.map(t=>{
  if(t.mapped51)return t
  const fields=data.defaultMaps51[sceneKey51(t)]
  return fields?linked51(t,{...fields,mapped51:true}):t
 })}
}
export function writePlan51(data,key,plan){
 return {...data,scenePlans51:{...data.scenePlans51,[key]:plan}}
}
export function otherShots51(shots,current,id){
 return shots.filter(s=>s.id!==current&&s.angle42?.id===id).map(s=>s.scene+'-'+s.shotCode)
}
