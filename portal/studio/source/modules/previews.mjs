// Original Studio playback controls. The host supplies the media policy and authorized data.
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
// Build a playback view from the same layer order as the editor.
export function deskCut(data,id){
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
export function cutMarkup(o){
 const data={scope:o.scope,id:o.clipId||o.id,at:o.at??o.time??o.start??0,rangeStart:o.rangeStart,rangeEnd:o.rangeEnd}
 return '<div class="cut35" data-cut="'+E(JSON.stringify(data))+'"><div class="cutScreen"><video playsinline preload="metadata"></video><img alt="" hidden></div><div class="cutBar"><button type="button" aria-label="Play">▶</button><div><input type="range" min="0" max="1" step="any" aria-label="Seek timeline"><button type="button" title="Jump to shared frame" aria-label="Jump to shared frame"></button></div><label><input type="checkbox" checked> Loop</label></div></div>'
}
export function playCut(box,data,media){
 const o=JSON.parse(box.dataset.cut)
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
   const valid=clip&&!clip.blank&&media(clip.url)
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
export function showReel(el,board,s,opts={},reelUrl36,media){
 const shots=(board?.shots||[]).filter(a=>!opts.scene||a.sceneId===opts.scene)
 let time=0,raf=0,last=0,current=null,mode=opts.mode||'Storyboard',duration=0
 const frames=shots.flatMap(shot=>(shot.panels||[]).map((panel,index)=>{
  const start=duration;duration+=Number(panel.duration)||1
  return {start,end:duration,shot,panel,index}
 }))
 const chosen=frames.find(f=>f.panel.id===opts.panel)||frames.find(f=>f.shot.id===opts.shot)
 const lo=Number(opts.rangeStart)||0,hi=Math.min(duration,Number(opts.rangeEnd)||0)
 const linked=lo>=0&&hi>lo
 let loop=linked
 const marker=linked?(opts.at>=lo&&opts.at<hi?Number(opts.at):lo):chosen?.start||0
 time=marker
 const link=(f,anim=false)=>reelUrl36(s,f?.shot.id,f?.panel.id,anim?'animatic':'storyboard')
 el.innerHTML='<div class="reel36"><nav></nav><div class="r36picture"><img alt=""></div><div class="r36transport"><button type="button" aria-label="Previous panel">‹</button><button type="button" aria-label="Play animatic">▶</button><input type="range" min="0" step=".01" max="'+duration+'" aria-label="Animatic time"><button type="button" aria-label="Next panel">›</button></div><article></article><div class="r36strip"></div></div>'
 const root=el.firstChild,nav=root.firstChild,screen=root.children[1],img=screen.firstChild,controls=root.children[2],detail=root.children[3],strip=root.lastChild
 const [prev,play,seek,next]=controls.children
 if(!frames.length){root.innerHTML='<p>No planned shots here yet.</p>'+(opts.view?'':'<a target="_blank" rel="noopener" href="'+E(link())+'">Open Storyboard ↗</a>');return ()=>{}}
 function bounds(){
 seek.min=loop?lo:0;seek.max=loop?hi:duration
 if(loop&&(time<lo||time>=hi))time=marker
 }
 if(linked){
 const toggle=document.createElement('button'),jump=document.createElement('button')
 toggle.type=jump.type='button';toggle.textContent='Loop';jump.textContent='◆';jump.title='Jump to shared frame'
 toggle.setAttribute('aria-pressed','true')
 toggle.onclick=()=>{loop=!loop;toggle.setAttribute('aria-pressed',String(loop));bounds();draw()}
 jump.onclick=()=>{time=marker;draw()};controls.append(jump,toggle);bounds()
 }
 function draw(){
  if(loop)time=Math.max(lo,Math.min(time,hi-.000001))
  const f=frames.find(f=>time<f.end)||frames.at(-1),p=f.panel,t=Math.min(1,(time-f.start)/(f.end-f.start)*(p.speed||1))
  if(current!==f){
   current=f
   const shot=f.shot
   const src=media(p.image)?p.image:''
   if(src)img.src=src;else img.removeAttribute('src')
   img.hidden=!src;screen.dataset.empty=src?'':'Undrawn panel'
   const text=[shot.description,shot.action,shot.dialogue,p.caption,[shot.camera,shot.cameraNotes].filter(Boolean).join(' · ')].filter(Boolean)
   detail.innerHTML='<b>'+E([shot.scene,shot.name,String.fromCharCode(65+f.index)].filter(Boolean).join(' · '))+'</b>'+(opts.view?'':'<a target="_blank" rel="noopener" href="'+E(link(f,mode==='Animatic'))+'">Open ↗</a>')+text.map(v=>'<p>'+E(v)+'</p>').join('')
   for(const b of strip.children)b.setAttribute('aria-current',b.dataset.panel===p.id?'true':'false')
   const active=strip.querySelector('[aria-current=true]')
   if(active&&!strip.hidden)strip.scrollLeft=active.offsetLeft-strip.offsetLeft
  }
  const a=p.cameraA||{},b=p.cameraB||a,mix=(k,d=0)=>Number(a[k]??d)*(1-t)+Number(b[k]??a[k]??d)*t
  img.style.transform='scale('+mix('zoom',1)+') translate('+(-mix('x'))+'%,'+(-mix('y'))+'%)'
  seek.value=time
 }
 function stop(){cancelAnimationFrame(raf);raf=0;play.textContent='▶'}
 function step(now){if(!root.isConnected)return stop();time+=(now-last)/1000;last=now;if(loop)time=lo+(time-lo)%(hi-lo);else time%=duration;draw();raf=requestAnimationFrame(step)}
 function display(){
  detail.hidden=mode==='Animatic';screen.hidden=false;strip.hidden=mode!=='Storyboard'
  nav.hidden=!!opts.embedded;nav.innerHTML=['Storyboard','Animatic'].map(n=>'<button type="button" aria-pressed="'+(mode===n)+'">'+n+'</button>').join('')
  for(const b of nav.children)b.onclick=()=>{mode=b.textContent;display();current=null;draw()}
 }
 for(const f of frames){
  const b=document.createElement('button');b.type='button';b.dataset.panel=f.panel.id;b.title=f.shot.name
  b.innerHTML=(media(f.panel.image)?'<img loading="lazy" src="'+E(f.panel.image)+'" alt="">':'')+E(f.shot.name)+' '+String.fromCharCode(65+f.index)
  b.onclick=()=>{stop();time=f.start;if(loop&&(time<lo||time>=hi))controls.lastChild.click();draw()};strip.append(b)
 }
 play.onclick=()=>{if(raf)return stop();last=performance.now();raf=requestAnimationFrame(step);play.textContent='Ⅱ'}
 seek.oninput=()=>{time=Number(seek.value);draw()}
 for(const b of [prev,next])b.onclick=()=>{stop();const list=loop?frames.filter(f=>f.start<hi&&f.end>lo):frames;time=list[(list.indexOf(current)+(b===prev?-1:1)+list.length)%list.length].start;draw()}
 display();draw();return stop
}

export function drawOrgChart(s,{name,boss,parts},v={},write=false){
 const nodes=[],edges=[]
 function add(id,name,x,y,parent='',color='#e3f0ec'){
  nodes.push({id,name:v.names?.[id]||name,x,y,color,...v.positions?.[id]})
  if(parent)edges.push([parent,id])
 }
 add('root',[name,boss].filter(Boolean).join(' · '),Math.max(15,(parts.length-1)*88+15),15)
 parts.forEach((t,i)=>{
  const id='team:'+JSON.stringify([t.dept,t.name||t.title,t.id]),x=15+i*176
  const parent=parts.find(a=>a!==t&&!a.dept&&a.name===t.dept)
  add(id,t.name||t.title||'Team',x,98,parent?'team:'+JSON.stringify([parent.dept,parent.name,parent.id]):'root','hsl('+((161+i*47)%360)+' 50% 88%)')
  ;[...new Set([t.lead,...(t.members||[])].filter(Boolean))].forEach((n,j)=>add(id+'/'+n,n,x,183+j*75,id,'white'))
 })
 for(const n of v.custom||[])add(n.id,n.name,n.x,n.y)
 const all=[...new Map([...edges,...v.edges||[]].map(pair=>[JSON.stringify(pair),pair])).values()].filter(e=>!v.removed?.includes(JSON.stringify(e)))
 const actions=write?'<button type="button" data-add60 title="Add a card below the selected card">＋ Add card</button><button type="button" data-link60 aria-pressed="false" title="Choose two cards to connect or disconnect">Connect</button><button type="button" data-group62 aria-pressed="false" title="Select cards together">Group</button>':''
 return '<div class="org60" data-chart="'+E(s)+'"><div class="bar63">'+actions+'<div class="zoom63"><button type="button" data-z="-1" aria-label="Zoom out">−</button><button type="button" data-z="0" title="Reset zoom">100%</button><button type="button" data-z="1" aria-label="Zoom in">+</button><button type="button" data-fit63 title="Fit all cards">Fit</button></div></div><div class="view60"><div class="world60" data-edges="'+E(JSON.stringify(all))+'" data-write="'+Number(write)+'" style="width:'+Math.max(900,...nodes.map(n=>n.x+200))+'px;height:'+Math.max(550,...nodes.map(n=>n.y+120))+'px"><svg></svg>'+nodes.map(n=>'<button type="button" data-node="'+E(n.id)+'" style="left:'+n.x+'px;top:'+n.y+'px;background:'+n.color+'">'+E(n.name)+'</button>').join('')+'</div></div></div>'
}
