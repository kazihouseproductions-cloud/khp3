import { applyFlowTask, flowChanged, flowQueueMatches, flowReference, parseFlowMoment, qFlowAvailable } from "./flow-project.mjs"
const qParams=new URLSearchParams(location.search),qRoute=qParams.get('module'),qScope=qParams.get('scope'),qKinds={writer:'Cutroom',flow:'SceneFlow'}
let qSelected='',qPanel='Tasks',qLoading=false,qReady=false
const qConfig=s=>db.suite?.[s]||{},qLead=s=>qIsLead(s,actor),qIsLead=(s,n)=>(n===actor&&!!db?.portal?.manager)||n===boss||(s.startsWith('p/')?[tget(s.slice(2))?.owner,tget(s.slice(2))?.supervisor].includes(n):leadFor(s.slice(2))===n)
const qLevel=(s,k,n=actor)=>positionLevel62(db,s,n,k,qIsLead(s,n))
const qOn=(s,k)=>(qConfig(s)[k]??s.startsWith('p/'))&&qLevel(s,k)!=='Off'
const qTasks=s=>db.tasks.filter(t=>t.parent&&(s.startsWith('p/')?root(t).id===s.slice(2)||t.origin?.scope===s:taskDepts(t).includes(s.slice(2))||t.origin?.scope===s))
const qUrl=(s,k,id="")=>portalUrl(s,k,id)
const qBadge=k=>'<span class="qbIcon '+k+'">'+(k==='writer'?'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 16L16 4q2-2 4 0t0 4L8 20l-5 1z M14 6l4 4M4 16l4 4"/></svg>':k==='flow'?'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l17-5 1 4-17 5v9h17V11H5M7 7l4 3m2-5 4 3M8 16h9"/></svg>':I('projects'))+'</span>'
function qLaunch(s,k){return qOn(s,k)?'<a class="qbLaunch" target="_blank" rel="noopener" href="'+E(qUrl(s,k))+'">'+qBadge(k)+qKinds[k]+'</a>':''}
function qOrigin(t){
 const o=t.origin||t.portalSource
 if(!o)return ''
 if(o.unavailable)return '<small>Source unavailable</small>'
 const label=o.moodboard?'Moodboard':qKinds[o.kind]
 return '<div class="qbOrigin">'+qBadge(o.kind)+'<span>'+E(label+' · '+(o.shot||o.category||o.name)+(o.time!=null?' · '+qTime(o.time):'')+(!t.origin?' · Related':'')+(o.requestedStatus&&o.requestedStatus!==t.status?' · Requested '+o.requestedStatus+' · Use Portal review':'')+(t.status==='Returned'?' · Revision requested':''))+'</span>'+(qOn(o.scope,o.kind)?'<a target="_blank" rel="noopener" href="'+E(qLink(o))+'">Open source</a>':'Module inactive')+'</div>'+qPlayer(o)
}
function qHub(){
 const all=scopes43(),s=qSelected=all.includes(qSelected)?qSelected:''
 const menu=a=>'<button class="'+(s===a?'picked':'')+'" title="'+E(a?breadcrumb44(a):'General')+'" data-act="qsSelect:'+E(a)+'">'+E(a?scopeName(a):'General')+'</button>'
 return head('Modules','')+'<div class="qbHub hub44"><div class="qbMenu">'+menu('')+'<b>Projects</b>'+all.filter(a=>a.startsWith('p/')).map(menu).join('')+'<b>Departments</b>'+all.filter(a=>a.startsWith('d/')).map(menu).join('')+'</div><div class="qbSpace"><div class="qbTitle"><strong>'+E(s?breadcrumb44(s):'General')+'</strong>'+(s?btn('Open directory ↗',(s.startsWith('p/')?'workspaceProject:':'deptSpace:')+s.slice(2),'textbtn'):'')+'</div>'+hub43(s)+'</div></div>'
}
function qTaskRows(ts){return ts.map(t=>'<a class="qbTask" href="/?task='+encodeURIComponent(t.id)+'" target="_blank" rel="noopener">'+(t.origin?qBadge(t.origin.kind):I('tasks'))+'<span><b>'+E(t.title)+'</b><small>'+E((t.owner||'Unassigned')+' · '+(t.due||'No deadline'))+'</small></span><small>'+E(statusName(t))+'</small></a>').join('')||'<p class="qbHint">No linked tasks yet.</p>'}
function qSetup(s){
 if(!qLead(s))return
 const c=qConfig(s),ks=Object.keys(qKinds)
 const f=officeForm('Modules · '+scopeName(s),'<div class="qbStrip">'+ks.map(k=>'<label><input type="checkbox" name="'+k+'" '+(qOn(s,k)?'checked':'')+'> '+qKinds[k]+'</label>').join('')+'</div><small>Turning a module off keeps its work and tasks. Leads retain editing access when active.</small><div class="qbRoles"><b>Studio profile</b><b>Cutroom</b><b>SceneFlow</b>'+db.people.map((n,i)=>'<span>'+E(n)+'</span>'+ks.map(k=>'<select aria-label="'+E(n+' '+qKinds[k])+'" name="'+k+i+'" '+(qIsLead(s,n)?'disabled':'')+'>'+opts(['Off','View','Edit'],qIsLead(s,n)?'Edit':c.roles?.[n]?.[k]||'View')+'</select>').join('')).join('')+'</div><small>These permissions follow the selected studio profile. Profiles can be switched on this site.</small>',async x=>{
 const roles=Object.fromEntries(db.people.map((n,i)=>[n,{writer:x['writer'+i]||'View',flow:x['flow'+i]||'View'}]))
 if(await save(()=>{(db.suite||={})[s]={...c,roles,writer:!!x.writer,flow:!!x.flow}})){close();note('Modules updated')}
 })
}
const reads54=new Map()
function qApi(s,k,body,compact=false){
 const key=JSON.stringify([actor,s,k,compact])
 if(body){reads54.clear();return request54(s,k,body,compact)}
 if(!reads54.has(key)){
  const job=request54(s,k,body,compact).finally(()=>{if(reads54.get(key)===job)reads54.delete(key)})
  reads54.set(key,job)
 }
 return reads54.get(key)
}
function phase55(message,percent){
 const el=document.getElementById?.('phase55')
 if(!el)return
 el.textContent=message
 const progress=document.getElementById('bytes55')
 if(percent==null)progress.removeAttribute('value')
 else progress.value=percent
}
const request54=(scope,kind,body,compact)=>portalModule(scope,kind,body,compact)
const qTime=(t=0)=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+String(Math.floor(t*100)%100).padStart(2,'0')
// Asset IDs can repeat in two documents in the same project. Prefer a
// qualified source, then a legacy source only when its document is unambiguous.
const qDocument=o=>o?.writerDocument||o?.portalBoard
function qLegacyDocument(){
 if(portalMood)return false
 return (db.portal?.boards||[]).filter(b=>b.type===qKinds[qRoute]).length<=1
}
function qSourceMatch(o,i){
 if(!o||o.scope!==qScope||o.kind!==qRoute)return 0
 const key=qDocument(o)
 if(key?key!==portalTarget():!qLegacyDocument())return 0
 const same=i.assetKey&&o.assetKey?o.assetKey===i.assetKey:i.id&&o.id===i.id
 return same?(key?4:3):qRoute==='flow'&&o.id==='group/Shot/'+i.id?(key?2:1):0
}
function qFind(item){
 let best,rank=0
 for(const t of db.tasks){
  const score=qSourceMatch(t.origin,item)
  if(score>rank){best=t;rank=score}
  if(rank===4)break
 }
 return best
}
function qCreate(item,x={}){
 const p=typeof deskProject==='function'?deskProject():qScope.startsWith('p/')?tget(qScope.slice(2)):null,team=x.team||(!p?qScope.slice(2):item.department||p.team),owner=x.owner??(db.people.includes(item.owner)?item.owner:'')
 const task=newQuickTask(x.title||item.name,{parent:p?.id,department:team,owner,due:x.due??item.due??'',supervisorName:p?.supervisor||leadFor(team)})
 task.origin=portalMessageReference({...item,kind:qRoute,scope:qScope});task.caption=[qKinds[qRoute],item.category,item.shot,item.time!=null?qTime(item.time):'',item.author].filter(Boolean).join(' · ')
 if(typeof deskEnrich==='function')deskEnrich(task,item,p)
 if(qRoute==='flow'&&['Feedback','Shots','Shot'].includes(item.category)){
  if(!x.team&&!item.department)task.origin.defaultTeam=team
  qFlowApply(task,item,true)
 }
 return task
}
function qFlowApply(t,i,initial=false){
 if(!initial&&i.stage&&i.stage!==t.origin.stage&&(!t.stage||t.stage===t.origin.projectedStage||t.stage===t.origin.stage)){
  deskEnrich(t,{stage:i.stage})
  t.origin.projectedStage=t.stage
 }
 if(initial&&t.stage)t.origin.projectedStage=t.stage
 if(applyFlowTask(t,i,db.people,qTime,initial))
  note('Use Portal review controls for '+t.origin.requestedStatus+' · '+t.title)
}
const qFlowBoard=()=>portalTarget()||qParams.get('localModule')||''
function qFlowRows(data){
 const shots=data?.shots||[],ids=new Set(shots.map(c=>c.id))
 return [...(data?.items||[]),...shots].filter(i=>qFlowAvailable(i)&&(!i.clipId||ids.has(i.clipId))).map(flowReference)
}
const qVisibleItems=data=>qRoute==='flow'?qFlowRows(data):[...(data?.items||[]),...(data?.shots||[])]
async function qSync(data){
 if(!data?.items||qRoute!=='flow'||window.qStudio?.view)return
 const clips=new Map((data.shots||[]).map(c=>[c.id,c]))
 const notes=new Map(data.items.filter(i=>i.category==='Feedback'&&qFlowAvailable(i)&&(!i.clipId||clips.has(i.clipId))).map(i=>[i.id,i]))
 const ids=new Set(qLegacyDocument()?data.items.map(i=>i.id):[]),board=qFlowBoard(),waiting=[],changes=[],removed=[],related=[]
 for(const t of db.tasks){
  // A viewer may read the current status without being able to edit its plan.
  if(db.portal&&!db.portal.manager&&t.owner!==actor)continue
  const ref=t.portalSource
  if(ref&&qSourceMatch(ref,ref)&&['Feedback','Shots'].includes(ref.category)){
   const unavailable=!(ref.category==='Feedback'?notes:clips).has(ref.id)
   if(unavailable!==!!ref.unavailable||ref.replies)related.push({ref,unavailable})
  }
  const o=t.origin
  if(o?.kind!=='flow'||o.scope!==qScope||qFind({id:o.id})!==t)continue
  let item
  if(o.category==='Feedback')item=notes.get(o.id)
  else if(o.category==='Shots'||o.id?.startsWith('group/Shot/'))item=clips.get(o.link||o.clipId||o.id)
  else if(o.id?.startsWith('group/Scene/')){
   const target=[...clips.values()].find(c=>c.scene===o.id.slice('group/Scene/'.length))
   if(target){
    if(o.unavailable||o.link!==target.id)changes.push({t,sceneLink:target.id})
    continue
   }
  }else continue
  if(!item){if(!o.unavailable||o.replies)removed.push(t)}
  else if(flowChanged(t,item))changes.push({t,item})
 }
 const due=[]
 for(const i of notes.values()){
  if(qFind(i)||!qMine(i)||!i.created)continue
  if(qDue(i))due.push(i)
  else if(qMode()==='After 1 hour')waiting.push({scope:qScope,board,by:actor,item:flowReference(i)})
 }
 const mine=r=>flowQueueMatches(r,qScope,board,ids)&&(r.by===actor||!notes.has(r.item.id)||qFind(r.item))
 const pending=(db.feedbackQueue||[]).filter(mine)
 if(!changes.length&&!removed.length&&!due.length&&!related.length&&JSON.stringify(waiting)===JSON.stringify(pending))return
 const ok=await save(()=>{
  db.feedbackQueue=[...(db.feedbackQueue||[]).filter(r=>!mine(r)),...waiting]
  for(const t of removed){t.origin.unavailable=true;delete t.origin.replies}
  for(const {ref,unavailable} of related){
   if(unavailable)ref.unavailable=true
   else delete ref.unavailable
   delete ref.replies
  }
  for(const {t,item,sceneLink} of changes){
   if(sceneLink){t.origin.link=sceneLink;delete t.origin.unavailable}
   else qFlowApply(t,item)
  }
  for(const i of due)if(!qFind(i))qIssue(i)
 },undefined,false,true,true)
 if(!ok)throw Error('Task sync pending')
}
// The project has its own revision. Only retry the KHP Portal projection, never
// resubmit a saved edit. Keep the earliest reply baseline when saves overlap.
function flowSyncQueue67(sync,media,isBusy,report,schedule=setTimeout){
 let pending=null,running=false,timer=null,delay=1200
 const waiters=[]
 function settled(error){
  for(const w of waiters.splice(0))error?w.reject(error):w.resolve()
 }
 function later(ms){
  if(timer===null)timer=schedule(()=>{timer=null;void run()},ms)
 }
 async function run(){
  if(running||!pending||timer!==null)return
  if(isBusy()){later(350);return}
  running=true
  const job=pending
  pending=null
  try{
   await sync(job.next,job.old)
   if(job.media)await media(job.next,job.old)
   delay=1200
   report(false,job,!!pending)
  }catch(error){
   pending={next:pending?.next||job.next,old:job.old,media:job.media||!!pending?.media}
   report(true)
   settled(Error('Task sync pending. Retry before leaving the editor.'))
   later(delay);delay=Math.min(60000,delay*2)
  }finally{
   running=false
   if(pending&&timer===null)later(0)
   if(!pending)settled()
  }
 }
 const enqueue=(next,old,withMedia=false)=>{
  pending={next,old:pending?pending.old:old,media:withMedia||!!pending?.media}
  if(!running&&timer===null)later(0)
 }
 enqueue.pending=()=>!!pending||running
 enqueue.settle=()=>{
  if(!enqueue.pending())return Promise.resolve()
  const done=new Promise((resolve,reject)=>waiters.push({resolve,reject}))
  if(!running&&schedule===setTimeout){clearTimeout(timer);timer=null;void run()}
  return done
 }
 return enqueue
}
function qRenderModule(){
 syncPortalThreads()
 if(!Object.hasOwn(qKinds,qRoute)||!qScope||!qOn(qScope,qRoute)){document.body.innerHTML='<a href="/">Return to KHP Portal</a> · Module unavailable';return}
 if(qReady){if(JSON.stringify(window.qStudio.positionTabs)!==JSON.stringify(qLead(qScope)?null:position62(db,qScope,actor))){location.reload();return}window.qStudio.refresh?.();if(!window.qStudio.view&&qLevel(qScope,qRoute)!=='Edit'){location.reload();return}qSide();return}
 if(qLoading)return
 qLoading=true
 $('#view').innerHTML='<section class="panel pad" style="max-width:440px;margin:12vh auto"><a href="/">KHP Portal</a><h2>'+qKinds[qRoute]+'</h2><p role="status" id="phase55">Opening project…</p><progress id="bytes55" max="1" style="width:100%"></progress></section>'
 qStart().catch(e=>{qLoading=false;$('#view').innerHTML='<a href="/">KHP Portal</a> · '+E(e.message)+' <button class="tab" id="retry47">Retry</button>';$('#retry47').onclick=()=>qReady?location.reload():qRenderModule()})
}
async function qStart(){
 const s=qScope,k=qRoute,title=qConfig(s).names42?.[k]||scopeName(s),view=qLevel(s,k)!=='Edit'
 const primary=qApi(s,k,null,view)
 const allowed=qLead(s)?null:position62(db,s,actor)
 const board=(!allowed||allowed.includes('flow/story'))&&qOn(s,'flow')?qApi(s,'story',null,true).catch(()=>null):null
 const peer=k==='flow'&&qOn(s,'writer')?qApi(s,'writer',null,true).catch(()=>null):null
 let {data,revision}=await primary,queue=Promise.resolve(),conflict=null
 let taskPending=false
 const recovery=!view&&!qParams.has('localModule')?retryJournal([actorId,actor,s,k,portalTarget()],localStorage,note):null
 const resume=recovery?.read().tasks
 const syncTasks=!view?flowSyncQueue67(k==='flow'?qSync:deskSyncItems,deskSyncMedia,()=>busy,(waiting,job,more)=>{
  if(!waiting&&!more&&(k==='writer'||job?.media)){
   recovery?.done()
   delete window.qStudio.replaySince
  }
  taskPending=waiting
  const status=$('#qbSave')
  $('#qReplyIssue')?.remove()
  if(waiting&&window.qStudio?.replyIssue){
   status?.insertAdjacentHTML('afterend','<span id="qReplyIssue" role="alert">Reply destination changed '+btn('Retry','qsReplyAgain','tab')+btn('Keep in SceneFlow','qsReplyLocal','tab')+'</span>')
  }
  const retry=$('#qRetryPending')
  if(retry)retry.hidden=!waiting
  if(status&&!/^(Saving…|Save failed)/.test(status.textContent))
   status.textContent=waiting?'Task sync retrying…':status.textContent.includes('Task sync retrying')?'Synced':status.textContent
 }):null
 const source=qParams.get('source')?.replace(/^group\/Shot\//,''),focus=[...(data?.items||[]),...(data?.shots||[])].find(i=>i.id===source&&(k!=='flow'||qFlowAvailable(i)))
 qPanel=qParams.has('mode')?'':qParams.get('panel')||''
 document.head.insertAdjacentHTML('beforeend','<link rel="icon" href="data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="'+(k==='flow'?'#2461ca':'#8b48ba')+'"/><text x="6" y="24" font-size="22" fill="white">'+(k==='flow'?'▶':'✎')+'</text></svg>')+'">')
 document.title=title+' · '+qKinds[k]
 document.body.classList.add('qbModule')
 if(qParams.has('mini50'))document.body.classList.add('embed50')
 $('#view').innerHTML='<div class="qbTop"><button type="button" class="portalHome" title="Back to project">KHP PORTAL</button>'+qBadge(k)+'<strong>'+qKinds[k]+'</strong><span>'+E(title)+'</span><small id="qbSave">'+(view?'View only':'Saved')+'</small>'+qNav(k,view)+'</div><div class="qbStage"><div id="qbCanvas"><p style="padding:24px">Opening editor…</p></div><div id="qbSide"></div></div>'
 $('.portalHome').onclick=()=>leaveStudio()
 window.qStudio={copyStudio71,syncTasks,recovery,positionTabs:qLead(s)?null:position62(db,s,actor),sharedStart:qParams.get('from')?.trim()?Number(qParams.get('from')):null,sharedEnd:qParams.get('to')?.trim()?Number(qParams.get('to')):null,admin:boss,lead:qLead(s),link:()=>qNow()?location.origin+qLink(qNow()):location.href,at:qParams.get("at")?.trim()?Number(qParams.get("at")):null,finish:async()=>{await window.qStudio.flush?.();await window.qStudio.waitForDocument();qFinish()},jumpItem:qJump,boardStatus:qStatus,scope:s,actor,title,people:[...new Set([...db.people,actor])],teams:departments(),source,anchor:focus?.anchor||qParams.get('anchor'),data,view,home:()=>location.assign('/?hub='+encodeURIComponent(s)),upload:async (blob,signal)=>{
 if(blob.size>96*1024*1024)throw Error('Use a proxy under 96 MB')
 let r=await portalRequest('/api/media',{method:'POST',signal,headers:{'content-type':blob.type||'application/octet-stream'},body:blob}),m=await r.json().catch(()=>({error:'Upload failed (HTTP '+r.status+')'}));if(m.error||!r.ok)throw Error(m.error);return m.url
 },save:next=>{
 $('#qbSave').textContent='Saving…'
 queue=queue.catch(()=>{}).then(async()=>{
 if(conflict)throw conflict
 const result=await qApi(s,k,{revision,data:next});revision=result.revision
 const old=data;window.qStudio.data=data=next
 recovery?.start(old,deskOpened,k==='flow')
 syncTasks?.(next,old,k==='flow')
 if(k==='writer'&&!portalMood)await window.qStudio.scriptUpdated?.().catch(e=>note(e.message))
 $('#qbSave').textContent=taskPending?'Saved · Task sync retrying…':'Saved';window.qStudio.repaint?.();qSide()
 }).catch(e=>{
 if(e.status===409&&k==='writer')conflict=e
 $('#qbSave').textContent='Save failed · '+e.message;note(e.message);throw e})
 queue.catch(()=>{});return queue
 }}
 window.qStudio.acceptMap46=({map46,patch,before,after})=>{
 if(k!=='writer'||revision!==before||!window.qStudio.merge46)return
 revision=after;window.qStudio.merge46(map46,patch)
 }
 window.qStudio.waitForDocument=async()=>{await queue;await syncTasks?.settle()}
 deskBridge(window.qStudio)
 const owner=s.startsWith('p/')&&tget(s.slice(2)),base=owner?.standalone?tget(owner.moduleParent):owner
 const sources=base?[...(owner!==base?[base.id]:[]),...deskAncestors(base)].filter(id=>visibleProjects().some(t=>t.id===id)&&qOn('p/'+id,'writer')):[]
 const inherited=Promise.all(sources.map(async id=>{try{
  const {data}=await qApi('p/'+id,'writer',null,true)
  return (data?.items||[]).filter(i=>i.category!=='Scenes').map(i=>({...i,project41:tget(id)?.title,from42:id}))
 }catch{return []}}))
 if(k==='writer'){await connectStory36(window.qStudio,board);void qOther()}
 else await Promise.all([connectStory36(window.qStudio,board),qOther(peer)])
 window.qStudio.inherited42=(await inherited).flat()
 window.qStudio.resources42=[...sources.map(id=>({name:tget(id).title+' Bible',url:qUrl('p/'+id,'writer')})),...[s,...sources.map(id=>'p/'+id)].flatMap(key=>(db.resources42?.[key]||[]).filter(a=>a.url?.startsWith('/media/')))]
 window.qStudio.shotList42=qUrl(s,'writer')+'&mode=shotlist'
 portalControls(window.qStudio)
 if(syncTasks){
  const retry=document.createElement('button')
  retry.id='qRetryPending';retry.className='tab';retry.textContent='Retry sync';retry.hidden=true
  retry.onclick=()=>syncTasks.settle().catch(e=>note(e.message))
  $('#qbSave').after(retry)
  if(resume&&data){
   const previous={items:resume.items||[]}
   recovery.start(previous,resume.opened,resume.media)
   window.qStudio.replaySince=resume.opened
   window.qStudio.feedbackRoutes=new Map(resume.routes)
   syncTasks(data,previous,resume.media)
   note('Retrying saved changes from the previous session.')
  }
 }
 qReady=true
 if(k==='flow'&&!view)setInterval(()=>{if(!busy&&qMode()==='After 1 hour'&&window.qStudio.data)syncTasks(window.qStudio.data,window.qStudio.data)},30000)
 window.addEventListener('beforeunload',e=>{if(syncTasks?.pending()||/^(Saving…|Save failed)/.test($('#qbSave')?.textContent)){e.preventDefault();e.returnValue=''}})
 if(!view&&k==='flow'&&data&&!data.saved)syncTasks(data,data)
 if(view&&window.qStudio.storyMode){const box=$('#qbCanvas');box.innerHTML='<div class="story36"></div>';showReel36(box.firstChild,window.qStudio.story(),s,{...window.qStudio.storyFocus,mode:window.qStudio.animaticMode?'Animatic':'Storyboard',view:true})}else if(view&&!portalMood)qRead(data);else $('#qbCanvas').innerHTML='<iframe title="'+qKinds[k]+'" src="/'+k+'?'+E(new URLSearchParams({as:actorId,project:portalProjectId}))+'"></iframe>'
 qSide()
}
function qRead(data){
 let html=''
 if(qRoute==='writer')html='<article>'+ (data?.rows||[]).map(r=>'<p id="row-'+E(r.id)+'" class="'+E(r.type.replaceAll(' ','_'))+'">'+E(r.text)+'</p>').join('')+'</article>'
 else html=(data?.shots||[]).map(c=>'<section id="row-'+E(c.id)+'"><h3>'+E(c.name)+'</h3>'+(/^\/media\/[a-f0-9-]{36}$/.test(c.url)?'<video controls playsinline preload="metadata" src="'+E(c.url)+'#t='+Number(c.offset)+','+(Number(c.offset)+Number(c.length))+'"></video>':'Preview unavailable')+(data.items||[]).filter(i=>i.clipId===c.id&&qFlowAvailable(i)).map(i=>'<p><b>'+qTime(i.time)+' · '+E(i.author)+'</b> '+E(i.name)+'</p>').join('')+'</section>').join('')
 if(qRoute==='flow'&&data&&qParams.get('source')){
  const id=window.qStudio.source
  const note=data.items?.find(i=>i.id===id&&qFlowAvailable(i))
  const shot=data.shots?.find(c=>c.id===(note?.clipId||id))
  const cut=deskCut(data,shot?.id)
  const moment=qParams.has('at')&&parseFlowMoment(qParams,shot,cut.duration)
  if(note&&(!note.clipId||shot)){
   html='<section><h3>'+E([note.shot,note.author].filter(Boolean).join(' · '))+'</h3><p>'+E(note.name)+'</p>'+qPlayer({...note,scope:qScope,kind:'flow'})+'</section>'
  }else if(moment)html='<section><h3>'+E([cut.name,shot.name].filter(Boolean).join(' · '))+'</h3>'+cutMarkup({scope:qScope,id:shot.id,...moment})+'</section>'
  else if(!shot||qParams.has('at'))html='<p>This SceneFlow source or frame is unavailable.</p>'
 }
 $('#qbCanvas').innerHTML='<div class="qbRead">'+(data&&(data.rows?.length||data.shots?.length||qRoute==='flow'&&qParams.get('source'))?html:'<p>No material yet. An editor can add work on desktop.</p>')+'</div>'
 const tabs=window.qStudio.positionTabs
 if(qRoute==='writer'&&tabs){
 const reader=$('#qbCanvas .qbRead'),article=reader.querySelector('article')
 if(article){
 const showScript=tabs.includes('writer/write'),cards=tabs.includes('writer/outline')
 article.hidden=!showScript
 if(cards){
 const deck=document.createElement('div'),nav=document.createElement('nav')
 deck.hidden=showScript
 deck.className='deck62'
 let block
 for(const r of data.rows){
 if(!block||r.type==='Scene Heading'){
 block=document.createElement('section');deck.append(block)
 const title=document.createElement('b');title.textContent=r.type==='Scene Heading'?r.text:'Opening'
 block.append(title)
 if(r.type==='Scene Heading')continue
 }
 const line=document.createElement('p');line.textContent=r.text;block.append(line)
 }
 for(const k of showScript?['Script','Scene cards']:['Scene cards']){
 const b=document.createElement('button');b.className='tab';b.textContent=k
 b.onclick=()=>{deck.hidden=k==='Script';article.hidden=!deck.hidden}
 nav.append(b)
 }
 reader.prepend(nav);reader.append(deck)
 }else if(!showScript)reader.textContent='The selected workspace needs editing access. Ask your supervisor to review module settings.'
 }
 }
 const item=data?.items?.find(i=>i.id===qParams.get('source'));if(item||qParams.get('source'))document.getElementById('row-'+(item?.anchor||item?.clipId||qParams.get('source')))?.scrollIntoView()
}
function qSide(){
 const box=$('#qbSide');if(!box)return
 document.querySelectorAll('.qbTop [data-act^="qsPanel:"]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.act==='qsPanel:'+qPanel?'true':'false'))
 const side=localStorage.deskSide||'right'
 window.qStudio.dockSide=qPanel?side:''
 window.qStudio.dock?.(window.qStudio.dockSide)
 box.hidden=!qPanel;dockResize(box)
 if(!qPanel){window.qStudio.items=qVisibleItems(window.qStudio.data);return}
 let q=window.qStudio,ts=qTasks(qScope),items=qVisibleItems(q.data),pos=box.scrollTop
 q.items=items
 qDraw(box,q,ts,items,pos)
}
function qAction(a,v){
 if(a==='qsLayout43'){localStorage.layout43=localStorage.layout43?'':'list43';$('#mods43').className=localStorage.layout43;document.querySelector('[data-act=qsLayout43]').textContent=localStorage.layout43?'▦ Icons':'☷ List';return}
 if(a==='qsSearch43')return find43()
 if(a==='qsNew43')return new42(page==='Modules'?qSelected:'','Script')
 if(a==='qsBrowse43'){if(page==='Projects')qSelected=selectedProject?'p/'+selectedProject:openDept?'d/'+openDept:'';page='Modules';filter43=v;render();return}
 if(a==='qsInfo43')return details43(tget(v))
 if(a==='qsAccess43')return share43(v)

 if(a==='qsProjects46')return projects46()
 if(a==='qsVisibility42')return visible42()
 if(a==='qsDefault42'){localStorage['default42/'+actor]=JSON.stringify([[...excludedTaskDepts],[...taskHiddenProjects]]);return note('Studio defaults saved')}
 if(a==='qsSelect'){qSelected=v;render()}
 if(a==='qsSetup')qSetup(v)
 if(a==='qsFiles')qFiles(v)
 if(a==='qsPanel'){deskHistory=[];deskFilter='Immediate';deskDetail='';if(['SceneFlow','Cutroom'].includes(v))qOther();qFocus='';qChannel='';qDirect='';qPanel=qPanel===v?'':v;qSide()}
 if(deskAction(a,v))return
 qMore(a,v)
}
if(qParams.get('hub')){page='Modules';qSelected=qParams.get('hub')}

// The source id is stable across timeline moves, version changes and title edits.
let qPeer=null,qFocus='',qPicked=new Set(),qDraft='',qMoment=null,qChannel='',qDirect=''
const qFlowKey=key=>key+':'+JSON.stringify([qScope,qFlowBoard(),actor])
const qMode=()=>localStorage.getItem(qFlowKey('delivery'))||localStorage.getItem('delivery:'+qScope+':'+actor)||'After 1 hour'
function qSaveMode(value){
 if(value)localStorage.setItem(qFlowKey('delivery'),value)
 else localStorage.removeItem(qFlowKey('delivery'))
 const q=window.qStudio
 if(q.data)q.syncTasks?.(q.data,q.data)
}
const qMine=i=>(i.authorId||i.author)===actor
const qDue=i=>feedbackDue(i,actor,qMode())
const qStatus=id=>{const t=qFind({id});return t&&!t.origin.unavailable&&{status:({'Submitted':'done',Approved:'approved',Complete:'complete'})[t.status]||'pending',assigneeId:t.owner||undefined}}
function qIssue(i,x={},group='Shot'){
 const key=i.clipId&&(group==='Scene'?i.scene:group==='Shot'?i.clipId:null)
 let parent
 if(key){
  const id='group/'+group+'/'+key
  parent=qFind({id})||qFind({id:i.clipId})
  if(!parent){
   const clip=window.qStudio.data.shots?.find(c=>c.id===i.clipId)
   const base=group==='Shot'?{...clip,name:clip?.name||i.shot||'Shot '+key}:{scene:i.scene,name:'Scene '+key}
   parent=qCreate({...base,id,category:group,link:i.clipId},{...x,owner:x.lead||x.owner||(db.people.includes(i.owner)?i.owner:'')})
   if(x.start)parent.start=x.start
   if(x.supervisor)parent.supervisor=x.supervisor
  }
 }
 const t=qCreate(i,x)
 if(parent)t.parent=parent.id
 if(x.start)t.start=x.start
 if(x.supervisor)t.supervisor=x.supervisor
 return t
}
function qFinish(){
 const q=window.qStudio
 if(q.view)return
 const since=Number(sessionStorage[qFlowKey('session')]||0);const items=q.data?.items.filter(i=>(!since||new Date(i.created).getTime()>=since)&&i.category==='Feedback'&&qMine(i)&&!qFind(i)&&i.status!=='draft')||[]
 qBatch(items,true)
}
function qBatch(items,flow=false){
 const available=i=>qRoute!=='flow'||(qFlowAvailable(i)&&(i.category!=='Feedback'||qMine(i)||qLead(qScope)))
 if(window.qStudio.view)return
 items=items.filter(available)
 const people=['',...db.people],teams=['',...departments()]
 const sel=(name,values,v='',label='Keep individual')=>'<select aria-label="'+name+'" name="'+name+'">'+option('',label,v)+opts(values.filter(Boolean),v)+'</select>'
 const f=officeForm(flow?'Send feedback as tasks?':'Make tasks',
 (flow?'<label>Send new feedback'+sel('delivery',['After 1 hour','Immediately','Manually'],qMode(),'Use default')+'</label>'+btn('Save setting & close','qsPref','tab'):'')+
 (items.length?'<label><input type="checkbox" checked id="qAll"> Select all · '+items.length+'</label>'+
 (flow?'<div class="two"><label>Group by'+sel('group',['Shot','Scene','Individual'],'Shot','Shot')+'</label><label>Group owner'+sel('lead',people,'','First assignee')+'</label></div>':'')+
 '<div class="two"><label>Assign selected'+sel('batch',people)+'</label><label>Department'+sel('department',teams)+'</label></div><div class="two"><label>Start<input type="date" name="start"></label><label>Due<input type="date" name="due"></label></div><label>Supervisor'+sel('supervisor',people,db.portal&&!db.portal.manager?db.portal.boss:actor,'Department lead')+'</label>'+
 items.map((i,n)=>'<section class="qReview"><label><input type="checkbox" name="pick'+n+'" checked> '+E([i.shot,i.name].filter(Boolean).join(' · '))+'</label><div class="two">'+sel('who'+n,people,i.owner,'Unassigned')+sel('team'+n,[...new Set([...teams,i.department])],i.department||qTeam(i),'General')+'</div></section>').join(''):'<p>No unsent feedback.</p>'),async x=>{
  if(x.start&&x.due&&x.start>x.due)throw Error('Check the date range.')
  if(qRoute==='flow'){
   await window.qStudio.flush?.()
   await window.qStudio.waitForDocument?.()
  }
  const current=qRoute==='flow'?new Map(qFlowRows(window.qStudio.data).map(i=>[i.id,i])):null
  if(current&&items.some((item,n)=>{
   if(!x['pick'+n]||qFind(item))return false
   const row=current.get(item.id)
   return !row||!available(row)||row.category!==item.category
  }))return note('A source changed. Reopen the selection to send tasks.')
  let sent=0
  if(await save(()=>items.forEach((i,n)=>{
   if(!x['pick'+n]||qFind(i))return
   if(current)i=current.get(i.id)
   sent++
   const opts={owner:x['who'+n],team:x['team'+n],due:x.due||i.due,start:x.start||(typeof i.start==='string'?i.start:''),lead:x.lead,supervisor:x.supervisor}
   if(qRoute==='flow'&&i.category==='Feedback'){
    qIssue(i,opts,x.group||'Shot')
    const ids=new Set(qLegacyDocument()?[i.id]:[])
    db.feedbackQueue=(db.feedbackQueue||[]).filter(r=>r.item.id!==i.id||!flowQueueMatches(r,qScope,qFlowBoard(),ids))
   }
   else Object.assign(qCreate(i,opts),{start:opts.start||opts.due||'',supervisor:x.supervisor||leadFor(opts.team)})
  }))){if(flow)qSaveMode(x.delivery);qPicked.clear();close();qPanel='Tasks';deskFilter='All tasks';deskDetail=qFocus='';qSide();note(sent?'Tasks sent':'No unsent items remain')}
 },flow?'Send selected tasks':'Turn into tasks')
 const send=f.querySelector('.primary')
 f.querySelectorAll('[data-act]').forEach(b=>b.type='button')
 if(!items.length){send.remove();return}
 const check=()=>{send.disabled=!items.some((_,n)=>f['pick'+n].checked)}
 f.onchange=e=>{items.forEach((_,n)=>{
  if(e.target.id==='qAll')f['pick'+n].checked=e.target.checked
  if(!f['pick'+n].checked||!e.target.value)return
  if(e.target.name==='batch')f['who'+n].value=e.target.value
  if(e.target.name==='department')f['team'+n].value=e.target.value
 });check()};check()
}
const qTeam=(i,workspace=qScope)=>i.department||(departments().includes(i.category)?i.category:null)||(['Props','Locations','Costume','Set','Art'].includes(i.category)&&departments().some(d=>/^Art/i.test(d))?departments().find(d=>/^Art/i.test(d)):workspace[0]==='d'?workspace.slice(2):tget(workspace.slice(2))?.team||'')
function qMake(i){
 if(!i||window.qStudio.view)return
 const t=qFind(i);if(t)return detail(t.id)
 if(qRoute==='flow'){
  if(!qFlowAvailable(i))return note('This source is unavailable.')
  if(i.category==='Feedback')return qBatch([i],true)
 }
 capture(deskProject()?.id||'',{origins:[i]})
}
function qNav(k,view){
 return (k==='flow'&&!view?'<button class="tab dsBell" aria-label="Notifications" title="Notifications" data-act="qsNotify"><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 15h14l-2-4V8a5 5 0 0 0-10 0v3ZM8 17q2 3 4 0M10 1v2"/></svg></button>':'')+['Tasks','Calendar','Messages'].map(p=>btn(p,'qsPanel:'+p,'tab',({Tasks:'tasks',Calendar:'calendar',Messages:'chat'})[p])).join('')+(k==='flow'?(view?'':btn('File','qsFile71','tab')):btn('•••','qsMore','tab'))
}
async function qOther(prefetched=null){
 const kind=qRoute==='flow'?'writer':'flow'
 if(!qOn(qScope,kind))return
 try{qPeer=((await prefetched)||await qApi(qScope,kind,null,true)).data;qSide()}catch{}
}
function qJump(name,mode='Items'){
 const q=window.qStudio
 const match=i=>i.assetKey===name||i.id===name||i.name.toLowerCase()===String(name).toLowerCase()
 if(q.collect&&mode==='Make')q.collect();else if(!q.data?.items.some(match)&&q.collect)q.collect()
 const i=(q.inventory||q.data?.items)?.find(match)
 if(!i||qRoute==='flow'&&!qFlowAvailable(i))return note('Waiting for the item to save. Try again in a moment.')
 qFocus=i.id;qPanel=mode==='Make'?'':mode;qChannel=deskThread(i);qDirect='';qSide()
 if(mode==='Make')qMake(i)
}
function qPlayer(o){
 if(o?.unavailable||o?.kind==='flow'&&o.portalBoard&&o.portalBoard!==selectedDesk.flow)return ''
 const pinned=o?.category==='Feedback'&&o.version&&o.sourceTime!=null
 if(!pinned&&o?.kind==='flow'&&qOn(o.scope,'flow')&&(o.at!=null||o.clipId||o.category==='Shots'))return cutMarkup(o)
 if(!o||!/^\/media\/[a-f0-9-]{36}$/i.test(o.url)||!qOn(o.scope,'flow'))return ''
 const t=Math.max(0,Number(o.sourceTime??o.offset)||0)
 if(/\.(png|jpg|jpeg|webp|gif)$/i.test(o.filename||''))return '<img style="width:100%;object-fit:contain" src="'+o.url+'">'
 return '<div class="qPlayer"><video controls playsinline preload="metadata" data-at="'+t+'" src="'+o.url+'#t='+Math.max(0,t-3)+'"></video><label><input type="checkbox" checked> Loop</label></div>'
}
if(typeof document!=='undefined')for(const event of ['play','timeupdate','ended'])document.addEventListener(event,e=>{
 const v=e.target;if(!v.matches?.('video[data-at]')||!v.nextElementSibling.firstChild.checked)return
 const a=+v.dataset.at
 if(v.currentTime<Math.max(0,a-3)-.05||v.currentTime>=a+3||v.ended){v.currentTime=Math.max(0,a-3);if(event==='ended')v.play().catch(()=>{})}
},true)
function qLink(o){
 const doc=qDocument(o)
 if(doc && (o.moodboard||db.portal?.boards?.some(b=>b.id===doc&&b.type==='Moodboard'))){
   const params=new URLSearchParams()
   for(const k of ['board','folder','boardMode'])if(o[k])params.set(k,o[k])
   return '/#/Moodboard/'+encodeURIComponent(o.scope?.startsWith('p/')?o.scope.slice(2):portalProjectId)+'/'+encodeURIComponent(doc)+'/'+encodeURIComponent(o.card||'')+(params.size?'?'+params:'')
 }
 if(doc&&o.kind==='writer'){
   const url=new URL(qUrl(o.scope,'writer',o.link||o.id),location.origin)
   url.searchParams.set('script',doc)
   if(o.assetKey)url.searchParams.set('item',o.assetKey)
   for(const k of ['anchor','board','card','folder','boardMode','item','image','mode','panel','name','shared36'])
     if(o[k])url.searchParams.set(k,o[k])
   return url.pathname+url.search
 }
 if(doc){
   const url=new URL(qLink({...o,writerDocument:null,portalBoard:null}),location.origin)
   url.searchParams.set('flow',doc)
   return url.pathname+url.search
 }
 if(o.shared36)return productionLink36(o);return qUrl(o.scope,o.kind,o.link||o.id)+(o.at!=null?'&at='+Number(o.at):'')+(o.rangeEnd>o.rangeStart?'&from='+Number(o.rangeStart)+'&to='+Number(o.rangeEnd):'')}
function qAttachment(m){
 if(m.portalCard)return btn('Mood board · Open comment','qsPortalCard:'+m.id,'textbtn')
 const o=m.reference
 if(!o||!qOn(o.scope,o.kind))return ''
 if(o.unavailable)return '<small>Source unavailable</small>'
 if(o.kind==='flow'&&qRoute==='flow'&&qSourceMatch(o,o)&&window.qStudio?.data&&!o.shared36){
  const data=window.qStudio.data
  const note=o.category==='Feedback'&&data.items?.find(i=>i.id===o.id)
  const shot=data.shots?.find(c=>c.id===(o.clipId||o.id))
  if(o.category==='Feedback'&&!qFlowAvailable(note)||(o.category==='Shots'||o.clipId||o.at!=null)&&!shot||
    o.at!=null&&(o.at<shot.start||o.at>=shot.start+shot.length))return '<small>Source unavailable</small>'
 }
 if(o.shared36&&o.mode==='animatic')return '<div class="qRef"><a target="_blank" rel="noopener" href="'+E(qLink(o))+'">'+E(scopeName(o.scope)+' · '+o.name)+' ↗</a><button type="button" class="tab" data-anim44="'+E(JSON.stringify(o))+'">Preview</button><div></div></div>'
 if(o.shared36)return '<a class="dsJump" target="_blank" rel="noopener" href="'+E(qLink(o))+'">'+qBadge(o.kind)+E(o.name)+' ↗</a>'
 if(o.kind==='writer'){
 const pic=(db.itemIndex?.[o.scope]?.find(i=>i.id===o.id&&qDocument(i)===qDocument(o))?.pictures||o.pictures||[]).find(p=>/^\/media\/[a-f0-9-]{36}$/i.test(p.url))
 return '<span class="dsItemRef">'+btn(E(o.name),'qsPreview:'+m.id,'textbtn')+(pic?'<img src="'+E(pic.url)+'" alt="">':'')+'</span>'
 }
 return '<div class="qRef"><a target="_blank" rel="noopener" href="'+E(qLink(o))+'">'+E(cutLabel(o))+' ↗</a>'+qPlayer(o)+'</div>'
}
function qNow(at=window.qStudio.time){
 const ref=cutRef(window.qStudio.data,qScope,at)
 if(ref&&!ref.blank&&Number.isFinite(at))return portalMessageReference(ref)
}
function qDraw(box,q,ts,items,pos){
 const current=items.find(i=>i.id===qFocus),header='<div class="qbTitle"><h3>'+E(qPanel)+'</h3>'+(qPanel==='Calendar'?viewEye('Module tasks'):'')+'<button class="tab" title="Switch panel side" aria-label="Switch panel side" data-act="qsSide">⇄</button>'+btn('×','qsPanel:','tab')+'</div>'
 let html=''
 if(qPanel==='Tasks')html=deskTasks(ts,current)
 else if(qPanel==='Calendar'){const entries=ts.filter(t=>t.due&&!hiddenCalendars.has(t.calendarId||''));html=calendarTools35()+qCalendar(entries)+deskRows(entries.sort((a,b)=>a.due.localeCompare(b.due)))}
 else if(qPanel==='Team')html=deskSearch()
 else if(qPanel==='Task chat'&&tget(deskDetail))html='<div class="qChat">'+btn('‹ '+E(tget(deskDetail).title),'qsBackJob','textbtn')+'<div id="qLog" class="messageLog">'+portalTaskHistory(tget(deskDetail))+'</div><textarea id="qText" placeholder="Message about this task">'+E(qDraft)+'</textarea>'+btn('Send','qsPost','primary')+'</div>'
 else if(qPanel==='Messages')html=deskMessages(q,current)
 else if(qPanel==='Scene')html=deskScene()
 else if(qPanel==='Documents')html=deskDocs(qScope)
 else if(qPanel==='Items'){
 html=(q.view?'':btn('Assign & batch ('+qPicked.size+')','qsBatch','tab'))+items.map((i,n)=>{
 const t=qFind(i)||qFind({id:'group/Shot/'+i.id})
 return '<article draggable="true" data-item="'+n+'" class="qbItem '+([q.source,qFocus].includes(i.id)?'picked':'')+'"><small>'+(!t&&!q.view?'<input type="checkbox" data-pick="'+n+'" '+(qPicked.has(i.id)?'checked':'')+'> ':'')+E([i.category,i.shot,i.time!=null?qTime(i.time):''].filter(Boolean).join(' · '))+'</small><b>'+E(i.name)+'</b><div>'+(t?btn(E(statusName(t)),'open:'+t.id,'tab'):q.view?'':btn('Make task','qsMake:'+n,'tab'))+btn('Discuss','qsDiscuss:'+n,'tab')+btn('Appearances','qsAppear:'+n,'tab')+btn('To board','qsBoard:'+n,'tab')+'</div></article>'
 }).join('')
 }else{
 const flow=qRoute==='flow'?q.data:qPeer,writer=qRoute==='writer'?q.data:qPeer
 const scenes=writer?.items.filter(i=>i.category==='Scenes')||[]
 const shots=flow?.shots||[]
 html=qLaunch(qScope,qRoute==='flow'?'writer':'flow')+(current?'<p>'+E(current.name)+' '+btn('Show all','qsAll','tab')+'</p>':'')
 const links=db.sceneLinks?.[qScope]||{}
 html+=shots.map((c,n)=>{
 const scene=scenes.find(s=>s.id===links[c.id])||scenes[Number(c.scene)-1]
 const marked=links['item/'+c.id]||[]
 const match=scene&&current&&(current.anchor===scene.anchor||current.anchors?.includes(scene.anchor))
 return '<article class="qbItem '+(match||marked.includes(current?.id)?'picked':'')+'">'+qSource('flow',c)+(scene?qSource('writer',scene):'')+(!q.view?'<select data-scene="'+n+'">'+option('','Auto · scene '+c.scene)+scenes.map(s=>option(s.id,s.name,links[c.id])).join('')+'</select>':'')+(current&&qRoute==='writer'&&!q.view?btn(marked.includes(current.id)?'Unmark':'Mark appearance','qsMark:'+n,'tab'):'')+'</article>'
 }).join('')||'<p>No shots yet.</p>'
 }
 box.classList.toggle('moodWide',qPanel==='Mood board')
 if(box.contains(document.activeElement)&&['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&box.dataset.panel===qPanel&&box.dataset.focus===qFocus)return
 box.dataset.panel=qPanel;box.dataset.focus=qFocus
 box.innerHTML=header+html;box.scrollTop=pos
 box.dataset.side=localStorage.deskSide||'right';deskBindPanel(box);if(qPanel==='Mood board')bindMood()
 if(qPanel==='Items')box.querySelectorAll('[data-item]').forEach(el=>el.ondragstart=e=>{
 const item=items[el.dataset.item]
 e.dataTransfer.setData('text/plain',location.origin+qUrl(qScope,qRoute,item.id))
 })
 if(qPanel==='Task chat')threadRoutes(tget(deskDetail),box.querySelector('#qText'))
 if($('#qLog')){$('#qLog').scrollTop=$('#qLog').scrollHeight;$('#qText').oninput=e=>qDraft=e.target.value;$('#qText').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();qMore('qsPost')}}}
 if(qFocus||q.source)box.querySelector('.picked')?.scrollIntoView({block:'nearest'})
 box.onchange=e=>{
 const el=e.target,d=el.dataset
 if(d.pick!=null){const id=items[d.pick].id;el.checked?qPicked.add(id):qPicked.delete(id);box.querySelector('[data-act="qsBatch"]').textContent='Assign & batch ('+qPicked.size+')'}
 if(d.scene!=null){const c=(qRoute==='flow'?q.data:qPeer).shots[d.scene];save(()=>((db.sceneLinks??={})[qScope]??={})[c.id]=el.value)}
 if(el.id==='qChan'||el.id==='qPerson'){if(el.id==='qChan'){qChannel=el.value;qDirect='';if(current)deskRememberThread(current,el.value)}else if(el.value&&!qParams.has('localModule')){
  const person=el.value;el.value=qDirect='';tellPortal({type:'khp:inbox',person})
 }else qDirect=el.value;el.blur();qSide()}
 }
}
function qSource(k,i){return '<a target="_blank" rel="noopener" href="'+E(qUrl(qScope,k,i.id))+'">'+E(i.name)+' ↗</a>'}
// Keep a lost acknowledgement from turning a repeated Send into another post.
// Changing the text, recipients or selection starts a new delivery.
let dockAttempt
function deliverDock(message){
 const key=JSON.stringify({...message,id:undefined,time:undefined})
 if(dockAttempt?.pending){
  if(dockAttempt.key!==key)throw Error('Wait for the previous message to finish sending.')
  return dockAttempt.pending
 }
 if(dockAttempt?.key!==key)dockAttempt={key,message}
 const attempt=dockAttempt
 attempt.pending=deliver(attempt.message).then(()=>{dockAttempt=null}).finally(()=>{delete attempt.pending})
 return attempt.pending
}
async function qMore(a,v){
 const q=window.qStudio,i=q?.items?.[+v]
 if(a==='qsRemove')await save(()=>{const m=db.messages.find(m=>m.id===v&&m.by===actor);if(m)delete m.reference})
 if(a==='qsCosts'){modal('Expense',costOptions('tab'));return}
 if(a==='qsExpense'){modal('Expense',btn('Request budget','requestBudget:'+v,'tab')+(hasBudget(v)?btn('Budget','budget:'+v,'tab'):'')+btn('Add expense','expense:'+v,'tab'));return}
 if(!q)return
 if(a==='qsMonth'){qMonth+=Number(v);if(qRoute)qSide();else if(deskDirectoryScope)deskAction('qsPanelCard',deskDirectoryScope+'|Calendar')}
 if(a==='qsDay'){const jobs=qTasks(qScope||deskDirectoryScope).filter(t=>t.due===v&&!hiddenCalendars.has(t.calendarId||''));modal(fmt(v),jobs.map(t=>row(t,true)).join('')||'<p>No deadlines.</p>')}
 if(a==='qsFile71')return modal('File',btn('New project','qsLoose:flow','tab','plus')+btn('Save as…','qsCopy71:save','tab')+btn('Duplicate','qsCopy71:duplicate','tab')+btn('Close','qsCloseFlow','tab'))
 if(a==='qsCopy71'){
  const title=q.title+' copy'
  if(v==='duplicate'){try{await copyStudio71(title,'flow')}catch(e){note(e.message)}return}
  return officeForm('Save SceneFlow as','<label>Name<input name="label" required value="'+E(title)+'"></label>',x=>copyStudio71(x.label,'flow'),'Save copy')
 }
 if(a==='qsCloseFlow')return leaveStudio()
 if(a==='qsReplyAgain'||a==='qsReplyLocal'){
  if(a==='qsReplyLocal'&&q.replyIssue)q.feedbackRoutes.set(q.replyIssue,false)
  try{await q.syncTasks?.settle()}catch(e){note(e.message)}
  return
 }
 if(a==='qsNewSession'){qPicked.clear();sessionStorage[qFlowKey('session')]=Date.now();note('New review session started');return}
 if(a==='qsFinish'){try{await q.finish()}catch(e){note(e.message)}}
 if(a==='qsPref'){qSaveMode($('#officeForm').delivery.value);close()}
 if(a==='qsMake')qMake(i)
 if(a==='qsBatch'){const list=q.items.filter(i=>i.status!=='draft'&&qPicked.has(i.id)&&!qFind(i));if(list.length)qBatch(list);else note('Select items first')}
 if(a==='qsDiscuss'||a==='qsAppear'){qFocus=i.id;qPanel=a==='qsDiscuss'?'Messages':qRoute==='flow'?'Cutroom':'SceneFlow';qChannel='';qDirect='';qSide()}
 if(a==='qsAll'){qFocus='';qSide()}
 if(a==='qsMark'){const c=qPeer.shots[v];await save(()=>{const ids=(((db.sceneLinks??={})[qScope]??={})['item/'+c.id]??=[]);if(ids.includes(qFocus))ids.splice(ids.indexOf(qFocus),1);else ids.push(qFocus)})}
 if(a==='qsBoard'){
   await settlePortal()
   tellPortal({type:'khp:project',view:'Connect',board:portalTarget(),anchor:i?.anchor,clip:i?.clipId||i?.id,at:i?.time??i?.start,feedback:i?.category==='Feedback'?i.id:undefined})
   return
 }
 if(a==='qsCopy'||a==='qsAttach'){
 const o=qNow();if(!o)return note('Move to a shot first')
 if(a==='qsCopy'){try{await navigator.clipboard.writeText(location.origin+qLink(o));note('Moment link copied')}catch{modal('Copy link','<input readonly value="'+E(location.origin+qLink(o))+'">')}}
 else{qMoment=o;qSide()}
 }
 if(a==='qsClear'){qMoment=null;qSide()}
 if(a==='qsPost'&&qPanel==='Task chat'){
 const t=tget(deskDetail);if(!t||!qDraft.trim())return
 const m={...msg(t.id,qDraft.trim(),'Message'),postChannels:threadDestinations(t),mentions:deskTags(qDraft),reference:await qResolve(qDraft)}
 const draft=qDraft
 try{await deliverDock(m);if(draft===qDraft){qDraft='';$('#qText')?.blur();qSide()}}catch(error){note(error.message)}
 return
 }
 if(a==='qsPost'){
 const item=q.items.find(i=>i.id===qFocus),ref=qMoment||(item?{...item,kind:qRoute,scope:qScope}:await qResolve(qDraft))
 if(!qDraft.trim()&&!qMoment)return
 const m={...msg(qFind(item||{})?.id||'',qDraft.trim()||'','Message'),channel:qChannel||deskThread(item),reference:ref,mentions:deskTags(qDraft)}
 if(qDirect&&qLead(qScope))m.direct=[actor,qDirect];if(item)m.itemKey=deskKey(qScope,item);deskDest(m,item);routeMessage(m)
 if(!qParams.has('localModule')&&!m.direct&&m.channel==='Item only')return note('Choose a project thread or use the item discussion.')
 if(!m.reference&&!m.direct&&!qParams.has('localModule')&&portalTarget()){
   const origin=currentPortalOrigin()
   m.reference={...(origin||{id:'board',name:q.title,shared36:true}),kind:qRoute,scope:qScope}
 }
 m.reference=portalMessageReference(m.reference)
 if(portalMood&&!m.direct&&m.reference?.portalBoard===portalMood){
   const body=qDraft.trim()
   if(!body)return note('Write a message first.')
   const key=crypto.randomUUID()
   await portalShares.send(key,()=>shareProjectCard(m.reference?.card,key,body,[],m.reference,m.postChannels||[m.channel]))
   qDraft='';qMoment=null;qSide();return
 }
 try{
  const draft=qDraft,selection=qMoment
  if(qParams.has('localModule')){if(!await save(()=>db.messages.push(m)))return}
  else await deliverDock(m)
  if(draft===qDraft&&selection===qMoment){qDraft='';qMoment=null;$('#qText')?.blur();qSide()}
 }catch(error){note(error.message)}
 }
}
if(typeof document!=='undefined')document.addEventListener('keydown',e=>{
 if($('#compareWall')&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.closest('input,textarea,[contenteditable]')){e.preventDefault();e.stopImmediatePropagation();action('imageStep:'+(e.key==='ArrowLeft'?-1:1))}
},true)
function qProgress(c){
 const t=tget(c.source)
 if(!t)return ''
 const kids=db.tasks.filter(k=>k.parent===t.id),percent=kids.length?Math.round(100*kids.filter(k=>k.status==='Complete').length/kids.length):t.status==='Complete'?100:0
 const text=[t,...kids].map(k=>[k.title,k.owner,k.status,k.due].filter(Boolean).join(' · ')).join('\n')
 return '<progress max="100" value="'+percent+'"></progress><small>'+percent+'% · <a download="task-list.txt" href="data:text/plain;charset=utf-8,'+encodeURIComponent(text)+'">Export list</a></small><div class="qChildren">'+kids.map(k=>btn(E((k.status==='Complete'?'✓ ':'○ ')+k.title),'open:'+k.id,'textbtn')).join('')+'</div>'
}
async function qResolve(text){
 try{
 const raw=text?.split(/\s+/).find(x=>x.startsWith(location.origin+'/open-studio?')||x.startsWith(location.origin+'/?module='))
 if(!raw)return
 const p=new URL(raw).searchParams,scope=p.get('project')?'p/'+p.get('project'):p.get('scope'),kind=p.get('module'),id=p.get('source')
 if(scope!==qScope)return
 if(!scope||!Object.hasOwn(qKinds,kind)||!qOn(scope,kind))return
 const target=p.get(kind==='writer'?'script':'flow')
 if(target&&target!==(kind==='writer'?portalMood||selectedDesk.script:selectedDesk.flow))return
 if(p.has('shared36'))return productionRef36(scope,kind,p)
 if(!id)return
 const data=(await qApi(scope,kind,null,true)).data
 const cut=kind==='flow'&&deskCut(data,id)
 const item=[...(data.items||[]),...(data.shots||[])].find(i=>i.id===id)
 if(!item||kind==='flow'&&!qFlowAvailable(item))return
 const source=kind==='flow'?flowReference(item):item
 const result=portalMessageReference({...source,scope,kind,portalBoard:target||undefined})
 if(kind==='flow'&&item.category==='Feedback'){
  if(item.clipId&&!data.shots?.some(c=>c.id===item.clipId))return
  return result
 }
 if(p.has('at')&&kind==='flow'){
  const moment=parseFlowMoment(p,item,cut.duration)
  if(!moment)return
  Object.assign(result,moment,{name:item.name||'Timeline',flowName:cut.name})
 }
 return result
 }catch{return}
}
let qMonth=0
function qCalendar(tasks){
 const first=dt(today());first.setDate(1);first.setMonth(first.getMonth()+qMonth)
 const count=new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
 return '<div class="qbTitle">'+btn('‹','qsMonth:-1','tab')+E(first.toLocaleString('en',{month:'long',year:'numeric'}))+btn('›','qsMonth:1','tab')+'</div><div class="qMonth">'+[...'SMTWTFS'].map(d=>'<small>'+d+'</small>').join('')+'<span></span>'.repeat(first.getDay())+Array.from({length:count},(_,i)=>{
 const date=add(iso(first),i),n=tasks.filter(t=>t.due===date).length
 return btn(i+1+(n?'<sup>'+n+'</sup>':''),'qsDay:'+date,'tab '+(n?'sel':''))
 }).join('')+'</div>'
}

async function copyStudio71(title,kind,writerUpdate){return portalCopy(title,kind,writerUpdate)}
