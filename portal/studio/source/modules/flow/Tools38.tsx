import {Lock,Unlock} from 'lucide-react'
import {useState,useRef,useEffect} from 'react'
export const colorEvent=color=>window.dispatchEvent(new CustomEvent('ink38',{detail:color}))
function hue(h,s,l){
 const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')}
 return '#'+f(0)+f(8)+f(4)
}
async function bitmap(url){let im=new Image();im.src=url;await im.decode();return im}
async function upload(el){return parent.qStudio.upload(await new Promise(ok=>el.toBlob(ok,'image/png')))}
const writing=new Set<Promise<any>>()
export async function drain38(){return (await Promise.all([...writing])).every(a=>a!==false)}
export async function pick40(set){
 try{if(window.EyeDropper){set((await new window.EyeDropper().open()).sRGBHex);return}
 const i=document.createElement('input');i.type='color';i.onchange=()=>set(i.value);i.click()}catch{}
}
export function Ink38({p,write,color,size,width,brush}){
 const drawing=useRef(false),moved=useRef(false),queue=useRef(Promise.resolve()),id=useRef(crypto.randomUUID()).current,base=useRef(p.image)
 const xy=e=>{const c=e.currentTarget,r=c.getBoundingClientRect();return [(e.clientX-r.x)*c.width/r.width,(e.clientY-r.y)*c.height/r.height]}
 return <canvas width={width} height={width*9/16} style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none',cursor:'crosshair'}} onPointerDown={e=>{
 const c=e.currentTarget,k=c.getContext('2d');drawing.current=true;moved.current=false
 k.globalCompositeOperation=brush==='Eraser'?'destination-out':'source-over'
 k.globalAlpha=brush==='Marker'?.45:brush==='Airbrush'?.18:brush==='Pencil'?.7:1
 k.filter=brush==='Airbrush'?'blur('+Math.max(1,size/3)+'px)':'none'
 c.setPointerCapture(e.pointerId);k.beginPath();k.lineCap='round';k.lineJoin='round';k.lineWidth=size*width/1280;k.strokeStyle=color;k.moveTo(...xy(e))
 }} onPointerMove={e=>{if(drawing.current){const k=e.currentTarget.getContext('2d');moved.current=true;k.lineTo(...xy(e));k.stroke();k.beginPath();k.moveTo(...xy(e))}}} onLostPointerCapture={e=>{
 if(!drawing.current)return;drawing.current=false;if(!moved.current)return
 const c=e.currentTarget
 queue.current=queue.current.then(async()=>{
 const fresh=(name,url)=>({id:crypto.randomUUID(),name,url,opacity:1,rotation:0,x:0,y:0,scale:1})
 const layers=p.layers?.length?p.layers.filter(l=>l.id!==id):p.image?[fresh('Background',p.image)]:[]
 const out=document.createElement('canvas');out.width=c.width;out.height=c.height;const k=out.getContext('2d')
 if(base.current)k.drawImage(await bitmap(base.current),0,0,c.width,c.height)
 k.drawImage(c,0,0)
 write(p.id,{layers:[...layers,{...fresh('Page ink',await upload(c)),id}],artWidth:p.artWidth||width,image:await upload(out)})
 }).catch(()=>{alert('Page drawing could not be saved.');return false})
 const uploadJob=queue.current;writing.add(uploadJob);uploadJob.finally(()=>writing.delete(uploadJob))
 }}/>
}
export async function extract39(urls){
 const samples=new Map()
 for(const url of urls){
  try{
   const im=await bitmap(url),c=document.createElement('canvas');c.width=80;c.height=45
   const ctx=c.getContext('2d');ctx.drawImage(im,0,0,80,45)
   const d=ctx.getImageData(0,0,80,45).data
   for(let i=0;i<d.length;i+=4){
    if(d[i+3]<100)continue
    const rgb=[0,1,2].map(j=>(d[i+j]&224)+16)
    const weight=1+(Math.max(...rgb)-Math.min(...rgb))/32
    const key=rgb.join(',')
    samples.set(key,(samples.get(key)||0)+weight)
   }
  }catch{}
 }
 const chosen=[]
 for(const [key] of [...samples.entries()].sort((a,b)=>b[1]-a[1])){
  const rgb=key.split(',').map(Number)
  if(chosen.every(c=>Math.hypot(...rgb.map((n,i)=>n-c[i]))>70))chosen.push(rgb)
  if(chosen.length===5)break
 }
 return [...chosen.map(c=>'#'+c.map(n=>n.toString(16).padStart(2,'0')).join('')),...random39()].slice(0,5)
}
export function random39(kind='All'){
 const h=Math.random()*360,delta={Analogous:22,Complementary:178,Triad:120}[kind]||[18,37,72,119,171][Math.floor(Math.random()*5)]
 return Array.from({length:5},(_,i)=>hue(h+i*delta,.55,.18+.17*i))
}
export function Palette38({data,s,p,change,art,readOnly,setColor}){
 const [scope,set]=useState('Scene'),[locks,lock]=useState([]),[kind,harmony]=useState('All'),[variant,vary]=useState(0)
 const key=scope==='Film'?'film':scope==='Shot'?'shot'+s?.id:'scene'+s?.scene
 const [colors,update]=useState(()=>data.swatches?.[key]||['#25334b','#50818a','#e4a059','#d65952','#fbe9ce'])
 const [previous,remember]=useState([])

 const assign=(name,a)=>!readOnly&&change({swatches:{...data.swatches,[name]:a}})
 function generate(a=null){remember([...previous.slice(-15),colors]);update((a||random39(kind).slice(0,colors.length)).map((c,i)=>locks.includes(i)&&colors[i]?colors[i]:c))}
 const [rule,ratio]=useState(false)
 const source=p?.rough||p?.image
 async function sample(url,paint=false){
 if(!url)return
 const im=await bitmap(url),c=document.createElement('canvas');c.width=paint?1280:100;c.height=paint?720:60
 const k=c.getContext('2d');k.drawImage(im,0,0,c.width,c.height)
 const img=k.getImageData(0,0,c.width,c.height),d=img.data,freq={}
 for(let n=0;n<d.length;n+=4){
 if(paint){
 const lum=(d[n]*.3+d[n+1]*.59+d[n+2]*.11)*d[n+3]/255+255-d[n+3]
 const i=Math.min(4,Math.floor(lum/52)),a=parseInt(colors[(i+variant)%colors.length].slice(1),16)
 d[n]=a>>16;d[n+1]=(a>>8)&255;d[n+2]=a&255;d[n+3]=255
 }else if(d[n+3]>100){const str='#'+[0,1,2].map(i=>(d[n+i]&240).toString(16).padStart(2,'0')).join('');freq[str]=(freq[str]||0)+1}
 }
 if(!paint){update([...Object.keys(freq).sort((a,b)=>freq[b]-freq[a]),...colors].slice(0,5));return}
 k.putImageData(img,0,0);art.current?.({name:'Color pass '+(variant+1),url:await upload(c),preset:true})
 }
 return <><div className="st-line">{['Shot','Scene','Film'].map(n=><button key={n} aria-pressed={scope===n} onClick={()=>set(n)}>{n}</button>)}</div>
 <button aria-pressed={rule} onClick={()=>ratio(!rule)}>60 · 30 · 10</button>
 {rule&&<div style={{display:'flex',minHeight:36}}>{colors.slice(0,3).map((c,i)=><span key={i} style={{background:c,flex:[6,3,1][i]}}/>)}</div>}
 {colors.map((c,i)=><div key={i} className="st-line">{rule&&<button title="Move up in palette" onClick={()=>{const a=colors.slice();a.splice(i,1);a.splice(i?i-1:colors.length-1,0,c);remember([...previous,colors]);update(a)}}>{['60','30','10'][i]||'+'} ↑</button>}<button style={{background:c,flex:1,height:44}} draggable onDragStart={e=>e.dataTransfer.setData('text/x-color',c)} title="Use color" onClick={()=>{colorEvent(c);setColor(c)}}/><input type="color" value={c} onChange={e=>update(colors.map((a,j)=>i===j?e.target.value:a))}/><button title={locks.includes(i)?'Unlock swatch':'Lock swatch'} aria-pressed={locks.includes(i)} onClick={()=>lock(locks.includes(i)?locks.filter(j=>j!==i):[...locks,i])}>{locks.includes(i)?<Lock size={15}/>:<Unlock size={15}/>}</button></div>)}
 <div className="st-line"><button disabled={colors.length<2} onClick={()=>update(colors.slice(0,-1))}>−</button>{colors.length} colors<button disabled={colors.length>=5} onClick={()=>update([...colors,random39()[2]])}>+</button>
 <button disabled={!previous.length} onClick={()=>{update(previous.at(-1));remember(previous.slice(0,-1))}}>Undo palette</button></div>
 <select value={kind} onChange={e=>harmony(e.target.value)}>{['All','Analogous','Complementary','Triad'].map(t=><option key={t}>{t}</option>)}</select>
 <button className="st-primary" onClick={()=>generate()}>Generate</button>
 <div className="st-line" draggable onDragStart={e=>e.dataTransfer.setData('palette39',colors.join(','))}>{colors.map((c,i)=><span key={i} style={{height:24,background:c,flex:1,cursor:'grab'}}/>)}</div>
 {s&&<div className="st-line"><button onClick={()=>assign('scene'+s.scene,colors)}>Add to scene {s.scene}</button><button onClick={()=>assign('shot'+s.id,colors)}>Add to shot {s.shotCode}</button><button onClick={()=>assign('film',colors)}>Add to film</button></div>}
 <small>Saved · {scope}</small>
 {data.swatches?.[key]?.length?<button className="st-line" title="Load saved colors" onClick={()=>generate(data.swatches[key])}>{data.swatches[key].map((c,i)=><span key={i} style={{height:24,background:c,flex:1}}/>)}</button>:<small>None assigned</small>}
 <details><summary>Palette board</summary><button onClick={()=>change({paletteBoard:[...(data.paletteBoard||[]),colors]})}>Save palette</button>
 {Object.entries({Dusk:'382446 81527f d57470 f3ae68 fde3ad',Forest:'142e2a 2a5b44 87a96a f1d78c f7edcd',Winter:'0f2743 365983 70a1bc b4dbdf f2f6ec',...(data.paletteBoard||[]).reduce((a,v,i)=>({...a,['Saved '+(i+1)]:v.join(' ')}),{})}).map(([name,v])=><button key={name} style={{width:'100%'}} onClick={()=>generate(v.split(' ').map(c=>c.startsWith('#')?c:'#'+c))}>{name}{v.split(' ').map((c,i)=><span key={i} style={{height:16,flex:1,background:c.startsWith('#')?c:'#'+c}}/>)}</button>)}</details>
 <button disabled={!source} onClick={()=>sample(source)}>Sample artwork</button><label>Sample reference<input type="file" accept="image/*" onChange={async e=>{if(e.target.files[0]){const u=URL.createObjectURL(e.target.files[0]);try{await sample(u)}finally{URL.revokeObjectURL(u)}}}}/></label>
 <select value={variant} onChange={e=>vary(+e.target.value)}>{colors.map((c,i)=><option key={i} value={i}>Variation {i+1}</option>)}</select>
 <button disabled={!source||!art.current||readOnly} onClick={()=>sample(source,true)}>Colorize by tone</button></>
}
export async function import38(file){
 const xml=new DOMParser().parseFromString(await file.text(),'application/xml')
 if(xml.querySelector('parsererror'))throw Error('Invalid XML')
 const nodes=Array.from(xml.querySelectorAll('spine > asset-clip, spine > clip, video > track > clipitem, storyboard > shot'))
 if(!nodes.length)throw Error('No shots found')
 const id=()=>crypto.randomUUID(),seconds=v=>{const [a,b]=String(v||'').replace(/s$/,'').split('/');return Number(a)/(Number(b)||1)}
 return nodes.map((el,i)=>{
 const get=k=>el.getAttribute(k)||el.querySelector(k)?.textContent||''
 const duration=el.tagName==='clipitem'?(+get('end')-+get('start'))/(+get('timebase')||24):seconds(get('duration'))
 const panels=Array.from(el.querySelectorAll('panel')).map(a=>({id:id(),duration:seconds(a.getAttribute('duration'))||4,image:/^\/media\/[a-f0-9-]{36}$/i.test(a.getAttribute('image'))?a.getAttribute('image'):''}))
 return {id:id(),scene:get('scene')||'1',name:get('name')||'Shot '+(i+1),camera:get('camera'),cameraNotes:get('cameraNotes'),heading:get('heading'),description:get('description'),action:get('action'),dialogue:get('dialogue'),location:get('location'),tags:[],panels:panels.length?panels:[{id:id(),duration:duration>0?duration:4,image:''}]}
 })
}

export function export38(board){
 const doc=document.implementation.createDocument(null,'storyboard'),root=doc.documentElement
 root.setAttribute('fps',String(board.fps||24))
 for(const s of board.shots){
  const shot=doc.createElement('shot')
  for(const key of ['scene','name','camera','cameraNotes','description','action','dialogue','location','heading'])if(s[key])shot.setAttribute(key,s[key])
  for(const p of s.panels){
   const node=doc.createElement('panel');node.setAttribute('duration',String(p.duration))
   if(p.image)node.setAttribute('image',p.image)
   shot.append(node)
  }
  root.append(shot)
 }
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)],{type:'application/xml'}));link.download='Storyboard.xml';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
