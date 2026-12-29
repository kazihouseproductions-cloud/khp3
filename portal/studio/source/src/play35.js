// Build a playback view from the same layer order as the editor.
function deskCut(data,id){
 const p=data?.saved?.project,meta=data?.timeline
 const active=p?.activeSequenceId??meta?.active
 const shots=new Map((data?.shots||[]).map(c=>[c.id,c]))
 const sequences=p?[{...p,id:active,name:p.sequences?.find(s=>s.id===active)?.name},...(p.sequences||[]).filter(s=>s.id!==active)]:meta?.sequences||[]
 const seq=sequences.find(s=>s.clips.some(c=>c.id===id))||sequences[0]
 const clips=(seq?.clips||[...shots.values()]).map(c=>{
  const layer=seq?.layers?.find(l=>l.id===c.layerId)
  return {...shots.get(c.id),id:c.id,start:c.start,length:c.length,blank:c.spacer,muted:layer?.muted,hidden:c.hidden||layer?.visible===false,z:seq?.layers?.indexOf(layer)||0}
 })
 const duration=clips.reduce((n,c)=>Math.max(n,c.start+c.length),0)
 const order=clips.filter(c=>!c.hidden).sort((a,b)=>a.z-b.z)
 return {duration,name:seq?.name||p?.title||meta?.title,at:t=>order.findLast(c=>c.start<=t&&t<c.start+c.length)}
}
function cutRef(data,scope,at){
 const cut=deskCut(data),c=cut.at(at)
 if(!c)return null
 return {...c,scope,kind:'flow',at,flowName:cut.name,sourceTime:(c.offset||0)+(at-c.start)*(c.speed||1),name:c.name||'Timeline'}
}
function cutLabel(o){
 const project=o.scope.startsWith('p/')?tget(o.scope.slice(2)):null
 const title=project?.moduleParent?tget(project.moduleParent)?.title:project?.title||o.scope.slice(2)
 return [...new Set([title,project?.standalone&&project.title,'SceneFlow',o.flowName,o.shot||o.name?.split(' · ')[0]].filter(Boolean))].join(' · ')
}
function cutMarkup(o){
 const data={scope:o.scope,id:o.clipId||o.id,at:o.at??o.time??o.start??0,rangeStart:o.rangeStart,rangeEnd:o.rangeEnd}
 return '<div class="cut35" data-cut="'+E(JSON.stringify(data))+'"><div class="cutScreen"><video playsinline preload="metadata"></video><img alt="" hidden></div><div class="cutBar"><button type="button" aria-label="Play">▶</button><div><input type="range" min="0" max="1" step="any" aria-label="Seek timeline"><button type="button" title="Jump to shared frame" aria-label="Jump to shared frame"></button></div><label><input type="checkbox" checked> Loop</label></div></div>'
}
const cutRequests=new Map()
async function loadCut(scope){
 if(qRoute==='flow'&&qScope===scope&&window.qStudio?.data)return window.qStudio.data
 if(!cutRequests.has(scope))cutRequests.set(scope,qApi(scope,'flow',null,true).then(r=>r.data).finally(()=>cutRequests.delete(scope)))
 return cutRequests.get(scope)
}
async function mountCut(box){
 if(box.dataset.bound)return
 box.dataset.bound='1'
 const o=JSON.parse(box.dataset.cut)
 let data
 try{data=await loadCut(o.scope)}catch{}
 if(!box.isConnected)return
 const cut=deskCut(data,o.id)
 if(!cut.duration){box.textContent='Timeline unavailable';return}
 const [play,marker]=box.querySelectorAll('button'),[seek,loop]=box.querySelectorAll('input'),v=box.querySelector('video'),image=box.querySelector('img')
 const point=Math.min(cut.duration,Math.max(0,+o.at||0)),range=o.rangeEnd>o.rangeStart
 const start=Math.max(0,range?o.rangeStart:point-3),end=Math.min(cut.duration,range?o.rangeEnd:point+3)
 let time=Math.min(start,cut.duration),current,playing=false,last=0,frame
 function limits(){
  seek.min=loop.checked?start:0;seek.max=loop.checked?end:cut.duration
  marker.style.left=100*(point-Number(seek.min))/Math.max(.001,seek.max-seek.min)+'%'
  seek.value=time
 }
 function paint(force){
  const clip=cut.at(Math.min(time,cut.duration-.00001))
  seek.value=time
  if(current!==clip||force){
   v.pause();current=clip
   const valid=clip&&!clip.blank&&/^\/media\/[a-f0-9-]{36}$/i.test(clip.url)
   image.hidden=!valid||!(/\.(png|jpe?g|webp|gif|avif)$/i.test(clip.filename||''))
   v.hidden=!valid||!image.hidden
   if(!image.hidden)image.src=clip.url
   if(!v.hidden){
    if(v.getAttribute('src')!==clip.url)v.src=clip.url
    v.muted=!!clip.muted
    v.playbackRate=Math.max(.1,Math.min(16,clip.speed||1))
    v.currentTime=Math.max(0,(clip.offset||0)+(time-clip.start)*v.playbackRate)
    if(playing)v.play().catch(e=>{if(e.name!=='AbortError')stop()})
   }
  }
 }
 function stop(){playing=false;v.pause();cancelAnimationFrame(frame);play.textContent='▶';play.ariaLabel='Play'}
 function tick(now){
  if(!box.isConnected||!playing)return stop()
  const step=(now-last)/1000;last=now
  if(v.hidden||v.ended||v.error)time+=step
  else if(v.paused){stop();return}
  else if(!v.seeking&&v.readyState>=2)time=current.start+(v.currentTime-(current.offset||0))/v.playbackRate
  if(time>=+seek.max){
   if(!loop.checked){stop();time=+seek.max;paint(false);return}
   time=start;paint(true)
  }else paint(false)
  frame=requestAnimationFrame(tick)
 }
 play.onclick=()=>{
  if(playing)return stop()
  if(time>=+seek.max)time=+seek.min
  playing=true;play.textContent='Ⅱ';play.ariaLabel='Pause';last=performance.now();paint(true);frame=requestAnimationFrame(tick)
 }
 marker.onclick=()=>{time=point;paint(true)}
 seek.oninput=()=>{time=+seek.value;paint(true)}
 loop.onchange=()=>{limits();if(loop.checked){time=start;paint(true)}}
 limits();paint(true)
}
if(typeof MutationObserver!=='undefined'){
 const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);mountCut(e.target)}})
 new MutationObserver(records=>{for(const r of records)for(const node of r.addedNodes){
  if(node.matches?.('[data-cut]'))observer.observe(node)
  node.querySelectorAll?.('[data-cut]').forEach(el=>observer.observe(el))
 }}).observe(document.documentElement,{childList:true,subtree:true})
}
function dockResize(box){
 let grip=document.getElementById('dockGrip')
 if(!grip){
  grip=document.createElement('div');grip.id='dockGrip';grip.tabIndex=0;grip.role='separator';grip.ariaLabel='Resize panel';grip.setAttribute('aria-orientation','vertical')
  box.before(grip)
 }
 const left=localStorage.deskSide==='left',key='dockWidth/'+qRoute+'/'+(left?'left':'right')
 grip.hidden=box.hidden;grip.style.order=left?'-1':'1'
 if(left)box.after(grip);else box.before(grip)
 function resize(w,save){
  w=Math.round(Math.min(Math.max(270,w),innerWidth*.75))
  box.style.flexBasis='min('+w+'px,75vw)';grip.setAttribute('aria-valuenow',w)
  if(save)localStorage[key]=w
 }
 resize(+localStorage[key]||Math.min(360,innerWidth*.38))
 grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(box.offsetWidth+((e.key==='ArrowLeft')===left?-16:16),true)}}
 grip.onpointerdown=e=>{
  e.preventDefault();grip.setPointerCapture(e.pointerId)
  const x=e.clientX,w=box.offsetWidth
  grip.onpointermove=e=>resize(w+(left?1:-1)*(e.clientX-x),true)
  grip.onlostpointercapture=()=>grip.onpointermove=null
 }
}
