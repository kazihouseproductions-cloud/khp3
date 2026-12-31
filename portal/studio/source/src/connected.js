import { applyWriterPlan, writerIndex, writerPictures } from "./writer-project.mjs"
// Shared controls and links used by both editors and the project directory.
let wideJobs36=false,reverse36=false,deskSort='Due date',deskHistory=[],deskFilter='Immediate',deskDetail='',deskSceneId='',deskSceneMode='Script',deskFocus='',deskRoster=[],deskLookup=[],deskDirectoryScope='',deskTimer
const deskLegacyKey=(s,i)=>JSON.stringify([s,i.assetKey||i.id])
function deskKey(s,i){
 const doc=qDocument(i)||(s===qScope&&portalTarget())
 if(!doc)return deskLegacyKey(s,i)
 const kind=i.kind==='Cutroom'?'writer':i.kind==='SceneFlow'?'flow':i.writerDocument?'writer':qRoute
 return JSON.stringify([s,kind,doc,i.assetKey||i.id])
}
function deskSetting(map,s,i){
 return map?.[deskKey(s,i)]??(s===qScope&&qLegacyDocument()?map?.[deskLegacyKey(s,i)]:undefined)
}
function deskRole(t,i,primary=qFind(i)){
 if(t===primary)return 'Primary'
 if(t.relatedItems?.includes(deskKey(qScope,i))||qSourceMatch(t.origin,i)||qSourceMatch(t.portalSource,i))return 'Related'
 if(qLegacyDocument()&&t.relatedItems?.includes(deskLegacyKey(qScope,i)))return 'Related'
 if(primary&&desc(t,primary.id))return 'Subtask'
 if(qRoute==='flow'&&t.origin?.clipId===i.id&&(!qDocument(t.origin)||qDocument(t.origin)===portalTarget()))return 'Feedback'
}
function deskSource(i){
 const source=portalMessageReference({...(qRoute==='flow'?flowReference(i):i),kind:qRoute,scope:qScope})
 if(qRoute==='writer'&&portalTarget()){
   source.writerDocument=portalTarget()
   if(portalMood)source.moodboard=true
 }
 return source
}
function deskConnect(task,item,primary,project=deskProject()){
 if(qRoute==='flow'&&!qFlowAvailable(item))throw Error('This source is unavailable.')
 if(primary&&!task.origin&&!qFind(item)){
   task.origin=deskSource(item)
   if(qSourceMatch(task.portalSource,item))delete task.portalSource
   task.relatedItems=task.relatedItems?.filter(key=>key!==deskKey(qScope,item))
   deskEnrich(task,item,project)
   if(qRoute==='flow')qFlowApply(task,item)
 }else if(task!==qFind(item)){
   task.relatedItems=[...new Set([...(task.relatedItems||[]),deskKey(qScope,item)])]
   if(!task.origin&&!task.portalSource)task.portalSource=deskSource(item)
 }
}
function deskArt(t,i,initial=false){
 const photos=writerPictures(i.pictures,deskPictures(t))
 if(!photos.length)return
 if(initial&&!t.profilePhoto)t.profilePhoto=photos[0]
 db.messages.push({...msg(t.id,'Concept art','Progress',photos[0]),photos,fromAsset:i.assetKey})
}
function deskProject(){const source=qScope?.startsWith('p/')?tget(qScope.slice(2)):null;return source?.standalone&&source.moduleParent&&tget(source.moduleParent)||source}
const deskFind=k=>window.qStudio?.inventory?.find(i=>i.assetKey===k||i.id===k)||window.qStudio?.items?.find(i=>i.assetKey===k||i.id===k)
const deskAllowed=m=>!m.direct||m.direct.includes(actor)
const deskThread=(i,workspace=qScope)=>i&&(deskSetting(db.itemThreads,workspace,i)||db.departmentThreads?.[JSON.stringify([workspace,i.category])])||(i?qTeam(i,workspace):deskProject()?boardChannelName(deskProject()):qScope?.slice(2))||'Studio'
const deskChannels=()=>[...new Set([...channelNames(),...portalTeams.filter(t=>t.eligible).map(t=>t.channel),...db.messages.filter(m=>!m.direct&&m.channel!=='Item only').map(channelOf)])]
function deskEnrich(t,i,p){
 if(!i)return
 if(t.origin?.kind==='writer'&&qRoute==='writer')t.origin=deskSource(t.origin)
 for(const k of ['season','episode','level'])if(i[k]||p?.[k])t[k]=String(i[k]||p[k])
 if(i.scene)t.scene=i.scene
 if(i.shotCode||i.shot)t.shot=i.shotCode||i.shot
 if(typeof i.start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(i.start)&&!t.start)t.start=i.start
 if(['Shot','Shots'].includes(i.category)&&!t.seconds){
  const shot=i.length?i:window.qStudio?.data?.shots?.find(c=>c.id===i.clipId)
  if(shot?.length>0)t.seconds=+shot.length.toFixed(3)
 }
 if(i.description&&(!t.caption||t.caption.startsWith("Cutroom ·")))t.caption=i.description
 if(i.stage){
  const stage=stages().find(s=>s.key===i.stage||s.name===i.stage)
  t.stage=stage?.key||'Custom / '+i.stage
  if(!stage)rememberStage(['Custom',i.stage,'#398576'])
 }
 if(i.pictures?.length)deskArt(t,i,true)
}
function deskRows(list,item,primary){
 return list.map(t=>'<article class="moduleTaskRow" draggable="true" data-job="'+E(t.id)+'">'+(item?'<small>'+E(deskRole(t,item,primary))+'</small>':'')+row(t,'Module tasks')+'</article>').join('')||'<p class="qbHint">No matching tasks.</p>'
}
function deskTasks(ts,item){
 if(wideJobs36&&!item)ts=db.tasks.filter(t=>t.parent&&!root(t).archived)
 const task=tget(deskDetail)
 if(task&&ts.includes(task)){
 const children=ts.filter(t=>t.parent===task.id)
 return '<div class="dsNav">'+btn('‹ Back','qsDetail:','tab')+btn('Edit details','open:'+task.id,'tab')+btn('Chat','qsTaskChat:'+task.id,'tab')+'</div><section class="dsTask">'+taskTrail(task,ts)+'<h3>'+E(task.title)+'</h3>'+statusControl(task,true)+stageChip(task.stage)+(!children.length&&task.status!=='Complete'&&(canPlan(task)||worksOn(task))?'<label>Work progress · <output>'+completion(task)+'%</output><input type="range" style="width:100%" data-work-percent="'+E(task.id)+'" min="0" max="100" step="5" value="'+completion(task)+'"></label>':'')+'<p>'+E(task.caption||'')+'</p><small>'+E([task.team,task.owner,task.supervisor&&'Supervisor · '+task.supervisor,task.start&&fmt(task.start),task.due&&'Due '+fmt(task.due)].filter(Boolean).join(' · '))+'</small><details class="dsFacts"><summary>Production details</summary>'+[['Department',task.team],['Level',task.level],['Working time',task.hours?task.hours+' h':''],['Video duration',task.seconds?task.seconds+' s':''],['Scene',task.scene||task.origin?.scene],['Shot',task.shot||task.origin?.shot]].filter(pair=>pair[1]).map(([label,value])=>'<div><b>'+label+'</b> '+E(value)+'</div>').join('')+btn('Edit production details','production:'+task.id,'textbtn')+'</details>'+qOrigin(task)+cover(task)+'</section>'+(children.length?'<h4>Subtasks · '+children.length+'</h4>'+deskRows(children):'')
 }
 const primary=item&&qFind(item),linked=item?ts.filter(t=>deskRole(t,item,primary)):ts
 const list=item&&qRoute==='writer'?[...linked]:linked.filter(t=>!wideJobs36||!taskHiddenProjects.has(root(t).id)&&matchesSetDept(t,excludedTaskDepts)).filter(t=>deskFilter==='Completed'?t.status==='Complete':deskFilter==='All tasks'||(deskFilter==='Sent'?t.creator===actor:t.status!=='Complete'&&(wideJobs36||item||worksOn(t))))
 const key=t=>deskSort==='Name'?t.title:deskSort==='Status'?statusName(t):deskSort==='Assignee'?t.owner||'~':t.due||'9999'
 list.sort((a,b)=>key(a).localeCompare(key(b))*(reverse36?-1:1))
 const mine=linked.filter(worksOn),done=mine.filter(t=>t.status==='Complete').length
 if(item&&qRoute==='writer')return '<div class="dsContext"><b>'+E(item.name)+'</b>'+(!window.qStudio.view?btn('Make task','qsAddTask','primary')+btn('Connect existing task','qsRelate','tab'):'')+'</div>'+(list.length?deskRows(list,item,primary):'')
 return (item?'<div class="dsContext"><b>'+E(item.name)+'</b>'+btn('Connect existing task','qsRelate','tab')+btn('Clear','qsUnfocus','textbtn')+'</div>':'')+'<div class="dsNav dsScope36">'+btn('Mine','qsScope36:mine','tab '+(!wideJobs36?'sel':''))+btn('Studio','qsScope36:studio','tab '+(wideJobs36?'sel':''))+(wideJobs36?scopePicker('Tasks','Dept')+scopePicker('Tasks','Projects'):'')+'</div><div class="dsNav dsStates36">'+['Immediate','Sent','Completed','All tasks'].map(n=>btn(n,'qsFilter:'+n,'tab '+(deskFilter===n?'sel':''))).join('')+'</div><div class="dsNav dsSort36">Sort by <select aria-label="Sort tasks" data-desk-sort>'+opts(['Due date','Name','Status','Assignee'],deskSort)+'</select>'+btn(reverse36?'↓':'↑','qsReverse36','tab')+viewEye('Module tasks')+(!window.qStudio.view?btn(primary?'Add task':'Make task','qsAddTask','tab','plus'):'')+'</div>'+(mine.length?'<small>My work · '+done+' / '+mine.length+' complete · '+Math.round(100*done/mine.length)+'%</small>':'')+deskRows(list)
}
function deskBindPanel(box){
 box.querySelectorAll('[data-job]').forEach(el=>{el.style.cursor='pointer';el.onclick=e=>{if(!e.target.closest('button,input,select,a'))deskAction('qsDetail',el.dataset.job)}})

 box.querySelectorAll('[data-job],[data-dragref]').forEach(el=>el.ondragstart=e=>{
 const ref=el.dataset.job?{kind:'Task',id:el.dataset.job,name:tget(el.dataset.job)?.title}:deskLookup[+el.dataset.dragref]
 if(ref){e.dataTransfer.setData('application/x-desk',JSON.stringify(ref));e.dataTransfer.setData('text/plain',ref.name)}
 })
 const sort=box.querySelector('[data-desk-sort]')
 if(sort)sort.onchange=()=>{deskSort=sort.value;sort.blur();qSide()}
 const filter=box.querySelector('[data-desk-search]')
 if(filter)filter.oninput=()=>box.querySelectorAll('[data-dragref]').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(filter.value.toLowerCase()))
}
function deskSearch(){
 deskLookup=deskDirectoryData()
 return '<input data-desk-search placeholder="Find people, tasks, folders or items" type="search"><p class="qbHint">Drag onto a Cutroom mood board.</p>'+deskLookup.map((r,n)=>'<button class="dsResult" draggable="true" data-dragref="'+n+'" data-act="qsRef:'+n+'"><small>'+E(r.kind)+'</small>'+E(r.name)+'</button>').join('')
}
function deskDirectoryData(){
 const q=window.qStudio
 return [...db.people.map(name=>({kind:'Person',name,id:name})),...departments().map(name=>({kind:'Department',id:name,name})),...(db.subteams||[]).map(t=>({kind:'Team',name:teamLabel(t),id:t.id})),...visibleProjects().filter(t=>!t.inboxFor).map(t=>({kind:'Project',id:t.id,name:t.title})),...(db.folders||[]).filter(f=>visibleProjects().some(t=>t.id===f.project)).map(f=>({kind:'Folder',id:f.id,name:f.name})),...(q?qTasks(qScope):db.tasks.filter(t=>t.parent&&recallable(t))).map(t=>({kind:'Task',id:t.id,name:t.title})),...(q?.items||[]).map(i=>({kind:qKinds[qRoute],name:i.name,id:i.id,scope:qScope,assetKey:i.assetKey})),...Object.entries(db.itemIndex||{}).flatMap(([scope,items])=>scope!==qScope&&qOn(scope,'writer')&&visibleProjects().some(t=>'p/'+t.id===scope)?items.map(i=>({...i,kind:'Cutroom',scope})):[])]
}
function deskRef(r){
 if(!r)return
 if(r.kind==='Task'||r.kind==='Project')return detail(r.id)
 if(r.kind==='Person')return staffProfile(r.id)
 if(r.kind==='Folder'){const f=db.folders?.find(f=>f.id===r.id);if(f)return deskFolder(f)}
 if(r.kind==='Department'||r.kind==='Team'){const members=r.kind==='Department'?teamMembers(r.id):db.subteams.find(t=>t.id===r.id)?.members||[];return modal(r.name,members.map(p=>btn(E(p),'staffInfo:'+p,'tab')).join(''))}
 if(r.kind==='Thread'){if(qRoute){qPanel='Messages';qChannel=r.id;qFocus='';qDirect='';qSide()}else action('channel:'+r.id);return}
 if(!r.scope)return
 const kind=r.kind==='SceneFlow'?'flow':'writer'
 if(!qOn(r.scope,kind))return
 const current=r.scope===qScope&&kind===qRoute&&(!qDocument(r)||qDocument(r)===portalTarget())
 const i=current?deskFind(r.id):db.itemIndex?.[r.scope]?.find(i=>i.id===r.id&&qDocument(i)===qDocument(r))
 const t=current&&i?qFind(i):db.tasks.find(t=>t.origin?.scope===r.scope&&t.origin?.id===r.id&&qDocument(t.origin)===qDocument(r))
 modal(i?.name||r.name,'<p>'+E(i?.description||i?.category)+'</p>'+((i?.pictures||[]).filter(f=>/^\/media\/[\da-f-]{36}$/i.test(f.url)).map(f=>'<img class="dsArt" src="'+E(f.url)+'">').join(''))+'<a target="_blank" rel="noopener" href="'+E(qLink({...i,...r,kind}))+'">Open '+E(i?.moodboard?'Moodboard':qKinds[kind])+' ↗</a> '+(t?btn('Linked task','open:'+t.id,'tab'):'')+(i&&current?btn('Discussion','qsItemChat:'+i.id,'tab'):''))
}
function deskItemLog(i,card){
 if(!i)return []
 const primary=qFind(i),jobs=new Set(qTasks(qScope).filter(t=>deskRole(t,i,primary)).map(t=>t.id))
 const key=deskKey(qScope,i),legacy=qLegacyDocument()&&deskLegacyKey(qScope,i)
 const matches=r=>r?.scope===qScope&&qSourceMatch({...r,kind:r.kind===qKinds[qRoute]?qRoute:r.kind},i)
 const allowed=db.messages.filter(m=>deskAllowed(m)&&humanMessage(m)&&(!qDocument(m.reference)||m.reference.kind!==qRoute||qDocument(m.reference)===portalTarget()))
 const roots=new Set()
 for(const m of allowed){
   if(m.portalCard&&portalMood&&card){
     if(m.portalCard.board===portalMood&&m.portalCard.card===card)roots.add(m.id)
     continue
   }
   if(m.itemKey===key||legacy&&m.itemKey===legacy||matches(m.reference)||taskIdsFor(m).some(id=>jobs.has(id))||m.mentions?.some(matches))roots.add(m.id)
 }
 return allowed.filter(m=>roots.has(m.id)||roots.has(m.reply))
}
function deskMessages(q,i){
 const channel=qChannel||deskThread(i),task=i&&qFind(i),key=i&&deskKey(qScope,i)
 const projectFeed=!qParams.has('localModule')&&channel===deskThread(null)
 const list=qDirect?db.messages.filter(m=>deskAllowed(m)&&m.direct?.includes(qDirect)&&humanMessage(m)):i?deskItemLog(i):db.messages.filter(m=>!m.direct&&humanMessage(m)&&(projectFeed?m.channel!=='Item only':messageInChannel(m,channel)))
 const targetTeam=!qDirect&&portalTeams.find(t=>t.eligible&&t.channel===channel)
 const audience=targetTeam?'Team only · '+targetTeam.name:isTeamRoute(channel)?'Team unavailable':qParams.has('localModule')?'':qDirect?'Private message to '+qDirect:channel==='Item only'?'Item only · use Discussion to comment':'Visible to members of '+deskProject().title
 const channels=[...new Set([channel,...deskChannels()])]
 const nav='<div class="messageSwitch"><button aria-label="Previous thread" data-act="qsPrev">‹</button><button aria-label="Message home" data-act="qsHome">'+'⌂'+'</button><select id="qChan" aria-label="Post to thread">'+channels.map(d=>option(d,'# '+d,channel)).join('')+'</select><button aria-label="Next thread" data-act="qsNext">›</button></div>'
 return '<div class="qChat">'+(qParams.has('localModule')?'':btn('All conversations','qsInbox','tab'))+nav+(audience?'<small class="portalAudience">'+E(audience)+'</small>':'')+(i?'<div class="dsContext"><b>'+E(i.name)+'</b>'+btn('Threads','qsThreads','tab')+btn('Clear','qsUnfocus','textbtn')+'</div>':'')+(qLead(qScope)?'<select id="qPerson" aria-label="Direct message">'+option('','Channel message')+opts(db.people.filter(n=>n!==actor),qDirect)+'</select>':'')+'<div id="qLog" class="messageLog">'+(targetTeam?portalTeamHistory(targetTeam):chatHistory(list.filter(m=>!m.reply),false,true))+'</div>'+(qMoment?'<small>'+E(qMoment.name)+btn('×','qsClear','tab')+'</small>':'')+'<textarea id="qText" placeholder="Message · @ people  # threads  ! items  % tasks">'+E(qDraft)+'</textarea><div>'+(qRoute==='flow'?btn('Attach shot','qsAttach','tab'):'')+btn('Send','qsPost','primary')+'</div></div>'
}
function deskRememberThread(item,name){if(window.qStudio.view)return;save(()=>{(db.itemThreads??={})[deskKey(qScope,item)]=name})}
const deskKinds={'@':['Person','Department','Team'],'#':['Thread'],'!':['Cutroom','SceneFlow','Project','Folder'],'%':['Task']}
function deskOptions(code){
 if(code==='#')return deskChannels().map(id=>({name:db.channelSettings?.[id]?.label||id,id,kind:'Thread'}))
 return deskDirectoryData().filter(r=>deskKinds[code]?.includes(r.kind))
}
function deskTags(text=''){
 const results=[]
 for(const code of Object.keys(deskKinds)){
 if(!text.includes(code))continue
 const options=deskOptions(code).sort((a,b)=>b.name.length-a.name.length)
 for(const part of text.split(code).slice(1)){
 const r=options.find(o=>part.startsWith(o.name)&&(!part[o.name.length]||/[\s.,!?]/.test(part[o.name.length])))
 if(r&&!results.some(x=>x.kind===r.kind&&x.id===r.id&&x.scope===r.scope))results.push({name:r.name,id:r.id,scope:r.scope,kind:r.kind,assetKey:r.assetKey,portalBoard:qDocument(r)||(r.scope===qScope&&r.kind===qKinds[qRoute]?portalTarget():undefined)})
 }
 }
 return results
}
function deskText(m){
 if(m.portalCard)return m.portalCard.text
 const body=m.reference?(m.text||'').split(/\s+/).filter(s=>!s.startsWith(location.origin+'/?module=')&&!s.startsWith(location.origin+'/open-studio?')).join(' '):m.text||''
 return withoutTags35(body,m.mentions)
}
function deskChips(m){return (m.mentions||[]).map((r,n)=>{
 if(!r?.name)return ''
 if(r.kind==='Task')return btn(E(tget(r.id)?.title||r.name),'qsMention:'+m.id+'|'+n,'taskRef','tasks')
 const prefix=r.kind==='Thread'?'#':['Person','Department','Team'].includes(r.kind)?'@':''
 return btn(E(prefix+r.name),'qsMention:'+m.id+'|'+n,'tab dsChip')
}).join('')}
const momentUrl=o=>location.origin+qLink(o)
async function deskSendMoment(o,body){
 const token=deskChannels().filter(n=>n!=='Item only').map(id=>({id,label:'#'+channelLabel(id)})).sort((a,b)=>b.label.length-a.label.length).find(t=>body.split(t.label).some((v,i,a)=>i<a.length-1&&(!v||/\s$/.test(v))&&(!a[i+1]||/^\s/.test(a[i+1]))))
 if(!token){
  if(/(?:^|\s)#/.test(body))throw Error('Choose an existing thread')
  await navigator.clipboard.writeText([body,momentUrl(o)].filter(Boolean).join('\n'));note(body?'Link and message copied':'Timecode copied');return
 }
 await deliver({...msg('',body.replace(token.label,'').trim(),'Message'),reference:o,channel:token.id});note('Link sent')
}
function deskFeedbackMenu(id,x,y){
 qPicked.add(id);deskFocus=id
 const frame=document.querySelector('#qbCanvas iframe'),r=frame.getBoundingClientRect()
 const el=frame.contentDocument
 const paint=()=>el.querySelectorAll('.rv-card[data-feedback]').forEach(b=>b.toggleAttribute('data-picked',qPicked.has(b.dataset.feedback)))
 paint()
 const menu=pop({closest:()=>null,getBoundingClientRect:()=>({left:r.left+x,top:r.top+y,bottom:r.top+y})},'Feedback',btn('Send selected as tasks ('+qPicked.size+')','qsSendPicked','primary')+btn('Select all feedback','qsPickAll','tab')+btn('Clear selection','qsPickNone','tab')+btn('Link existing task','qsLinkFeedback','tab')+btn('Copy feedback link','qsFeedbackLink','tab')+btn('Finish session','qsFinish','tab'))
 menu.classList.add('deskContextMenu')
 menu.onclick=e=>{const k=e.target.closest('button')?.dataset.act;if(!k)return
 if(k==='qsPickAll'||k==='qsPickNone'){e.stopPropagation();qPicked.clear();if(k==='qsPickAll')for(const i of window.qStudio.data?.items||[])if(i.status!=='draft')qPicked.add(i.id);paint();menu.querySelector('.primary').textContent='Send selected as tasks ('+qPicked.size+')';return}
 menu.hidePopover()}
 el.addEventListener('pointerdown',()=>menu.remove(),{once:true,capture:true})
}
function deskDates(start,due,commit,field='start'){
 const f=officeForm('Schedule','<label>Start<input type="date" name="start" value="'+E(start)+'"></label><label>Due<input type="date" name="due" value="'+E(due)+'"></label>'+btn('Clear dates','qsClearDates','textbtn'),x=>{if(x.start&&x.due&&x.start>x.due)throw Error('Due date must follow start.');commit(x.start,x.due);close()},'Apply dates')
 miniCalendar(f,[f.start,f.due],field)
}
function deskThreads(i,workspace=qScope){
 if(!i)return []
 return [...new Set([deskThread(i,workspace),...(deskSetting(db.extraThreads,workspace,i)||[])])].filter(Boolean)
}
function deskDest(m,i){
 if(m.direct)return
 if(isTeamRoute(m.channel)){m.postChannels=[m.channel];return}
 if(!i)return
 const names=[...new Set([m.channel,...deskThreads(i)])].filter(n=>n&&n!=='Item only'&&!isTeamRoute(n))
 m.postChannels=m.channel==='Item only'?[]:names
}
function deskPickThreads(i){
 const key=deskKey(qScope,i),names=deskThreads(i)
 const choices=[...new Set([...names,...deskChannels()])].filter(n=>n!=='Item only')
 const f=officeForm(i.name+' · Threads','<input type="search" placeholder="Find thread"><div class="dsRoster">'+choices.map(n=>'<label><input type="checkbox" value="'+E(n)+'" '+(names.includes(n)?'checked':'')+'># '+E(n)+'</label>').join('')+'</div><label>New thread<input name="extra" placeholder="Thread name"></label><small>Clear all to keep discussion on this item.</small>',async x=>{
 const all=[...new Set([...Array.from(f.querySelectorAll(':checked'),el=>el.value),x.extra.trim().replace(/^#/,'')].filter(Boolean))]
 if(await save(()=>{(db.itemThreads??={})[key]=all[0]||'Item only';(db.extraThreads??={})[key]=all.slice(1)})){qChannel=all[0]||'Item only';close();qSide();window.qStudio.repaint?.()}
 })
 f.querySelector('input').oninput=e=>f.querySelectorAll('.dsRoster label').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
}
async function discussionPhotos(q,images){
 const photos=[]
 for(const f of images||[])if(f.src?.startsWith('data:image/')){
 const blob=await (await fetch(f.src)).blob()
 photos.push({url:await q.upload(blob),name:f.name,type:blob.type})
 }
 return photos
}
function deskBridge(q){
 q.bts59=(key,title,host,write)=>bts59(JSON.stringify([qScope,key]),title,qScope.slice(2),host,write&&!q.view)
 q.roll59=()=>Object.values(db.bts59||{}).find(r=>r.flow===portalTarget())||db.bts59?.[tget(qScope.slice(2))?.btsKey59]
 const find=k=>deskFind(k)
 tasks59(q,find)
 const boardItem=k=>find(k)||(String(k).startsWith('boardCard/')?{id:k,name:'Mood board',category:'Mood board'}:null)
 const jobInfo=t=>({level:t.level,team:t.team,project:root(t)?.title,dueDate:t.due,id:t.id,title:t.title,status:statusName(t),symbol:statusSymbol(t),owner:assigned(t).join(", "),creator:t.creator,due:t.due&&fmt(t.due),progress:t.status==='Complete'?100:completion(t)})
 const sharedRoot=thread=>db.messages.find(m=>m.sourceDiscussion===thread&&!m.direct&&!m.reply&&
   (!qDocument(m.reference)||qDocument(m.reference)===portalTarget())&&canShareDiscussion(m.postChannels||[m.channel]))||portalTeamRoot(thread)
 const pendingRoots=new Set()
 Object.assign(q,{
 feedbackAudience:feedback=>{
  if(qParams.has('localModule'))return 'Saved in this module only.'
  const item={...feedback,owner:feedback.assigneeId||feedback.owner}
  const task=qFind(item)||(item.clipId&&qFind({id:item.clipId}))
  const target=replyDestination(item,task,actor,qLead(qScope),db.people)
  if(!target)return 'Recipient unavailable · stays in SceneFlow'
  if(target.direct)return 'Direct to '+target.direct[1]
  return (task?'Task · '+task.title+' · ':'')+'Project topic · '+target.channel
 },
 writerDocument:qRoute==='writer'?portalTarget():'',
 projectMessages:!qParams.has('localModule'),
 teamOnly:names=>!qParams.has('localModule')&&names.length>0&&names.every(isTeamRoute),
 teamRoute:name=>!qParams.has('localModule')&&isTeamRoute(name),
 sharedDiscussion:thread=>!qParams.has('localModule')&&(pendingRoots.has(thread)||!!sharedRoot(thread)),
 liftMenu:(x,y,run)=>{
 const frame=document.querySelector('#qbCanvas iframe'),r=frame.getBoundingClientRect()
 const menu=pop({closest:()=>null,getBoundingClientRect:()=>({left:r.left+x,top:r.top+y,bottom:r.top+y})},'Timeline','<button class="tab">Lift from timeline</button>')
 menu.firstChild.onclick=()=>{menu.remove();run()}
 frame.contentDocument.addEventListener('pointerdown',()=>menu.remove(),{once:true})
 },
 activity:stamp=>{q.activityStamp=stamp;document.querySelector('.dsBell')?.classList.toggle('hasAlert',!!stamp&&localStorage['seen/'+actor+qScope]!==stamp)},
 closeDock:()=>{qPanel="";qSide()},
 boardJobs:(dept,studio=false)=>(studio?db.tasks.filter(t=>t.parent):qTasks(qScope)).filter(t=>dept?taskDepts(t).includes(dept):studio||worksOn(t)).map(jobInfo),
 job:id=>tget(id)&&jobInfo(tget(id)),
 code45:n=>db.people.includes(n)?initials(n):'',
 org45:(raw=false)=>chart45(qScope,raw),shareOrg45:()=>copy43('/?org45=1&space43='+encodeURIComponent(qScope)),
 assign45:async(id,n)=>{const t=tget(id);if(!t||!canPlan(t)||!db.people.includes(n))return note('Choose a linked Qboard member and a task you can assign')
 const previous=assigned(t);if(previous.includes(n))return note('Already assigned')
 if(await save(()=>{t.assignees=[...previous,n];t.owner=t.assignees[0];t.subteamId='';t.assignedDept='';assignmentAlerts(t,previous);db.messages.push(msg(t.id,'Assigned '+n,'Planning'))})) {window.dispatchEvent(new Event('assign46'));note('Assigned '+n)}},
 members:()=>db.people.flatMap(name=>{const info=employeeData(name),depts=departments().filter(d=>teamMembers(d).includes(name));return (depts.length?depts:['']).map(department=>({name,department,project:scopePeople(qScope).includes(name)||deskProject()?.projectMembers?.includes(name)||deskProject()?.projectTeams?.some(t=>t.members.includes(name)),position:info.position||'',picture:info.photo?.url||''}))}),
 discussionChannels:()=>deskChannels().filter(n=>n!=='Item only'),
 log:(k,receive=[],card,localThreads=[])=>{
 const item=boardItem(k),linked=new Set(deskItemLog(item,card)),local=new Set(localThreads)
 const rows=db.messages.filter(m=>deskAllowed(m)&&humanMessage(m)&&!local.has(m.sourceDiscussion)&&(
   linked.has(m)||!m.direct&&receive.some(n=>!isTeamRoute(n)&&messageInChannel(m,n))
 )).map(m=>({id:m.id,text:[deskText(m),...(m.mentions||[]).map(r=>r.name),m.reference?.kind==='flow'&&cutLabel(m.reference)].filter(Boolean).join(' · '),by:m.by,channel:m.channel}))
 return qParams.has('localModule')?rows:rows.concat(portalTeamLog(receive,portalMood&&card?'boardCard/'+card:k).filter(m=>m.parent||!local.has(m.sourceDiscussion)))
 },
 discuss:async(k,body,id,images,routes,card)=>{
 if(!boardItem(k))q.collect?.()
 const i=boardItem(k)
 if(q.view||!i||!id)return
 const names=routes||deskThreads(i)
 const itemOnly=!!i.assetKey&&!portalMood&&(names[0]==='Item only'||!names.length&&deskThreads(i)[0]==='Item only')&&!canShareDiscussion(names)
 if(!itemOnly&&!canShareDiscussion(names))return
 if(!itemOnly&&q.projectMessages&&!q.teamOnly(names))pendingRoots.add(id)
 let photos
 await portalShares.send(id,async()=>{
 await q.flush?.()
 q.recovery?.share(id,[k,body,id,images,itemOnly?['Item only']:names,card])
 photos??=await discussionPhotos(q,images)
 if(portalMood&&card?.card)await shareProjectCard(card.card,id,body.trim(),photos,card,names)
 else{
   const reference=deskSource({...i,...card})
   const key=await deliveryId('discussion',qScope,portalTarget(),id)
   await deliver({...msg(qFind(i)?.id||'',body.trim()||i.name,'Message',photos[0]),id:key,photos,sourceDiscussion:id,channel:itemOnly?'Item only':names[0],postChannels:itemOnly?[]:names,itemKey:deskKey(qScope,i),reference})
 }
 q.recovery?.share(id)
 pendingRoots.delete(id)
 })
 },
 discussReply:async(thread,id,body,images)=>{
 if(q.view||!id||qParams.has('localModule'))return
 const intended=sharedRoot(thread)?.id
 if(!intended&&!pendingRoots.has(thread))return
 let photos
 await portalShares.send(id,async()=>{
 await q.flush?.()
 // The comment and its reply can be submitted before the first receipt.
 // A failed or removed parent must never turn a reply into a new post.
 const root=sharedRoot(thread)
 if(!root||intended&&root.id!==intended)throw Error('This discussion is unavailable.')
 photos??=await discussionPhotos(q,images)
 const key=await deliveryId('reply',qScope,portalTarget(),thread,id)
 await deliver({...msg(root.task,body.trim()||'Shared a reference','Message',photos[0]),id:key,photos,
   reply:root.id,sourceDiscussion:thread,itemKey:root.itemKey})
 })
 },
 sendSelected:async()=>{q.collect?.();await q.flush?.();if(!q.data?.items||!qPicked.size)return note('Click a feedback, then Shift-click to select a range');deskAction('qsSendPicked','')},
 picked:qPicked,pick:(id,on)=>on?qPicked.add(id):qPicked.delete(id),moment:qNow,copyMoment:o=>navigator.clipboard.writeText(momentUrl(o)),sendMoment:deskSendMoment,
 destinations:()=>[...new Set(deskChannels().filter(n=>n!=='Item only').map(n=>'#'+channelLabel(n)))],dates:deskDates,
 sheet:qParams.get('sheet'),board:qParams.get('board'),folder:qParams.get('folder'),departments:deskProject()?.divisions||[],
 task:k=>{const i=find(k);if(!i)return;const t=qFind(i);if(t)return {id:t.id,name:t.title,owner:t.owner,due:t.due,start:t.start,status:t.status,stage:stages().find(s=>s.key===t.stage)?.name,pictures:deskPictures(t)}},
 threads:k=>deskThreads(find(k)),editThreads:k=>{if(!find(k))q.collect?.();if(find(k))deskPickThreads(find(k))},
 linkTask:async(keys,id,primary=false)=>{
 if(q.view)return false
 if(keys.some(k=>!find(k)))q.collect?.()
 await q.flush?.()
 const task=qTasks(qScope).find(t=>t.id===id)
 if(!task||!canPlan(task))return note('Choose an editable task in this project')
 const items=keys.map(find).filter(Boolean)
 if(!items.length||items.length!==keys.length)return note('Save all selected items before linking')
 if(primary&&(items.length!==1||qFind(items[0])||task.origin))return note('Choose a task and item without a primary link')
 const ok=await save(()=>{for(const i of items)deskConnect(task,i,primary)})
 if(ok){note('Linked '+items.length+' items to '+task.title);q.repaint?.()}
 return ok
 },
 related:k=>{const i=find(k);if(!i)return [];const primary=qFind(i);return qTasks(qScope).flatMap(t=>{const role=deskRole(t,i,primary);return role?[{...jobInfo(t),role}]:[]})},
 addRelated:(k,title)=>{if(!find(k))q.collect?.();const i=find(k);if(i)capture(deskProject()?.id||'',{origins:[i],title})},
 relate:k=>{const i=find(k);if(i){qFocus=i.id;deskAction('qsRelate','')}},
 shotsFor:id=>{const scenes=q.data?.items?.filter(i=>i.category==='Scenes')||[],scene=scenes.find(i=>i.anchor===id);return scene?(qPeer?.shots||[]).filter(c=>{const link=db.sceneLinks?.[qScope]?.[c.id];return link?link===scene.id:Number(c.scene)===scenes.indexOf(scene)+1}).map(c=>({...c,href:qUrl(qScope,'flow',c.id)})):[]},
 thread:k=>deskThread(find(k)),threadSetup:deskThreadSetup,
 showScene:(id,mode)=>{deskSceneId=id;deskSceneMode=mode;qPanel='Scene';qSide()},
 taskPanel:k=>{const i=find(k);if(i){deskDetail='';deskFilter='All tasks';qFocus=i.id;qPanel='Tasks';qSide()}},
 hasTask:id=>!!qFind({id}),shot:async id=>{await q.flush?.();const i=find(id);if(i)qMake(i);else note('Save the shot first')},
 batch:keys=>{q.collect?.();const items=keys.map(find).filter(i=>i&&!qFind(i));if(!items.length)return note('All selected items are already linked.');capture(deskProject()?.id||'',{origins:items})},
 feedbackMenu:(id,x,y)=>{deskFeedbackMenu(id,x,y);q.flush?.()},
 jobs:()=>qTasks(qScope).filter(t=>t.origin?.kind==='flow').map(t=>({id:t.id,title:t.title,owner:t.owner,status:statusName(t),done:t.status==='Complete',stage:stages().find(s=>s.key===t.stage)?.name||'',shot:t.shot||t.origin.shot,due:t.due,progress:completion(t),source:t.origin.id})),
 showJob:id=>{if(!qTasks(qScope).some(t=>t.id===id)){wideJobs36=true;projectScope='Studio'}qFocus='';deskDetail=id;qPanel='Tasks';qSide()},
 search:()=>{qPanel='Team';qSide()},reference:deskRef,
 card:r=>{const t=r.kind==='Task'&&tget(r.id);return t?{symbol:statusSymbol(t),name:t.title,status:statusName(t),owner:assigned(t).join(", "),progress:t.status==='Complete'?100:completion(t),children:db.tasks.filter(x=>x.parent===t.id).map(x=>({title:x.title,done:x.status==='Complete'}))}:null},
 panels:p=>{qPanel=p;qSide()}
 })
}
function deskPictures(t){
 return [...new Map(taskMessages(t.id).filter(m=>!m.direct).flatMap(m=>m.photos||[m.media]).filter(f=>f?.type?.startsWith('image/')&&/^\/media\/[a-f0-9-]{36}$/i.test(f.url)).map(f=>[f.url,f])).values()]
}
function deskThreadSetup(category){
 const id=JSON.stringify([qScope,category]),current=db.departmentThreads?.[id]||''
 officeForm(category+' · Threads','<label>Default thread<select name="thread">'+option('','Use project default',current)+option('Item only','Item only',current)+deskChannels().map(s=>option(s,'# '+s,current)).join('')+'</select></label><small>Item overrides take priority.</small>',async x=>{if(await save(()=>{(db.departmentThreads??={})[id]=x.thread})){close();window.qStudio.refresh?.()}})
}
function deskSheetCard(s,n){
 return '<strong>Sheets</strong><div data-ds-lookup="'+E(s)+'" data-sheet="'+E(n)+'">'+deskOpen(s,'writer',n,{sheet:n})+'</div>'
}
function deskRosterCard(p,s){
 if(!p)return ''
 const teams=p.projectTeams||[]
 return '<section><b>Team · '+(p.projectMembers||[]).length+'</b><div class="dsPreview"><table>'+teams.map(t=>'<tr><td><b>'+E(t.name)+'</b><br>'+E(t.lead)+'</td><td>'+t.members.map(E).join('<br>')+'</td></tr>').join('')+(p.projectMembers||[]).filter(n=>!teams.some(t=>t.members.includes(n))).map(n=>'<tr><td>'+E(n)+'</td></tr>').join('')+'</table></div>'+(qLead(s)?btn('Create team','qsCreateTeam:'+s,'tab'):'')+'</section>'
}
function doneLabel(t){const d=t.completed||t.submitted;return d?'Done · '+fmt(String(d).slice(0,10)):'Done'}
let laneWatch
function laneScroll(){
 laneWatch?.disconnect()
 const lane=$('.lanes');if(!lane)return
 const measure=()=>{lane.style.height=Math.max(136,innerHeight-lane.getBoundingClientRect().top-22)+'px'}
 laneWatch=new ResizeObserver(measure);laneWatch.observe(lane.parentElement);laneWatch.observe(document.documentElement);measure()
}
function deskBindHome(){
 laneScroll()
 if(qRoute)return
 const search=$('#pjSearch')
 if(search){
 search.oninput=()=>document.querySelectorAll('.folders39 span[data-here]').forEach(b=>b.hidden=search.value?!b.textContent.toLowerCase().includes(search.value.toLowerCase()):b.dataset.here!=='true')
 document.querySelectorAll('[data-focus-folder]').forEach(b=>b.onclick=async()=>{
  const project=selectedProject,focus=b.dataset.focusFolder,s='p/'+project
  sessionStorage['focus/'+project]=focus;render()
  if(!focus.startsWith('i:')||!qOn(s,'writer'))return
  try{
   const {data}=await qApi(s,'writer',null,true),item=data?.items.find(i=>i.id===focus.slice(2))
   if(page==='Projects'&&project===selectedProject&&sessionStorage['focus/'+project]===focus&&item)pjInspect(s,item,data)
  }catch{note('Could not load the item')}
 })
 }
 document.querySelectorAll('[data-preview]').forEach(async el=>{
 const s=el.dataset.preview
 try{
 if(['Player','SceneFlow','Storyboard'].includes(el.dataset.kind)){await projectReel36(el,s);return}
 const player=el.dataset.kind==='Player',sources=player&&qOn(s,'flow')?((await qApi(s,'flow',null,true)).data?.shots||[]).map(c=>({url:c.url,name:c.name,type:/\.(png|jpe?g|webp)$/i.test(c.filename)?'image':'video',offset:c.offset})):qTasks(s).flatMap(t=>deskPictures(t))
 const media=sources.filter(r=>/^\/media\/[a-f0-9-]{36}$/i.test(r.url))
 if(!media.length){el.textContent='No media yet';return}
 el.innerHTML='<div></div><input aria-label="Browse media" type="range" min="0" value="0" max="'+(media.length-1)+'">'
 const draw=i=>{const r=media[i];el.firstChild.innerHTML=(r.type==='video'?'<video controls preload="metadata" src="'+r.url+'#t='+Number(r.offset||0)+'"></video>':'<img src="'+r.url+'">')+'<small>'+E(r.name)+'</small>'}
 draw(0);el.lastChild.oninput=e=>draw(e.target.value)
 }catch{el.innerHTML='Media unavailable '+(el.dataset.kind==='Gallery'?'':connect54('SceneFlow'))}
 })
 projectBindPanels()

}
const deskTypes={'2D animation':['Cast','Locations','Props','Art direction','Animation','Compositing','Sound'],'Stop motion':['Cast','Locations','Props','Puppets','Miniatures','Fabrication','Animation','Lighting','Sound'],Film:['Cast','Locations','Props','Costume','Camera','Lighting','Sound','Editorial'],Video:['Art direction','Camera','Sound','Editorial'],Game:['Design','Art','Animation','Engineering','Audio','QA'],Maker:['Design','Materials','Fabrication','Testing'],'R&D':['Research','Prototyping','Testing'],Custom:[]}
function deskProjectFields(form,p){
 const type=p?.projectType||'Custom'
 const projects=listedProjects().filter(t=>!t.inboxFor&&t.id!==p?.id&&!deskAncestors(t).includes(p?.id))
 form.querySelector('.primary').insertAdjacentHTML('beforebegin','<div class="two"><label>Project type<select name="dsType">'+opts(Object.keys(deskTypes),type)+'</select></label><label>Inside project<select name="dsParent">'+option('','Top level')+projects.map(t=>option(t.id,t.title,p?.projectParent)).join('')+'</select></label></div><label>Project departments<input name="dsDivisions" placeholder="Comma-separated names" value="'+E(projectDepartments52(p).join(', '))+'"></label><div class="two"><label>Season<input name="dsSeason" value="'+E(p?.season)+'"></label><label>Episode<input name="dsEpisode" value="'+E(p?.episode)+'"></label></div>')
 form.querySelector('.primary').insertAdjacentHTML('beforebegin','<label>Structure<select name="structureType">'+opts(['Project','Series','Season','Episode','Short film','Feature film','Shot'],p?type49(p):'Project')+'</select></label><div class="two" id="seriesCounts" hidden><label>Seasons<input type="number" min="1" max="16" name="seasons" value="1"></label><label>Episodes per season<input type="number" min="1" max="60" name="episodes" value="1"></label></div><details><summary>Choose departments and teams</summary><div class="departments52"></div></details>')
 form.structureType.parentNode.insertAdjacentHTML('afterend','<label>Runtime in minutes · per episode for a series<input type="number" name="runtime49" min="0" step="any" value="'+E(p?.runtime49||'')+'"></label>')
 form.structureType.onchange=()=>form.querySelector('#seriesCounts').hidden=!!p||form.structureType.value!=='Series'
 const picker=form.querySelector('.departments52')
 const chosen=()=>new Set(form.dsDivisions.value.split(',').map(n=>n.trim()).filter(Boolean))
 function syncTeams(){
  const names=chosen()
  for(const el of picker.querySelectorAll('[data-division]'))el.checked=names.has(el.value)
  for(const el of picker.querySelectorAll('[data-team52]'))if(!names.has(el.dataset.team52))el.checked=false
 }
 function choices(source){
  const ids=source?.teamIds52||[]
  picker.innerHTML=[...new Set([...departments(),...(db.subteams||[]).map(t=>t.dept),...chosen()])].filter(d=>d&&!db.deleted49?.includes(d)).map(d=>
   '<div><label class="checkLine"><input type="checkbox" data-division value="'+E(d)+'">'+E(d)+'</label>'+
   (db.subteams||[]).filter(t=>t.dept===d).map(t=>'<label class="checkLine child52"><input type="checkbox" data-team52="'+E(d)+'" value="'+E(t.id)+'" '+(ids.includes(t.id)?'checked':'')+'>'+E(t.name)+'</label>').join('')+'</div>').join('')
  syncTeams()
 }
 choices(p)
 form.dsDivisions.oninput=syncTeams
 picker.onchange=({target:el})=>{
  const names=chosen()
  if(el.dataset.team52){if(el.checked)names.add(el.dataset.team52)}
  else if(el.checked)names.add(el.value)
  else names.delete(el.value)
  form.dsDivisions.value=[...names].join(', ')
  syncTeams()
 }
 form.dsParent.onchange=()=>{const parent=tget(form.dsParent.value);if(!parent)return;form.structureType.value=({Series:'Season',Season:'Episode',Episode:'Shot'})[type49(parent)]||'Project';form.dsType.value=parent.projectType||'Custom';form.dsDivisions.value=projectDepartments52(parent).join(', ');choices(parent);form.dsSeason.value=parent.season||'';form.dsEpisode.value=parent.episode||'';form.structureType.onchange()}
 form.dsParent.value=p?.projectParent||deskParent||'';deskParent=''
 if(!p&&form.dsParent.value)form.dsParent.onchange()

}
let deskParent=''
function deskAncestors(t){
 let ids=[];while(t?.projectParent&&!ids.includes(t.projectParent)){ids.push(t.projectParent);t=tget(t.projectParent)}return ids
}
function deskReadProject(item,f){
 item.projectType=f.dsType.value;item.divisions=[...new Set(f.dsDivisions.value.split(',').map(s=>s.trim()).filter(Boolean))]
 item.departments=item.divisions.filter(d=>departments().includes(d))
 item.team=item.departments[0]||''
 item.configured52=true
 item.teamIds52=[...f.querySelectorAll('[data-team52]:checked')].filter(el=>item.divisions.includes(el.dataset.team52)).map(el=>el.value)
 item.projectParent=f.dsParent.value;item.season=f.dsSeason.value;item.episode=f.dsEpisode.value
 item.structureType=f.structureType.value;item.runtime49=+f.runtime49.value||0
 if(item.structureType==='Series'&&!db.tasks.includes(item)){

 const seasons=+f.seasons.value,episodes=+f.episodes.value
 const code=n=>String(n).padStart(2,'0')
 for(let s=1;s<=seasons;s++){
 const season={...item,id:uid(),title:item.title+' · Season '+s,structureType:'Season',projectParent:item.id,season:String(s),episode:''}
 db.tasks.push(season)
 for(let e=1;e<=episodes;e++)db.tasks.push({...season,id:uid(),title:season.title+' · Episode '+e,structureType:'Episode',projectParent:season.id,episode:String(e)})
 }
 }
}
const deskOpen=(s,k,text,options={})=>qOn(s,k)?'<a class="dsJump" target="_blank" rel="noopener" href="'+E(qUrl(s,k)+'&'+new URLSearchParams(options))+'">'+qBadge(k)+'<span>'+E(text)+'</span> ↗</a>':''
function deskDirectory(s){
 const p=s.startsWith('p/')?tget(s.slice(2)):null,manage=qLead(s)
 const cards=db.deskCards?.[s]||[],children=p?visibleProjects().filter(t=>t.projectParent===p.id):[],folders=p?(db.folders||[]).filter(f=>f.project===p.id&&!f.parent):[]
 const tools=(manage?btn('Add card','qsCard:'+s,'tab','plus')+btn('Settings','qsSetup:'+s,'textbtn'):'')+btn('Files','qsFiles:'+s,'tab','projects')+(p?btn('Project team','qsTeam:'+s,'tab','team')+(manage?btn('Project settings','qsConfig:'+s,'textbtn'):''):'')
 return '<div class="dsTools">'+tools+'</div><div class="dsDirectory"><section><details><summary>Documents · '+(db.projectDocs?.[s]?.length||0)+'</summary>'+deskDocs(s)+'</details></section>'+deskRosterCard(p,s)+''+(p?db.tasks.filter(t=>t.standalone&&t.moduleParent===p.id&&qOn('p/'+t.id,t.standalone)).map(t=>'<section>'+deskOpen('p/'+t.id,t.standalone,t.title)+'<small>'+qKinds[t.standalone]+'</small></section>').join(''):'')+[...Object.keys(qKinds)].filter(k=>qOn(s,k)).map(k=>'<section>'+deskOpen(s,k,qKinds[k])+'<small>'+E(k==='writer'?'Script, breakdown and boards':'Edit, upload and feedback')+'</small></section>').join('')+(qOn(s,'writer')?'<section>'+deskSheetCard(s,'Overall')+'</section>':'')+cards.map(c=>'<section>'+(c.type==='Sheet'?deskSheetCard(s,c.name):['Gallery','Player'].includes(c.type)?'<b>'+E(c.name)+'</b><div class="dsPreview" data-preview="'+E(s)+'" data-kind="'+c.type+'"></div>':c.type==='Mood board'?deskOpen(s,'writer',c.name,{board:c.id,panel:'Team'}):btn(E(c.name),'qsPanelCard:'+s+'|'+c.type,'tab'))+(manage?btn('Remove card','qsHideCard:'+s+'|'+c.id,'textbtn dsHide'):'')+'</section>').join('')+children.map(t=>'<section><small>Subproject</small>'+btn(E(t.title),'workspaceProject:'+t.id,'textbtn','projects')+'</section>').join('')+folders.map(f=>'<section><small>Folder</small>'+btn(E(f.name),'qsFolder:'+f.id,'textbtn','projects')+'</section>').join('')+'</div>'
}
function deskDocs(s){
 const list=db.projectDocs?.[s]||[]
 return '<div class="dsDocs">'+list.map(d=>d.url?'<a target="_blank" rel="noopener" href="'+E(safeResource(d.url))+'">'+E(d.title)+'</a>':btn(E(d.title),'qsDoc:'+s+'|'+d.id,'textbtn')).join('')+(qLead(s)?btn('Add document','qsDoc:'+s+'|','tab','plus'):'')+'</div>'
}
function deskDocument(s,id){
 const templates={'Concept':'Premise\n\nAudience\n\nVisual approach','Beat sheet':'1. Opening\n\n2. Turning point\n\n3. Resolution','Series bible':'World\n\nCharacters\n\nStory rules\n\nEpisode format','Season guide':'Season arc\n\nEpisodes\n\nMilestones','Treatment':'Opening\n\nDevelopment\n\nEnding','Blank':''}
 const d=db.projectDocs?.[s]?.find(d=>d.id===id)
 if(!qLead(s))return d&&modal(d.title,'<p style="white-space:pre-wrap">'+E(d.body)+'</p>')
 const f=officeForm(d?'Edit document':'New document',(!d?'<label>Template<select name="template">'+opts(Object.keys(templates),'Blank')+'</select></label><label>Or upload<input type="file" name="file"></label>':'')+'<label>Title<input name="title" required value="'+E(d?.title)+'"></label><textarea name="body" rows="12">'+E(d?.body)+'</textarea>',async x=>{
 const file=f.file?.files[0],media=file?await uploadMedia(file):null
 if(await save(()=>{const docs=((db.projectDocs??={})[s]??=[]);if(d)Object.assign(d,{title:x.title,body:x.body});else docs.push({id:uid(),title:x.title,body:x.body,...media})})){close()}
 })
 if(!d){f.template.onchange=()=>{f.title.value=f.template.value;f.body.value=templates[f.template.value]};f.file.onchange=()=>{if(f.file.files.length)f.title.value=f.file.files[0].name}}
}
function panelSources47(s,kind){
 const app=kind==='SceneFlow'?'flow':'writer'
 return [s,...visibleProjects().filter(p=>!p.standalone&&s!=='p/'+p.id).map(p=>'p/'+p.id)].filter(id=>qOn(id,app))
}
function deskAddCard(s){
 const p=s.startsWith('p/')&&tget(s.slice(2))
 const types=['List','Sheet','Tasks','Calendar','Gallery','Org chart','Mood board','SceneFlow',...(p?['Folder','Subproject']:[])]
 const f=officeForm('Add panel',pjRestoreOptions(s,pjHidden(s))+
 '<label>Panel<select name="kind">'+opts(types,'List')+'</select></label><label id="source47">Source<select name="origin47"></select></label><label id="list47">List<select name="group47"></select></label><label>Name<input name="label" placeholder="Use panel name"></label><small id="help47"></small>',async x=>{
  if(!types.includes(x.kind))return
  if(x.kind==='Subproject'){close();deskParent=p.id;form(null,'',true);return}
  const table=['List','Sheet'].includes(x.kind),linked=table||['Mood board','SceneFlow'].includes(x.kind)
  if(linked&&!panelSources47(s,x.kind).includes(x.origin47))throw Error('Choose an available workspace first.')
  const existing=x.kind==='Mood board'&&db.deskCards?.[s]?.find(v=>v.type==='Mood board')
  if(existing){if(await save(()=>{existing.origin47=x.origin47;if(x.label.trim())existing.name=x.label.trim()})){const h=pjHidden(s);delete h[existing.id];localStorage[pjHiddenKey(s)]=JSON.stringify(h);close();pjReveal(existing.id)}return}
  const c={name:x.label.trim()||(table&&x.group47!=='Overall'?x.group47:x.kind),id:uid(),type:table?'Sheet':x.kind,userAdded:true,grid47:x.kind==='Sheet',group47:x.group47,origin47:linked?x.origin47:s}
  if(await save(()=>{
   if(c.type==='Folder')(db.folders??=[]).push({...c,project:p.id,parent:''})
   else ((db.deskCards??={})[s]??=[]).push(c)
  })){close();pjReveal(c.type==='Folder'?'Directory':c.id)}
 },'Add')
 const source=f.elements.origin47,group=f.elements.group47
 source.onchange=()=>{
  const id=source.value,project=id.startsWith('p/')&&tget(id.slice(2))
  const names=[...new Set(['Overall','Scene breakdown','Cast','Props','Locations',...(project?.divisions||[]),...(db.itemIndex?.[id]||[]).map(i=>i.category).filter(Boolean)])]
  group.innerHTML=opts(names,s.startsWith('d/')&&names.includes(s.slice(2))?s.slice(2):'Overall')
 }
 f.kind.onchange=()=>{
  const k=f.kind.value,table=['List','Sheet'].includes(k),linked=table||['Mood board','SceneFlow'].includes(k)
  const options=panelSources47(s,k)
  source.innerHTML=options.map(id=>option(id,scopeName(id))).join('')
  source.parentElement.style.display=linked?'':'none';group.parentElement.style.display=table?'':'none'
  f.querySelector('[type=submit],button.primary').disabled=linked&&!options.length
  f.querySelector('#help47').textContent=linked&&!options.length?'Enable '+(k==='SceneFlow'?'SceneFlow':'Cutroom')+' in Settings or choose another panel.':''
  f.label.placeholder=k;source.onchange()
 }
 f.kind.onchange()
}
function deskFolder(f){
 const children=(db.folders||[]).filter(c=>c.parent===f.id)
 modal(f.name,'<div class="dsFolder">'+btn('Project','workspaceProject:'+f.project,'tab')+children.map(c=>btn(E(c.name),'qsFolder:'+c.id,'tab','projects')).join('')+(f.files||[]).map(r=>'<a target="_blank" href="'+E(safeResource(r.url))+'" rel="noopener">'+E(r.title)+'</a>').join('')+(qLead('p/'+f.project)?btn('New folder','qsSubFolder:'+f.id,'tab','plus')+'<label>Upload<input id="dsFile" type="file"></label>':'')+'</div>')
 if($('#dsFile'))$('#dsFile').onchange=async e=>{const file=e.target.files[0];if(file){const media=await uploadMedia(file);if(await save(()=>{(f.files??=[]).push({...media,title:file.name})}))deskFolder(f)}}
}
function deskTeam(s){
 const p=tget(s.slice(2)),roster=deskDirectoryData().filter(r=>['Person','Team','Department'].includes(r.kind)),selected=new Set(p.roster||[])
 const names=()=>[...new Set(roster.filter(r=>selected.has(r.kind+'/'+r.id)).flatMap(r=>r.kind==='Department'?teamMembers(r.id):r.kind==='Team'?db.subteams.find(t=>t.id===r.id)?.members||[]:[r.name]))]
 if(!qLead(s))return modal('Project team',names().map(staffSummary).join(''))
 const f=officeForm('Project team','<div class="orgBar">'+(p.projectTeams||[]).map((t,i)=>btn(E(t.name)+' · Positions','qsPosition62:'+s+'|'+i,'tab')).join('')+btn('New team','qsCreateTeam:'+s,'tab')+'</div><input type="search" placeholder="Find division, team or person" id="dsMemberSearch"><div class="dsDrop">Drop a division, team or person here</div><div class="dsRoster">'+roster.map((r,n)=>'<label draggable="true" data-member="'+n+'"><input type="checkbox" '+(selected.has(r.kind+'/'+r.id)?'checked':'')+'><small>'+E(r.kind)+'</small>'+E(r.name)+'</label>').join('')+'</div>',async()=>{
 if(await save(()=>{p.roster=[...selected];p.projectMembers=names();p.departments=roster.filter(r=>r.kind==='Department'&&selected.has(r.kind+'/'+r.id)).map(r=>r.name)}))close()
 })
 const paint=()=>f.querySelector('.dsDrop').textContent=names().join(', ')||'Drop a division, team or person here'
 f.querySelectorAll('[data-member]').forEach(el=>{const r=roster[+el.dataset.member],key=r.kind+'/'+r.id
 el.ondragstart=e=>e.dataTransfer.setData('text/plain',el.dataset.member)
 el.onchange=()=>{el.firstChild.checked?selected.add(key):selected.delete(key);paint()}})
 const drop=f.querySelector('.dsDrop');drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();const index=e.dataTransfer.getData('text/plain');if(!/^\d+$/.test(index))return;const el=f.querySelector('[data-member="'+index+'"]');if(el){el.firstChild.checked=true;el.onchange()}}
 $('#dsMemberSearch').oninput=e=>f.querySelectorAll('[data-member]').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
 paint()
}
function deskScene(){
 const data=window.qStudio.data,scenes=data?.items?.filter(i=>i.category==='Scenes')||[],scene=scenes.find(i=>i.anchor===deskSceneId)
 if(!scene)return '<p>Scene unavailable</p>'
 const start=data.rows.findIndex(r=>r.id===deskSceneId),rows=[]
 for(const row of data.rows.slice(start)){if(rows.length&&row.type==='Scene Heading')break;rows.push(row)}
 const shots=(qPeer?.shots||[]).filter(c=>{const link=db.sceneLinks?.[qScope]?.[c.id];return link?link===scene.id:Number(c.scene)===scenes.indexOf(scene)+1})
 const media=window.qStudio.scenePictures?.(deskSceneId)||[]
 const views=['Script',...(media.length?['Storyboard']:[]),...(shots.length?['SceneFlow']:[])]
 const mode=views.includes(deskSceneMode)?deskSceneMode:'Script'
 return '<div class="dsNav">'+views.map(v=>btn(v,'qsSceneMode:'+v,'tab '+(v===mode?'sel':''))).join('')+'</div>'+(mode==='Script'?rows.map(r=>'<p class="dsScript">'+E(r.text)+'</p>').join(''):mode==='Storyboard'?media.filter(m=>/^(data:image\/|blob:|\/media\/)/.test(m.src)).map(m=>'<img class="dsArt" src="'+E(m.src)+'" alt="'+E(m.name)+'">').join(''):shots.map(c=>qSource('flow',c)+qPlayer({...c,scope:qScope})).join(''))
}
async function deskSyncItems(data,old){
 if(qRoute!=='writer'||window.qStudio.view||!Array.isArray(data?.items))return
 const previous=db.itemIndex?.[qScope]||[]
 const compact=writerIndex(previous,data.items,portalTarget(),portalMood,qLegacyDocument())
 const changes=[]
 for(const task of qTasks(qScope)){
   if(db.portal&&!db.portal.manager&&task.owner!==actor)continue
   const source=task.origin||task.portalSource
   if(!source||!qSourceMatch(source,source)||!canPlan(task))continue
   const item=data.items.find(i=>qSourceMatch(source,i))
   if(!item){
     if(!source.unavailable&&(old?.items||previous).some(i=>qSourceMatch(source,i)))changes.push({task,source})
     continue
   }
   const next=deskSource(item),primary=task===qFind(item)
   if(!primary&&task.origin||JSON.stringify(source)!==JSON.stringify(next))changes.push({task,source,item,next,primary})
 }
 if(!changes.length&&JSON.stringify(previous)===JSON.stringify(compact))return
 const ok=await save(()=>{
 ;(db.itemIndex??={})[qScope]=compact
 for(const {task,source,item,next,primary} of changes){
   if(!item){source.unavailable=true;continue}
   if(!primary){
     // Older batches wrote the same origin on every row. Keep the first
     // controlling link and retain every other job as an independent relation.
     delete task.origin
     task.portalSource=next
     task.relatedItems=[...new Set([...(task.relatedItems||[]),deskKey(qScope,item)])]
     continue
   }
   applyWriterPlan(task,item,db.people,
     key=>stages().find(s=>s.key===key)?.name||key,
     name=>{
       const found=stages().find(s=>s.name===name||s.key===name)
       if(found)return found.key
       rememberStage(['Custom',name,'#398576'])
       return 'Custom / '+name
     })
   deskArt(task,item)
   task.origin=next
 }
 },()=>qSide(),false,true,true)
 if(!ok)throw Error('Task sync pending')
}
const deskOpened=Date.now()
async function deskSyncMedia(data,old){
 // qSync updates the linked shots and feedback together before we choose a
 // thread. Pin the intended audience while the message save is being retried.
 const replies=await feedbackReplies(data.items,old?.items,actor,window.qStudio.replaySince??deskOpened,qScope,qFlowBoard())
 const routes=window.qStudio.feedbackRoutes??=new Map(),out=[]
 delete window.qStudio.replyIssue
 for(const {i,r,id} of replies){
  if(db.messages.some(m=>m.id===id)){routes.delete(id);continue}
  const task=qFind(i)||(i.clipId&&qFind({id:i.clipId}))
  const destination=replyDestination(i,task,actor,qLead(qScope),db.people)
  if(!routes.has(id))routes.set(id,destination)
  const first=routes.get(id)
  if(!first){
   if(first===null)note('Reply saved in SceneFlow only. No authorized message destination.')
   routes.set(id,false)
   continue
  }
  if(!qFlowAvailable(i)||!destination||first.task!==destination.task||first.channel!==destination.channel||first.direct?.[1]!==destination.direct?.[1]){
   window.qStudio.replyIssue=id
   throw Error('The reply destination changed.')
  }
  out.push({...msg(destination.task||'',r.text,'Message'),id,...destination,
   reference:portalMessageReference({...flowReference(i),scope:qScope,kind:'flow'})})
 }
 if(!out.length)return
 window.qStudio.recovery?.pin(routes)
 const ok=await save(()=>{db.messages.push(...out)},undefined,false,true,true)
 if(!ok)throw Error('Feedback reply sync pending')
 for(const m of out)routes.delete(m.id)
}
function deskStandalone(s=''){return hub43(s)}
function deskAction(a,v){
 const [s,id]=v.split('|'),q=window.qStudio,item=q&&deskFind(qFocus)
 switch(a){
 case 'qsPortalCard':openPortalCard(v);break
 case 'qsFile42':new42('',v);break
 case 'qsAssociate':{
 const source=tget(v)
 if(!source?.standalone||source.owner!==actor)break
 officeForm('Link '+source.title,'<label>Qboard project<select name="target">'+option('','Standalone',source.moduleParent)+visibleProjects().filter(canPlan).map(p=>option(p.id,p.title,source.moduleParent)).join('')+'</select></label><small>The module keeps its own access settings. Linked tasks follow this project.</small>',async x=>{
 if(await save(()=>{source.moduleParent=x.target;source.dir42=''
 const jobs=db.tasks.filter(t=>t.origin?.scope==='p/'+source.id)
 for(const t of jobs)if(!jobs.some(p=>p.id===t.parent))t.parent=x.target||source.id
 }))close()
 },'Save link');break}
 case 'qsPreview':{const o=db.messages.find(m=>m.id===v)?.reference;if(o)deskRef({...o,kind:'Cutroom'});break}
 case 'qsNotify':localStorage['seen/'+actor+qScope]=q.activityStamp||'';document.querySelector('.dsBell')?.classList.remove('hasAlert');qPanel='';qSide();q.updates?.();break
 case 'qsCreateTeam':projectTeam62(s);break
 case 'qsPosition62':{const [id,i]=v.split('|');projectTeam62(id,Number(i));break}
 case 'qsOldBoards':sessionStorage.legacyBoards='1';render();break
 case 'qsCurrentBoards':sessionStorage.legacyBoards='';render();break
 case 'qsOverview':{const k='overview/'+actor+v;localStorage[k]=localStorage[k]==='hide'?'show':'hide';render();break}
 case 'qsChooseFilter':sessionStorage['tasks/'+s]=id;render();break
 case 'qsProfile':modal('Switch test profile',(qLead(qScope)?btn('Search & team','qsExtra:Team','tab')+btn('Permissions','qsSetup:'+qScope,'tab'):'')+[...new Set([boss,...db.people])].map(n=>btn(E(n)+' · '+(n===boss?'Main admin':qLevel(qScope,qRoute,n)),'actor:'+n,'tab '+(n===actor?'sel':''))).join(''));break
 case 'qsLoose':officeForm('New '+qKinds[v],'<label>Name<input required name="label"></label>',x=>portalCopy(x.label,v,null,true),'Create');break
 case 'qsMore':modal('Workspace',(qRoute==='flow'&&!q.view?btn('Finish session','qsFinish','tab'):'')+['Team','Documents',qRoute==='flow'?'Cutroom':'SceneFlow'].map(n=>btn(n==='Team'?'Search & team':n,'qsExtra:'+n,'tab')).join('')+qLaunch(qScope,qRoute==='flow'?'writer':'flow')+btn('Expense','qsCosts','tab'));break
 case 'qsExtra':close();qAction('qsPanel',v);break
 case 'qsPrev':case 'qsNext':{const c=deskChannels(),idx=c.indexOf(qChannel||deskThread(item));if(c.length){qChannel=c[(idx+(a==='qsNext'?1:-1)+c.length)%c.length];qDirect=qFocus='';qSide()}break}
 case 'qsHome':{const log=$('#qLog');if(log){log.innerHTML=deskChannels().map(c=>btn('# '+E(c),'qsGoThread:'+encodeURIComponent(c),'tab')).join('');log.scrollTop=0}break}
 case 'qsOpenTeam':tellPortal({type:'khp:inbox',team:decodeURIComponent(v)});break
 case 'qsInbox':tellPortal({type:'khp:inbox'});break
 case 'qsGoThread':qFocus=qDirect='';qChannel=decodeURIComponent(v);qSide();break
 case 'qsSide':localStorage.deskSide=localStorage.deskSide==='left'?'right':'left';qSide();break
 case 'qsScope36':wideJobs36=v==='studio';projectScope=wideJobs36?'Studio':'Mine';deskDetail='';qFocus='';qSide();break
 case 'qsReverse36':reverse36=!reverse36;qSide();break
 case 'qsFilter':deskFilter=v;deskDetail='';qSide();break

 case 'qsDetail':qPanel='Tasks';if(v){if(deskDetail)deskHistory.push(deskDetail);deskDetail=v}else deskDetail=deskHistory.pop()||'';qSide();break
 case 'qsAddTask':capture(deskProject()?.id||'',item?{origins:[item]}:undefined);break
 case 'qsUnfocus':qFocus=qChannel=qDirect='';qSide();break
 case 'qsTaskChat':if(v)deskDetail=v;qPanel='Task chat';qSide();break
 case 'qsBackJob':qPanel='Tasks';qSide();break
 case 'qsPrimary':if(item)qMake(item);break
 case 'qsRelate':case 'qsLinkFeedback':{
 const i=a==='qsRelate'?item:deskFind(deskFocus)
 if(!i||q.view||qRoute==='flow'&&!qFlowAvailable(i))break
 const list=qTasks(qScope).filter(t=>canPlan(t)),primary=qFind(i)
 if(!list.length){note('No available tasks to link');break}
 officeForm('Link task','<select name="job">'+list.map(t=>option(t.id,t.title+(primary===t?' · Already primary':primary||t.origin?' · Related':' · Primary'),'')).join('')+'</select><small>Only a primary link syncs item fields. Related tasks keep their own plans.</small>',async x=>{
 const t=qTasks(qScope).find(t=>t.id===x.job)
 if(!t||!canPlan(t)||q.view||qRoute==='flow'&&!qFlowAvailable(i))return note('This link is unavailable')
 if(await save(()=>deskConnect(t,i,!qFind(i)&&!t.origin))){close();qSide()}
 },'Link');break}
 case 'qsReply':openReplies(v);break
 case 'qsThreads':if(item)deskPickThreads(item);break
 case 'qsThread':if(item&&!q.view)officeForm('New item thread','<input name="label" required placeholder="Thread name">',x=>{qChannel=x.label.trim().replace(/^#/,'');deskRememberThread(item,qChannel);close();qSide()});break
 case 'qsItemChat':close();qJump(v,'Messages');break
 case 'qsClearDates':$('#officeForm').start.value=$('#officeForm').due.value='';$('#officeForm').requestSubmit();break
 case 'qsDM':openDirect(v);break
 case 'qsRef':deskRef(deskLookup[+v]);break
 case 'qsMention':deskRef(db.messages.find(m=>m.id===s)?.mentions?.[+id]);break
 case 'qsSceneMode':deskSceneMode=v;qSide();break
 case 'qsSendPicked':case 'qsSendAll':{
 const list=(q.data?.items||[]).filter(i=>i.category==='Feedback'&&i.status!=='draft'&&!q.view&&(qLead(qScope)||qMine(i))&&!qFind(i)&&(a==='qsSendAll'||qPicked.has(i.id)))
 close();if(list.length)qBatch(list,true);else note('No unsent feedback selected');break}
 case 'qsFeedbackLink':if(!qFlowAvailable(deskFind(deskFocus)))return note('This feedback is unavailable.');navigator.clipboard.writeText(location.origin+qUrl(qScope,'flow',deskFocus)).then(()=>note('Link copied'));close();break
 case 'qsDoc':deskDocument(s,id);break
 case 'qsBoardCard':deskAddCard(v);$('#officeForm').kind.value='Mood board';$('#officeForm').kind.onchange();break
 case 'qsCard':deskAddCard(v);break
 case 'qsTeam':deskTeam(v);break
 case 'qsConfig':form(tget(v.slice(2)),'',true);break
 case 'qsRoot39':{const k=sessionStorage['focus/'+v]||'',parent=k.startsWith('f:')?k.slice(2):''
 if(qLead('p/'+v))officeForm('New folder','<input name="label" required placeholder="Folder name">',async x=>{await save(()=>{(db.folders??=[]).push({id:uid(),parent,project:v,name:x.label})})});break}
 case 'qsFolder':deskFolder(db.folders.find(f=>f.id===v));break
 case 'qsSubFolder':{const parent=db.folders.find(f=>f.id===v)
 officeForm('New folder','<input name="label" required>',async x=>{if(await save(()=>db.folders.push({id:uid(),parent:v,project:parent.project,name:x.label})))deskFolder(parent)});break}
 case 'qsHideCard':save(()=>{db.deskCards[s]=db.deskCards[s].filter(c=>c.id!==id)});break
 case 'qsPanelCard':{
 deskDirectoryScope=s
 const tasks=qTasks(s),channel=s.startsWith('p/')?boardChannelName(tget(s.slice(2))):s.slice(2)
 const jump=deskOpen(s,'writer','Cutroom',{panel:id})+deskOpen(s,'flow','SceneFlow',{panel:id})
 modal(id,'<div class="dsTools">'+jump+'</div>'+(id==='Tasks'?tasks.map(t=>row(t,true)).join('')||'No tasks yet':id==='Calendar'?qCalendar(tasks.filter(t=>t.due)):chatHistory(db.messages.filter(m=>messageInChannel(m,channel)&&humanMessage(m)).slice(-25))||'No messages yet.'))
 break}
 default:return false
 }
 return true
}
if(typeof document!=='undefined')document.addEventListener('input',e=>{
 const el=e.target
 document.getElementById('dsSuggest')?.remove()
 if(!el.matches('#qText,.composer textarea,.composer input[type=text]'))return
 const hit=el.value.slice(0,el.selectionStart).match(/(?:^|\s)([@#!%])([^@#!%\n]{0,42})$/)
 if(!hit)return
 const choices=deskOptions(hit[1]).filter(o=>o.name.toLowerCase().includes(hit[2].toLowerCase())).slice(0,7)
 if(!choices.length)return
 const box=document.createElement('div'),r=el.getBoundingClientRect()
 box.id='dsSuggest';box.style.left=Math.max(0,Math.min(r.left,innerWidth-300))+'px';box.style.bottom=Math.max(0,innerHeight-r.top+2)+'px'
 choices.forEach(o=>{const b=document.createElement('button');b.type='button';b.textContent=o.name+' · '+o.kind
 b.onpointerdown=event=>{event.preventDefault();el.setRangeText(o.name+' ',el.selectionStart-hit[2].length,el.selectionStart,'end');el.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('dsSuggest')?.remove()}
 box.append(b)})
 ;(el.closest('dialog')||document.body).append(box)
 el.addEventListener('blur',()=>box.remove(),{once:true})
})
if(typeof document!=='undefined')document.addEventListener('submit',async e=>{
 const f=e.target.closest('.dsInline')
 if(!f)return
 e.preventDefault();e.stopPropagation()
 const t=tget(f.dataset.replyTask),input=f.querySelector('input'),body=input.value.trim()
 if(!body||!t||input.disabled)return
 input.disabled=true
 try{await deliver({...msg(t.id,body,'Message'),postChannels:threadDestinations(t)});input.value='';showQuickReply(f,false);note('Reply sent')}catch(err){note(err.message)}finally{input.disabled=false}
},true)

document.addEventListener('input',e=>{if(e.target.matches('[data-work-percent]'))e.target.previousElementSibling.value=e.target.value+'%'})
document.addEventListener('change',async e=>{
 const el=e.target;if(!el.matches('[data-work-percent]'))return
 const t=tget(el.dataset.workPercent);if(!t||!(canPlan(t)||worksOn(t)))return
 await save(()=>{t.workPercent=Number(el.value)});qSide()
})

function showQuickReply(form,open){
 const b=form.parentElement.querySelector('.quickReply')
 form.hidden=!open
 b.setAttribute('aria-expanded',String(open))
 if(open)form.querySelector('input').focus()
}
if(typeof document!=='undefined'){
 document.addEventListener('click',e=>{
  const button=e.target.closest('.quickReply')
  if(!button)return
  const form=button.closest('article').querySelector('.dsInline')
  showQuickReply(form,form.hidden)
 })
 document.addEventListener('keydown',e=>{
  const form=e.target.closest('.dsInline')
  if(e.key!=='Escape'||!form)return
  showQuickReply(form,false)
  form.parentElement.querySelector('.quickReply').focus()
 })
}

// Store media references only. The linked SceneFlow project owns its edits.
function bts59(key,title,parentId,host,writable=true){
 const read=()=>db.bts59?.[key]||{files:[]}
 let playing=false
 function show(){
 const {files,flow}=read()
 const selected=new URLSearchParams({project:parentId,scope:qScope,module:'flow',flow:flow||'',as:actorId})
 const reelLink=qParams.has('localModule')?qUrl('p/'+flow,'flow'):'/open-studio?'+selected
 host.innerHTML='<div class="bts59">'+(writable?'<label title="Upload photos or videos">＋ Media<input type="file" hidden multiple accept="image/*,video/*"></label><label>Camera<input type="file" hidden capture="environment" accept="image/*"></label>':'')+'<small role="status"></small></div><div class="btsgrid">'+files.map(f=>f.type.startsWith('video')?'<video preload="metadata" controls playsinline src="'+E(f.url)+'"></video>':'<a target="_blank" rel="noopener" href="'+E(f.url)+'"><img loading="lazy" alt="'+E(f.name)+'" src="'+E(f.url)+'"></a>').join('')+'</div>'+(flow?'<a target="_blank" rel="noopener" href="'+E(reelLink)+'">Open SceneFlow ↗</a> <button type="button" data-preview>Play here</button>':files.length&&writable?'<div class="bts59"><label>Still seconds <input type="number" min="1" max="5" value="3" style="width:48px"></label><select aria-label="Framing"><option>Fit</option><option>Fill</option></select><select aria-label="Resolution"><option>1280</option><option>1920</option><option>720</option></select><button type="button" data-build>Make SceneFlow timeline</button></div>':'')
 const message=t=>host.querySelector('[role=status]').textContent=t
 if(writable&&db.portal?.browserDemo){
  host.querySelectorAll('label').forEach(label=>{if(label.querySelector('input[type=file]'))label.remove()})
  const samples=(db.resources42?.[qScope]||[]).filter(f=>f.type?.startsWith('video/')&&!files.some(x=>x.url===f.url))
  if(samples.length){
   const select=document.createElement('select'),add=document.createElement('button')
   select.setAttribute('aria-label','Project footage')
   samples.forEach((f,i)=>select.add(new Option(f.name,String(i))))
   add.type='button';add.textContent='Add project footage'
   add.onclick=async()=>{
    const file=samples[+select.value]
    if(await save(()=>{((db.bts59||={})[key]||={files:[]}).files.push({...file,id:uid(),at:Date.now(),by:actor})},()=>{}))show()
   }
   host.querySelector('.bts59').prepend(select,add)
  }else if(!files.length)message('No project videos available.')
 }
 for(const input of host.querySelectorAll('[type=file]'))input.onchange=async()=>{
 try{
 const rows=[]
 for(const f of input.files){
 if(!/^(image|video)\//.test(f.type))throw Error('Choose photos or videos')
 message('Uploading '+f.name)
 const m=await uploadMedia(f)
 rows.push({id:uid(),name:f.name,type:f.type,url:m.url,at:Date.now(),by:actor})
 }
 if(await save(()=>{((db.bts59||={})[key]||={files:[]}).files.push(...rows)},()=>{}))show()
 else message('Please retry the upload')
 }catch(e){message(e.message)}
 }
 const make=host.querySelector('[data-build]')
 if(make)make.onclick=async()=>{
 const [fit,width]=host.querySelectorAll('select:not([aria-label="Project footage"])'),seconds=Math.max(1,Math.min(5,+host.querySelector('[type=number]').value||3))
 make.disabled=true
 const standalone=qParams.has('localModule')
 let id
 try{
  if(!qOn(qScope,'flow')||qLevel(qScope,'flow')!=='Edit')throw Error('SceneFlow editing access is required.')
  id=standalone?uid():await portalReel(key,title)
 }catch(error){message(error.message);make.disabled=false;return}
 if(await save(()=>{
 const entry=db.bts59[key]
 if(entry.flow)return
 Object.assign(entry,{flow:id,fit:fit.value,width:+width.value,seconds})
 if(standalone)db.tasks.push({id,title:title+' · BTS',standalone:'flow',tool42:'SceneFlow',moduleParent:parentId,btsKey59:key,parent:'',inboxFor:actor,creator:actor,owner:actor,supervisor:actor,team:'',status:'In progress',start:'',due:''})
 },()=>{}))show()
 else make.disabled=false
 }
 const preview=host.querySelector('[data-preview]')
 if(preview)preview.onclick=()=>{if(playing){host.querySelector('iframe')?.remove();playing=false;return}
 const frame=document.createElement('iframe');frame.src=(qParams.has('localModule')?reelLink:'/studio?'+selected)+'&mini50=1';frame.style='width:100%;height:330px;border:none';host.append(frame);playing=true}
 }
 show()
}

function tasks59(q,find){
 q.available59=()=>qTasks(qScope).filter(canPlan).map(t=>({id:t.id,title:t.title,bound:!!t.origin}))
 q.undoItems60=async tasks=>{
 if(q.view||tasks.some(v=>JSON.stringify(tget(v.id))!==v.snapshot))return false
 const ids=new Set(tasks.map(v=>v.id))
 if(db.tasks.some(t=>ids.has(t.parent)&&!ids.has(t.id)))return false
 return save(()=>{db.tasks=db.tasks.filter(t=>!ids.has(t.id))},()=>q.repaint?.())
 }
 q.sheetJobs62=()=>db.tasks.filter(t=>t.origin?.scope===qScope&&t.origin.kind==='flow').map(t=>({id:t.id,source:t.origin.id,status:statusName(t),stage:stages().find(s=>s.key===t.stage)?.name||t.stage,owner:t.owner,route:t.subteamId?'team/'+t.subteamId:t.team,due:t.due,start:t.start,assigned:t.assigned62||'',progress:completion(t)}))
 q.openTask62=id=>{deskDetail=id;qPanel='Tasks';qSide()}
 q.batch62=(rows,shots=false,done=()=>{})=>{
 if(q.view||!rows.length)return
 q.collect?.()
 const config=q.routes61(),project=deskProject(),date=today()
 const plan=rows.map(r=>({...r,...(shots?{shot62:true}:{}),route:r.route||config.default||'',who:r.who||r.owner||'',start:r.start||date}))
 const fields=(v,i)=>'<tr data-plan="'+i+'"><td><input required aria-label="Task name" value="'+E(v.name)+'"></td><td><select required aria-label="Division or team">'+option('','Choose',v.route)+routingDepartments(v.route)+'</select></td><td><select aria-label="Assignee">'+option('','Unassigned',v.who)+opts(q.people,v.who)+'</select></td><td><input aria-label="Start" type="date" value="'+E(v.start||date)+'"></td><td><input aria-label="Deadline" type="date" value="'+E(v.due||'')+'"></td></tr>'
 modal('Create '+(shots?'shot':'item')+' tasks','<form id="plan62"><p>'+E(project?.title||'General')+' · '+plan.length+' selected</p><select aria-label="Grouping" name="grouping"><option>Separate tasks</option><option>Group under parent</option></select><div style="overflow:auto"><table><thead><tr><th>Task</th><th>Division / team</th><th>Assignee</th><th>Start</th><th>Due</th></tr></thead><tbody hidden>'+fields({name:shots?'Shot production':'Item production',route:plan[0].route},-1)+'</tbody><tbody>'+plan.map(fields).join('')+'</tbody></table></div><p role="status"></p><button class="primary">Create tasks</button></form>')
 const form=$('#plan62'),head=form.querySelector('tbody'),button=form.querySelector('button')
 const toggle=()=>{head.hidden=!form.grouping.selectedIndex;head.querySelectorAll('input,select').forEach(el=>el.disabled=head.hidden)}
 form.grouping.onchange=toggle;toggle()
 form.onsubmit=async e=>{
 e.preventDefault()
 const read=tr=>{const [name,route,who,start,due]=[...tr.querySelectorAll('input,select')].map(el=>el.value);if(!name.trim()||due&&due<(start||date))throw Error('Check the task names and dates.');return {name:name.trim(),route,who,start:start||date,due}}
 button.disabled=true
 try{
 const group=head.hidden?null:read(head.firstElementChild)
 const jobs=plan.map((r,i)=>({...r,...read(form.querySelector('[data-plan="'+i+'"]'))}))
 if(await q.make59(jobs,'',group?.name||'','',0,null,group)){close();done();note('Created '+jobs.length+' linked tasks')}
 else throw Error('Unable to save tasks. Try again.')
 }catch(err){form.querySelector('[role=status]').textContent=err.message;button.disabled=false}
 }
 }
 q.projects62=()=>visibleProjects().filter(p=>canPlan(p)&&!p.inboxFor&&!p.standalone).map(p=>({id:p.id,title:p.title}))
 q.routes61=()=>({default:deskProject()?.team||'',divisions:departments(),teams:(db.subteams||[]).filter(t=>t.visible&&(departments().includes(t.dept)||t.dept===deskProject()?.id)).map(t=>({value:'team/'+t.id,label:teamLabel(t)}))})
 q.make59=async(rows,who='',group='',due='',hours=0,receipt=null,parentPlan=null)=>{
 if(q.view||!rows.length)return false
 q.collect?.()
 await q.flush?.()
 const items=rows.map(r=>r.shot62?{id:r.key,name:r.name,category:'Shot',scene:r.scene,shotCode:r.shotCode,length:r.seconds}:r.taskOnly60?{}:find(r.key))
 if(items.some(i=>!i))throw Error('Save the item before creating a task.')
 const project=rows[0].project62?visibleProjects().find(p=>p.id===rows[0].project62&&canPlan(p)):deskProject()
 if(rows[0].project62&&!project)throw Error('Choose an editable project.')
 const made=[];const ok=await save(()=>{
 const create=(title,parent,plan)=>{
 const route=plan?.route,team=route&&routeTeam(route),department=route?routeDepartment(route):plan?.dept||project?.team||''
 const result=newQuickTask(title,{parent,owner:plan?.who??who,due:plan?.due??due,department,supervisorName:project?.supervisor})
 if(route){result.team=department;result.departments=[department];result.subteamId=team?.id||'';result.assignedDept=team?'':department}
 if(typeof today==="function"){result.assigned62=today();result.start=plan?.start||result.assigned62}
 made.push(result);return result
 }
 const base=group?create(group,project?.id,parentPlan).id:project?.id
 rows.forEach((r,n)=>{
 const t=create(r.name,base,r),i=items[n]
 if(r.cost!==undefined)t.cost59=Number(r.cost);t.hours=Number(r.hours??hours);if(r.taskOnly60)return
 if(r.shot62){
 t.origin=portalMessageReference({...i,scope:qScope,kind:'flow'});deskEnrich(t,i,project)
 t.shot=r.shotCode;t.scene=r.scene;t.seconds=r.seconds;t.caption=r.description||'';t.series62=project?.projectParent?tget(tget(project.projectParent)?.projectParent)?.title||tget(project.projectParent)?.title:project?.title||'';t.episode=project?.episode||project?.title||''
 }else deskConnect(t,i,!qFind(i),project)
 if(r.stage)t.stage=stages().find(a=>a.name===r.stage||a.key===r.stage)?.key||r.stage
 })
 },()=>q.repaint?.())
 if(ok&&receipt)for(const t of made)receipt.push({id:t.id,snapshot:JSON.stringify(t)})
 return ok
 }
}
