// A subscription reads the original public messages. It never re-posts them.
function subscribedMessage(task, message) {
 return !message.direct && humanMessage(message) && !!task?.receiveChannels?.some(channel=>messageInChannel(message,channel))
}
function taskChatItems(task) {
 return db.messages.filter(m=>!m.direct&&(subscribedMessage(task,m)||taskIdsFor(m).some(key=>key===task.id||m.artStep===task.id||!task.parent&&tget(key)&&desc(tget(key),task.id))))
}
function threadRoutes(task,anchor=$('#post')){
 if(!anchor||!task)return
 const id=task.id,host=document.createElement('div')
 host.className='threadRoutes35'
 anchor.before(host)
 const routes=[['postChannels','Post to'],['receiveChannels','Receive from']]
 const selected=field=>field==='postChannels'?threadDestinations(tget(id)):tget(id).receiveChannels||[]
 function draw(){
  host.innerHTML=routes.map(([field,title])=>'<section><span>'+title+'</span><div>'+selected(field).map((k,i)=>'<button type="button" data-route-remove="'+i+'" title="Remove #'+E(channelLabel(k))+'">#'+E(channelLabel(k).replace(/^#/,''))+' ×</button>').join('')+'</div><button type="button" aria-label="'+title+' another thread" class="addRoute35">＋</button></section>').join('')
  host.querySelectorAll('section').forEach((row,index)=>{
   const [field,title]=routes[index]
   row.querySelectorAll('[data-route-remove]').forEach(b=>b.onclick=()=>apply(field,selected(field).filter((_,i)=>i!==+b.dataset.routeRemove)))
   row.querySelector('.addRoute35').onclick=e=>pick(e.currentTarget,field,title)
  })
 }
 async function apply(field,values,newThread){
  const ok=await save(()=>{
   if(newThread)(db.channelSettings||={})[newThread.id]={owner:actor,label:newThread.label}
   tget(id)[field]=[...new Set(values)]
  },()=>{},true)
  if(!ok||!host.isConnected)return
  draw()
  if(field==='receiveChannels'){
   const t=tget(id),log=host.parentNode.querySelector('#taskLog,#chatLog,#qLog')
   if(log)updateLog(log,log.id==='qLog'?portalTaskHistory(t):artLog(t,log.id==='chatLog'?taskMessages(id):taskChatItems(t)))
  }
 }
 function pick(anchor,field,title){
  const all=[...new Set([...selected(field),...(qParams.has('localModule')?channelNames():deskChannels().filter(n=>n!=='Item only'))])]
  const menu=pop(anchor,title,'<form class="routeForm35"><strong>'+title+'</strong><input type="search" placeholder="Find or create a thread" aria-label="Thread name"><div>'+all.map(k=>'<label class="filterItem"><input type="checkbox" value="'+E(k)+'" '+(selected(field).includes(k)?'checked':'')+'>#'+E(channelLabel(k))+'</label>').join('')+'</div><button class="tab" type="button" hidden>＋ Create thread</button><button class="primary">Apply</button></form>')
  const form=menu.querySelector('form'),input=form.querySelector('[type=search]'),create=form.querySelector('button[type=button]')
  const name=()=>input.value.trim().replace(/^#/,'').trim()
  input.oninput=()=>{
   const term=name().toLowerCase()
   form.querySelectorAll('label').forEach(l=>l.style.display=l.textContent.toLowerCase().includes(term)?'':'none')
   create.hidden=!term||all.some(k=>channelLabel(k).toLowerCase()===term)
  }
  input.focus({preventScroll:true})
  function commit(newThread){
   const values=[...form.querySelectorAll(':checked')].map(el=>el.value)
   if(newThread)values.push(newThread.id)
   menu.hidePopover()
   apply(field,values,newThread)
  }
  create.onclick=()=>{if(name()&&!create.hidden)commit({id:'channel/'+uid(),label:name()})}
  form.onsubmit=e=>{e.preventDefault();commit()}
 }
 draw()
}

function withoutTags35(text,refs){
 const tokens=(refs||[]).filter(r=>r?.name).map(r=>{
  const code=Object.keys(deskKinds).find(code=>deskKinds[code].includes(r.kind))
  return code?code+r.name:''
 }).filter(Boolean).sort((a,b)=>b.length-a.length)
 if(!tokens.length)return text
 const alternatives=tokens.map(token=>token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
 return text.replace(new RegExp('(?:^|(?<=\\s))(?:'+alternatives+')(?=$|[\\s.,!?])','g'),'').replace(/[ \t]+([.,!?])/g,'$1').replace(/[ \t]{2,}/g,' ').trim()
}

function attachSketch35(host,item){
 const sketch=document.createElement('button')
 sketch.type='button'
 sketch.className='tab sketchButton35'
 sketch.textContent='✎ Sketch'
 sketch.onclick=()=>sketchPhoto35(item)
 host.prepend(sketch)
}
async function sketchPhoto35({m={},f={},key,accept59}){
 if(m.direct&&!m.direct.includes(actor))return
 const img=new Image()
 if(f.url)img.src=f.url
 else{const paper=document.createElement('canvas');paper.width=1280;paper.height=900;img.src=paper.toDataURL()}
 try{await img.decode()}catch{return note('Could not open the original photo')}
 const editor=document.createElement('dialog')
 editor.className='sketch35'
 editor.setAttribute('aria-label','Annotate photo')
 editor.innerHTML='<header><strong>Sketch</strong><button type="button" class="tab" aria-label="Close sketch">×</button></header><div><canvas aria-label="Draw on this image"></canvas></div><footer><input type="color" value="#ed4735" aria-label="Ink color"><input aria-label="Brush size" type="range" min="1" max="18" value="4"><button class="tab" data-undo disabled>Undo</button><button class="primary" data-send disabled>Post annotated copy</button></footer><small role="status"></small>'
 if(accept59)editor.querySelector('[data-send]').textContent='Use sketch'
 document.body.append(editor)
 editor.onclose=()=>editor.remove()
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
   let blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
   if(!blob||blob.size>16*1024*1024)blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.94))
   if(accept59){await accept59(new File([blob],'Sketch.png',{type:blob.type}));editor.close();return}
   const media={...await uploadMedia(blob),filename:'Sketch.'+(blob.type==='image/webp'?'webp':'png')}
   const {channel,direct,board,postChannels,artStep,itemKey,task,linked}=m
   await deliver({...msg(task||'','','Message',media),channel,direct,board,postChannels,artStep,itemKey,linked,sketchOf:key,reply:m.reply||undefined})
   editor.close()
   if(galleryState&&$('#compareWall')){
    const sent=db.messages.find(n=>n.media?.url===media.url)
    if(sent){galleryState.at=galleryState.files.push({m:sent,f:media,key:sent.id+'|0'})-1;galleryState.mode='Single';paintViewer()}
   }
   note('Annotated copy posted')
  }catch(err){
   status.textContent=err.message||'Could not post this image'
   pending=send.disabled=undo.disabled=false
   editor.querySelector('header button').disabled=false
   editor.oncancel=null
  }
 }
}

window.quickSketch59=(accept59,url)=>sketchPhoto35({accept59,f:{url}})
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-sketch59]')
 if(!btn)return
 const input=btn.closest('form.composer')?.querySelector('input[name=photo]')||document.getElementById('galleryFiles')
 if(!input)return
 window.quickSketch59(file=>{
  if(!input.isConnected)throw Error('Reopen this conversation to attach a sketch.')
  const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))
 })
})
