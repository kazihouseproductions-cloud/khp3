import React,{useState,useRef,useEffect} from 'react'
const poses={Crouch:[50,15,50,25,125,-134,125,-134],Balance:[113,18,60,5,6,-7,-60,-38],Sprint:[93,54,-85,68,98,-83,-34,-95],Wave:[8,14,88,72,-8,0,8,0],Stretch:[170,4,170,4,5,-8,5,-8],Climb:[158,14,62,77,110,-113,30,-20],Lunge:[80,5,-28,25,79,-82,-44,-12],Think:[12,120,40,90,90,-90,65,-67],Lift:[77,48,77,48,80,-89,80,-89],Kick:[-25,16,41,30,108,-8,0,-8],Carry:[26,85,26,85,28,-12,-22,-5],Fall:[137,5,-73,41,74,-45,-8,-100],Stand:[5,-5,4,0,5,0,-5,0],Run:[-60,90,60,85,75,-95,-35,-60],Sit:[20,55,15,60,95,-95,95,-90],Reach:[145,10,125,25,10,-10,-15,-5],Walk:[-25,10,30,15,30,-20,-22,-10],Jump:[140,25,155,0,50,-95,75,-100],Kneel:[35,45,25,60,90,-85,0,-90],Push:[100,-12,98,-8,45,-50,-36,-12]}
function figure(canvas,angles,yaw,pitch,spread,body,zoom=1,pan=[0,0],floor=true){
 const c=canvas.getContext('2d'),rad=Math.PI/180
 c.clearRect(0,0,480,540);canvas.joints=[]
 const hip=body==='Female'?29:23,shoulder=body==='Male'?43:35
 const point=([x,y,z])=>{
 const a=x*Math.cos(yaw*rad)-z*Math.sin(yaw*rad),b=x*Math.sin(yaw*rad)+z*Math.cos(yaw*rad)
 const d=b*Math.cos(pitch*rad)+y*Math.sin(pitch*rad),k=zoom*605/Math.max(40,840-d)
 return [240+pan[0]+a*k,245+pan[1]+(y*Math.cos(pitch*rad)-b*Math.sin(pitch*rad))*k,d,k]
 }
 if(floor){
 c.strokeStyle='#c5d6d8';c.lineWidth=1
 for(let i=-10;i<=10;i++)for(const side of [0,1]){
 const [x,y]=point(side?[i*40,241,-400]:[-400,241,i*40]),[u,v]=point(side?[i*40,241,400]:[400,241,i*40])
 c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
 }
 }
 const draw=[]
 const bone=(a,b,r,color='#92b9be')=>{
 const [x,y,z,k]=point(a),[u,v,w]=point(b)
 draw.push([(w+z)/2,()=>{c.lineCap='round';c.strokeStyle='#375665';c.lineWidth=r*k+3;c.beginPath();c.moveTo(x,y);c.lineTo(u+.01,v);c.stroke();c.lineWidth=r*k;c.strokeStyle=color;c.stroke();c.fillStyle='#385862';c.beginPath();c.arc(x,y,3,0,7);c.fill()}])
 }
 bone([0,-76,0],[0,33,0],48);bone([0,-123,0],[0,-145,0],body==='Child'?79:60,'#ffcb96');bone([0,-132,29],[0,-132,34],9,'#b7765e')
 for(let side of [-1,1]){
 bone([0,-76,0],[side*shoulder,-76,0],32)
 bone([0,35,0],[side*hip,35,0],34)
 for(let arm of [true,false]){
 let a=arm?[side*shoulder,-76,0]:[side*hip,35,0],angle=0
 const base=point(a)
 for(let j=0;j<2;j++){
 angle+=angles[(arm?0:4)+(side===1?2:0)+j]*rad
 const length=arm?82:103,div=(arm?spread:8)*rad
 const b=[a[0]+side*length*Math.sin(div),a[1]+length*Math.cos(angle)*Math.cos(div),a[2]+length*Math.sin(angle)*Math.cos(div)]
 bone(a,b,(arm?25:36)-j*5,side===1?'#91b4cc':'#b7d9ce');a=b
 }
 canvas.joints.push({base,end:point(a),arm,i:(arm?0:4)+(side===1?2:0)})
 bone(a,[a[0],a[1]+(arm?14:0),a[2]+(arm?3:32)],arm?26:30,'#edc498')
 }}
 draw.sort((a,b)=>a[0]-b[0]).forEach(v=>v[1]())
}
function Pose({insert}){
 const [zoom,magnify]=useState(1),[naming,ask]=useState(false),[name,set]=useState('Stand'),[angles,pose]=useState(poses.Stand),[yaw,turn]=useState(30),[pitch,tilt]=useState(0),[spread,arms]=useState(10),[find,search]=useState('')
 const [pan,shift]=useState([0,0])
 const ref=useRef(null),[body,build]=useState('Male'),[saved,store]=useState(()=>JSON.parse(localStorage.poses38||'{}'))
 useEffect(()=>figure(ref.current,angles,yaw,pitch,spread,body,zoom,pan),[angles,yaw,pitch,spread,body,zoom,pan])
 useEffect(()=>{const c=ref.current;function wheel(e){e.preventDefault();magnify(z=>Math.max(.5,Math.min(4,z*Math.exp(-e.deltaY*.002))))}c.addEventListener('wheel',wheel,{passive:false});return()=>c.removeEventListener('wheel',wheel)},[])
 function orbit(e){
 const el=e.currentTarget,x=e.clientX,y=e.clientY,move=e.shiftKey||e.button===1
 el.setPointerCapture(e.pointerId)
 el.onpointermove=t=>{if(move){shift([pan[0]+(t.clientX-x)*480/el.clientWidth,pan[1]+(t.clientY-y)*480/el.clientWidth]);return}
 turn(yaw+t.clientX-x);tilt(Math.max(-80,Math.min(80,pitch+t.clientY-y)))}
 el.onlostpointercapture=()=>el.onpointermove=null
 }
 function start(e){
 const c=e.currentTarget,r=c.getBoundingClientRect(),xy=t=>[(t.clientX-r.x)*480/r.width,(t.clientY-r.y)*540/r.height], [x,y]=xy(e)
 const target=[...c.joints].sort((a,b)=>Math.hypot(x-a.end[0],y-a.end[1])-Math.hypot(x-b.end[0],y-b.end[1])).find(j=>Math.hypot(x-j.end[0],y-j.end[1])<40);if(!target||e.shiftKey||e.button===1)return orbit(e)
 c.setPointerCapture(e.pointerId)
 c.onpointermove=t=>{
 const [u,v]=xy(t)

 const {base:[a,b,z,k],arm,i}=target,rad=Math.PI/180
 const dx=(a-u)/Math.max(.3,Math.abs(Math.sin(yaw*rad)))*Math.sign(yaw||1),dy=v-b
 const bend=2*Math.acos(Math.min(1,Math.hypot(dx,dy)/(2*k*(arm?82:103))))*(arm?1:-1)
 const result=angles.slice();result[i]=(Math.atan2(dx,dy)-bend/2)/rad;result[i+1]=bend/rad;pose(result)
 }
 c.onlostpointercapture=()=>c.onpointermove=null
 }
 const asset=()=>{const c=document.createElement('canvas');c.width=480;c.height=540;figure(c,angles,yaw,pitch,spread,body,zoom,pan,false);return {name,url:c.toDataURL(),preset:name}}
 return <><input placeholder="Find pose" value={find} onChange={e=>search(e.target.value)}/><div className="st-line">{Object.keys({...poses,...saved}).filter(n=>n.toLowerCase().includes(find.toLowerCase())).map(n=><button key={n} aria-pressed={name===n} onClick={()=>{set(n);pose(saved[n]||poses[n])}}>{n}</button>)}</div>
 <div style={{position:'relative',background:'#f4f8fa',borderRadius:10}}>
 <canvas style={{width:'100%',display:'block',touchAction:'none',cursor:'grab'}} width={480} height={540} ref={ref} onPointerDown={start}/>
 <svg width="62" height="62" viewBox="-32 -32 64 64" style={{position:'absolute',right:2,top:2,cursor:'grab',touchAction:'none'}} onPointerDown={orbit}><circle r="30" fill="#ffffffce" stroke="#ccd8d8"/>{['X','Y','Z'].map((v,i)=>{const a=(yaw+(i===2?90:0))*Math.PI/180,b=pitch*Math.PI/180,x=i===1?0:21*Math.cos(a),y=i===1?-21*Math.cos(b):-21*Math.sin(a)*Math.sin(b),c=['#cc5763','#229969','#5c77d1'][i];return <g key={v}><path stroke={c} strokeWidth="2" d={'M0 0L'+x+' '+y}/><circle cx={x} cy={y} r="7" fill={c}/><text x={x} y={y+3} fontSize="9" fill="white" textAnchor="middle">{v}</text></g>})}</svg></div>
 <small>Drag to orbit · Shift-drag to pan · Scroll to zoom</small>
 <div className="st-line"><button onClick={()=>{turn(30);tilt(0);magnify(1);shift([0,0])}}>Reset camera</button><button onClick={()=>{turn(0);tilt(0)}}>Front</button><button onClick={()=>{turn(90);tilt(0)}}>Side</button></div>
 <small>Pull a wrist or ankle to pose.</small>{naming?<form className="st-line" onSubmit={e=>{e.preventDefault();const n=e.currentTarget.elements.namedItem('label').value.trim();if(n){const a={...saved,[n]:angles};store(a);localStorage.poses38=JSON.stringify(a);ask(false)}}}><input name="label" autoFocus placeholder="Pose name"/><button>Save</button><button type="button" onClick={()=>ask(false)}>×</button></form>:<button onClick={()=>ask(true)}>Save pose</button>}
 <button className="st-primary" onClick={()=>insert(asset())}>Add pose layer</button>
 {['Orbit','Elevation','Arm spread','Left shoulder','Left elbow','Right shoulder','Right elbow','Left hip','Left knee','Right hip','Right knee'].map((k,i)=><label key={k}>{k}<input style={{width:'100%'}} type="range" min={i===1?-85:-180} max={i===1?85:180} value={[yaw,pitch,spread,...angles][i]} onChange={e=>{const n=+e.target.value;if(i<3)[turn,tilt,arms][i](n);else pose(angles.map((v,j)=>j===i-3?n:v))}}/></label>)}</>
}
export function Reference37({add,tab,items,shot,insert,refName,link,disabled}){
 const [kind,kindSet]=useState('Props'),[name,nameSet]=useState(''),[msg,status]=useState('')
 const [search,query]=useState(refName||''),[cat,filter]=useState('Suggested'),[detail,show]=useState(refName)
 useEffect(()=>{show(refName);query(refName||'');filter(refName?'All':'Suggested')},[refName,shot?.id])
 if(tab==='Pose')return <Pose insert={insert}/>
 const presets=['Interior','Perspective','Cityscape','Hills'].map(name=>({name,preset:name,category:'Backdrops'}))
 const assets=[...items,...presets]
 return <><input placeholder="Find artwork or item" value={search} onChange={e=>{query(e.target.value);filter('All')}}/>
 <select value={cat} onChange={e=>filter(e.target.value)}>{[...new Set(['Suggested','All',...assets.map(i=>i.category)])].map(k=><option key={k}>{k}</option>)}</select>
 {!disabled&&<details><summary>Add reference</summary><input placeholder="Asset name" value={name} onChange={e=>nameSet(e.target.value)}/><select value={kind} onChange={e=>kindSet(e.target.value)}>{['Props','Cast','Locations','Costumes','Other'].map(k=><option key={k}>{k}</option>)}</select><input type="file" accept="image/*" style={{maxWidth:'100%'}} onChange={async e=>{
 const file=e.target.files[0];if(!file)return
 e.target.value='';status('Saving…')
 try{await add(file,name.trim()||file.name,kind);status('Linked to shot');nameSet('');filter('Suggested');query('')}catch{status('Upload failed')}
 }}/>{msg}</details>}
 {assets.filter(i=>(cat==='All'||cat===i.category||cat==='Suggested'&&!shot?.excluded?.includes(i.name)&&(shot?.tags?.includes(i.name)||shot?.sceneId&&i.anchors?.includes(shot.sceneId)||i.anchor&&i.anchor===shot?.sceneId))&&i.name.toLowerCase().includes(search.toLowerCase())).map(i=>{
 const art=i.preset?[i]:(i.pictures||[]).filter(p=>p.url).map(p=>({...p,name:i.name}))
 return <div className="ref37" key={i.id||i.name}><button draggable onDragStart={e=>{e.dataTransfer.setData('text/x-story-tag',i.name);if(art.length)e.dataTransfer.setData('application/x-asset35',JSON.stringify(art[0]))}} onClick={()=>show(detail===i.name?'':i.name)}>{art[0]?.url&&<img src={art[0].url} draggable={false}/>}<b>{i.name}</b> · {i.category}</button>
 {detail===i.name&&<><p>{i.description||i.text||i.stage}</p>{!disabled&&<button onClick={()=>link(i.name)}>+ Link asset</button>}{!art.length&&<small>No artwork attached</small>}{art.map((a,j)=><button key={j} draggable onDragStart={e=>e.dataTransfer.setData('application/x-asset35',JSON.stringify(a))} onClick={()=>insert(a)}>{a.url&&<img draggable={false} src={a.url}/>}+ Layer</button>)}</>}</div>
 })}
 </>}
