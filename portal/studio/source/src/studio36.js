// Story data has its own revision, independent of script autosaves and footage.
const reelUrl36=(scope,shot='',panel='',mode='storyboard')=>qUrl(scope,'flow')+'&'+new URLSearchParams({mode,shot,panel})
async function connectStory36(q,prefetched=null){
 const canStory=!q.positionTabs||q.positionTabs.includes('flow/story'),enabled=qOn(qScope,'flow')&&canStory,editable=enabled&&qLevel(qScope,'flow')==='Edit'
 let revision,board={shots:[]},queue=Promise.resolve(),pending=0,failed=false
 // Keep edits and storyboard refreshes inside this group, including when
 // two groups are open in different tabs of the same project.
 const channelScope=qParams.has('moduleGroup')?qScope+'/'+portalTarget():qScope
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('cut/'+channelScope):null
 // A storyboard revision is already committed when its shooting calls are
 // published. Retry only that projection and coalesce later saved schedules.
 const calendarState=document.createElement('small')
 calendarState.setAttribute('role','status')
 calendarState.hidden=true
 $('#qbSave')?.after(calendarState)
 let latestCalendar=0,calendarWarning=false
 const calendar=flowSyncQueue67(async job=>{
  await syncCalendar42(job.snapshot,qScope)
  if(job.number===latestCalendar){calendarState.hidden=true;q.recovery?.calendar(false)}
 },null,()=>busy,retrying=>{
  if(retrying){
   calendarState.textContent='Calendar sync retrying…'
   if(!calendarWarning)note('Storyboard saved. Retrying the calendar update.')
  }
  calendarWarning=retrying
 })
 function publishCalendar(snapshot){
  if(!snapshot.calendar42&&!calendar.pending()&&!db.markers?.some(m=>m.shoot42===qScope))return
  calendarState.hidden=false
  q.recovery?.calendar(true)
  calendarState.textContent='Calendar sync pending…'
  calendar({snapshot,number:++latestCalendar})
 }
 async function refresh(initial=false){
  if(!enabled||pending||failed)return
  const before=revision
  try{
   const r=(initial&&await prefetched)||await qApi(qScope,'story',null,true)
   if(pending||before!==revision||failed)return
   q.storyReadOnly=!editable
   if(!initial&&revision===r.revision)return
   revision=r.revision;board=r.data||{shots:[]}
   if((calendar.pending()||initial&&q.recovery?.read().calendar)&&editable)publishCalendar(board)
   if(!initial)window.dispatchEvent(new Event('storychange'))
  }catch{q.storyReadOnly=true;note('Storyboard could not load. Reopen the project to retry.')}
 }
 Object.assign(q,{
  editMap46:qLevel(qScope,'writer')==='Edit'&&qOn(qScope,'writer'),
  mapRights50:s=>qOn(s||qScope,'writer')&&qLevel(s||qScope,'writer')==='Edit',
  writeMap46:async(key,patch,encode,source)=>{
    const scope=source||qScope
    if(!q.mapRights50(scope))throw Error('Requires Cutroom editing access.')
    const {revision,data}=await qApi(scope,'writer')
    if(!data?.update)throw Error('Save the linked Cutroom first.')
    if(patch.created49&&!data.items.some(i=>i.assetKey===key))data.items.push({name:patch.created49,category:'Locations',id:key,assetKey:key,anchors:[]})
    if(key!=='global46'&&!data.items?.some(i=>i.assetKey===key))throw Error('Edit this location in its source project.')
    data.update=encode(data.update)
    if(key==='global46')data.global46={...data.global46,...patch}
    else for(const row of data.items)if(row.assetKey===key)row.plan42={...row.plan42,...patch}
    const result=await qApi(scope,'writer',{revision,data})
    if(scope!==qScope){
     if(typeof BroadcastChannel==='function'){const c=new BroadcastChannel('cut/'+scope);c.postMessage({map46:key,patch,before:revision,after:result.revision});c.close()}
     window.dispatchEvent(new CustomEvent('linkedmap50',{detail:scope}))
     return
    }
    qPeer=data;channel?.postMessage({map46:key,patch,before:revision,after:result.revision})
    window.dispatchEvent(new Event('scriptchange'))
  },
  sources46:()=>scopes43().filter(s=>s!==qScope&&qOn(s,'flow')).map(s=>[s,scopeName(s)]),
  fetch46:async s=>(await qApi(s,'story',null,true)).data,
  dest42:()=>[...departments().map(d=>['d/'+d,d+' · Shooting']),...(db.calendars||[]).map(c=>[c.id,c.name])],
  storyFocus:{...timing44(qParams),shot:qParams.get('shot')||'',panel:qParams.get('panel')||''},
  storyMode:canStory&&(['storyboard','animatic'].includes(qParams.get('mode'))||!!q.positionTabs&&!q.positionTabs.some(t=>t.startsWith('flow/')&&t!=='flow/story')),animaticMode:qParams.get('mode')==='animatic',
  async scene38(el,id,number){
   try{
    const data=await loadCut(qScope),names=new Set(board.shots.filter(s=>s.sceneId===id).map(s=>s.scene+'_'+s.shotCode))
    const rows=(data.shots||[]).filter(c=>names.has(c.name)||String(c.scene)===String(number)).sort((a,b)=>a.start-b.start)
    if(!rows.length)throw Error()
    el.innerHTML=cutMarkup({scope:qScope,id:rows[0].id,at:rows[0].start,rangeStart:rows[0].start,rangeEnd:Math.max(...rows.map(c=>c.start+c.length))})
    mountCut(el.firstChild)
   }catch{el.textContent='No linked footage'}
  },
  storyMaster:id=>{
   const shot=board.shots.find(a=>a.sceneId===id&&a.panels.some(p=>p.image))
   const image=shot&&(shot.panels.find(p=>p.id===shot.masterPanelId&&p.image)||shot.panels.find(p=>p.image))?.image
   return /^\/media\/[a-f0-9-]{36}$/i.test(image)?image:''
  },
  panel46:id=>board?.shots?.flatMap(s=>s.panels||[]).find(p=>p.id===id),storySnapshot59:()=>board,story:()=>structuredClone(board),storyReadOnly:!editable,
  bibles:()=>visibleProjects().filter(t=>qOn('p/'+t.id,'writer')).map(t=>({id:'p/'+t.id,name:t.title})),
  loadBible:async s=>{const d=(await qApi(s,'writer',null,true)).data;return {global46:d?.global46,items:d?.items||[],rows:d?.rows||[],tags:d?.scriptTags||[],boards:d?.boardPreviews||[]}},
  script:()=>{const d=qRoute==='writer'?q.data:qPeer;return {global46:d?.global46,boards:d?.boardPreviews||[],items:[...(d?.items||[]),...(q.inherited42||[])],rows:d?.rows||[],tags:d?.scriptTags||[]}},
  openStory:(shot='',panel='',mode='storyboard')=>{if(!enabled)return note('Enable SceneFlow for this project');window.open(reelUrl36(qScope,shot,panel,mode),'_blank','noopener')},
  awaitStory:async()=>{
   await queue
   try{await calendar.settle()}catch{throw Error('Storyboard saved. Calendar sync is pending. Retry before leaving.')}
  },share:shareProduction36,renderStory:(el,opts)=>showReel36(el,q.story(),qScope,opts),
  saveStory:next=>{
   if(q.storyReadOnly||failed)return Promise.reject(Error('Storyboard is read only. Reopen to load the current revision.'))
   const snapshot=structuredClone(next);board=snapshot;pending++
   $('#qbSave').textContent='Saving…'
   queue=queue.then(async()=>{
    const r=await qApi(qScope,'story',{revision,data:snapshot})
    revision=r.revision;channel?.postMessage('story')
    publishCalendar(snapshot)
    if(pending===1)$('#qbSave').textContent='Saved'
   }).catch(e=>{if(!failed)note(e.message);failed=true;$('#qbSave').textContent='Save failed';throw e}).finally(()=>pending--)
   queue.catch(()=>{});return queue
  }
 })
 if(channel)channel.onmessage=e=>{if(e.data?.map46){if(qRoute==='writer')q.acceptMap46?.(e.data);else qOther().then(()=>window.dispatchEvent(new Event('scriptchange')))}if(e.data==='story')refresh();if(e.data==='writer'&&qRoute==='flow')qOther().then(()=>window.dispatchEvent(new Event('scriptchange')))}
 q.scriptUpdated=async()=>{
  channel?.postMessage('writer')
  if(!editable||failed||!board.shots.some(s=>s.follow71))return
  await refresh()
  const next=syncCoverage71(board,q.data)
  if(next!==board){await q.saveStory(next);window.dispatchEvent(new Event('storychange'))}
 }
 q.syncCoverage71=b=>syncCoverage71(b,qRoute==='writer'?q.data:qPeer)
 window.addEventListener('focus',()=>refresh())
 window.addEventListener('beforeunload',e=>{if(failed||pending||calendar.pending()){e.preventDefault();e.returnValue=''}})
 await refresh(true)
}
function timing44(p){
 const at=Number(p.get('at')),rangeStart=Number(p.get('from')),rangeEnd=Number(p.get('to'))
 if(![at,rangeStart,rangeEnd].every(Number.isFinite)||rangeStart<0||rangeEnd<=rangeStart)return {}
 return {at:at>=rangeStart&&at<rangeEnd?at:rangeStart,rangeStart,rangeEnd}
}
function productionRef36(scope,kind,p){
 const o={...timing44(p),scope,kind,shared36:true,id:p.get('source')||'board',name:(p.get('name')||qKinds[kind]).slice(0,160)}
 for(const key of ['board','card','folder','boardMode','item','image','mode','shot','panel'])if(p.has(key))o[key]=p.get(key)
 return o
}
function productionLink36(ref){
 if(qParams.has("localModule"))return "/#/Module/"+encodeURIComponent(portalProjectId)
 if(portalMood&&ref.kind==="writer"&&ref.scope===qScope)return portalBoardLink(ref)
 const p=new URLSearchParams({shared36:'1',name:ref.name})
 for(const key of ['board','card','folder','boardMode','item','image','mode','shot','panel'])if(ref[key]!=null)p.set(key,ref[key])
 if(ref.rangeEnd>ref.rangeStart){p.set('from',ref.rangeStart);p.set('to',ref.rangeEnd);p.set('at',ref.at)}
 return qUrl(ref.scope,ref.kind,ref.item||'')+'&'+p
}
function shareProduction36(options={}){
 const flow=!!options.shot||qRoute==='flow'
 const ref={...options,shared36:true,scope:qScope,kind:flow?'flow':'writer',id:options.item||options.card||options.shot||'board',name:options.name||(flow?'Storyboard':'Mood board'),boardMode:flow?undefined:options.mode,mode:flow?(options.animatic?'animatic':'storyboard'):undefined}
 const ranges=options.ranges
 delete ref.ranges
 const rangeUI=ranges?'<label>Loop<select name="loop44">'+Object.keys(ranges).map(n=>option(n,n,'Shot')).join('')+option('Custom','Custom range')+'</select></label><div style="display:flex;gap:10px"><label>From (seconds)<input name="start44" type="number" step="any" min="0" required></label><label>To (seconds)<input name="end44" type="number" step="any" min="0" required></label></div>':''
 function sync(){
 if(!ranges)return
 const a=Number(f.elements.start44.value),b=Number(f.elements.end44.value)
 if(!(a>=0&&a<b&&b<=ranges['Whole animatic'][1]))throw Error('Choose a range within the animatic.')
 ref.rangeStart=a;ref.rangeEnd=b;ref.at=options.at>=a&&options.at<b?options.at:a
 }

 const boardShare=portalMood&&ref.kind==='writer'
 const shareKey=crypto.randomUUID()
 const f=officeForm('Share · '+ref.name,rangeUI+'<div class="dsTools"><button type="button" class="tab" id="copy36">Copy link</button><button type="button" class="tab" id="copyComment44">Copy with comment</button></div><label>Send to<select name="dest">'+(boardShare?'<option value="#project">Project Messages</option>'+deskChannels().filter(isTeamRoute).map(n=>option('#'+n,n)).join(''):'<option value="">#thread</option>'+deskChannels().filter(n=>n!=='Item only').map(n=>option('#'+n,'#'+channelLabel(n))).join(''))+'</select></label><textarea name="message" placeholder="Message · #thread"></textarea>',async x=>{
  sync();if(!x.dest)throw Error('Choose a destination')
  const n=x.dest.slice(1)
  if(boardShare){
    await window.qStudio.flush?.()
    await shareProjectCard(ref.card,shareKey,x.message.trim()||ref.name,[],ref,n==='project'?undefined:[n])
  } else await deliver({...msg('',x.message.trim(),'Message'),id:shareKey,reference:ref,...(x.dest.startsWith('@')?{direct:[actor,n]}:{channel:n})})
  close();note('Link sent')
 },'Send link')
 if(ranges){
 const {loop44,start44,end44}=f.elements
 loop44.onchange=()=>{if(ranges[loop44.value]){const [a,b]=ranges[loop44.value];start44.value=a;end44.value=b}}
 start44.oninput=end44.oninput=()=>loop44.value='Custom'
 loop44.onchange()
 }
 if(options.shot){
  sync()
  navigator.clipboard?.writeText(location.origin+productionLink36(ref)).then(()=>note('Timecode copied')).catch(()=>note('Use Copy link to copy this point'))
 }
 for(const b of f.querySelectorAll('#copy36,#copyComment44'))b.onclick=async()=>{
 try{sync()}catch(e){f.querySelector('[role=alert]').textContent=e.message;return}
 const url=location.origin+productionLink36(ref),value=[b.id==='copyComment44'?f.elements.message.value.trim():'',url].filter(Boolean).join('\n')
 try{await navigator.clipboard.writeText(value);note('Copied')}catch{const field=document.createElement('textarea');field.readOnly=true;field.value=value;f.prepend(field);field.select()}
 }
}
function showReel36(el,board,s,opts={}){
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
   const src=/^\/media\/[a-f0-9-]{36}$/i.test(p.image)?p.image:''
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
  b.innerHTML=(/^\/media\/[a-f0-9-]{36}$/i.test(f.panel.image)?'<img loading="lazy" src="'+E(f.panel.image)+'" alt="">':'')+E(f.shot.name)+' '+String.fromCharCode(65+f.index)
  b.onclick=()=>{stop();time=f.start;if(loop&&(time<lo||time>=hi))controls.lastChild.click();draw()};strip.append(b)
 }
 play.onclick=()=>{if(raf)return stop();last=performance.now();raf=requestAnimationFrame(step);play.textContent='Ⅱ'}
 seek.oninput=()=>{time=Number(seek.value);draw()}
 for(const b of [prev,next])b.onclick=()=>{stop();const list=loop?frames.filter(f=>f.start<hi&&f.end>lo):frames;time=list[(list.indexOf(current)+(b===prev?-1:1)+list.length)%list.length].start;draw()}
 display();draw();return stop
}
async function projectReel36(el,s){
 const [story,flow]=await Promise.all([qApi(s,'story',null,true),qApi(s,'flow',null,true)])
 if(!el.isConnected)return
 const hasStory=story.data?.shots?.length,video=flow.data?.shots?.find(c=>c.url)
 const choices=[...(hasStory?['Storyboard','Animatic']:[]),...(video?['Video']:[])]
 const bar=document.createElement('div'),box=document.createElement('div')
 bar.className='pjPath';el.replaceChildren(bar,box)
 if(!choices.length){el.innerHTML=connect54('SceneFlow')+deskOpen(s,'flow','Create storyboard',{mode:'storyboard'});return}
 let stop
 for(const n of choices){
  const b=document.createElement('button');bar.append(b);b.textContent=n
  b.onclick=()=>{
   stop?.();for(const v of bar.children)v.className='tab '+(v===b?'sel':'')
   if(n==='Video'){
    const length=deskCut(flow.data,video.id).duration
    box.innerHTML='<label>Loop from <input type="number" min="0" value="0" style="width:64px"></label><label> to <input type="number" style="width:64px" value="'+Number(length)+'"></label><div></div>'
    const [a,z]=box.querySelectorAll('input'),target=box.lastChild
    a.onchange=z.onchange=()=>{if(+a.value<0||+a.value>=+z.value||+z.value>length)return note('Choose a range within the video');target.innerHTML=cutMarkup({id:video.id,scope:s,at:+a.value,rangeStart:+a.value,rangeEnd:+z.value});mountCut(target.firstChild)}
    a.onchange()
   }else stop=showReel36(box,story.data,s,{mode:n,embedded:true})
  }
 }
 bar.children[choices.indexOf(hasStory?'Animatic':'Video')].click()
}
function moodPreview36(el,s,data){
 const key='mood50/'+actor+'/'+s
 const tabs=new Map(Object.entries({main:'Freeform',Scenes:'Scenes',Departments:'Departments','Beat Board':'Step board',planning:'Planning',storyboard:'Storyboard'}))
 for(const [id,t] of Object.entries(data.boardTabs||{}))if(t.removed||t.hidden)tabs.delete(id);else tabs.set(id,t.name||tabs.get(id)||'Board')
 for(const c of data.boardPreviews||[])if(!tabs.has(c.board)&&!data.boardTabs?.[c.board])tabs.set(c.board,db.deskCards?.[s]?.find(r=>r.id===c.board)?.name||'Saved board')
 const selected=localStorage[key]||'main'
 el.innerHTML='<div class="pjPath"><select aria-label="Mood board">'+[...tabs].map(([id,n])=>option(id,n,selected)).join('')+'</select><span></span></div><div></div>'
 const pick=el.querySelector('select')
 pick.onchange=()=>{
 localStorage[key]=pick.value
 pick.nextElementSibling.innerHTML=deskOpen(s,'writer','Open board',{board:pick.value})
 const box=el.lastChild
 if(qLevel(s,'writer')==='Edit'){
 const frame=document.createElement('iframe')
 frame.title='Mood board · '+scopeName(s);frame.loading='lazy';frame.className='mini50'
 frame.src='/studio?'+new URLSearchParams({...selectedDesk,scope:s,project:s.slice(2),module:'writer',as:actorId,board:pick.value,mini50:1})
 box.replaceChildren(frame)
 }else box.innerHTML=(data.boardPreviews||[]).filter(c=>c.board===pick.value).map(c=>'<div>'+E(c.label)+(c.image?'<img class="img50" src="'+E(safeResource(c.image))+'">':'')+'</div>').join('')||'No cards yet'
 }
 pick.onchange()
}


