import {Motion} from '../Motion62'
export {Motion}
import {apply51,inherit51,writePlan51} from '../mapLinks51'
import {Script46} from './Script46'
import {Code46,LabelMenu} from '../Labels46'
import Angle42,{SceneMaps51} from '../Angle42'
import {Mood41,AssetTags} from './Extras41'
import {Eye,Tag} from 'lucide-react'

import {Rail40} from './Rail40'
import {selected40,planPage,letterColor,shotColor} from './layout40'
import {useLayoutEffect} from 'react'
import {Audio39} from './Audio39'
import {pick40,extract39,random39,Ink38,Palette38,import38,drain38,export38} from './Tools38'
import {Proxy39,short38,clock38,cameraNotes45,Code38,Camera37,Strip37,sequence37,duration37,frames37,shade37} from '../Board37'
import {Reference37,Studies37} from './Reference37'
import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,BookOpen,Copy,Film,GripVertical,Layers,Link2,PanelLeft,PanelRight,Play,Plus,Printer,Star,Trash2,Upload,X} from 'lucide-react'
import {remapSound} from '../anchor39'
import Bible39 from '../Bible39'
import StoryCanvas from './StoryCanvas'
import './Story.css'

type Row={id:string,text:string,type:string}
type Scene={id:string,name:string,rows:Row[],number:number}
const uid=()=>crypto.randomUUID()
const blank=()=>({id:uid(),image:'',duration:Number(localStorage.default38)||4})
const codes=['Wide','Medium','Close-up','Two-shot','Low angle','High angle','Handheld','Track in','Track out','Zoom in','Zoom out','Track left','Track right','Crane up','Crane down']
const cameraHome={x:0,y:0,zoom:1}
const seconds=(s:any)=>s.panels.reduce((a:number,p:any)=>a+Number(p.duration||2),0)
function label(i:number,letters:boolean):string{
 return !letters?String(i+1):(i>=26?label(Math.floor(i/26)-1,true):'')+String.fromCharCode(65+i%26)
}
function normal(data:any){
 return {...data,shots:(data?.shots||[]).map(s=>({...s,panels:s.panels?.length?s.panels:[blank()]}))}
}
function parseFile(name:string,text:string):Row[]{
 if(/\.fdx$/i.test(name)){
  const tree=new DOMParser().parseFromString(text,'application/xml')
  return [...tree.querySelectorAll('FinalDraft > Content > Paragraph')].map(el=>({id:uid(),type:el.getAttribute('Type')||'Action',text:[...el.querySelectorAll('Text')].map(t=>t.textContent).join('')}))
 }
 let dialogue=false
 return text.split(/\r?\n/).map(t=>{
  const text=t.trim()
  const type=/^(INT\b|EXT\b|INT\/EXT\b|I\/E\b|\.[^.]|SCENE\s+\d)/i.test(text)?'Scene Heading':/^[A-Z][A-Z \d_-]{0,36}$/.test(text)?'Character':dialogue?'Dialogue':'Action'
  dialogue=!!text&&['Dialogue','Character'].includes(type)
  return {id:uid(),text,type}
 }).filter(r=>r.text)
}
function sections(rows:Row[]):Scene[]{
 const list:Scene[]=[]
 for(const row of rows){
  if(row.type==='Scene Heading'||!list.length)list.push({id:row.id,name:row.type==='Scene Heading'?row.text:'Script',rows:[],number:list.length+1})
  if(row.type!=='Scene Heading')list[list.length-1].rows.push(row)
 }
 return list
}
function sceneText(scene:Scene|undefined){
 let speaker='',action=[],dialogue=[]
 for(const r of scene?.rows||[]){
  if(r.type==='Character')speaker=r.text.replace(/\s*\((?:CONT['’]?D|CONTINU(?:ED|OUS))\)/gi,'').trim()
  else if(r.type==='Dialogue')dialogue.push([speaker,r.text].filter(Boolean).join(': '))
  else if(r.type==='Action')action.push(r.text)
 }
 return {action:action.join('\n'),dialogue:dialogue.join('\n'),location:scene?.name||''}
}
function Fitted40({children}){
 const ref=useRef(null)
 useLayoutEffect(()=>{
 const el=ref.current
 function fit(){
  el.style.display='block';el.style.fontSize='13px'
  let size=13
  while(size>9&&el.scrollHeight>el.clientHeight+1)el.style.fontSize=--size+'px'
  if(el.scrollHeight>el.clientHeight+1){el.style.display='-webkit-box';el.style.webkitLineClamp=String(Math.max(1,Math.floor(el.clientHeight/(size*1.32))))}
 }
 const observer=new ResizeObserver(fit);observer.observe(el);fit();return()=>observer.disconnect()
 },[children])
 return <div className="fit40" ref={ref}>{children}</div>
}
function StoryPages({scope,selected,mount,hideLabels,references,study,active,swatches={},assign,shots,write,width,color,setColor,letters,close,onPick,fps,timeMode}){
 const simple=study!=='Draw',colors=study==='Color script'
 const [highlight,accent]=useState('None'),[lines,lined]=useState(false),[compact,shorten]=useState(false)
 const [style,paint]=useState('Shot'),[gap,space]=useState(10)
 const [codes,setCodes]=useState(false),[size,setSize]=useState(5)
 const [title,titleSet]=useState(parent.qStudio.title),[studio,studioSet]=useState(''),[boxes,border]=useState(true),[tint,shade]=useState(!simple)
 const [columns,setCols]=useState(simple?4:2),[land,setLand]=useState(false)
 const [one,single]=useState(colors),[brush,brushSet]=useState('Brush'),[zoom,setZoom]=useState(100)
 const [pending,suggest]=useState(null)
 const all=['Description','Action','Dialogue','Camera','Location','Tags','Custom']
 const [fields,setFields]=useState(simple?[]:['Action','Camera','Dialogue','Description'])

 const frames=shots.flatMap(s=>s.panels.map((p,i)=>({s,p,i})))
 const [spaceHeight,measureH]=useState(1080),proof=useRef(null),[spaceWidth,measure]=useState(740)
 useLayoutEffect(()=>{const ob=new ResizeObserver(([e])=>{measure(e.contentRect.width);measureH(e.contentRect.height)});ob.observe(proof.current);return()=>ob.disconnect()},[])
 const {rows,cols,w,h}=planPage(frames.length,land,columns,gap,fields.length?86:colors?26:0,one)
 return <section className="st-pages">
  <style>{'@page{size:A4 '+(land?'landscape':'portrait')+';margin:9mm}'}</style>
  <div className="st-bar"><span>Color</span><select aria-label="Color labels"  value={style} onChange={e=>paint(e.target.value)}>{['Shot','Panel','Mono'].map(n=><option key={n}>{n}</option>)}</select><label>Gap<input style={{width:46}} type="number" min={0} max={30} value={gap} onChange={e=>space(Math.max(0,Math.min(30,+e.target.value)))}/></label><select aria-label="Highlight" value={highlight} onChange={e=>accent(e.target.value)}>{['None','Scene','Shot','Panel'].map(v=><option key={v} value={v}>{v==='None'?'Highlight':v}</option>)}</select><button title="Lined starts each field on a new line. Compact runs them together." aria-pressed={lines} onClick={()=>lined(!lines)}>{lines?'Lined':'Compact'}</button><button aria-pressed={compact} onClick={()=>shorten(!compact)}>Short IDs</button><button aria-pressed={codes} onClick={()=>setCodes(!codes)}>Codes</button>
  <input aria-label="Title" value={title} onChange={e=>titleSet(e.target.value)}/><input placeholder="Studio" value={studio} onChange={e=>studioSet(e.target.value)}/><button aria-pressed={boxes} onClick={()=>border(!boxes)}>Boxes</button><button aria-pressed={tint} onClick={()=>shade(!tint)}>Shade</button><select aria-label="Orientation" value={land?'Landscape':'Portrait'} onChange={()=>setLand(!land)}><option>Landscape</option><option>Portrait</option></select>
  <label>Columns <select value={cols} onChange={e=>{single(false);setCols(+e.target.value)}}>{[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></label>
  <button aria-pressed={one} onClick={()=>{single(!one);setZoom(100)}}>Fit one page</button><small>{rows} rows</small>
  <select aria-label="Page zoom" value={zoom} onChange={e=>setZoom(+e.target.value)}>{[5,10,20,35,50,65,80,100,125,150,200].map(n=><option key={n} value={n}>{n}%</option>)}</select>
  <details><summary>Fields ▾</summary><div>{all.map(k=><label key={k}><input type="checkbox" checked={fields.includes(k)} onChange={()=>setFields(fields.includes(k)?fields.filter(f=>f!==k):[...fields,k])}/>{k}{fields.indexOf(k)>0&&<button onClick={e=>{e.preventDefault();let a=fields.slice(),i=a.indexOf(k);a.splice(i,1);a.splice(i-1,0,k);setFields(a)}}>↑</button>}</label>)}</div></details>
  <button className="st-primary" onClick={async()=>{await Promise.all([...document.querySelectorAll<HTMLImageElement>('.st-paper img')].map(im=>im.decode().catch(()=>{})));window.print()}}><Printer size={15}/>Print / Save PDF</button></div>
  <div ref={proof} className="st-proof proof40" style={{'--zoom':zoom/100} as any}>{pending&&<div className="st-bar preview40">{pending.colors.map(c=><button key={c} style={{background:c,width:34,height:24}} onClick={()=>setColor(c)}/>)}<button onClick={()=>{assign('scene'+pending.scene,pending.colors);suggest(null)}}>Add to scene {pending.scene}</button><button onClick={()=>suggest(null)}>×</button></div>}{Array.from({length:Math.ceil(frames.length/(cols*rows))},(_,page)=><article key={page} className="st-paper paper40" style={{zoom:Math.max(.1,Math.min((spaceWidth-26)/w,one?(spaceHeight-30)/h:Infinity))*zoom/100,'--w':w,'--height':h,aspectRatio:land?'297/210':'210/297','--gap':gap+'px','--cols':cols,'--rows':rows,'--h':land?'190mm':'277mm','--max':land?'1080px':'760px'} as any}>
   <header><strong>{title} {studio}</strong><span>{study==='Draw'?'Storyboard':study} · {page+1}</span></header>
   <div>{frames.slice(page*cols*rows,(page+1)*cols*rows).map(({s,p,i})=><section data-current={selected.has(p.id)||p.id===active} style={{border:boxes?'1px solid #d3dbdf':'1px solid transparent',background:tint?'color-mix(in srgb,'+shade37(s.scene)+' 10%,white)':'',padding:6}} key={p.id} onDragOver={e=>e.preventDefault()} onDrop={e=>{const a=e.dataTransfer.getData('palette39');if(a&&write)assign((simple?'scene'+s.scene:'shot'+s.id),a.split(','))}} onPointerDown={e=>{if(!e.target.closest('button')&&(e.shiftKey||e.ctrlKey||e.metaKey||p.id!==active||selected.size>1))onPick(s.id,p.id,e,frames.map(f=>f.p.id))}}>
    <div className="label40" data-accent={highlight} style={{'--scene':shade37(s.scene),'--shot':shotColor(shots.indexOf(s)),'--panel':letterColor(i)} as any}><b data-first={i===0&&shots.find(t=>t.scene===s.scene)===s}>{compact?'':'Scene '}{s.scene}</b>
     {simple&&scope!=='Scenes'&&<strong> – {s.shotCode}{scope==='Panels'?' – '+label(i,letters):''}</strong>}
     {!simple&&<>{compact&&'–'}<strong style={{color:style==='Shot'?'var(--shot)':'inherit'}}>{compact?'':'Shot '}{s.shotCode}</strong>{!hideLabels&&<>–<strong style={{color:style==='Mono'?'inherit':'var(--panel)'}}>{label(i,letters)}</strong></>}<small>{frames37(p,fps)}f · {clock38(frames37(p,fps),fps)}</small></>}
    </div>
    <div className="frame40">{p.image&&<img src={p.image}/>}<div key="surface" ref={p.id===active&&write?mount:null}/></div>
    {colors&&<div style={{display:'flex',height:19,flexShrink:0}}>{(swatches['shot'+s.id]||swatches['scene'+s.scene]||swatches.film||[]).map((c,j)=><button key={j} style={{background:c,flex:1,border:0}} title={c} onClick={()=>setColor(c)}/>)}{write&&<button title="Generate scene palette" onClick={async()=>suggest({scene:s.scene,colors:await extract39([p.rough,p.image,...references.map(x=>x.image)].filter(Boolean).slice(0,5))})}>↻</button>}</div>}
    {fields.length>0&&<Fitted40>{i===0&&shots.find(t=>t.scene===s.scene)===s&&<strong style={{color:'#367971'}}>{s.heading||s.location}{lines?<br/>:' '}</strong>}{fields.map(k=>{
     const text=k==='Tags'?(s.tags||[]).join(', '):k==='Camera'?[codes?short38(p.camera??s.camera):p.camera??s.camera,s.cameraNotes].filter(Boolean).join(' · '):k==='Caption'?p.caption:k==='Custom'?(s.extra||[]).map(f=>f.title+' • '+f.value).join('\n'):s[k.toLowerCase()]
     return text?<span key={k} style={{display:lines?'block':'inline',color:k==='Location'?'#367971':undefined}}><b>{k}</b> {text}</span>:null
    }).filter(Boolean).flatMap((node,i)=>i&&!lines?[", ",node]:[node])}</Fitted40>}
   </section>)}</div>
  </article>)}</div>
 </section>
}

export default function Story({onEdit,onAnimatic}){
 const q=parent.qStudio,readOnly=!!q.storyReadOnly
 const [data,setData]=useState(()=>normal(q.story())),doc=useRef(data)
 const [fresh40]=useState(!readOnly&&!data.shots.length&&!data.initial40&&!data.removed?.length)
 useLayoutEffect(()=>{const node=document.querySelector('.st-floor');if(!node)return;const r=new ResizeObserver(()=>node.style.setProperty('--dockTop',node.getBoundingClientRect().top+5+'px'));r.observe(node);return()=>r.disconnect()},[])
 const [dockHeight,measure42]=useState(190)
 const [player71,mount71]=useState(null)
 const [pageTarget,mount]=useState(null),[dock,dockTo]=useState(()=>innerHeight<850?'Vertical':'Bottom'),[float,moveFloat]=useState({x:80,y:160}),preferences=useRef({})
 useLayoutEffect(()=>{
  if(dock!=='Info')return
  const el=document.querySelector('.canvas41 .toolbox41');if(!el)return
  const observer=new ResizeObserver(()=>measure42(el.getBoundingClientRect().height+14))
  observer.observe(el);return()=>observer.disconnect()
 })
 const [paint60,setPaint60]=useState(true)
 const [artist,artistSet]=useState(false)
 function leave62(){artistSet(false);toggleRight(true);dockTo(innerHeight<850?'Vertical':'Bottom')}
 useEffect(()=>{
 if(!artist)return
 const esc=e=>{if(e.key==='Escape'&&!document.fullscreenElement){e.preventDefault();leave62()}}
 window.addEventListener('keydown',esc,true);return()=>window.removeEventListener('keydown',esc,true)
 },[artist])
 useLayoutEffect(()=>{
   if(!artist)return
   const shell=parent.document.body.classList
   shell.add('simple60')
   return ()=>shell.remove('simple60')
 },[artist])
 const [starter,startCount]=useState(12),[setup,setupSet]=useState(fresh40)
 const [sel,choose40]=useState({kind:'panel',ids:[]}),[proxy,setProxy]=useState(localStorage.proxy39!=='off')
 const [stack,history40]=useState([]),[stash,store40]=useState(null),[large,expand]=useState(false)
 const [shared]=useState(()=>q.storyFocus||{})
 const [loop44,repeat44]=useState(!!q.animaticMode&&shared.rangeEnd>shared.rangeStart)
 const [mode46,set46]=useState(localStorage.label46||'Scene')
 const [timed,timing]=useState(!!q.animaticMode),[cut,blade]=useState(false),[playing,play]=useState(false),[head,seek]=useState(Math.round((shared.at||0)*(data.fps||24)))
 const [side,setSide]=useState('Script'),[refName,inspect]=useState(''),[study,studySet]=useState(fresh40?'Thumbnails':'Draw'),[ghost,onion]=useState(0),[hidden,hide]=useState([])
 const [lw,setL]=useState(245),[rw,setR]=useState(286)
 const [bottom,show]=useState(true),[rail,height]=useState(()=>innerHeight<800?104:163),[scope,setScope]=useState(fresh40?'Scenes':'Panels'),[color,setColor]=useState('#273141'),[trace,opacity]=useState(0),[base,defaultTime]=useState(+localStorage.default38||4)
 const key38=study==='Draw'?'':study==='Thumbnails'?'rough':'colorStudy'
 const project=t=>{
 if(!key38||!t)return t
 const base=key38==='colorStudy'&&!t[key38]&&t.rough
 return {...t,image:t[key38]||base||'',layers:t[key38+'Layers']||(base?[{id:t.id+'-base',name:'Thumbnail',url:t.rough,x:0,y:0,rotation:0,opacity:.65,scale:1},{id:t.id+'-paint',name:'Color',x:0,y:0,rotation:0,opacity:1,scale:1}]:[]),artWidth:t[key38+'Width']}
 }
 function record(id,v){panelPatch(id,key38?{[key38]:v.image,[key38+'Layers']:v.layers,[key38+'Width']:v.artWidth}:v)}

 const art=useRef(null),fps=data.fps||24,timeMode=data.timeMode||'Frames'
 function size(e,left){
  const x=e.clientX,w=left?lw:rw,el=e.currentTarget;el.setPointerCapture(e.pointerId)
  el.onpointermove=ev=>(left?setL:setR)(Math.min(innerWidth*.76,Math.max(165,w+(ev.clientX-x)*(left?1:-1))))
  el.onlostpointercapture=()=>el.onpointermove=null
 }
 function reference(name){inspect(name);setSide('Library');toggleLeft(true)}
 const [remote,bump]=useState(0)
 const [selected,select]=useState(()=>q.storyFocus||{})
 const [state,notify]=useState(readOnly?'View only':'Saved')
 const [left,toggleLeft]=useState(false),[right,toggleRight]=useState(true)
 const toolbar=<div className="anchor41" onPointerDown={e=>{if(e.target.closest('button,select'))return
 const el=e.currentTarget,r=el.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top
 el.setPointerCapture(e.pointerId)
 el.onpointermove=ev=>{dockTo('Float');moveFloat({x:Math.max(0,Math.min(innerWidth-el.offsetWidth,ev.clientX-x)),y:Math.max(0,Math.min(innerHeight-175,ev.clientY-y))})}
 el.onlostpointercapture=()=>el.onpointermove=null}}>{dock==="Vertical"?null:"⠿ Paint "}<select aria-label="Paint tools position" value={dock==="Info"&&!right?"Bottom":dock} onChange={e=>{dockTo(e.target.value);if(e.target.value==='Info'){toggleRight(true);setPaint60(true)}}}>{['Bottom','Vertical','Float','Info'].map(v=><option key={v} value={v}>{v==='Info'?'Side':v}</option>)}</select></div>
 const [grid,setGrid]=useState(fresh40),[letters,setLetters]=useState(true),[sceneKey,setScene]=useState('')
 const [focusField,focusOn]=useState('')
 const [cameraTab51,pick51]=useState('')
 const [tab,setTab]=useState('Info'),[linkRequest,requestLink]=useState(null),[localScript,setScript]=useState(()=>q.script()||{})
 const [external,load]=useState(null),[tagger,tagging]=useState(true)
 useEffect(()=>{
  let active=true,n=0
  const fetchSource=()=>{const id=++n;q.loadBible(data.bible39).then(d=>{if(active&&id===n)load(d)}).catch(()=>{if(active&&id===n)load({failed:true})})}
  load(null);if(!data.bible39)return
  const reload=e=>{if(e.detail===data.bible39)fetchSource()}
  fetchSource();parent.addEventListener('linkedmap50',reload)
  return()=>{active=false;parent.removeEventListener('linkedmap50',reload)}
 },[data.bible39])
 const script=data.bible39?(external||{}):localScript
 const flushCanvas=useRef(null),revision=useRef(0),pending=useRef(false),timer=useRef(undefined),chain=useRef(Promise.resolve(true))
 const restoring=useRef(false),still=useRef(null)
 function holdEditor(node){
  if(!playing)still.current=node
  return still.current
 }
 const [busy,setBusy]=useState(false)
 const shots=data.shots,s=shots.find(v=>v.id===selected.shot)||shots[0],panels=s?.panels||[],p=panels.find(v=>v.id===selected.panel)||panels[0]
 const viewed=shots.map(a=>({...a,panels:a.panels.map(project)}))
 function merge(rows){put(rows.map(a=>({...a,panels:a.panels.map(t=>({...doc.current.shots.flatMap(x=>x.panels).find(b=>b.id===t.id),duration:t.duration}))})))}
 const pageRows=scope==='Panels'?viewed:viewed.filter((a,i)=>scope==='Shots'||(viewed.find(b=>b.scene===a.scene&&b.masterPanelId)||viewed.find(b=>b.scene===a.scene))===a).map(a=>({...a,panels:[a.panels.find(b=>b.id===a.masterPanelId)||a.panels[0]]}))

 const frames=shots.flatMap(v=>v.panels.map(panel=>({shot:v.id,panel:panel.id}))),index=frames.findIndex(f=>f.panel===p?.id)
 const scenes=sections(data.scriptRows||script.rows||[])
 const scene=scenes.find(a=>a.id===sceneKey)||scenes.find(a=>a.id===s?.sceneId)||scenes[0]
 const [pool,cache]=useState([]),started=useRef(false)
 function allItems(){
  if(started.current)return
  started.current=true
  ;(async()=>{for(const a of q.bibles()){
   try{const d=await q.loadBible(a.id);cache(old=>old.concat((d.items||[]).map(i=>({...i,project41:a.name}))))}catch{}
  }})()
 }
 useEffect(()=>{if(side==='Library'||Object.keys(s?.origins41||{}).length)allItems()},[side,s?.id])
 const projectName=q.bibles().find(a=>a.id===data.bible39)?.name||q.title
 const seen=new Set()
 const items=[...(data.assets||[]).map(i=>({...i,project41:q.title})),...(script.items||[]).map(i=>({...i,project41:i.project41||projectName})),...pool].filter(i=>{const k=i.name+'|'+i.project41;if(!i.name||seen.has(k))return false;seen.add(k);return true}).sort((a,b)=>Number(s?.origins41?.[b.name]===b.project41)-Number(s?.origins41?.[a.name]===a.project41)).filter(i=>!['Notes','Scene','Scenes'].includes(i.category))
 const related=items.filter(i=>scene?.id&&(i.anchor===scene.id||i.anchors?.includes(scene.id)))
 function save(){
  clearTimeout(timer.current)
  if(!pending.current)return chain.current
  const mark=revision.current,copy=doc.current
  chain.current=chain.current.then(async()=>{
   if(mark!==revision.current)return true
   try{
    notify('Saving…')
    if(await q.saveStory(copy)===false)throw Error('Save failed')
    if(mark===revision.current){pending.current=false;q.setDirty?.(false);notify('Saved')}
    return true
   }catch(e){notify(e.message||'Save failed');return false}
  })
  return chain.current
 }
 useLayoutEffect(()=>{
 if(dock!=='Vertical')return
 const el=document.querySelector('.canvas41 .toolbox41')
 if(!el)return
 const fit=()=>{const host=el.closest('.st-art');if(!el.isConnected||!host)return;el.style.zoom=String(Math.max(.82,Math.min(1,(host.clientHeight-14)/Math.max(1,el.scrollHeight))))}
 const o=new ResizeObserver(fit);o.observe(el);o.observe(el.parentElement);o.observe(el.closest(".st-art"));window.addEventListener('resize',fit);fit()
 return()=>{o.disconnect();window.removeEventListener('resize',fit);el.style.zoom=''}
 },[artist,dock,pageTarget,p?.id,study,grid,remote])
 function change(next){
  if(readOnly)return
  const old=doc.current
  if(!restoring.current)history40(a=>[...a.slice(-34),old])
  doc.current=next;revision.current++;setData(next);pending.current=true;q.setDirty?.(true)
  clearTimeout(timer.current);notify('Editing');timer.current=setTimeout(save,650)
 }
 async function finish(){
  if(!await drain38())return false
  if(await flushCanvas.current?.()===false)return false
  if(!await save())return false
  return !pending.current
 }
 useEffect(()=>{
  q.flushStory=finish
  function refresh(){
   if(!pending.current){history40([]);setData(doc.current=normal(q.story()));bump(n=>n+1)}
   setScript(q.script()||{})
  }
  const refreshScript=()=>setScript(q.script()||{})
  const fallback=setTimeout(refreshScript,1400)
  parent.addEventListener('scriptchange',refreshScript)
  function guard(e){if(pending.current){e.preventDefault();e.returnValue=''}}
  window.addEventListener('beforeunload',guard)
  parent.addEventListener('storychange',refresh)
  return ()=>{window.removeEventListener('beforeunload',guard);parent.removeEventListener('storychange',refresh);clearTimeout(fallback);parent.removeEventListener('scriptchange',refreshScript);delete q.flushStory;save()}
 },[])
 useEffect(()=>{
  document.querySelector('.st-stills .st-picked')?.scrollIntoView({block:'nearest',inline:'nearest'})
  if(p){ q.storyFocus={shot:s.id,panel:p.id};q.selectPanel?.(p.id) }
 },[p?.id])
 function put(shots){change(inherit51({...doc.current,shots:sequence37(shots),sounds39:remapSound(doc.current,shots)}))}
 function patch(values,id=s?.id){
  const targets=selectedIds(),bulk=targets.size>1&&targets.has(p.id)&&Object.keys(values).every(k=>['action','description','dialogue','cameraNotes','location','angle42'].includes(k))
  const next=doc.current.shots.map(v=>v.id===id||bulk&&v.panels.some(t=>targets.has(t.id))?{...v,...values}:v)
  if('scene' in values)put(next);else change({...doc.current,shots:next})
 }
 function panelPatch(id,values){change({...doc.current,shots:doc.current.shots.map(v=>v.panels.some(t=>t.id===id)?{...v,panels:v.panels.map(t=>t.id===id?{...t,...values}:t)}:v)})}
 async function go(shot,panel,at?){
  if(busy||await flushCanvas.current?.()===false)return
  if(grid&&scope!=='Scene maps'&&scope!=='Panels'&&!pageRows.some(a=>a.panels.some(b=>b.id===panel)))setScope('Panels')
  play(false);seek(at??timeline.find(v=>v.panel.id===panel)?.start??0)
  setScene('');requestLink(null);select({shot,panel})
 }
 async function leave(callback){
  setBusy(true)
  try{if(await finish())await callback(s?.id,p?.id)}finally{setBusy(false)}
 }
 function preset(n){
  const a=[...doc.current.shots]
  for(let i=a.length;i<n;i++){
   const sc=scenes[i],refs=items.filter(t=>sc&&(t.anchor===sc.id||t.anchors?.includes(sc.id)))
   a.push({id:uid(),scene:String(i+1),sceneId:sc?.id||'',heading:sc?.name||'',location:sc?.name||'',...sceneText(sc),description:'',camera:'',tags:refs.map(t=>t.name),characters:refs.filter(t=>t.category==='Cast').map(t=>t.name),tagKeys:refs.map(t=>t.assetKey).filter(Boolean),panels:[blank()]})
  }
  change({...doc.current,initial40:true,shots:sequence37(a)})
 }
 useEffect(()=>{if(fresh40&&!doc.current.shots.length){restoring.current=true;preset(1);restoring.current=false}},[])
 function focus40(a,b){if(grid&&scope!=='Scene maps'&&scope!=='Panels'&&!pageRows.some(row=>row.panels.some(v=>v.id===b)))setScope('Panels');select({shot:a,panel:b});choose40({kind:'panel',ids:[b]})}
 function step(i){const f=frames[i];if(f){choose40({kind:'panel',ids:[f.panel]});go(f.shot,f.panel)}}
 async function undo40(){
  if(readOnly||!stack.length||!await finish())return
  const last=stack.at(-1)
  restoring.current=true;change(last);restoring.current=false
  if(stash?.cut)store40(null);history40(stack.slice(0,-1));bump(v=>v+1);choose40({kind:'panel',ids:[]});play(false)
 }
 function selectedIds(){return new Set(selected40(doc.current.shots,sel))}
 async function erase40(){
  if(readOnly||!sel.ids.length||!await finish())return
  const ids=selectedIds()
  put(doc.current.shots.map(a=>({...a,panels:a.panels.filter(t=>!ids.has(t.id))})).filter(a=>a.panels.length))
  choose40({kind:'panel',ids:[]});play(false)
 }
 async function capture40(cut){
  if(!await finish())return
  const ids=selectedIds(),list=doc.current.shots
  if(!ids.size&&p)ids.add(p.id)
  const rows=list.map(a=>({...a,panels:a.panels.filter(t=>ids.has(t.id))})).filter(a=>a.panels.length)
  if(!rows.length)return
  store40({kind:sel.ids.length?sel.kind:'panel',rows,cut:cut&&!!sel.ids.length})
  if(cut)await erase40()
 }
 function copyPanel40(panel){
  panel.id=uid()
  // The new panel has no discussion or shooting call of its own.
  if(process.env.KHP_AUTH){delete panel.review59;delete panel.call45}
  return panel
 }
 async function insert40(replace=false){
  if(!stash||!await finish())return
  const list=doc.current.shots.slice(),i=list.findIndex(a=>a.id===s?.id)
  const rows=structuredClone(stash.rows)
  if(!stash.cut)for(const a of rows){
   a.id=uid();delete a.editClip;delete a.masterPanelId
   for(const t of a.panels)copyPanel40(t)
  }
  if(stash.kind==='panel'&&i>=0){
   const a=list[i],b=a.panels.slice()
   b.splice(b.findIndex(t=>t.id===p.id)+(replace?0:1),replace?1:0,...rows.flatMap(r=>r.panels))
   list[i]={...a,panels:b};focus40(a.id,rows[0].panels[0].id)
  }else{
   if(stash.kind==='shot'&&s)for(const a of rows)Object.assign(a,{scene:s.scene,sceneId:s.sceneId,heading:s.heading,location:s.location})
   if(stash.kind==='scene'&&!stash.cut){
    let n=Math.max(0,...list.map(a=>+a.scene||0))
    const mapping=new Map()
    for(const a of rows){if(!mapping.has(a.scene))mapping.set(a.scene,String(++n));a.scene=mapping.get(a.scene);a.sceneId=''}
   }
   list.splice(stash.kind==='scene'?list.findLastIndex(a=>a.scene===s?.scene)+1:i+1,0,...rows)
   focus40(rows[0].id,rows[0].panels[0].id)
  }
  put(list);notify(replace&&stash.kind==='panel'?'Replaced':'Inserted');if(stash.cut)store40(null)
 }
 function merge40(list){
  const a=list[0],ids=new Set(list.map(t=>t.id))
  const merged={...a,panels:list.flatMap(t=>t.panels.map(p=>({...p,camera:p.camera??t.camera}))),passages:list.flatMap(t=>t.passages||[])}
  for(const k of ['tags','tagKeys','characters'])merged[k]=[...new Set(list.flatMap(t=>t[k]||[]))]
  for(const k of ['action','dialogue','description','cameraNotes'])merged[k]=list.map(t=>t[k]).filter(Boolean).join('\n')
  put(shots.flatMap(t=>t===a?[merged]:ids.has(t.id)?[]:[t]));focus40(a.id,a.panels[0].id)
 }
 function camera40(camera){
  if((sel.kind==='scene'||sel.hasScene)&&sel.ids.length)return
  const ids=selectedIds()
  if(!ids.size)ids.add(p.id)
  const before=(p.camera??s.camera??'').split(' | ').filter(Boolean),after=camera.split(' | ').filter(Boolean)
  const mix=v=>!camera?"":[...new Set([...String(v||'').split(' | ').filter(c=>c&&(!before.includes(c)||after.includes(c))),...after.filter(c=>!before.includes(c))])].join(' | ')
  put(shots.map(a=>{
   const all=a.panels.every(t=>ids.has(t.id))
   const affected=a.panels.find(t=>ids.has(t.id))
   const old=affected?.camera??a.camera
   return {...a,cameraNotes:affected?cameraNotes45(old,mix(old),a.cameraNotes,[...(a.characters||[]),...related.filter(i=>i.category==='Cast').map(i=>i.name)]):a.cameraNotes,camera:all?mix(a.camera):a.camera,panels:a.panels.map(t=>ids.has(t.id)?{...t,camera:mix(t.camera??a.camera)}:t)}
  }))
 }
 useEffect(()=>{
  function key(e){
   if(e.defaultPrevented||e.target.closest('input,textarea,select,[contenteditable]')||e.altKey)return
   if(e.code==='KeyL'&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&s&&p){e.preventDefault();if(!e.repeat)share();return}
   if(!readOnly&&!e.metaKey&&!e.ctrlKey&&['KeyA','KeyB','KeyP','KeyS','Escape'].includes(e.code)){blade(['KeyB','KeyP'].includes(e.code)?'panel':e.code==='KeyS'?'shot':false);if(!['KeyA','Escape'].includes(e.code)){timing(true);setGrid(false)}return}
   if(e.key==='['||e.key===']'){e.preventDefault();scrub(Math.max(0,Math.min(length-1,pos+(e.key==='['?-1:1))));return}
   if(e.code==='Space'){e.preventDefault();if(!e.repeat)togglePlay();return}
   const k=e.key.toLowerCase()
   if(e.metaKey||e.ctrlKey){
    if(readOnly||!['x','c','v','z'].includes(k)||k==='c'&&getSelection()?.toString())return
    e.preventDefault()
    if(k==='z')undo40()
    else if(k==='v'){if(stash)insert40(e.shiftKey);}
    else capture40(k==='x')
    return
   }
   if(!readOnly&&['Delete','Backspace'].includes(e.key)&&sel.ids.length){e.preventDefault();erase40()}
   if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(index+(e.key==='ArrowRight'?1:-1))}
  }
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
 })
 async function addShot(event?,fresh=false,explicit=null){
  if(await flushCanvas.current?.()===false)return
  const a=doc.current.shots.slice(),sceneNo=fresh?Math.max(0,...a.map(t=>Number(t.scene)||0))+1:sceneKey?scene?.number:s?.scene||scene?.number||1
  const count=a.filter(v=>String(v.scene)===String(sceneNo)).length
  let n=count+1,code=''
  do{code=String(sceneNo).padStart(2,'0')+'_'+String(n++).padStart(3,'0')}while(a.some(v=>v.name===code))
  const refs=explicit?items.filter(i=>i.anchor===explicit.id||i.anchors?.includes(explicit.id)):related
  const shot={id:uid(),name:code,scene:String(sceneNo),heading:(explicit||scene)?.name,sceneId:(explicit||scene)?.id,...sceneText(explicit||scene),description:'',camera:'',cameraNotes:'',tags:[...new Set(refs.map(i=>i.name))],tagKeys:refs.map(i=>i.assetKey).filter(Boolean),characters:refs.filter(i=>i.category==='Cast').map(i=>i.name),panels:[blank()]}
  if(fresh||(!explicit&&!sceneKey&&s&&!s.sceneId))Object.assign(shot,{heading:'',sceneId:'',location:'',action:'',dialogue:'',tags:[],characters:[],tagKeys:[]})
  if(explicit)shot.scene=String(explicit.number)
  if(s&&!explicit&&!sceneKey&&!fresh)Object.assign(shot,{heading:s.heading,location:s.location,sceneId:s.sceneId})
  a.splice(fresh&&s?a.findLastIndex(v=>v.scene===s.scene)+1:explicit?(a.findLastIndex(v=>+v.scene<=+explicit.number)+1):s?a.findIndex(v=>v.id===s.id)+1:a.length,0,shot);put(a);focus40(shot.id,shot.panels[0].id);setScene('');setTab('Info')
 }
 useEffect(()=>{
   q.insertPortalArt=async f=>{
    if(readOnly)throw Error("This storyboard is read only.")
    if(!await finish())throw Error("Finish the current drawing before adding artwork.")
    if(!s||!p){
      const panel={...blank(),image:f.url}
      const next={id:uid(),name:'01_001',scene:'1',description:'',camera:'',cameraNotes:'',tags:[],tagKeys:[],characters:[],panels:[panel]}
      put([...doc.current.shots,next]);focus40(next.id,panel.id);setupSet(false);return
    }
    const shot=doc.current.shots.find(v=>v.id===s.id),a=shot.panels.slice(),i=a.findIndex(t=>t.id===p.id)
    if(i<0)throw Error("Choose a panel first.")
    const here=a[i],empty=!here.image&&!here.layers?.length&&!here.rough&&!here.colorStudy
    const panel={...(empty?here:blank()),image:f.url}
    a.splice(i+(empty?0:1),empty?1:0,panel)
    patch({panels:a});focus40(s.id,panel.id);setupSet(false)
   }
   return()=>{delete q.insertPortalArt}
 })
 async function addPanel(copy=false){
  if(await flushCanvas.current?.()===false)return
  const shot=doc.current.shots.find(v=>v.id===s.id),a=shot.panels.slice(),i=a.findIndex(t=>t.id===p.id)
  const panel=copy?copyPanel40(structuredClone(a[i])):blank()
  a.splice(i+1,0,panel);patch({panels:a});focus40(s.id,panel.id)
 }
 async function share(){
  if(!await finish())return
  const span=rows=>[rows[0].start/fps,rows.at(-1).end/fps]
  const ranges=timed?{Panel:span([here]),Shot:span(timeline.filter(v=>v.shot.id===s.id)),Scene:span(timeline.filter(v=>v.shot.scene===s.scene)),'Whole animatic':[0,length/fps]}:undefined
  q.share({shot:s.id,panel:p.id,animatic:timed,at:pos/fps,ranges,name:s.name+' · '+label(panels.indexOf(p),letters)})
 }
 async function loadFile(e){
  const file=e.target.files[0];if(!file)return
  e.target.value=''
  if(file.size>2e6)return alert('Choose a text script under 2 MB.')
  const rows=parseFile(file.name,await file.text())
  if(!rows.length)return alert('No script lines were found.')
  if(process.env.KHP_AUTH && (rows.length>2048||rows.some(r=>r.text.length>16384||r.type.length>80)||
    new TextEncoder().encode(JSON.stringify({name:file.name,rows})).byteLength>63500))
    return alert("Use a shorter excerpt or open the project Cutroom script. The imported script exceeds the live edit limit.")
  change({...doc.current,scriptRows:rows,scriptName:file.name});setScene(rows[0].id)
 }
 function toggleProxy(v){localStorage.proxy39=v?'on':'off';setProxy(v)}
 function applyAsset(name,target,extra={},picked=null){
  const item=picked||items.find(a=>a.name===name)
  const tags=[...new Set([...(target.tags||[]),name])]
  patch({origins41:{...target.origins41,[name]:item?.project41},tags,characters:item?.category==='Cast'?[...new Set([...(target.characters||[]),name])]:target.characters,...extra,excluded:(target.excluded||[]).filter(n=>n!==name),tagKeys:[...new Set([...(target.tagKeys||[]),...(item?.assetKey?[item.assetKey]:[])])]},target.id)
 }
 async function drop40(e,target,panel,k=''){
  const name=e.dataTransfer.getData('text/x-story-tag')
  if(!name||readOnly)return
  e.preventDefault();e.stopPropagation()
  if(k){
   const old=target[k]||'',i=e.target.tagName==='TEXTAREA'&&e.target===document.activeElement?e.target.selectionStart:old.length
   applyAsset(name,target,{[k]:[old.slice(0,i).trimEnd(),name,old.slice(i).trimStart()].filter(Boolean).join(' ')});return
  }
  let url=items.find(a=>a.name===name)?.pictures?.[0]?.url
  try{url=JSON.parse(e.dataTransfer.getData('application/x-asset35')).url||url}catch{}
  if(!await finish())return
  const current=doc.current.shots.find(a=>a.id===target.id)
  if(!current)return
  applyAsset(name,current);focus40(target.id,panel.id)
  if(!url)return
  let attempts=0
  function insert(){if(q.storyFocus?.panel===panel.id&&art.current)art.current({name,url});else if(attempts++<45)requestAnimationFrame(insert)}
  requestAnimationFrame(insert)
 }
 function addTag(name){
  if(!name||readOnly||!s)return
  const item=items.find(a=>a.name===name)
  const values:any={tags:[...new Set([...(s.tags||[]),name])],excluded:(s.excluded||[]).filter(n=>n!==name),tagKeys:[...new Set([...(s.tagKeys||[]),...(item?.assetKey?[item.assetKey]:[])])]}
  applyAsset(name,s,values)
 }
 const canFollow=!!s?.passages?.some(m=>localScript.rows?.some(r=>r.id===m.id))&&!data.scriptRows&&!data.bible39
 function keepLink(){
  if(s.follow71){patch({follow71:false});requestLink(null);return}
  if(!canFollow){
   setSide('Script');toggleLeft(true);requestLink({id:s.id})
   return
  }
  change(q.syncCoverage71({...doc.current,shots:doc.current.shots.map(t=>t.id===s.id?{...t,follow71:true}:t)}))
 }
 function field(k,title,rows=2){
  if(hidden.includes(k))return null
  const drop={onDragOver:e=>e.preventDefault(),onDrop:e=>drop40(e,s,p,k)}
  const text=s[k]??(k==='location'?s.heading||'':''),matches=(tagger?s.tags||[]:[]).filter(n=>n&&text.toLowerCase().includes(n.toLowerCase())).sort((a,b)=>b.length-a.length)
  if(matches.length&&focusField!==k){
   const out=[];let rest=text
   while(rest){const hit=matches.map(n=>({n,i:rest.toLowerCase().indexOf(n.toLowerCase())})).filter(v=>v.i>=0).sort((a,b)=>a.i-b.i)[0];if(!hit){out.push(rest);break}
    out.push(rest.slice(0,hit.i),<button key={out.length} style={{color:'#36776f',textDecoration:'none',font:'inherit',border:0,background:'none',padding:0}} onClick={e=>{e.stopPropagation();reference(hit.n)}}>{rest.slice(hit.i,hit.i+hit.n.length)}</button>);rest=rest.slice(hit.i+hit.n.length)}
   return <div className="st-field" {...drop}>{title}<div style={{border:'1px solid #d7dfde',whiteSpace:'pre-wrap',padding:8,borderRadius:6,cursor:'text'}} onClick={()=>focusOn(k)}>{out}</div></div>
  }
  return <label className="st-field" {...drop} key={k}>{title}<textarea autoFocus={focusField===k} onFocus={e=>{const el=e.currentTarget;focusOn(k);requestAnimationFrame(()=>{if(document.activeElement===el)el.setSelectionRange(el.value.length,el.value.length)})}} onBlur={()=>focusOn('')} rows={rows} value={s[k]||''} onChange={e=>patch({[k]:e.target.value})}/></label>
 }
 let length=0
 const timeline=shots.flatMap(shot=>shot.panels.map(panel=>{const start=length;length+=frames37(panel,fps);return {shot,panel,start,end:length}}))
 const lo44=Math.max(0,Math.round((shared.rangeStart||0)*fps)),hi44=Math.min(length,Math.round((shared.rangeEnd||0)*fps))
 const valid44=timed&&hi44>lo44,repeat=valid44&&loop44
 const marker44=Math.max(lo44,Math.min(hi44-1,Math.round((shared.at||0)*fps)))
 useEffect(()=>{if(valid44){const v=timeline.find(t=>t.end>marker44);if(v){select({shot:v.shot.id,panel:v.panel.id});seek(marker44)}}},[])
 const here=timeline[index],pos=here&&head>=here.start&&head<here.end?head:here?.start||0
 const ratio=here?Math.min(1,(pos-here.start)/Math.max(1,here.end-here.start-1)*(p.speed||1)):0
 const mix=(k,d)=>(p.cameraA?.[k]??d)*(1-ratio)+(p.cameraB?.[k]??p.cameraA?.[k]??d)*ratio
 useEffect(()=>{
  if(!playing)return
  const start=performance.now(),from=repeat?(pos<lo44||pos>=hi44?lo44:pos):pos>=length-1?0:pos
  let id
  function tick(t){
   const raw=from+Math.max(0,Math.floor((t-start)*fps/1000)),frame=repeat?lo44+(raw-lo44)%(hi44-lo44):Math.min(length-1,raw),v=timeline.find(a=>a.end>frame)
   if(!v)return play(false)
   seek(frame);select(last=>last.panel===v.panel.id?last:{shot:v.shot.id,panel:v.panel.id})
   if(!repeat&&frame>=length-1)play(false);else id=requestAnimationFrame(tick)
  }
  id=requestAnimationFrame(tick);return()=>cancelAnimationFrame(id)
 },[playing,length,fps,repeat])
 const [hideLabels,noLabels]=useState(false)
 async function togglePlay(){if(playing)play(false);else if(p&&await finish()){setScene('');play(true)}}
 function scrub(n){const t=timeline.find(a=>a.end>n);if(t){play(false);seek(n);focus40(t.shot.id,t.panel.id)}}
 async function split(a,b,n){
  if(playing||!await finish())return
  const count=frames37(b,fps);if(count<2)return alert('Use at least two frames.')
  n=Math.min(count-1,Math.max(n,1))
  const first=doc.current.shots.find(t=>t.id===a.id),j=first.panels.findIndex(t=>t.id===b.id)
  const second={...blank(),duration:(count-n)/fps,camera:b.camera??a.camera}
  const front=[...first.panels.slice(0,j),{...first.panels[j],duration:n/fps}],back=[second,...first.panels.slice(j+1)]
  if(cut==='panel'){
   patch({panels:[...front,...back]},a.id);focus40(a.id,second.id);onion(1)
  }else{
   const fresh={...first,id:uid(),editClip:undefined,masterPanelId:'',panels:back}
   const idx=doc.current.shots.indexOf(first)
   const next=doc.current.shots.slice()
   if(cut==='scene'){
    const number=String(Math.max(...shots.map(t=>Number(t.scene)||0))+1)
    for(let i=idx+1;i<next.length&&next[i].scene===first.scene;i++)next[i]={...next[i],scene:number,sceneId:''}
    fresh.scene=number;fresh.sceneId=''
   }
   next.splice(idx,1,{...first,panels:front},fresh)
   const at=seconds(next[idx])
   change({...doc.current,shots:sequence37(next),sounds39:doc.current.sounds39?.map(t=>t.anchor===a.id&&t.pin>=at?{...t,anchor:fresh.id,pin:t.pin-at}:t)})
   focus40(fresh.id,second.id)
  }
  play(false)
 }
 function settings(v){
  if(!v.fps){change({...doc.current,...v});return}
  const rate=v.fps||fps
  change({...doc.current,...v,shots:doc.current.shots.map(a=>({...a,panels:a.panels.map(b=>({...b,duration:frames37(b,rate)/rate}))}))})
 }
 return <div className="st-studio" data-artist={artist} data-paint={paint60} data-running={playing}>

  <nav className="st-bar">
   <button aria-pressed={artist} onClick={()=>{toggleLeft(false);toggleRight(artist);show(true);artistSet(!artist);if(!artist){dockTo('Vertical');setupSet(false)}blade(false)}}>{artist?'Exit simple view':'Simple view'}</button>
   <button aria-label="Script and feedback" title="Script, library and feedback" aria-pressed={left} onClick={()=>toggleLeft(!left)}><PanelLeft size={17}/></button>
   <label className="group40">Documents<select aria-label="Artwork"  value={scope==='Scene maps'?'Scene maps':study} onChange={async e=>{const next=e.target.value;if(await finish()){play(false);if(next==='Scene maps'){setScope(next);setGrid(true);toggleRight(true);pick51('Map');flushCanvas.current=null;return}studySet(next);if(next==='Draw')setScope('Panels');else{setGrid(true);timing(false);setScope('Scenes')}if(next==='Color script'){setSide('Colors');toggleLeft(true)}}}}><option>Thumbnails</option><option>Color script</option><option value="Draw">Storyboards</option><option>Scene maps</option></select></label>
   <div className="group40">View<div>{['Pages','Board','Animatic'].map(n=><button key={n} aria-pressed={grid?n==='Pages':timed?n==='Animatic':n==='Board'} onClick={async()=>{if(await finish()){play(false);if(scope==='Scene maps'&&n!=='Pages')setScope('Panels');setGrid(n==='Pages');timing(n==='Animatic');blade(false);q.animaticMode=n==='Animatic';if(n==='Animatic')show(true)}}}>{n}</button>)}</div></div>
   {grid&&scope!=='Scene maps'&&<select aria-label="Page content" value={scope} onChange={async e=>{const v=e.target.value;if(await finish()){setScope(v);if(v==='Scene maps'){flushCanvas.current=null;toggleRight(true);pick51('Map');play(false)}}}}><option>Panels</option><option>Shots</option><option>Scenes</option></select>}
   <button title="Show timeline" aria-pressed={bottom} onClick={()=>show(!bottom)}>☷ Timeline</button>
   <button aria-label="Shot information" onClick={()=>toggleRight(!right)} aria-pressed={right}><PanelRight size={17}/></button>
   <button aria-label="Previous panel" disabled={index<1} onClick={()=>step(index-1)}><ArrowLeft size={16}/></button>
   {s&&<Code46 mode={mode46} s={s} p={label(panels.indexOf(p),letters)}/>}
   <button aria-label="Next panel" disabled={index<0||index===frames.length-1} onClick={()=>step(index+1)}><ArrowRight size={16}/></button>
   <button className="st-status" onClick={save} title={state}>{state}</button>
   <span style={{flex:1}}/>
   {!readOnly&&data.removed?.length>0&&<button onClick={()=>change({...doc.current,removed:[],shots:sequence37([...doc.current.shots,...doc.current.removed.filter(r=>!shots.some(a=>a.id===r.id))])})}>Restore removed shots</button>}
   <button disabled={!p} onClick={share}><Link2 size={15}/>{timed?'Share link':'Share'}</button>

   <select aria-label="Frame rate" disabled={readOnly} value={fps} onChange={e=>settings({fps:+e.target.value})}>{[12,24,25,30].map(n=><option key={n} value={n}>{n} fps</option>)}</select>
   <select aria-label="Time display" disabled={readOnly} value={timeMode} onChange={e=>settings({timeMode:e.target.value})}>{['Frames','Seconds','Timecode'].map(n=><option key={n}>{n}</option>)}</select>
   <select aria-label="Resolution" disabled={readOnly} value={data.width||1280} onChange={async e=>{const width=+e.target.value;if(await finish())settings({width})}}>{[640,1280,1920,2048,3840,4096].map(n=><option key={n} value={n}>{n===2048?'2K · ':n===3840?'4K UHD · ':n===4096?'4K · ':''}{n} × {n*9/16}</option>)}</select><label>Default seconds <input style={{width:56}} type="number" min={1} max={300} value={base} onChange={e=>{const v=Math.min(300,Math.max(1,+e.target.value));defaultTime(v);localStorage.default38=v}}/></label>
   <button onClick={async()=>{if(await finish())export38(doc.current)}}>Export XML</button>{!readOnly&&<label className="st-upload">Import XML<input hidden type="file" accept=".xml,.fcpxml" onChange={async e=>{try{const a=await import38(e.target.files[0]);if(await finish())put([...doc.current.shots,...a])}catch(err){alert(err.message)}}}/></label>}


  </nav>
  <div className="st-floor">
   {!left&&<button className="restore72" title="Show left sidebar" aria-label="Show left sidebar" onClick={()=>toggleLeft(true)}><PanelLeft size={16}/></button>}
   {left&&<aside className="st-script" style={{width:side==='Shots'&&large?'68%':lw}}>
    <div className="st-line">{['Script','Shots','Library','Pose','Colors','Mood','Feedback'].map(k=><button key={k} aria-pressed={side===k} onClick={()=>{setSide(k);inspect('')}}>{k}</button>)}</div>
    {side==='Feedback'?<div className="feedback59"><b>Feedback · {clock38(pos,fps)}</b>{p&&!readOnly&&<form onSubmit={e=>{e.preventDefault();const input=e.currentTarget.elements.namedItem('note'),text=input.value.trim();if(text){panelPatch(p.id,{review59:[...(p.review59||[]),{text,frame:pos,by:q.actor,id:uid(),date:Date.now()}]});input.value=''}}}><input name="note" placeholder="Comment on this panel" required/><button>Post</button><button type="button" onClick={()=>parent.quickSketch59(async file=>{try{const image=await q.upload(file);panelPatch(p.id,{review59:[...(p.review59||[]),{image,by:q.actor,date:Date.now(),id:uid()}]})}catch(e){alert(e.message)}},p.image)}>✎ Sketch</button></form>}{shots.flatMap(a=>a.panels.flatMap(b=>(b.review59||[]).map(r=><article key={r.id}><button onClick={()=>r.frame!=null?scrub(r.frame):go(a.id,b.id)}>{r.frame!=null?clock38(r.frame,fps)+" · ":""}{a.scene}-{a.shotCode} · {label(a.panels.indexOf(b),letters)}</button> {r.by}{r.image&&<img style={{width:"100%"}} src={r.image}/>}<p>{r.text}</p><button disabled={readOnly} onClick={()=>panelPatch(b.id,{review59:b.review59.map(x=>x.id===r.id?{...x,done:!x.done}:x)})}>{r.done?'✓ Resolved':'Resolve'}</button></article>)))}</div>:side==='Library'?<><select style={{width:'100%'}} value={data.bible39||''} disabled={readOnly} aria-label="Cutroom source" onChange={e=>{settings({bible39:e.target.value});inspect('');setScene('')}}><option value="">Project Cutroom</option>{q.bibles().map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
 <details><summary>Artwork & backdrops</summary><Reference37 add={async(file,name,category)=>{
     const id=uid(),url=await q.upload(file),item={id,name,category,assetKey:id,pictures:[{url}]}
     const current=doc.current
     change({...current,assets:[...(current.assets||[]),item],shots:current.shots.map(v=>v.id===s.id?{...v,tags:[...new Set([...(v.tags||[]),name])],tagKeys:[...new Set([...(v.tagKeys||[]),id])]}:v)})
    }} tab={side} items={[]} shot={s} refName={refName} insert={a=>art.current?.(a)} link={addTag} disabled={!s||readOnly}/></details>{script.failed?'Cannot load this Cutroom':<Bible39 items={items} name={refName} link={s&&!readOnly?addTag:null} insert={a=>art.current?.(a)}/>}</>:side==='Mood'?<Mood41 cards={[...(data.moods39||[]),...(script.boards||[])]} items={items} positions={data.mood41} save={mood41=>settings({mood41})} insert={a=>art.current?.(a)} locked={readOnly} upload={async files=>{for(const f of files){if(!f.type.startsWith('image/'))continue;try{const image=await q.upload(f);settings({moods39:[...(doc.current.moods39||[]),{id:uid(),image,label:f.name}]})}catch{notify('Image upload failed')}}}}/>:side==='Shots'?<><button className="st-primary" onClick={()=>expand(!large)}>{large?'Compact':'Expand sheet'}</button><Strip37 full undo40={undo40}  shots={shots} active={s?.id} save={readOnly?null:put} go={(a,b)=>{focus40(a.id,b.id);go(a.id,b.id)}} fps={fps} mode={timeMode}/></>:side==='Colors'?<Palette38 data={data} s={s} p={p} art={art} change={settings} readOnly={readOnly} setColor={setColor}/>:side!=='Script'?<Reference37 add={async(file,name,category)=>{
     const id=uid(),url=await q.upload(file),item={id,name,category,assetKey:id,pictures:[{url}]}
     const current=doc.current
     change({...current,assets:[...(current.assets||[]),item],shots:current.shots.map(v=>v.id===s.id?{...v,tags:[...new Set([...(v.tags||[]),name])],tagKeys:[...new Set([...(v.tagKeys||[]),id])]}:v)})
    }} tab={side} items={items} shot={s} refName={refName} insert={a=>art.current?.(a)} link={addTag} disabled={!s||readOnly}/>:<>
    <div className="st-line"><b>{data.scriptName||'Cutroom script'}</b>
     {!readOnly&&<label title="Upload .txt, .fountain or .fdx" className="st-upload"><Upload size={15}/><input type="file" hidden accept=".txt,.fountain,.fdx" onChange={loadFile}/></label>}
    </div>
    {data.scriptRows&&!readOnly&&<button onClick={()=>{change({...data,scriptRows:null,scriptName:null});setScene('')}}>Use Cutroom script</button>}
     {scene?<Script46 linkRequest={linkRequest?.id===s?.id?linkRequest:null} scenes={scenes} shots={shots} s={s} readOnly={readOnly} tags={tagger?script.tags||[]:[]} items={items} reference={reference} go={a=>{if(a){focus40(a.id,a.panels[0].id);go(a.id,a.panels[0].id)}}} apply={async(old,sc,values)=>{
  if(await flushCanvas.current?.()===false)return
  const list=doc.current.shots.slice(),num=list.find(t=>t.sceneId===sc.id)?.scene||String(sc.number)
  const fresh={...values,id:uid(),scene:num,panels:[blank()],camera:'',cameraNotes:''}
  if(old){if(old.sceneId&&old.sceneId!==sc.id&&!confirm('Link this shot to a different scene?'))return
   const n=list.findIndex(t=>t.id===old.id);if(n<0)return
   list[n]={...list[n],...values,scene:num}
  }else list.splice(list.findLastIndex(t=>t.scene===num||Number(t.scene)<Number(num))+1,0,fresh)
  if(old&&linkRequest?.id===old.id&&!data.scriptRows&&!data.bible39){
   const i=list.findIndex(t=>t.id===old.id)
   list[i]=q.syncCoverage71({shots:[{...list[i],follow71:true}]}).shots[0]
   requestLink(null)
  }
  put(list);const dest=old||fresh;focus40(dest.id,dest.panels[0].id)
 }}/>:<p>Open a Cutroom script or upload a text, Fountain or Final Draft script.</p>}
   </>}</aside>}
   {left&&<div className="grip37" onPointerDown={e=>size(e,true)}/>}
   <div className="st-art">
    {setup&&!readOnly&&<form className="preset40" onSubmit={e=>{e.preventDefault();preset(starter);setupSet(false)}}>Start with <input aria-label="Number of scenes" type="number" min="1" max="500" value={starter} onChange={e=>startCount(e.target.value)} required/> scenes <button>Set scenes</button><button type="button" onClick={()=>setupSet(false)}>×</button></form>}
    {playing&&<div className="shield40" data-tools={!grid&&!readOnly}><div className="play37">{!project(p).image&&proxy&&p.proxy39!==false&&<Proxy39 compact assets={items} shot={{...s,camera:p.camera??s.camera}}/>}{project(p).image&&<img src={project(p).image} style={{transform:'scale('+mix('zoom',1)+') translate('+(-mix('x',0))+'%,'+(-mix('y',0))+'%)'}}/>}</div></div>}{grid&&scope==='Scene maps'?<SceneMaps51 shots={shots} data={data} script={script} current={s} go={v=>{toggleRight(true);pick51('Map');go(v.id,v.panels[0].id)}}/>:holdEditor(<>{grid&&<StoryPages scope={scope} selected={selectedIds()} mount={mount} hideLabels={hideLabels} active={p?.id} references={[...(data.moods39||[]),...(script.boards||[])]} study={study} swatches={data.swatches} assign={(k,v)=>change({...doc.current,swatches:{...doc.current.swatches,[k]:v}})} key={study+scope+remote} write={readOnly?null:record} width={data.width||1280} color={color} setColor={setColor} fps={fps} timeMode={timeMode} shots={pageRows} letters={letters} onPick={(a,b,e,all)=>{const set=selectedIds(),i=all.indexOf(sel.ids[0]),j=all.indexOf(b)
 if(!readOnly&&preferences.current.tool!=='Move'){if(b!==p?.id){choose40({kind:'panel',ids:[b]});go(a,b)}return}
 if(e.shiftKey&&i>=0)choose40({kind:'panel',ids:[sel.ids[0],...all.slice(Math.min(i,j),Math.max(i,j)+1).filter(k=>k!==sel.ids[0])]})
 else if(e.ctrlKey||e.metaKey){if(set.has(b))set.delete(b);else set.add(b);choose40({kind:'panel',ids:[...set]});if(!set.has(b))return}
 else choose40({kind:'panel',ids:[b]});go(a,b)}}/>}
    <div className="canvas41" data-dock={dock==='Info'&&!right?'Bottom':dock} data-grid={grid} style={{'--x':float.x+'px','--y':float.y+'px','--rw':rw+'px'} as any}>{p?(readOnly?grid?null:<div className="st-frame">{project(p).image&&<img src={project(p).image}/>}</div>:<StoryCanvas player71={player71} vertical71={dock==="Vertical"} preferences={preferences} tools41={toolbar} pageTarget={grid?pageTarget:null} key={p.id+study+remote+':'+data.width+':'+(grid&&!!pageTarget)} widthPx={data.width||1280} addRef={art} assets={items} libraryTab={()=>reference('')} ghost={ghost} onion={onion} previous={timeline.slice(0,index).filter(t=>t.shot.id===s.id).reverse().slice(0,4).map(t=>project(t.panel).image)} after={timeline.slice(index+1,index+5).filter(t=>t.shot.id===s.id).map(t=>project(t.panel).image)} trace={study==='Color script'?p.rough:study==='Draw'?p.colorStudy||p.rough:null} fade={trace} clearTrace={()=>{opacity(0);if(study==='Color script')change({...doc.current,swatches:{...doc.current.swatches,['shot'+s.id]:[]}})}} showProxy={proxy&&(!grid||!!p.proxy39)} tagDrop={e=>drop40(e,s,p)} setProxy={v=>{if(v)toggleProxy(true);panelPatch(p.id,{proxy39:v})}} panel={project(p)} shot={{...s,camera:p.camera??s.camera}} registerFlush={fn=>flushCanvas.current=fn} onChange={values=>record(p.id,values)}/>):<div className="st-empty"><Layers size={34}/><h2>Storyboard</h2><p>{scene?'Start with '+scene.name:'Create a shot or plan one in Cutroom.'}</p>{!readOnly&&<button className="st-primary add59" onClick={addShot}>+ First shot</button>}</div>}
   </div></>)}</div>
   {right&&s&&<div className="grip37" onPointerDown={e=>size(e,false)}/>}
   {!right&&<button className="restore72" title="Show info" aria-label="Show info" onClick={()=>toggleRight(true)}><PanelRight size={16}/></button>}
   {right&&s&&<aside className="st-details" style={{width:rw,paddingTop:dock==="Info"&&!(grid&&scope==='Scene maps')?paint60?dockHeight+36:40:undefined}}>
    {dock==='Info'&&!(grid&&scope==='Scene maps')&&<div className="tabs60" style={{width:rw}}><button aria-pressed={paint60} onClick={()=>setPaint60(true)}>Paint</button><button aria-pressed={!paint60} onClick={()=>setPaint60(false)}>Info</button><button onClick={()=>dockTo('Bottom')}>↓ Bottom</button></div>}
    <div className="st-line"><strong style={{fontSize:23,flex:1}}>Info</strong><button title="Hide info" onClick={()=>toggleRight(false)}><PanelRight size={16}/></button><button title="Tag links" aria-pressed={tagger} onClick={()=>tagging(!tagger)}><Tag size={15}/></button><details><summary title="Visible fields"><Eye size={15}/></summary>{['description','dialogue','action','cameraNotes','location','palette','assets'].map(k=><label key={k}><input type="checkbox" checked={!hidden.includes(k)} onChange={()=>hide(hidden.includes(k)?hidden.filter(t=>t!==k):[...hidden,k])}/>{k} </label>)}</details></div>
    {playing?<section className="read59"><strong><Code46 mode={mode46} s={s}/> · {label(panels.indexOf(p),letters)}</strong>{['location','cameraNotes','description','action','dialogue'].map(k=>!hidden.includes(k)&&s[k]?<div key={k}><small>{k==='cameraNotes'?'Camera notes':k}</small>{s[k]}</div>:null)}</section>:<fieldset disabled={readOnly}>
      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}><strong style={{fontSize:19,flex:1}}><Code46 mode={mode46} s={s}/> - <b style={{color:['#188456','#c64049','#356ed1','#9860bd','#bb6c12'][panels.indexOf(p)%5]}}>{label(panels.indexOf(p),letters)}</b></strong><small>{clock38(frames37(p,fps),fps)}</small><details style={{position:'relative'}}><summary title="Shot labeling" aria-label="Shot labeling">•••</summary><div style={{position:'absolute',right:0,zIndex:20,background:'white',padding:4}}><LabelMenu inline mode={mode46} set={set46}/></div></details></div>
      <button className="keep72" disabled={readOnly} aria-pressed={!!s.follow71} title="Update this shot from the marked Cutroom passage" onClick={keepLink}><Link2 size={13}/>Keep link with script <b>{s.follow71?'On':'Off'}</b></button>
      {linkRequest?.id===s.id&&!canFollow&&<small>{data.bible39||data.scriptRows?'Switch to the project Cutroom script to sync.':!scene?'Open the project screenplay in Cutroom first.':'Highlight the passage in Script, then choose Link selection.'} <button onClick={()=>requestLink(null)}>Cancel</button></small>}
      {field('location','Location',1)}

      {field('cameraNotes','Camera notes')}
      <div className="cameraTabs51">
       {['Camera tools','Camera movement','Map'].map(name=><button type="button" key={name} aria-expanded={cameraTab51===name} onClick={()=>{const next=cameraTab51===name?'':name;pick51(next);}}>{name}</button>)}
      </div>
      {cameraTab51==='Camera tools'&&((sel.kind==="scene"||sel.hasScene)&&sel.ids.length?<small>Select a shot or panel to set camera codes.</small>:<Camera37 inline people={[...new Set([...(s.characters||[]),...related.filter(i=>i.category==="Cast").map(i=>i.name)])]} value={p.camera??s.camera} set={camera40}/>)}
      {cameraTab51==='Camera movement'&&<Motion key={'motion:'+p.id} panel={p} readOnly={readOnly} patch={v=>panelPatch(p.id,v)}/>}
      {cameraTab51==='Map'&&<Angle42 inline key={'map:'+s.id} locked={readOnly} source={data.bible39} world={script.global46} shot={s} items={(script.items||[]).filter(i=>!i.from42)} data={data} change={(fields,whole)=>change(apply51(doc.current,s,fields,whole))} putPlan={(key,v)=>change(writePlan51(doc.current,key,v))}/>}
      {field('description','Description')}{field('action','Action',3)}{field('dialogue','Dialogue',3)}
      {(s.extra||[]).map(f=><div key={f.id} className="st-field"><div className="st-line"><input aria-label="Field name" value={f.title} onChange={e=>patch({extra:s.extra.map(a=>a===f?{...a,title:e.target.value}:a)})}/><button title="Delete field" onClick={()=>patch({extra:s.extra.filter(a=>a!==f)})}><X size={14}/></button></div><textarea value={f.value} onChange={e=>patch({extra:s.extra.map(a=>a===f?{...a,value:e.target.value}:a)})}/></div>)}
      <button onClick={()=>patch({extra:[...(s.extra||[]),{id:uid(),title:'Notes',value:''}]})}>+ Field</button>
      <label>Duration · frames <input style={{width:90}} type="number" min="1" value={frames37(p,fps)} onChange={e=>panelPatch(p.id,{duration:Math.max(1,Math.round(+e.target.value))/fps})}/></label>
     {selectedIds().size>1&&<small>{selectedIds().size} panels selected · Text edits apply to their shots</small>}
     {!hidden.includes('palette')&&<details><summary>Shot palette</summary><div className="st-line">{(data.swatches?.['shot'+s.id]||data.swatches?.['scene'+s.scene]||[]).map((c,i)=><button key={i} style={{background:c,width:22,height:22}} title={c} onClick={()=>setColor(c)}/>)}<input type="color" value={color} onChange={e=>setColor(e.target.value)}/><button onClick={()=>change({...doc.current,swatches:{...data.swatches,['shot'+s.id]:[...new Set([...(data.swatches?.['shot'+s.id]||[]),color])]}})}>+ Color</button></div></details>}
     {!hidden.includes('assets')&&<AssetTags key={'tags:'+s.id} s={s} patch={patch} items={items} apply={applyAsset} open={reference} load={allItems}/>}
      <details><summary>↗ Scene link</summary>      <label className="st-field">Scene code<input value={s.scene} onChange={e=>patch({scene:e.target.value})}/></label>
      {scenes.length?<label className="st-field">Linked scene<select value={s.sceneId||''} onChange={e=>{
       const a=scenes.find(v=>v.id===e.target.value);if(!a){patch({sceneId:"",heading:""});return}
       const text=sceneText(a);setScene(a.id)
       patch({heading:a.name,sceneId:a.id,scene:String(a.number),location:text.location,action:s.action||text.action,dialogue:s.dialogue||text.dialogue,tags:[...new Set([...(s.tags||[]),...items.filter(i=>i.anchor===a.id||i.anchors?.includes(a.id)).map(i=>i.name)])]})
      }}><option value="">Choose scene</option>{scenes.map(a=><option key={a.id} value={a.id}>{a.number} · {a.name}</option>)}</select></label>:null}
      </details>
    </fieldset>}
   </aside>}
  </div>
  <div className="access60">
   {artist&&<><button className="exit62" onClick={leave62}>‹ Exit simple view · Esc</button><button aria-pressed={right} onClick={()=>toggleRight(!right)}>Info</button></>}
   {!bottom&&<button onClick={()=>show(true)}>↑ Show timeline</button>}
   <button aria-pressed={left&&side==='Feedback'} onClick={()=>{if(playing)play(false);toggleLeft(!(left&&side==='Feedback'));setSide('Feedback');inspect('');requestAnimationFrame(()=>document.querySelector('.feedback59 input')?.focus())}}>Add feedback</button>
   <button disabled={!p} onClick={share}><Link2 size={13}/> Copy link</button>
  </div>
  {!readOnly&&<div className="player71" ref={mount71}/>}
  {bottom&&<footer className="st-sequence" style={{'--rail':rail+'px'} as any}><div style={{height:5,cursor:'ns-resize',background:'#dde7e6',touchAction:'none'}} onPointerDown={e=>{const el=e.currentTarget,y=e.clientY;el.setPointerCapture(e.pointerId);el.onpointermove=ev=>height(Math.max(163,Math.min(innerHeight*.45,rail+y-ev.clientY)));el.onlostpointercapture=()=>el.onpointermove=null}}/>
   <div className="st-bar">
    {['Board','Animatic'].map(n=><button key={n} className="switch40" aria-pressed={timed===(n==='Animatic')} onClick={async()=>{if(await finish()){if(scope==='Scene maps')setScope('Panels');play(false);setGrid(false);q.animaticMode=n==='Animatic';timing(q.animaticMode);blade(false)}}}>{n}</button>)}
    <button title="Hide timeline" onClick={()=>show(false)}>⌄ Hide</button><button title="Full screen · Space plays or pauses · [ and ] step frames" disabled={!p||grid} onClick={()=>{document.querySelector('.st-art')?.requestFullscreen?.().catch(()=>{});if(!playing)togglePlay()}}>⛶ Full screen</button>
    <Audio39 dock rows={data.sounds39} time={pos/fps} playing={playing} allow={!readOnly} shots={shots.map(a=>({id:a.id,name:a.scene+' - '+a.shotCode,start:timeline.find(t=>t.shot===a).start/fps,length:seconds(a)}))} write={fn=>change({...doc.current,sounds39:fn(doc.current.sounds39||[])})}/>
    {!readOnly&&<div className="blades53" role="group" aria-label="Timeline tools">
     {[[false,'Select','A'],['shot','Blade shot','S'],['panel','Blade panel','B']].map(([value,label,key])=>
      <button type="button" key={label} title={label+' ('+key+')'} aria-pressed={cut===value} onClick={()=>{blade(value);if(value){setGrid(false);timing(true);q.animaticMode=true}}}>
       <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">{!value?<path d="M3 2L17 10L10 11L7 18Z"/>:<><rect x="1" y="5" width="18" height="11" rx={value==='shot'?3:0}/><path d="M10 1V19"/>{value==='panel'&&<path d="M5 5V16M15 5V16"/>}</>}</svg>{label}
      </button>)}
    </div>}
    <span style={{flex:1}}/>
    {valid44&&<><button aria-pressed={loop44} title="Repeat the shared range" onClick={()=>{if(!loop44)scrub(marker44);repeat44(!loop44)}}>Loop</button><button title="Jump to shared frame" onClick={()=>scrub(marker44)}>◆ {clock38(marker44,fps)}</button></>}
    <button disabled={!p} style={{minWidth:78}} className="st-primary play59" onClick={togglePlay}>{playing?'Ⅱ Pause':'▶ Play'}</button><output style={{font:'600 15px monospace',minWidth:170}}>{clock38(pos,fps)} / {clock38(length,fps)}</output>
    <select aria-label="Panel labels" value={hideLabels?'Off':letters?'ABC':'123'} onChange={e=>{noLabels(e.target.value==='Off');setLetters(e.target.value!=='123')}}>{['ABC','123','Off'].map(v=><option key={v}>{v}</option>)}</select>
    <span style={{flex:1}}/>
    {!readOnly&&<>{p&&<>
     <button title="Scene cover" aria-pressed={shots.some(v=>v.scene===s.scene&&v.masterPanelId===p.id)} onClick={()=>put(shots.map(v=>v.scene===s.scene?{...v,masterPanelId:v===s?p.id:''}:v))}><Star size={15}/>Cover</button>
     <button onClick={()=>addPanel(true)} title="Duplicate panel"><Copy size={15}/></button>
     <button className="add59" onClick={()=>addPanel()}>+ Panel</button>
    </>}<button className="st-primary add59" onClick={addShot}>+ Shot</button><button className="add59" onClick={()=>addShot(null,true)}>+ Scene</button><button onClick={()=>put(shots)}>Resequence</button></>}
   </div>
   <Rail40 mode46={mode46} change46={set46} hideLabels={hideLabels} documentName={study==='Draw'?'Storyboard':study} scrub={scrub} shots={shots} viewed={viewed} sel={sel} choose={choose40} active={p?.id} go={go} save={readOnly||playing?null:put} head={pos} fps={fps} timed={timed} split={split} cut={timed&&cut} letters={letters} trash={erase40} undo={undo40} canUndo={!!stack.length} merge={merge40} proxy={proxy} flip={toggleProxy} assets={items} dropAsset={drop40}/>
   <div id="soundRack40"/>
  </footer>}

 </div>
}