export function Studies37({shots,save,go,scene,color}){
 const list=shots.filter(a=>a.scene===scene)
 return <div className="studies37">{list.flatMap(s=>s.panels.map(p=><article key={p.id}><button onClick={()=>go(s.id,p.id)}>{s.name} ↗</button>
 <Sketch key={p.id+color} p={p} color={color} save={save}/></article>))}</div>
}
function Sketch({p,color,save}){
 const el=useRef(null),[ink,set]=useState(color?'#c37655':'#2a3d49'),key=color?'colorStudy':'rough'
 useEffect(()=>{const c=el.current.getContext('2d');if(p[key]){const im=new Image();im.onload=()=>c.drawImage(im,0,0);im.src=p[key]}},[])
 return <><input type="color" value={ink} onChange={e=>set(e.target.value)}/><canvas width={384} height={216} ref={el} onPointerDown={e=>{if(!save)return;e.currentTarget.setPointerCapture(e.pointerId);const c=el.current.getContext('2d');c.beginPath();c.strokeStyle=ink;c.lineCap='round';c.lineWidth=color?26:2}} onPointerMove={e=>{if(!el.current.hasPointerCapture(e.pointerId))return;const c=el.current.getContext('2d');c.lineTo(e.nativeEvent.offsetX*384/el.current.clientWidth,e.nativeEvent.offsetY*216/el.current.clientHeight);c.stroke()}} onPointerUp={()=>save?.(p.id,{[key]:el.current.toDataURL('image/webp',.85)})}/>{save&&<><button onClick={()=>{el.current.getContext('2d').clearRect(0,0,384,216);save(p.id,{[key]:''})}}>Clear</button><label>Reference<input type="file" accept="image/*" onChange={async e=>{const f=e.target.files[0];if(!f)return;const im=await createImageBitmap(f);el.current.getContext('2d').drawImage(im,0,0,384,216);im.close();save(p.id,{[key]:el.current.toDataURL('image/webp',.85)})}}/></label></>}</>
}
