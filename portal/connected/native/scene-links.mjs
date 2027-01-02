// An explicitly linked shot belongs to its screenplay, including after
// reordering. Only unlinked, numbered shots can use the positional fallback.
const number=value=>String(value??"").trim().replace(/^0+(?=\d)/,"").toUpperCase();
const scenes=entries=>(entries||[]).filter(e=>e.type==="Scene Heading");
const label=(row,i)=>number(row.info?.sceneNumber||i+1);

export function sceneBoard(board,entries) {
  if(!board)return {shots:[]};
  const rows=scenes(entries);
  const byLabel=new Map();
  rows.forEach((row,i)=>{
    const key=label(row,i);
    byLabel.set(key,byLabel.has(key)?null:row.id);
  });
  return {...board,shots:board.shots.map(shot=>{
    if(shot.sceneId)return shot;
    const sceneId=byLabel.get(number(shot.scene));
    return sceneId?{...shot,sceneId}:shot;
  })};
}

export function sceneShots(links,entries,id,display,board){
  const rows=scenes(entries),index=rows.findIndex(e=>e.id===id);
  if(index<0)return [];
  const linked=board?.shots.filter(s=>s.sceneId===id)||[];
  const names=new Set(linked.flatMap(s=>[s.name,s.originalName,s.scene+"_"+s.shotCode]).filter(Boolean));
  const keys=new Set(linked.map(s=>number(s.scene)));
  if(!keys.size)keys.add(number(display)||label(rows[index],index));
  return links.filter(s=>names.has(s.name)||keys.has(number(s.scene)));
}

export function shotRange(rows,active){
  const candidates=rows.filter(row=>row.url);
  const sequence=candidates.find(s=>s.sequenceId===active)?.sequenceId??candidates[0]?.sequenceId;
  const clips=candidates.filter(s=>s.sequenceId===sequence).sort((a,b)=>a.start-b.start);
  if(!clips.length)return null;
  const {id,start}=clips[0];
  return {id,at:start,rangeStart:start,rangeEnd:Math.max(...clips.map(s=>s.start+s.length))};
}
