// Keep source-relative sound positions when adjacent shots become one.
export function remapSound(board,shots){
 if(!board.sounds39?.length)return board.sounds39
 const ids=new Set(shots.map(s=>s.id))
 return board.sounds39.map(track=>{
  if(ids.has(track.anchor))return track
  const original=board.shots.find(s=>s.id===track.anchor||s.editClip===track.anchor)
  const key=original?.panels[0]?.id
  const destination=key&&shots.find(s=>s.panels.some(p=>p.id===key))
  if(!destination)return track
  const before=destination.panels.slice(0,destination.panels.findIndex(p=>p.id===key))
  return {...track,anchor:destination.id,pin:(track.pin||0)+before.reduce((t,p)=>t+Number(p.duration),0)}
 })
}