document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-anim44]');if(!b)return
 e.stopPropagation();e.preventDefault()
 const o=JSON.parse(b.dataset.anim44),el=b.nextElementSibling
 if(el.firstChild){el.replaceChildren();b.textContent='Preview';return}
 b.disabled=true
 try{const r=await qApi(o.scope,'story',null,true);showReel36(el,r.data,o.scope,{...o,mode:'Animatic',embedded:true,view:true});b.textContent='Hide preview'}
 catch{note('Animatic unavailable')}finally{b.disabled=false}
},true)

async function syncCalendar42(snapshot,scope){
 const dest=snapshot.calendar42,project=scopeName(scope),auto=dest==='@'||dest?.startsWith('d/'),id=auto?'shoot42/'+(dest==='@'?scope:dest):dest
 const rows=dest?snapshot.shots.flatMap(s=>[s,...(s.panels||[]).flatMap((p,i)=>p.call45?[{...s,...p.call45,id:p.id,shotCode:s.shotCode+' '+String.fromCharCode(65+i)}]:[])]).filter(s=>s.shootDay&&s.shootStart!=null).map(s=>{
  const time=n=>((Math.floor(n/60)%12)||12)+':'+String(n%60).padStart(2,'0')+(n%1440<720?'a':'p')
  return {id:'shoot/'+scope+'/'+s.id,shoot42:scope,calendarId:id,code46:s.scene+'-'+s.shotCode,image46:((s.panels?.find(p=>p.id===s.id||p.id===s.masterPanelId)||s.panels?.[0])?.image||'').replace(/^data:.*$/,''),title:time(s.shootStart)+'–'+time(s.shootStart+(s.shootMinutes||60))+' · '+project+' · '+s.scene+'-'+s.shotCode+' '+(s.camera||'')+' '+(s.description||s.action||'').slice(0,64),date:s.shootDay,end:s.shootDay,kind:'Milestone',by:actor}
 }):[]
 const calls=[...new Map(rows.map(row=>[row.id,row])).values()]
 const same=m=>m.shoot42===scope,signature=ms=>JSON.stringify(ms.map(m=>[m.id,m.title,m.date,m.calendarId,m.image46]))
 const create=auto&&!db.calendars?.some(c=>c.id===id)
 if(!create&&signature((db.markers||[]).filter(same))===signature(calls))return
 if(!await save(()=>{
  if(create)(db.calendars||=[]).push({id,name:(dest==='@'?project:dest.slice(2))+' · Shooting',by:actor,dept:dest==='@'?'':dest.slice(2)})
  db.markers=[...(db.markers||[]).filter(m=>!same(m)),...calls]
 },()=>{},false,true,true))throw Error('Calendar sync pending.')
}

