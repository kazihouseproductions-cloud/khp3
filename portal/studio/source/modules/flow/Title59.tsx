import {useState,useEffect,useRef} from 'react'
import {createPortal} from 'react-dom'
import {prepareSourceFile} from './src/editor/media/prepareSource'
export function Title59({target,close,apply}){
 const [style,set]=useState(target?.title59||{text:'Title',face:'Arial',size:78,color:'#ffffff',align:'center',x:50,y:50,leading:1.2,tracking:0})
 const [working,wait]=useState(false),[error,warn]=useState(''),canvas=useRef(null)
 const patch=v=>set(s=>({...s,...v}))
 useEffect(()=>{
 const c=canvas.current,ctx=c.getContext('2d')
 ctx.clearRect(0,0,c.width,c.height)
 ctx.fillStyle=style.color;ctx.textAlign=style.align;ctx.textBaseline='middle'
 ctx.font=(style.italic?'italic ':'')+(style.bold?'bold ':'')+style.size+'px "'+style.face+'"'
 ctx.letterSpacing=style.tracking+'px'
 const rows=style.text.split('\n')
 rows.forEach((line,i)=>ctx.fillText(line,c.width*style.x/100,c.height*style.y/100+(i-(rows.length-1)/2)*style.size*style.leading))
 },[style])
 async function submit(){
 wait(true)
 try{
 let surface=canvas.current
 if(process.env.KHP_AUTH){
   const q=parent.qStudio
   if(!q.canUpload)throw Error("Creating a title requires Edit and Upload access.")
   // Keep the same design canvas and encode against the cut's inspected
   // geometry. A title belongs to the current shot, including after reload.
   const clips=q.read().clips,track=clips.find(c=>c.id===target?.id)??clips.find(c=>c.active)
   const movie=track?.takes.find(t=>t.id===track.active)?.movie
   if(movie && (movie.width!==surface.width || movie.height!==surface.height)){
     surface=document.createElement("canvas")
     surface.width=movie.width;surface.height=movie.height
     surface.getContext("2d").drawImage(canvas.current,0,0,movie.width,movie.height)
   }
 }
 const png=await new Promise(r=>surface.toBlob(r))
 const movie=await prepareSourceFile(new File([png],'Title.png',{type:'image/png'}),new AbortController().signal)
 const url=process.env.KHP_AUTH?await parent.qStudio.uploadTitle(movie,target?.id):await parent.qStudio.upload(movie)
 apply(style,url,canvas.current.toDataURL());close()
 }catch(e){warn(e.message);wait(false)}
 }
 return createPortal(<div style={{position:'fixed',inset:0,zIndex:99999,background:'#12191bcc',display:'grid',placeItems:'center'}} onKeyDown={e=>e.stopPropagation()}>
 <fieldset disabled={working} style={{background:'#f6f8f9',color:'#273a40',width:'min(600px,95vw)',maxHeight:'92vh',overflow:'auto',border:0,padding:16,borderRadius:12,display:'grid',gap:9,font:'14px system-ui'}}>
 <strong>Title card</strong>
 <canvas ref={canvas} width="1280" height="720" style={{background:'#263035',width:'100%',cursor:'move',touchAction:'none'}} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)){const r=e.currentTarget.getBoundingClientRect();patch({x:(e.clientX-r.left)/r.width*100,y:(e.clientY-r.top)/r.height*100})}}}/>
 <textarea rows={2} value={style.text} onChange={e=>patch({text:e.target.value})}/>
 <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
 <select aria-label="Font" value={style.face} onChange={e=>patch({face:e.target.value})}>{['Arial','Georgia','Verdana','Courier New','Times New Roman','Trebuchet MS'].map(f=><option key={f}>{f}</option>)}</select>
 <input type="color" value={style.color} onChange={e=>patch({color:e.target.value})}/>
 {['bold','italic'].map(k=><label key={k}><input type="checkbox" checked={!!style[k]} onChange={()=>patch({[k]:!style[k]})}/>{k}</label>)}
 <select aria-label="Alignment" value={style.align} onChange={e=>patch({align:e.target.value})}>{['left','center','right'].map(v=><option key={v}>{v}</option>)}</select>
 {['size','tracking','leading'].map((k,i)=><label key={k}>{k} <input style={{width:62}} type="number" value={style[k]} min={[8,-5,.5][i]} max={[300,80,5][i]} step={i===2?.1:1} onChange={e=>patch({[k]:+e.target.value})}/></label>)}
 </div><div><button onClick={close}>Cancel</button> <button disabled={!style.text.trim()} onClick={submit}>{working?'Rendering…':target?'Update title':'Insert title'}</button> {error}</div></fieldset></div>,document.body)
}
