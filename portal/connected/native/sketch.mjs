// Authenticated version of sketchPhoto35 in studio/source/src/chat35.js.
// Keep the canvas, brushes, undo and paper controls. Only the calling
// editor receives a copy, via its existing upload and permission checks.
import "./sketch.css";

export async function sketch(accept,url,signal,warn){
 const img=new Image()
 if(url)img.src=url
 else{const paper=document.createElement('canvas');paper.width=1280;paper.height=900;img.src=paper.toDataURL()}
 try{await img.decode()}catch{return warn('Could not open the original photo')}
 const editor=document.createElement('dialog')
 editor.className='sketch35'
 editor.setAttribute('aria-label','Annotate photo')
 editor.innerHTML='<header><strong>Sketch</strong><button type="button" class="tab" aria-label="Close sketch">×</button></header><div><canvas aria-label="Draw on this image"></canvas></div><footer><input type="color" value="#ed4735" aria-label="Ink color"><input aria-label="Brush size" type="range" min="1" max="18" value="4"><button class="tab" data-undo disabled>Undo</button><button class="primary" data-send disabled>Post annotated copy</button></footer><small role="status"></small>'
 editor.querySelector('[data-send]').textContent='Use sketch'
 if(signal.aborted)return
 document.body.append(editor)
 const close=()=>editor.close()
 signal.addEventListener('abort',close,{once:true})
 editor.onclose=()=>{signal.removeEventListener('abort',close);editor.remove()}
 editor.addEventListener('click',e=>e.stopPropagation())
 editor.querySelector('header button').textContent='× Close'
 editor.querySelector('header button').onclick=()=>editor.close()
 editor.showModal()
 const canvas=editor.querySelector('canvas'),ctx=canvas.getContext('2d'),undo=editor.querySelector('[data-undo]'),send=editor.querySelector('[data-send]'),color=editor.querySelector('[type=color]'),size=editor.querySelector('[type=range]'),status=editor.querySelector('small')
 const scale=Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight))
 canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
 canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
 const eraser=document.createElement('button')
 eraser.className='tab';eraser.textContent='Erase';eraser.setAttribute('aria-pressed','false')
 eraser.onclick=()=>eraser.setAttribute('aria-pressed',String(eraser.getAttribute('aria-pressed')!=='true'))
 size.max='100';undo.before(eraser)
 const brush=document.createElement('select'),paper=document.createElement('select')
 brush.setAttribute('aria-label','Brush');paper.setAttribute('aria-label','Paper')
 for(const n of ['Pen','Pencil','Marker','Soft brush','Spray'])brush.add(new Option(n))
 for(const n of ['White','Transparent','Cream','Grey'])paper.add(new Option(n))
 brush.onchange=()=>eraser.setAttribute('aria-pressed','false')
 paper.onchange=()=>{canvas.style.background=paper.value==='Transparent'?'#e3e7ec':'white';paint()}
 color.before(brush,paper)
 for(const hex of ['#151f27','#ec493b','#fda521','#169876','#3083df','#a541c0','#ffffff']){
 const sw=document.createElement('button');sw.type='button';sw.title=hex;sw.style='width:23px;height:23px;border-radius:50%;border:1px solid #8886;background:'+hex;sw.onclick=()=>{color.value=hex;eraser.setAttribute('aria-pressed','false')};color.before(sw)}
 function background(){
 ctx.save();ctx.globalCompositeOperation='destination-over';ctx.drawImage(img,0,0,canvas.width,canvas.height)
 if(paper.value!=='Transparent'){ctx.fillStyle=({White:'#fff',Cream:'#fff4db',Grey:'#b4bdc6'})[paper.value];ctx.fillRect(0,0,canvas.width,canvas.height)}
 ctx.restore()
 }

 const strokes=[]
 let active=null,pending=false
 function draw(s,start=0){
  ctx.lineJoin=ctx.lineCap='round'
  ctx.save()
  if(!s.erase){
   if(s.brush==='Marker')ctx.globalAlpha=.43
   if(s.brush==='Soft brush'){ctx.filter='blur('+Math.max(1,s.width*.32)+'px)';ctx.globalAlpha=.65}
   if(s.brush==='Pencil'){ctx.globalAlpha=.69;ctx.setLineDash([2,1])}
   if(s.brush==='Spray'){
    ctx.fillStyle=s.color;ctx.globalAlpha=.55
    for(let i=start?start+1:0;i<s.points.length;i++){
     const [x,y]=s.points[i]
     for(let j=1;j<40;j++){const a=j*2.4+i*7,r=s.width*Math.sqrt(j/40);ctx.fillRect(x+r*Math.sin(a),y+r*Math.cos(a),1.6,1.6)}
    }
    ctx.restore();return
   }
  }
  ctx.strokeStyle=s.color
  ctx.lineWidth=s.width
  ctx.beginPath()
  const [x,y]=s.points[start]
  ctx.moveTo(x,y)
  if(s.points.length===1)ctx.lineTo(x+.01,y)
  for(let n=start+1;n<s.points.length;n++)ctx.lineTo(...s.points[n])
  if(s.erase){ctx.save();ctx.globalCompositeOperation='destination-out';ctx.stroke();ctx.restore()
  background()}else ctx.stroke();ctx.restore()
 }
 function paint(){
  ctx.clearRect(0,0,canvas.width,canvas.height)
  background()
  strokes.forEach(s=>draw(s))
  undo.disabled=send.disabled=!strokes.length||pending
 }
 paint()
 function point(e){
  const r=canvas.getBoundingClientRect()
  return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]
 }
 canvas.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||pending)return
  canvas.setPointerCapture(e.pointerId)
  active={brush:brush.value,erase:eraser.getAttribute("aria-pressed")==="true",points:[point(e)],color:color.value,width:+size.value*canvas.width/canvas.getBoundingClientRect().width}
  strokes.push(active)
  draw(active)
  undo.disabled=send.disabled=false
 }
 canvas.onpointermove=e=>{
  if(!active||!canvas.hasPointerCapture(e.pointerId))return
  active.points.push(point(e))
  draw(active,active.points.length-2)
 }
 canvas.onlostpointercapture=()=>active=null
 undo.onclick=()=>{if(!pending){strokes.pop();active=null;paint()}}
 editor.onkeydown=e=>{
  e.stopPropagation()
  if(e.key==='Escape'&&!pending){e.preventDefault();editor.close();return}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.stopPropagation();undo.click()}
 }
 send.onclick=async()=>{
  if(pending||!strokes.length)return
  pending=send.disabled=undo.disabled=true
  editor.querySelector('header button').disabled=true
  editor.oncancel=e=>e.preventDefault()
  status.textContent='Posting…'
  try{
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
   if(!blob||blob.size>16*1024*1024)throw Error('Use a smaller drawing.')
   signal.throwIfAborted()
   await accept(new File([blob],"Sketch.png",{type:blob.type}))
   editor.close()
  }catch(err){
   status.textContent=err.message||'Could not save this sketch'
   pending=send.disabled=undo.disabled=false
   editor.querySelector('header button').disabled=false
   editor.oncancel=null
  }
 }
}
