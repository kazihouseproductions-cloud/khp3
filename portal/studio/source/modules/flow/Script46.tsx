import React,{useRef,useState,useEffect} from 'react'
export function Script46({linkRequest,scenes,shots,s,go,apply,items,tags,reference,readOnly}){
 const root=useRef(null),tip=useRef(null),[mode,set]=useState('Navigate'),[target,pick]=useState(''),[selection,select]=useState(null)
 useEffect(()=>{if(linkRequest){set('Label');pick('');select(null)}},[linkRequest])
 const active=target?shots.find(a=>a.id===target):s
 const links=new Map()
 for(const a of shots)for(const m of a.passages||[]){if(!links.has(m.id))links.set(m.id,[]);links.get(m.id).push({...m,a})}
 useEffect(()=>{pick('');select(null)
 const line=s?.passages?.[0]?.id||s?.sceneId||scenes.find(v=>String(v.number)===String(s?.scene))?.id
 const el=[...root.current.querySelectorAll('[data-line]')].find(e=>e.dataset.line===line)
 if(el){const pane=root.current.closest('.st-script');if(pane)pane.scrollTop+=el.getBoundingClientRect().top-pane.getBoundingClientRect().top-48;el.scrollIntoView({block:'nearest'})}
 },[s?.id,scenes.length])
 const code=a=>a?a.scene+'-'+a.shotCode:''
 function highlight(sc){
 const sel=getSelection();if(!sel.rangeCount||sel.isCollapsed||mode!=='Label')return
 const range=sel.getRangeAt(0),parts=[]
 for(const node of root.current.querySelectorAll('p[data-line]')){
 if(node.dataset.scene!==sc.id||!range.intersectsNode(node))continue
 const r=range.cloneRange()
 if(!node.contains(range.startContainer))r.setStart(node,0)
 if(!node.contains(range.endContainer))r.setEnd(node,node.childNodes.length)
 const pre=document.createRange();pre.selectNodeContents(node);pre.setEnd(r.startContainer,r.startOffset)
 const start=pre.toString().length,text=r.toString()
 if(text.trim())parts.push({id:node.dataset.line,start,end:start+text.length,text})
 }
 if(parts.length)select({sc,parts})
 }
 function commit(){
 const {sc,parts}=selection
 let speaker='',action=[],dialogue=[]
 for(const row of sc.rows){
 if(row.type==='Character')speaker=row.text.replace(/\s*\(CONT.*?\)/gi,'')
 const m=parts.find(a=>a.id===row.id);if(!m)continue
 if(row.type==='Dialogue')dialogue.push((speaker?speaker+': ':'')+m.text)
 if(row.type==='Action')action.push(m.text)
 }
 const refs=items.filter(i=>i.anchor===sc.id||i.anchors?.includes(sc.id)||tags.some(t=>t.key===i.assetKey&&parts.some(m=>t.blockId===m.id&&t.start<m.end&&t.end>m.start)))
 const old=target==='next'?null:active
 apply(old,sc,{passages:parts,sceneId:sc.id,heading:sc.name,location:sc.name,action:old?.action||action.join('\n'),dialogue:old?.dialogue||dialogue.join('\n'),description:old?.description||parts[0].text,tags:[...new Set([...(old?.tags||[]),...refs.map(t=>t.name)])],characters:[...new Set([...(old?.characters||[]),...refs.filter(t=>t.category==='Cast').map(t=>t.name)])],tagKeys:[...new Set([...(old?.tagKeys||[]),...refs.map(t=>t.assetKey).filter(Boolean)])]})
 select(null);getSelection().removeAllRanges()
 }
 return <div ref={root} className="st-prose" style={{cursor:mode==='Label'?'crosshair':'auto'}} onPointerMove={e=>{if(tip.current){tip.current.style.left=e.clientX+12+'px';tip.current.style.top=e.clientY+18+'px';tip.current.hidden=false}}} onPointerLeave={()=>{if(tip.current)tip.current.hidden=true}}>
 <div style={{position:'sticky',top:0,background:'white',padding:'5px 0',zIndex:2,font:'12px system-ui'}}>
 {!readOnly&&['Navigate','Label'].map(v=><button key={v} aria-pressed={mode===v} onClick={()=>{set(v);select(null)}}>{v}</button>)}
 {mode==='Label'&&<><select aria-label="Label shot" value={target} onChange={e=>pick(e.target.value)}><option value="">Current {code(s)}</option><option value="next">New shot</option>{shots.map(t=><option key={t.id} value={t.id}>{code(t)}</option>)}</select>
 <button disabled={!selection} onClick={commit}>{target==='next'||!active?'Create shot':'Link selection'}</button>
 <output hidden ref={tip} style={{position:'fixed',pointerEvents:'none',borderRadius:5,background:'#315d58',color:'white',padding:4}}>{code(active)||'New shot'}</output></>}</div>
 {scenes.map(sc=><article key={sc.id} onMouseUp={()=>highlight(sc)}>
 <b style={{cursor:'pointer'}} data-line={sc.id} onClick={()=>go(shots.find(t=>t.sceneId===sc.id)||shots.find(t=>String(t.scene)===String(sc.number)))}>{sc.number}. {sc.name}</b>
 {sc.rows.map(r=>{
 const marks=links.get(r.id)||[],hits=tags.filter(t=>t.blockId===r.id),draft=selection?.parts.find(m=>m.id===r.id)
 const edges=[...new Set([0,r.text.length,...[...marks,...hits,...(draft?[draft]:[])].flatMap(m=>[m.start,m.end])])].sort((a,b)=>a-b)
 return <p key={r.id} data-line={r.id} data-scene={sc.id} data-kind={r.type}>{edges.slice(1).map((end,j)=>{
 const start=edges[j],over=marks.filter(m=>m.start<=start&&m.end>=end),a=over.find(m=>m.a===s)?.a||over[0]?.a
 const item=items.find(i=>i.assetKey&&hits.some(t=>t.key===i.assetKey&&t.start<=start&&t.end>=end))
 return <span key={j} title={over.map(m=>code(m.a)).join(', ')} data-code={mode==='Label'?over.filter(m=>m.start===start).map(m=>code(m.a)).join(' '):''} style={{position:'relative',background:draft&&draft.start<=start&&draft.end>=end?'#ffe694':a===s&&a?'#a6dfcf':a?'#e5f2ec':'',cursor:mode==='Label'?'crosshair':a||item?'pointer':'text',textDecoration:item?'underline':''}} draggable={!!item&&mode==='Navigate'} onDragStart={e=>{if(item){e.dataTransfer.setData('text/x-story-tag',item.name);if(item.pictures?.length)e.dataTransfer.setData('application/x-asset35',JSON.stringify({name:item.name,url:item.pictures[0].url}))}}} onClick={()=>{if(mode==='Navigate'&&getSelection()?.isCollapsed){if(a)go(a);else if(item)reference(item.name)}}}>{r.text.slice(start,end)}</span>
 })}</p>})}</article>)}<style>{'.st-prose span[data-code]:not([data-code=""])::before{content:attr(data-code);font:600 10px system-ui;color:#176257;margin-right:4px}'}</style></div>
}
