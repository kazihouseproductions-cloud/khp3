import React,{useState} from 'react'
export function AssetTags({items,s,patch,open,apply,load}){
 const [mode60,edit60]=useState('')
 const [term,type]=useState(''),[slot,focus]=useState('Props')
 const names=[...new Set([...(s.tags||[]),...(s.characters||[])])],meta=s.categories41||{}
 function category(n){
  const c=items.find(i=>i.name===n)?.category||''
  return meta[n]||(/cast|character/i.test(c)||s.characters?.includes(n)?'Cast':/location|background/i.test(c)?'Locations':'Props')
 }
 function add(n,k,asset=items.find(i=>i.name===n)){
  n=n.trim();if(!n)return
  const others=(s.characters||[]).filter(a=>a!==n)
  apply(n,s,{excluded:(s.excluded||[]).filter(x=>x!==n),categories41:{...meta,[n]:k},characters:k==='Cast'?[...others,n]:others,origins41:{...s.origins41,[n]:asset?.project41}},asset)
  type('')
 }
 function remove(n){patch({excluded:[...new Set([...(s.excluded||[]),n])],tags:(s.tags||[]).filter(v=>v!==n),characters:(s.characters||[]).filter(v=>v!==n),tagKeys:(s.tagKeys||[]).filter(k=>!items.some(a=>a.assetKey===k&&a.name===n))})}
 return <section className="assets41"><strong>Asset tags</strong>{['Cast','Locations','Props'].map(k=><div key={k} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.getData('text/x-story-tag'),k)}}>
 <small>{k}</small>{names.filter(n=>category(n)===k).map((n,i)=><span key={n}>{i?", ":""}<button onClick={()=>open(n)}>{n}</button><button aria-label={'Remove '+n} onClick={()=>remove(n)}>×</button></span>)}{['＋','⌕'].map(v=><button key={v} title={(v==='＋'?'Add ':'Find ')+k} onClick={()=>{load();focus(k);type('');edit60(v)}}>{v}</button>)}
 {slot===k&&mode60&&<input autoFocus onBlur={()=>setTimeout(()=>edit60(''),200)} aria-label={'Find '+k} placeholder={mode60==='＋'?'New item · Enter':'Search items'} value={slot===k?term:''} onFocus={()=>{load();focus(k);type('')}} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(['Enter',','].includes(e.key)){e.preventDefault();const hit=mode60!=="＋"&&items.find(a=>a.name.toLowerCase().startsWith(term.trim().toLowerCase()));if(term.trim())add(hit?.name||term,k,hit||undefined)}}}/>}
 {mode60==="⌕"&&slot===k&&term&&items.filter(a=>(a.name+' '+a.project41).toLowerCase().includes(term.toLowerCase())).slice(0,8).map((a,i)=><button className="result41" key={i} onClick={()=>add(a.name,k,a)}>{a.name} · {a.project41}</button>)}
 </div>)}</section>
}
export function Mood41({cards,positions={},save,insert,upload,items,locked}){
 const [draft,set]=useState({})
 return <div className="mood41" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!locked)upload([...e.dataTransfer.files])}}><small>Drop images · Drag to arrange</small>
 {cards.map((a,i)=>{const key=a.id||a.key||i,pos=draft[key]||positions[key]||{x:8+i%2*99,y:36+Math.floor(i/2)*120},url=a.image||items.find(t=>t.assetKey===a.key)?.pictures?.[0]?.url
 return <article key={key} style={{left:pos.x,top:pos.y}} onPointerDown={e=>{
 const el=e.currentTarget,x=e.clientX,y=e.clientY;let next
 el.setPointerCapture(e.pointerId)
 el.onpointermove=ev=>{if(locked)return;next={x:Math.max(0,pos.x+ev.clientX-x),y:Math.max(0,pos.y+ev.clientY-y)};set({[key]:next})}
 el.onpointerup=()=>{if(next)save({...positions,[key]:next});else if(url)insert({url,name:a.label||a.board})}
 el.onlostpointercapture=()=>el.onpointermove=el.onpointerup=null
 }}>{url&&<img draggable={false} src={url}/>}<small>{a.label||a.board}</small></article>})}</div>
}
