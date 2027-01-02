import {createPortal} from 'react-dom'
import React,{useState,useEffect,useRef} from 'react'
export function tracks39(rows,shots){
 return (rows||[]).flatMap(r=>{
 const s=shots.find(c=>c.id===r.anchor||c.storyId===r.anchor)
 return s?[{...r,start:s.start+Math.min(Math.max(0,r.pin||0),Math.max(0,s.length-.001))-(r.offset||0)}]:[]
 })
}
function Sound({r,time,playing}){
 const el=useRef(null)
 useEffect(()=>{const a=el.current,t=time-r.start,rate=r.speed||1,target=(r.in||0)+t*rate
 if(!playing||r.muted||t<0||t>=r.duration||target>=a.duration){a.pause();return}
 a.volume=r.gain??1;a.playbackRate=rate
 if(a.paused||Math.abs(a.currentTime-target)>.11)a.currentTime=target
 if(a.paused)a.play().catch(()=>{})
 },[time,r,playing])
 return <audio preload="metadata" ref={el} src={r.url}/>
}
export function Audio39({shots,rows=[],write,time,playing,clip=null,video=null,allow=true,dock=false}){
 const host=useRef(null)
 useEffect(()=>{const away=e=>{if(!dock&&!host.current?.contains(e.target))toggle(false)};document.addEventListener('pointerdown',away);return()=>document.removeEventListener('pointerdown',away)},[])
 const [open,toggle]=useState(false),[msg,status]=useState(''),[drag,set]=useState(null)
 const all=tracks39(rows,shots),here=shots.find(s=>time>=s.start&&time<s.start+s.length)||shots.at(-1)
 const alt=clip?.versions?.find(v=>v.id===clip.soundId)
 const span=Math.max(1,...shots.map(s=>s.start+s.length),...all.map(r=>r.start+r.duration))
 useEffect(()=>{if(video?.current)video.current.volume=clip?.gain39??1},[clip?.gain39,clip?.id,video])
 function anchor(at){const c=shots.find(s=>s.start<=at&&s.start+s.length>at)||shots.at(-1);return {anchor:c.storyId||c.id,pin:Math.max(0,at-c.start),offset:0}}
 async function add(files){
 if(!here||!files.length)return
 const point=anchor(time),added=[]
 try{
 status('Loading…')
 for(const file of files){
 const audio=new Audio(),src=URL.createObjectURL(file)
 try{await new Promise((ok,bad)=>{audio.onloadedmetadata=ok;audio.onerror=()=>bad(Error('Cannot read audio'));audio.src=src})
 if(!Number.isFinite(audio.duration))throw Error('Unknown duration')
 const media=process.env.KHP_AUTH && parent.qStudio.uploadSound
  ? await parent.qStudio.uploadSound(file)
  : {duration:audio.duration,url:await parent.qStudio.upload(file)}
 added.push({id:crypto.randomUUID(),name:file.name,...media,...point})}finally{URL.revokeObjectURL(src)}
 }
 write(a=>[...a,...added]);toggle(true);status('')
 }catch(e){status(e.message)}
 }
 function patch(id,v){write(a=>a.map(r=>r.id===id?{...r,...v}:r))}
 function rack(content){const el=dock&&document.getElementById('soundRack40');return el?createPortal(content,el):content}
 return <span ref={host} className="sound39">
 {all.map(r=><Sound key={r.id} r={r} time={time} playing={playing}/>)}
 {alt&&!clip.silent39&&<Sound key={alt.id} r={{url:alt.mediaId,start:clip.start,duration:clip.length,in:clip.offset,gain:clip.gain39,speed:clip.speed}} time={time} playing={playing}/>}
 <button type="button" onClick={()=>toggle(!open)} aria-pressed={open}>♫ Audio {rows.length||''}</button>
 {open&&rack(<div className="mix39">
 <div><b>Audio tracks</b>　{allow&&(!process.env.KHP_AUTH||parent.qStudio.canUpload)&&<label>＋ Add audio <input type="file" multiple hidden disabled={!here} accept="audio/*" onChange={e=>{add([...e.target.files]);e.target.value=''}}/></label>} {msg||(!here?'Add a shot first':here.name)}<button style={{marginLeft:'auto'}} onClick={()=>toggle(false)}>×</button></div>
 {all.map(r=><div key={r.id}>
 <span title={r.name}>{r.name}</span>
 <div className="wave39" style={{position:'relative',height:26,flex:1,background:'#e3eceb'}}>
 <i style={{position:'absolute',height:'100%',width:2,background:'#d86534',left:time/span*100+'%',zIndex:1,pointerEvents:'none'}}/>
 <button disabled={!allow} title="Drag to move and attach to the shot below" style={{position:'absolute',touchAction:'none',cursor:'grab',height:24,left:(drag?.id===r.id?drag.start:r.start)/span*100+'%',width:r.duration/span*100+'%',background:'#428676',color:'white',overflow:'hidden'}} onPointerDown={e=>{
 const el=e.currentTarget,w=el.parentElement.clientWidth,x=e.clientX;el.setPointerCapture(e.pointerId)
 let t=r.start;el.onpointermove=ev=>{t=Math.max(0,Math.min(shots.at(-1).start+shots.at(-1).length-.001,r.start+(ev.clientX-x)*span/w));set({id:r.id,start:t})}
 el.onpointerup=()=>{patch(r.id,anchor(t))};el.onlostpointercapture=()=>{set(null);el.onpointerup=el.onpointermove=null}
 }}>{r.duration.toFixed(1)}s</button></div>
 {allow&&<><button title="Move the connection to the playhead without moving sound" disabled={time<r.start||time>=r.start+r.duration||!here} onClick={()=>patch(r.id,{...anchor(time),offset:time-r.start})}>Pin</button><input type="range" aria-label="Volume" min={0} max={1} step={.05} value={r.gain??1} onChange={e=>patch(r.id,{gain:+e.target.value})}/><button onClick={()=>patch(r.id,{muted:!r.muted})}>{r.muted?'Unmute':'Mute'}</button><button title="Remove track" onClick={()=>write(a=>a.filter(v=>v.id!==r.id))}>×</button></>}
 </div>)}
 </div>)}</span>
}
export function Media39({clip,version,edit,allow}){
 const [meta,set]=useState('')
 useEffect(()=>{set('');if(!version?.mediaId)return;if(version.width&&version.height){set(version.width+' × '+version.height);return}let active=true
 const v=document.createElement('video');v.preload='metadata';v.onloadedmetadata=()=>{if(active)set(v.videoWidth+' × '+v.videoHeight)};v.src=version.mediaId
 return()=>{active=false;v.removeAttribute('src');v.load()}},[version?.mediaId])
 if(!version)return null
 const patch=v=>edit('Sound','Clip audio',d=>Object.assign(d.clips.find(c=>c.id===clip.id),v))
 return <div style={{display:'grid',gap:5,margin:'6px 0',fontSize:12}}><b>{meta} {version.frameRate?' · '+version.frameRate+' fps':' · fps unknown'} {version.fileBytes?' · '+(version.fileBytes/1048576).toFixed(2)+' MB':''}</b>
 <label>Audio <select disabled={!allow} value={clip.silent39?'mute':clip.soundId||''} onChange={e=>patch({silent39:e.target.value==='mute',soundId:e.target.value==='mute'?'':e.target.value})}><option value="">Follow picture</option><option value="mute">Off</option>{clip.versions.map((v,i)=><option key={v.id} value={v.id}>Version {i+1}</option>)}</select></label>
 <label>Volume <input type="range" min="0" max="1" step=".05" disabled={!allow} value={clip.gain39??1} onChange={e=>patch({gain39:+e.target.value})}/></label></div>
}