// Anchor coverage to block IDs, adjusting the two boundaries within edited blocks.
function syncCoverage71(board,script){
 if(!script?.rows?.length||!board.shots.some(s=>s.follow71))return board
 const rows=script.rows,index=new Map(rows.map((r,i)=>[r.id,i]))
 let changed=false
 const shots=board.shots.map(s=>{
  if(!s.follow71||!s.passages?.length)return s
  const marks=s.passages.filter(m=>index.has(m.id))
  if(!marks.length)return s
  const first=marks[0],last=marks.at(-1),start=index.get(first.id),end=index.get(last.id)
  if(start>end)return s
  function boundary(m,right){
   const text=rows[index.get(m.id)].text,old=m.source71
   let pos=right?m.end:m.start
   if(old==null){
    const found=m.text?text.indexOf(m.text): -1
    if(found>=0&&text.slice(m.start,m.end)!==m.text)pos=found+(right?m.text.length:0)
   }else if(text!==old){
    let a=0,b=0,n=Math.min(text.length,old.length)
    while(a<n&&old[a]===text[a])a++
    while(b<n-a&&old[old.length-1-b]===text[text.length-1-b])b++
    if(pos>old.length-b||pos===old.length-b&&(right||pos>a))pos+=text.length-old.length
    else if(pos>a)pos=right?text.length-b:a
   }
   return Math.min(text.length,Math.max(0,pos))
  }
  const passages=[],action=[],dialogue=[],cast=[]
  let speaker='',heading=''
  for(let j=start-1;j>=0;j--){
   if(!speaker&&rows[j].type==='Character')speaker=rows[j].text
   if(rows[j].type==='Scene Heading'){heading=rows[j].text;break}
  }
  for(let j=start;j<=end;j++){
   const r=rows[j],lo=j===start?boundary(first,false):0,hi=j===end?boundary(last,true):r.text.length
   if(r.type==='Scene Heading'&&j>start)break
   const text=r.text.slice(lo,hi)
   passages.push({id:r.id,start:lo,end:Math.max(lo,hi),text,source71:r.text})
   if(r.type==='Character')speaker=r.text
   if(!text.trim())continue
   if(r.type==='Action')action.push(text)
   if(['Dialogue','Parenthetical','Character'].includes(r.type)&&speaker)cast.push(speaker)
   if(r.type==='Dialogue')dialogue.push([speaker,text].filter(Boolean).join(': '))
  }
  const keys=new Set((script.scriptTags||[]).filter(t=>passages.some(m=>m.id===t.blockId&&t.start<m.end&&t.end>m.start)).map(t=>t.key))
  const refs=(script.items||[]).filter(i=>!['Notes','Scenes'].includes(i.category)&&(keys.has(i.assetKey)||i.anchors?.includes(s.sceneId)||i.anchor===s.sceneId&&s.sceneId))
  const src={tags:[...new Set([...refs.map(i=>i.name),...cast])],characters:[...new Set([...refs.filter(i=>i.category==='Cast').map(i=>i.name),...cast])],tagKeys:refs.map(i=>i.assetKey).filter(Boolean)}
  const next={...s,passages,action:action.join('\n'),dialogue:dialogue.join('\n'),derived71:src}
  if(heading&&s.location===s.heading){next.heading=heading;next.location=heading}
  if(s.description&&[s.passages[0].text,s.action,s.action?.split('\n')[0]].includes(s.description))next.description=s.description===s.action?next.action:passages[0].text
  for(const k of Object.keys(src)){
   const old=s.derived71?.[k]||[]
   next[k]=[...new Set([...(s[k]||[]).filter(x=>!old.includes(x)),...src[k].filter(x=>!s.excluded?.includes(k==='tagKeys'?refs.find(i=>i.assetKey===x)?.name:x))])]
  }
  if(JSON.stringify(next)===JSON.stringify(s))return s
  changed=true
  return next
 })
 return changed?{...board,shots}:board
}
