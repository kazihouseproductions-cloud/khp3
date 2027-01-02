// Shared by the original Studio host and the authenticated project editor.
export function syncCoverage(board,script){
 if(!script?.rows?.length||!board.shots.some(s=>s.follow71))return board
 const rows=script.rows,index=new Map(rows.map((r,i)=>[r.id,i]))
 let changed=false
 const shots=board.shots.map(s=>{
  if(!s.follow71||!s.passages?.length)return s
  const marks=s.passages.filter(m=>index.has(m.id))
  if(!marks.length)return s
  const first=marks[0],last=marks.at(-1),start=index.get(first.id),end=index.get(last.id)
  if(start>end)return s
  function boundary(m,right){
   const text=rows[index.get(m.id)].text,old=m.source71
   let pos=right?m.end:m.start
   if(old==null){
    const found=m.text?text.indexOf(m.text): -1
    if(found>=0&&text.slice(m.start,m.end)!==m.text)pos=found+(right?m.text.length:0)
   }else if(text!==old){
    let a=0,b=0,n=Math.min(text.length,old.length)
    while(a<n&&old[a]===text[a])a++
    while(b<n-a&&old[old.length-1-b]===text[text.length-1-b])b++
    if(pos>old.length-b||pos===old.length-b&&(right||pos>a))pos+=text.length-old.length
    else if(pos>a)pos=right?text.length-b:a
   }
   return Math.min(text.length,Math.max(0,pos))
  }
  const passages=[],action=[],dialogue=[],cast=[]
  let speaker='',heading=''
  for(let j=start-1;j>=0;j--){
   if(!speaker&&rows[j].type==='Character')speaker=rows[j].text
   if(rows[j].type==='Scene Heading'){heading=rows[j].text;break}
  }
  for(let j=start;j<=end;j++){
   const r=rows[j],lo=j===start?boundary(first,false):0,hi=j===end?boundary(last,true):r.text.length
   if(r.type==='Scene Heading'&&j>start)break
   const text=r.text.slice(lo,hi)
   passages.push({id:r.id,start:lo,end:Math.max(lo,hi),text,source71:r.text})
   if(r.type==='Character')speaker=r.text
   if(!text.trim())continue
   if(r.type==='Action')action.push(text)
   if(['Dialogue','Parenthetical','Character'].includes(r.type)&&speaker)cast.push(speaker)
   if(r.type==='Dialogue')dialogue.push([speaker,text].filter(Boolean).join(': '))
  }
  const keys=new Set((script.scriptTags||[]).filter(t=>passages.some(m=>m.id===t.blockId&&t.start<m.end&&t.end>m.start)).map(t=>t.key))
  const refs=(script.items||[]).filter(i=>!['Notes','Scenes'].includes(i.category)&&(keys.has(i.assetKey)||i.anchors?.includes(s.sceneId)||i.anchor===s.sceneId&&s.sceneId))
  const src={tags:[...new Set([...refs.map(i=>i.name),...cast])],characters:[...new Set([...refs.filter(i=>i.category==='Cast').map(i=>i.name),...cast])],tagKeys:refs.map(i=>i.assetKey).filter(Boolean)}
  const next={...s,passages,action:action.join('\n'),dialogue:dialogue.join('\n'),derived71:src}
  if(heading&&s.location===s.heading){next.heading=heading;next.location=heading}
  if(s.description&&[s.passages[0].text,s.action,s.action?.split('\n')[0]].includes(s.description))next.description=s.description===s.action?next.action:passages[0].text
  for(const k of Object.keys(src)){
   const old=s.derived71?.[k]||[]
   next[k]=[...new Set([...(s[k]||[]).filter(x=>!old.includes(x)),...src[k].filter(x=>!s.excluded?.includes(k==='tagKeys'?refs.find(i=>i.assetKey===x)?.name:x))])]
  }
  if(JSON.stringify(next)===JSON.stringify(s))return s
  changed=true
  return next
 })
 return changed?{...board,shots}:board
}
