const qParams=new URLSearchParams(location.search),qRoute=qParams.get('module'),qScope=qParams.get('scope'),qKinds={writer:'Cutroom',flow:'SceneFlow'}
let qSelected='',qPanel='Tasks',qLoading=false,qReady=false
const qConfig=s=>db.suite?.[s]||{},qLead=s=>qIsLead(s,actor),qIsLead=(s,n)=>(n===actor&&!!db?.portal?.manager)||n===boss||(s.startsWith('p/')?[tget(s.slice(2))?.owner,tget(s.slice(2))?.supervisor].includes(n):leadFor(s.slice(2))===n)
const qLevel=(s,k,n=actor)=>positionLevel62(db,s,n,k,qIsLead(s,n))
const qOn=(s,k)=>(qConfig(s)[k]??s.startsWith('p/'))&&qLevel(s,k)!=='Off'
const qTasks=s=>db.tasks.filter(t=>t.parent&&(s.startsWith('p/')?root(t).id===s.slice(2)||t.origin?.scope===s:taskDepts(t).includes(s.slice(2))||t.origin?.scope===s))
const qUrl=(s,k,id="")=>portalUrl(s,k,id)
const qBadge=k=>'<span class="qbIcon '+k+'">'+(k==='writer'?'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 16L16 4q2-2 4 0t0 4L8 20l-5 1z M14 6l4 4M4 16l4 4"/></svg>':k==='flow'?'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l17-5 1 4-17 5v9h17V11H5M7 7l4 3m2-5 4 3M8 16h9"/></svg>':I('projects'))+'</span>'
function qLaunch(s,k){return qOn(s,k)?'<a class="qbLaunch" target="_blank" rel="noopener" href="'+E(qUrl(s,k))+'">'+qBadge(k)+qKinds[k]+'</a>':''}
function qOrigin(t){const o=t.origin;return o?'<div class="qbOrigin">'+qBadge(o.kind)+'<span>'+E(qKinds[o.kind]+' · '+(o.shot||o.category)+(o.time!=null?' · '+qTime(o.time):''))+'</span>'+(qOn(o.scope,o.kind)?'<a target="_blank" rel="noopener" href="'+E(qLink(o))+'">Open source</a>':'Module inactive')+'</div>'+qPlayer(o):''}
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
const qFind=item=>db.tasks.find(t=>t.origin?.scope===qScope&&t.origin.kind===qRoute&&(!t.origin.portalBoard||t.origin.portalBoard===portalTarget())&&(t.origin.id===item.id||item.assetKey&&t.origin.assetKey===item.assetKey||t.origin.id==='group/Shot/'+item.id))
function qCreate(item,x={}){
 const p=typeof deskProject==='function'?deskProject():qScope.startsWith('p/')?tget(qScope.slice(2)):null,team=x.team||(!p?qScope.slice(2):item.department||p.team),owner=x.owner??(db.people.includes(item.owner)?item.owner:'')
 const task=newQuickTask(x.title||item.name,{parent:p?.id,department:team,owner,due:x.due??item.due??'',supervisorName:p?.supervisor||leadFor(team)})
 task.origin=portalMessageReference({...item,kind:qRoute,scope:qScope});task.caption=[qKinds[qRoute],item.category,item.shot,item.time!=null?qTime(item.time):'',item.author].filter(Boolean).join(' · ')
 if(typeof deskEnrich==='function')deskEnrich(task,item,p)
 return task
}
async function qSync(data,old){
 const list=data.items.filter(i=>i.category==='Feedback'&&i.status!=='draft'&&(qFind(i)||!i.clipId||qDue(i)))
 const changes=list.filter(i=>{let t=qFind(i);return !t||t.origin.status!==i.status||t.origin.name!==i.name||t.origin.owner!==i.owner||t.origin.url!==i.url||t.origin.department!==i.department||t.origin.time!==i.time})
 const waiting=data.items.filter(i=>i.clipId&&i.category==='Feedback'&&i.status!=='draft'&&qMine(i)&&i.created&&!qFind(i)&&!qDue(i)&&qMode()==='After 1 hour'&&qScope.startsWith('p/')).map(i=>({scope:qScope,by:actor,item:i}))
 const pending=(db.feedbackQueue||[]).filter(r=>r.scope===qScope&&r.by===actor)
 if(!changes.length&&JSON.stringify(waiting)===JSON.stringify(pending))return
 const ok=await save(()=>{
 db.feedbackQueue=[...(db.feedbackQueue||[]).filter(r=>r.scope!==qScope||r.by!==actor),...waiting]
 for(const i of changes){
 let t=qFind(i)||(i.clipId?qIssue(i):qCreate(i))
 if(i.department&&t.origin.department!==i.department)t.team=i.department
 if(t.title===t.origin.name)t.title=i.name
 if(i.level)t.level=i.level;if(i.shotCode)t.shot=i.shotCode;if(i.scene)t.scene=i.scene
 if(i.owner!==t.origin.owner&&db.people.includes(i.owner)){t.owner=i.owner;t.assignees=[i.owner]}
 if(i.status!==t.origin.status||!old?.items?.some(a=>a.id===i.id))t.status=({pending:'In progress',done:'Submitted',approved:'Approved',complete:'Complete'})[i.status]||t.status
 t.origin={...t.origin,...i}
 }},undefined,false,true,true)
 if(!ok)throw Error('Task sync pending')
}
// The project has its own revision. Only retry the KHP Portal projection, never
// resubmit a saved edit. Keep the earliest reply baseline when saves overlap.
function flowSyncQueue67(sync,media,isBusy,report,schedule=setTimeout){
 let pending=null,running=false,timer=null,delay=1200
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
   report(false)
  }catch(error){
   pending={next:pending?.next||job.next,old:job.old,media:job.media||!!pending?.media}
   report(true)
   later(delay);delay=Math.min(60000,delay*2)
  }finally{
   running=false
   if(pending&&timer===null)later(0)
  }
 }
 return (next,old,withMedia=false)=>{
  pending={next,old:pending?pending.old:old,media:withMedia||!!pending?.media}
  if(!running&&timer===null)later(0)
 }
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
 const syncTasks=k==='flow'&&!view?flowSyncQueue67(qSync,deskSyncMedia,()=>busy,waiting=>{
  taskPending=waiting
  const status=$('#qbSave')
  if(status&&!/^(Saving…|Save failed)/.test(status.textContent))
   status.textContent=waiting?'Task sync retrying…':status.textContent.includes('Task sync retrying')?'Synced':status.textContent
 }):null
 const source=qParams.get('source'),focus=[...(data?.items||[]),...(data?.shots||[])].find(i=>i.id===source)
 qPanel=qParams.has('mode')?'':qParams.get('panel')||''
 document.head.insertAdjacentHTML('beforeend','<link rel="icon" href="data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="'+(k==='flow'?'#2461ca':'#8b48ba')+'"/><text x="6" y="24" font-size="22" fill="white">'+(k==='flow'?'▶':'✎')+'</text></svg>')+'">')
 document.title=title+' · '+qKinds[k]
 document.body.classList.add('qbModule')
 if(qParams.has('mini50'))document.body.classList.add('embed50')
 $('#view').innerHTML='<div class="qbTop"><button type="button" class="portalHome" title="Back to project">KHP PORTAL</button>'+qBadge(k)+'<strong>'+qKinds[k]+'</strong><span>'+E(title)+'</span><small id="qbSave">'+(view?'View only':'Saved')+'</small>'+qNav(k,view)+'</div><div class="qbStage"><div id="qbCanvas"><p style="padding:24px">Opening editor…</p></div><div id="qbSide"></div></div>'
 $('.portalHome').onclick=()=>leaveStudio()
 window.qStudio={copyStudio71,syncTasks,positionTabs:qLead(s)?null:position62(db,s,actor),sharedEnd:Number(qParams.get("to")),admin:boss,lead:qLead(s),link:()=>qNow()?location.origin+qLink(qNow()):location.href,at:qParams.has("at")?Number(qParams.get("at")):null,finish:async()=>{await window.qStudio.flush?.();qFinish()},jumpItem:qJump,boardStatus:qStatus,scope:s,actor,title,people:[...new Set([...db.people,actor])],teams:departments(),source,anchor:focus?.anchor||qParams.get('anchor'),data,view,home:()=>location.assign('/?hub='+encodeURIComponent(s)),upload:async blob=>{
 if(blob.size>96*1024*1024)throw Error('Use a proxy under 96 MB')
 let r=await portalRequest('/api/media',{method:'POST',headers:{'content-type':blob.type||'application/octet-stream'},body:blob}),m=await r.json().catch(()=>({error:'Upload failed (HTTP '+r.status+')'}));if(m.error||!r.ok)throw Error(m.error);return m.url
 },save:next=>{
 $('#qbSave').textContent='Saving…'
 queue=queue.catch(()=>{}).then(async()=>{
 if(conflict)throw conflict
 const result=await qApi(s,k,{revision,data:next});revision=result.revision
 const old=data;window.qStudio.data=data=next
 if(k==='flow'){syncTasks?.(next,old,true)}else if(!portalMood){await deskSyncItems(next,old);await window.qStudio.scriptUpdated?.().catch(e=>note(e.message))}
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
 window.qStudio.waitForDocument=()=>queue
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
 qReady=true
 if(k==='flow'&&!view)setInterval(()=>{if(!busy&&qMode()==='After 1 hour'&&window.qStudio.data)syncTasks(window.qStudio.data,window.qStudio.data)},30000)
 window.addEventListener('beforeunload',e=>{if(/^(Saving…|Save failed)/.test($('#qbSave')?.textContent)){e.preventDefault();e.returnValue=''}})
 if(!view&&k==='flow'&&data)syncTasks(data,data)
 if(view&&window.qStudio.storyMode){const box=$('#qbCanvas');box.innerHTML='<div class="story36"></div>';showReel36(box.firstChild,window.qStudio.story(),s,{...window.qStudio.storyFocus,mode:window.qStudio.animaticMode?'Animatic':'Storyboard',view:true})}else if(view&&!portalMood)qRead(data);else $('#qbCanvas').innerHTML='<iframe title="'+qKinds[k]+'" src="/'+k+'?'+E(new URLSearchParams({as:actorId,project:portalProjectId}))+'"></iframe>'
 qSide()
}
function qRead(data){
 let html=''
 if(qRoute==='writer')html='<article>'+ (data?.rows||[]).map(r=>'<p id="row-'+E(r.id)+'" class="'+E(r.type.replaceAll(' ','_'))+'">'+E(r.text)+'</p>').join('')+'</article>'
 else html=(data?.shots||[]).map(c=>'<section id="row-'+E(c.id)+'"><h3>'+E(c.name)+'</h3>'+(/^\/media\/[a-f0-9-]{36}$/.test(c.url)?'<video controls playsinline preload="metadata" src="'+E(c.url)+'#t='+Number(c.offset)+','+(Number(c.offset)+Number(c.length))+'"></video>':'Preview unavailable')+(data.items||[]).filter(i=>i.clipId===c.id).map(i=>'<p><b>'+qTime(i.time)+' · '+E(i.author)+'</b> '+E(i.name)+'</p>').join('')+'</section>').join('')
 if(qRoute==='flow'&&qParams.has('at')&&data){
  const at=Number(qParams.get('at')),id=qParams.get('source'),rangeEnd=Number(qParams.get('to'))
  const cut=deskCut(data,id),shot=cut.at(at)
  if(shot){
   html='<section><h3>'+E([cut.name,shot.name].filter(Boolean).join(' · '))+'</h3>'+cutMarkup({scope:qScope,id,at,rangeStart:at,rangeEnd:rangeEnd<=cut.duration?rangeEnd:null})+'</section>'
  }
 }
 $('#qbCanvas').innerHTML='<div class="qbRead">'+(data&&(data.rows?.length||data.shots?.length)?html:'<p>No material yet. An editor can add work on desktop.</p>')+'</div>'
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
 if(!qPanel){window.qStudio.items=[...(window.qStudio.data?.items||[]),...(window.qStudio.data?.shots||[])];return}
 let q=window.qStudio,ts=qTasks(qScope),items=[...(q.data?.items||[]),...(q.data?.shots||[])],pos=box.scrollTop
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
const qMode=()=>localStorage.getItem('delivery:'+qScope+':'+actor)||'After 1 hour'
const qMine=i=>(i.authorId||i.author)===actor
const qDue=i=>feedbackDue(i,actor,qMode())
const qStatus=id=>{const t=qFind({id});return t&&{status:({'Submitted':'done',Approved:'approved',Complete:'complete'})[t.status]||'pending',assigneeId:t.owner||undefined}}
function qIssue(i,x={},group='Shot'){
 const key=group==='Scene'?i.scene:group==='Shot'?i.clipId:null
 let parent
 if(key){
  const id='group/'+group+'/'+key
  parent=qFind({id})||qFind({id:i.clipId})
  if(!parent)parent=qCreate({...i,id,category:group,name:group==='Shot'?i.shot:'Scene '+key,link:i.clipId},{...x,owner:x.lead||x.owner||i.owner||''})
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
 const since=Number(sessionStorage['session/'+qScope+actor]||0);const items=q.data?.items.filter(i=>(!since||new Date(i.created).getTime()>=since)&&i.category==='Feedback'&&qMine(i)&&!qFind(i)&&i.status!=='draft')||[]
 qBatch(items,true)
}
function qBatch(items,flow=false){
 const people=['',...db.people],teams=['',...departments()]
 const sel=(name,values,v='',label='Keep individual')=>'<select aria-label="'+name+'" name="'+name+'">'+option('',label,v)+opts(values.filter(Boolean),v)+'</select>'
 const f=officeForm(flow?'Send feedback as tasks?':'Make tasks',
 (flow?'<label>Send new feedback'+sel('delivery',['After 1 hour','Immediately','Manually'],qMode(),'Use default')+'</label>'+btn('Save setting & close','qsPref','tab'):'')+
 (items.length?'<label><input type="checkbox" checked id="qAll"> Select all · '+items.length+'</label>'+
 (flow?'<div class="two"><label>Group by'+sel('group',['Shot','Scene','Individual'],'Shot','Shot')+'</label><label>Group owner'+sel('lead',people,'','First assignee')+'</label></div>':'')+
 '<div class="two"><label>Assign selected'+sel('batch',people)+'</label><label>Department'+sel('department',teams)+'</label></div><div class="two"><label>Start<input type="date" name="start"></label><label>Due<input type="date" name="due"></label></div><label>Supervisor'+sel('supervisor',people,actor,'Department lead')+'</label>'+
 items.map((i,n)=>'<section class="qReview"><label><input type="checkbox" name="pick'+n+'" checked> '+E([i.shot,i.name].filter(Boolean).join(' · '))+'</label><div class="two">'+sel('who'+n,people,i.owner,'Unassigned')+sel('team'+n,[...new Set([...teams,i.department])],i.department||qTeam(i),'General')+'</div></section>').join(''):'<p>No unsent feedback.</p>'),async x=>{
  if(x.start&&x.due&&x.start>x.due)throw Error('Check the date range.')
  if(await save(()=>items.forEach((i,n)=>{
   if(!x['pick'+n]||qFind(i))return
   const opts={owner:x['who'+n],team:x['team'+n],due:x.due||i.due,start:x.start||i.start,lead:x.lead,supervisor:x.supervisor}
   if(!flow&&!opts.owner)throw Error('Assign each item first.')
   if(flow){qIssue(i,opts,x.group||'Shot');db.feedbackQueue=(db.feedbackQueue||[]).filter(r=>r.scope!==qScope||r.item.id!==i.id)}
   else Object.assign(qCreate(i,opts),{start:opts.start||opts.due||'',supervisor:x.supervisor||leadFor(opts.team)})
  }))){if(flow){localStorage.setItem('delivery:'+qScope+':'+actor,x.delivery);if(x.delivery==='Manually')window.qStudio.syncTasks?.(window.qStudio.data,window.qStudio.data)}qPicked.clear();close();qPanel='Tasks';qSide();note('Tasks sent')}
 },flow?'Send selected tasks':'Turn into tasks')
 const send=f.querySelector('.primary')
 f.querySelectorAll('[data-act]').forEach(b=>b.type='button')
 if(!items.length){send.remove();return}
 const check=()=>{const picked=items.map((_,n)=>n).filter(n=>f['pick'+n].checked);send.disabled=!picked.length||!flow&&picked.some(n=>!f['who'+n].value)}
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
 if(!i)return note('Waiting for the item to save. Try again in a moment.')
 qFocus=i.id;qPanel=mode==='Make'?'':mode;qChannel=deskThread(i);qDirect='';qSide()
 if(mode==='Make')qMake(i)
}
function qPlayer(o){
 if(o?.kind==='flow'&&qOn(o.scope,'flow')&&(o.at!=null||o.clipId||o.category==='Shots'))return cutMarkup(o)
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
 if(o.portalBoard && db.portal?.boards?.some(b=>b.id===o.portalBoard&&b.type==='Moodboard'))
   return '/#/Moodboard/'+encodeURIComponent(portalProjectId)+'/'+encodeURIComponent(o.portalBoard)+(o.card?'/'+encodeURIComponent(o.card):'')
 if(o.portalBoard){
   const url=new URL(qLink({...o,portalBoard:null}),location.origin)
   url.searchParams.set(o.kind==='writer'?'script':'flow',o.portalBoard)
   return url.pathname+url.search
 }
 if(o.shared36)return productionLink36(o);return qUrl(o.scope,o.kind,o.link||o.id)+(o.at!=null?'&at='+Number(o.at):'')+(o.rangeEnd>o.rangeStart?'&from='+Number(o.rangeStart)+'&to='+Number(o.rangeEnd):'')}
function qAttachment(m){
 if(m.portalCard)return btn('Mood board · Open comment','qsPortalCard:'+m.id,'textbtn')
 const o=m.reference
 if(!o||!qOn(o.scope,o.kind))return ''
 if(o.shared36&&o.mode==='animatic')return '<div class="qRef"><a target="_blank" rel="noopener" href="'+E(qLink(o))+'">'+E(scopeName(o.scope)+' · '+o.name)+' ↗</a><button type="button" class="tab" data-anim44="'+E(JSON.stringify(o))+'">Preview</button><div></div></div>'
 if(o.shared36)return '<a class="dsJump" target="_blank" rel="noopener" href="'+E(qLink(o))+'">'+qBadge(o.kind)+E(o.name)+' ↗</a>'
 if(o.kind==='writer'){
 const pic=(db.itemIndex?.[o.scope]?.find(i=>i.id===o.id)?.pictures||o.pictures||[]).find(p=>/^\/media\/[a-f0-9-]{36}$/i.test(p.url))
 return '<span class="dsItemRef">'+btn(E(o.name),'qsPreview:'+m.id,'textbtn')+(pic?'<img src="'+E(pic.url)+'" alt="">':'')+'</span>'
 }
 return '<div class="qRef"><a target="_blank" rel="noopener" href="'+E(qLink(o))+'">'+E(cutLabel(o))+' ↗</a>'+qPlayer(o)+'</div>'
}
function qNow(at=window.qStudio.time){
 return cutRef(window.qStudio.data,qScope,at)
}
function qDraw(box,q,ts,items,pos){
 const current=items.find(i=>i.id===qFocus),header='<div class="qbTitle"><h3>'+E(qPanel)+'</h3>'+(qPanel==='Calendar'?viewEye('Module tasks'):'')+'<button class="tab" title="Switch panel side" aria-label="Switch panel side" data-act="qsSide">⇄</button>'+btn('×','qsPanel:','tab')+'</div>'
 let html=''
 if(qPanel==='Tasks')html=deskTasks(ts,current)
 else if(qPanel==='Calendar'){const entries=ts.filter(t=>t.due&&!hiddenCalendars.has(t.calendarId||''));html=calendarTools35()+qCalendar(entries)+deskRows(entries.sort((a,b)=>a.due.localeCompare(b.due)))}
 else if(qPanel==='Team')html=deskSearch()
 else if(qPanel==='Task chat'&&tget(deskDetail))html='<div class="qChat">'+btn('‹ '+E(tget(deskDetail).title),'qsBackJob','textbtn')+'<div id="qLog" class="messageLog">'+chatHistory(taskMessages(deskDetail).filter(m=>deskAllowed(m)&&humanMessage(m)&&!m.reply),false,true)+'</div><textarea id="qText" placeholder="Message about this task">'+E(qDraft)+'</textarea>'+btn('Send','qsPost','primary')+'</div>'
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
 if(a==='qsNewSession'){qPicked.clear();sessionStorage['session/'+qScope+actor]=Date.now();note('New review session started');return}
 if(a==='qsFinish'){try{await q.finish()}catch(e){note(e.message)}}
 if(a==='qsPref'){localStorage.setItem('delivery:'+qScope+':'+actor,$('#officeForm').delivery.value);close();if(q.data)q.syncTasks?.(q.data,q.data)}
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
 await deliver(m);qDraft='';$('#qText')?.blur();qSide();return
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
   await portalShares.send(key,()=>shareProjectCard(m.reference?.card,key,body,[]))
   qDraft='';qMoment=null;qSide();return
 }
 if(await save(()=>db.messages.push(m))){qDraft='';qMoment=null;$('#qText')?.blur();qSide()}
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
 if(p.has('shared36'))return productionRef36(scope,kind,p)
 if(!id)return
 const data=(await qApi(scope,kind,null,true)).data
 const cut=kind==='flow'&&deskCut(data,id)
 const item=[...data.items,...(data.shots||[])].find(i=>i.id===id)||(cut&&cut.at(+p.get('at')))
 if(item&&item.id!==id)return
 if(!item)return
 const result={...item,scope,kind,portalBoard:p.get(kind==='writer'?'script':'flow')||undefined}
 if(p.has('at')&&kind==='flow'){
  const at=Number(p.get('at'))
  if(!Number.isFinite(at)||at<item.start||at>item.start+item.length)return
  const start=Number(p.get('from')),end=Number(p.get('to'))
  if(p.has('from')&&start===at&&start>=0&&end>start&&end<=cut.duration+.001)Object.assign(result,{rangeStart:start,rangeEnd:end})
  Object.assign(result,{at,name:item.name||'Timeline',flowName:cut.name,sourceTime:(item.offset||0)+(at-item.start)*(item.speed||1)})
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
