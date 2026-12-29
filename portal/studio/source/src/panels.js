let openDept='',indexMode='Projects',peekAnchor=null,peekPinned=false,hoverTimer=0,weekSelected='';
const personalDeptFilter=new Set(),taskHiddenProjects=new Set(),calHiddenProjects=new Set(),hiddenCalendars=new Set();
const matchesSetDept=(t,set)=>[...(taskDepts(t).length?taskDepts(t):['']),...(t.subteamId?['team/'+t.subteamId]:[])].some(d=>!set.has(d));
const deptSymbol=d=>db.departmentSymbols?.[d]||({Animation:'🎞️',Art:'✦',Sound:'♫',Editorial:'▤',Editing:'▤'}[d]||'◆');
function resetPanels(){for(const set of [personalDeptFilter,taskHiddenProjects,calHiddenProjects,hiddenCalendars])set.clear();openDept='';hideNavigator()}
function filterState(area,kind){
 if(kind==='Calendars')return {set:hiddenCalendars,items:[['','Studio calendar'],...(db.calendars||[]).map(c=>[c.id,c.name])]};
 if(kind==='Projects')return {set:area==='Tasks'?taskHiddenProjects:calHiddenProjects,items:db.tasks.filter(t=>!t.parent).map(t=>[t.id,t.inboxFor?'Personal · '+t.inboxFor:t.title])};
 return {set:area==='Tasks'?(projectScope==='Studio'?excludedTaskDepts:personalDeptFilter):hiddenDepts[scope==='Mine'?'mine':'calendar'],items:taskDepartments().filter(Boolean).map(d=>[d,d]).concat((db.subteams||[]).filter(s=>s.visible).map(s=>['team/'+s.id,teamLabel(s)]))}
}
function scopePicker(area,kind){
 const {set,items}=filterState(area,kind),active=items.filter(([k])=>!set.has(k)),names=active.map(i=>i[1]),label=kind==='Dept'?'<span class="desktopName">Divisions</span><span class="phoneName">Dept</span>':kind;
 return '<button class="tab scopePick" data-picker="'+area+'|'+kind+'">'+label+' <span class="filterTags">'+(active.length===items.length?'All':active.map(([k,n])=>'<i style="--tag:'+ (kind==='Dept'?depColor(routeDepartment(k)):kind==='Projects'&&tget(k)?col(tget(k)):'#869285')+'">'+E(n)+'</i>').join('')||'None')+'</span></button>'
}
function filterPopup(anchor){
 const [area,kind]=anchor.dataset.picker.split('|'),{set,items}=filterState(area,kind);
 const html='<input type="search" class="deskFilter" placeholder="Find '+E(kind.toLowerCase())+'"><div class="filterCommands"><button data-all>All</button><button data-clear>Clear all</button></div>'+items.map(([k,n])=>'<label class="filterItem"><input type="checkbox" value="'+E(k)+'" '+(set.has(k)?'':'checked')+'>'+(kind==='Dept'||kind==='Projects'?'<i class="depSwatch" style="background:'+(kind==='Dept'?depColor(routeDepartment(k)):col(tget(k)))+'"></i>':'')+E(n)+(kind==='Calendars'?'<button type="button" data-only35="'+E(k)+'">Only</button>':'')+'</label>').join('');
 const p=pop(anchor,kind,html);p.querySelector('.deskFilter').oninput=e=>p.querySelectorAll('.filterItem').forEach(el=>el.style.display=el.textContent.toLowerCase().includes(e.target.value.toLowerCase())?'':'none');
 function repaint(){p.remove();render();filterPopup(document.querySelector('[data-picker="'+area+'|'+kind+'"]'))}
 p.onchange=e=>{if(e.target.type!=='checkbox')return;e.target.checked?set.delete(e.target.value):set.add(e.target.value);if(kind==='Dept'&&set.size)set.add('');if(items.every(([k])=>!set.has(k)))set.clear();repaint()};
 p.onclick=e=>{if(e.target.hasAttribute('data-only35')){e.preventDefault();set.clear();for(const [id] of items)if(id!==e.target.dataset.only35)set.add(id);p.remove();render();return}if(!e.target.matches('[data-all],[data-clear]'))return;set.clear();if(e.target.hasAttribute('data-clear')){items.forEach(([k])=>set.add(k));if(kind==='Dept')set.add('')}repaint()};
}
function calendarChoice(value=''){return '<label>Calendar<select name="calendarId">'+option('','Studio calendar',value)+(db.calendars||[]).map(c=>option(c.id,c.name,value)).join('')+'</select></label>'}
const canMoveMarker=m=>!m.shoot42&&(m.by===actor||staffRole(actor)!=='Worker');
function hideNavigator(){clearTimeout(hoverTimer);peekPinned=false;peekAnchor=null;calendarPeek='';document.querySelector('.calendarPeek')?.remove()}
function positionNavigator(card){
 if(!peekAnchor?.isConnected){card.remove();return}
 const r=peekAnchor.getBoundingClientRect(),w=card.offsetWidth,h=card.offsetHeight;
 let left=Math.min(innerWidth-w-8,Math.max(8,r.left)),top=r.bottom+7;
 if(top+h>innerHeight-8){if(r.top>h+8)top=r.top-h-7;else{left=r.right+w+8<innerWidth?r.right+6:Math.max(5,r.left-w-6);top=Math.max(8,innerHeight-h-8)}}
 Object.assign(card.style,{bottom:'auto',right:'auto',top:top+'px',left:left+'px'})
}
document.addEventListener('pointerout',e=>{if(peekPinned||!peekAnchor)return;const c=document.querySelector('.calendarPeek');if(peekAnchor.contains(e.relatedTarget)||c?.contains(e.relatedTarget))return;clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>{if(!peekPinned&&!c?.matches(':hover')&&!peekAnchor?.matches(':hover'))hideNavigator()},650)});
document.addEventListener('pointerdown',e=>{if(peekAnchor&&!peekAnchor.contains(e.target)&&!e.target.closest('.calendarPeek'))hideNavigator()},true);
window.addEventListener('scroll',()=>{const c=document.querySelector('.calendarPeek');if(c){if(peekPinned)positionNavigator(c);else hideNavigator()}},{passive:true});
function highlightWeek(id){weekSelected=id;if(peekAnchor?.closest('#weekAgenda')){document.querySelectorAll('#weekAgenda .selectedEvent').forEach(n=>n.classList.remove('selectedEvent'));peekAnchor.closest('.minimalRow')?.parentElement?.classList.add('selectedEvent');return}const t=tget(id);if(!t)return;const at=peekAnchor?.dataset.anchor||peekAnchor?.closest('[data-date]')?.dataset.date||t.due;if(at){const p=$('#weekAgenda');if(p)p.outerHTML=calendarWeekPanel(calendarTasks(),at)}}
function calendarWeekPanel(tasks,at){
 const from=monday(at),end=add(from,6),list=tasks.filter(t=>t.due>=from&&(t.start||t.due)<=end).sort(order);
 return '<section class="panel pad compactAgenda" id="weekAgenda"><div class="sectionhead"><h3>Week of '+fmt(from)+'</h3>'+viewEye('Calendar')+'</div>'+list.map(t=>'<div class="'+(t.id===weekSelected?'selectedEvent':'')+'">'+row(t,'Calendar')+'</div>').join('')+(!list.length?'<small>No scheduled tasks this week.</small>':'')+'</section>'
}
function monthGlance(items,date){
 const first=date.slice(0,8)+'01',next=new Date(dt(first));next.setMonth(next.getMonth()+1);const days=diff(iso(next),first);
 return '<div class="glance"><b>'+fmt(date,{month:'long',year:'numeric'})+'</b><div class="glanceGrid">'+['M','T','W','T','F','S','S'].map(d=>'<small>'+d+'</small>').join('')+Array.from({length:days},(_,i)=>{const d=add(first,i),ts=items.filter(t=>(t.start||t.due)<=d&&t.due>=d);return '<button data-glance="'+d+'" class="'+(d===date?'chosen ':'')+(d===today()?'isToday':'')+'" style="'+(!i?'grid-column:'+(((dt(first).getDay()+6)%7)+1):'')+'">'+(i+1)+'<i>'+ts.slice(0,3).map(t=>'<em style="background:'+col(t)+'"></em>').join('')+'</i></button>'}).join('')+'</div><div class="glanceList">'+items.filter(t=>(t.start||t.due)<=date&&t.due>=date).map(t=>btn(E(t.title),'open:'+t.id,'pickRow')).join('')+'</div></div>'
}
function mountGlance(host,items,date){bindDayCalendar(host,items,date)}
function openMiniCal(id){
 const t=tget(id),anchor=document.querySelector('[data-act="taskCalendar:'+CSS.escape(id)+'"]')||$('[data-act="miniCal:mine"]'),p=pop(anchor,'Month calendar','<div class="scopeGlance"></div>'+btn('Open calendar','fullCal:'+id,'tab'));
 mountGlance(p.querySelector('.scopeGlance'),t?[t,...projectTasks(t)]:mine(),t?.due||today())
}
function activityPhotos(m){const photos=(m.photos?.length?m.photos:[m.media]).filter(f=>f?.type?.startsWith('image/'));return photos.length?'<span class="activityThumbs">'+photos.slice(0,3).map(f=>'<img src="'+E(f.url)+'" alt="Shared attachment" loading="lazy">').join('')+'</span>':''}
function fold(name,body,open=true){open=boardFoldStates.get((openDept?'department:'+openDept:'project:'+selectedProject)+'|'+name)??open;return '<details class="boardModule" '+(open?'open':'')+'><summary>'+name+'</summary><div>'+body+'</div></details>'}
function boardsWorkspace(){
 const p=visibleProjects().find(t=>t.id===selectedProject),d=openDept&&departments().includes(openDept)?openDept:'';
 if(!p&&!d&&matchMedia('(min-width:760px)').matches)return indexMode==='Projects'?projectWorkspace():departmentMaster();
 if(!p&&!d)return '<div class="tabs boardSwitcher">'+['Projects','Departments'].map(k=>btn(k==='Departments'?'Divisions':k,'directoryMode:'+k,'tab '+(indexMode===k?'sel':''))).join('')+'</div>'+(indexMode==='Projects'?projectWorkspace():departmentMaster());
 const items=p?focusTasks(p):db.tasks.filter(t=>t.parent&&taskDepts(t).includes(d)&&(!sessionStorage['focus/'+d]?.startsWith('t:')||t.subteamId===sessionStorage['focus/'+d].slice(2))),ids=new Set(items.map(t=>t.id)),messages=db.messages.filter(m=>!m.direct&&(ids.has(m.task)||(p?m.task===p.id||messageInChannel(m,boardChannelName(p)):messageInChannel(m,d)))),color=p?col(p):depColor(d);

 const planOnly=false
 const deskScope=p?'p/'+p.id:'d/'+d
 const currentFilter=(sessionStorage['tasks/'+deskScope]==='Sent'?'Immediate':sessionStorage['tasks/'+deskScope])||'Immediate'
 const chosenTasks=items.filter(t=>currentFilter==='Immediate'?t.status!=='Complete'&&urgentWork(t):currentFilter==='Sent'?t.creator===actor:currentFilter==='Completed'?t.status==='Complete':true)
 const filters=['Immediate','Completed','All tasks'].map(n=>btn(n,'qsChooseFilter:'+deskScope+'|'+n,'tab '+(currentFilter===n?'sel':''))).join('')
 const fold=(name,content)=>pjPanel(deskScope,name,name==='Overview'?'Department overview':name==='Episodes50'?'Episode tracker':name,content)
 const header=p?E(p.symbol||'📁')+' '+inlineFact(p,'Name',p.title):E(deptSymbol(d)+' '+d);
 const projectAppearance=(p?canPlan(p):actor===boss||leadFor(d)===actor)?btn('⚙','boardSettings','tab boardSettings'):'';
 const board=p?'<div id="boardLog" class="messageLog">'+(sessionStorage['focus/'+p.id]?chatHistory(messages.filter(m=>ids.has(m.task)),false):boardHistory(p.id))+'</div>'+composer('boardComposer','Message #'+p.title,true):chatHistory(messages.filter(humanMessage).slice(-4),false)+deptChat49(d);
 const res=p?resources(p.id):btn('Add resource','deptResource','tab','plus')+deptResources(d)+conversationResources('',[],messages)+items.flatMap(t=>(t.resources||[]).map(r=>'<a class="resourceItem" href="'+E(safeResource(r.url))+'" target="_blank" rel="noopener">'+E(r.title)+'</a>')).join('');
 return head('',btn('All '+(p?'projects':'divisions'),'directoryMode:'+(p?'Projects':'Departments'),'tab','left'))+'<section class="spaceBoard" style="--accent:'+color+'">'+((p?.profilePhoto||db.departmentProfiles?.[d]?.cover)?'<img class="boardCover" alt="" src="'+E((p?.profilePhoto||db.departmentProfiles[d].cover).url)+'">':'')+'<div class="boardOverview"><h2>'+header+'</h2>'+projectAppearance+'<small>'+items.filter(t=>t.status==='Complete').length+' of '+items.length+' tasks complete</small>'+(p?completionLine(p):'')+((p?.caption||db.departmentProfiles?.[d]?.description)?'<p>'+E(p?.caption||db.departmentProfiles[d].description)+'</p>':'')+(!p&&deptScoreVisible(d)?'<small>Team delivery score · '+average(items.filter(scored))+'</small>':'')+(p?projectInfo(p):boardOffice('d/'+d))+'</div>'+panelDirectory(deskScope,p)+'<div class="panelTools54"><button class="tab" data-stack50 aria-pressed="'+(localStorage.stack50==='1')+'">Stack panels</button>'+(qLead(deskScope)?btn('Add panel','qsCard:'+deskScope,'tab','plus'):'')+'</div><div class="moduleGrid '+(localStorage.stack50==='1'?'stack50':'')+'">'+(p?fold('Overview',teamProgress(items,p))+(['Series','Season'].includes(type49(p))?fold('Episodes50',overview49(p,items)):type49(p)==='Episode'&&qOn(deskScope,'flow')?fold('Shot list','<div class="scenes64" data-episode64 data-progress62="'+E(deskScope)+'">Loading shots…</div>'):''):'')+fold('Tasks','<div class="panelFilter">'+filters+viewEye('Projects')+(p&&(canPlan(p)||worksOn(p))?btn('Add task','projectAdd:'+p.id,'primary','plus'):'')+'</div>'+(chosenTasks.length?treeRows(chosenTasks,'Projects'):'<small>No matching tasks.</small>'))+listPanels(deskScope)+fold('Calendar','<div class="boardCalActions">'+'<button class="tab" title="Open full calendar" aria-label="Open full calendar" data-act="boardFullCal">'+I('calendar')+'</button>'+(!p?btn('Departments','overlayDept','tab','filter'):'')+'</div><div class="scopeGlance" id="boardCal"></div>')+(p?'':fold('Work calendar',workWeek(d)+teamEditorLink(d)))+fold('Message board',board+boardRouting(p,d))+fold('Gallery',channelGallery(p&&sessionStorage['focus/'+p.id]?messages.filter(m=>ids.has(m.task)):messages))+fold('Resources',res||'<small>No resources yet.</small>')+'</div></section>'
}
function bindPanelTools(){
 bind49();
 bindStudioTools();
 bindRevisionLayout();
 document.documentElement.style.setProperty('--icon-inset',(Number(localStorage.getItem('cue.inset.'+actor))||12)+'px');
 if(!peekAnchor?.isConnected)hideNavigator();
 const s=$('#side'),pr=s?.querySelector('[data-act="nav:Projects"]');if(pr)pr.outerHTML=sideGroup('Projects','projects',listedProjects().filter(t=>!hiddenP46().includes(t.id)).map(t=>'<button class="navitem '+(page==='Projects'&&selectedProject===t.id?'picked42':'')+'"  style="color:'+col(t)+'" data-act="workspaceProject:'+E(t.id)+'">'+E(t.title)+'</button>').join(''))+sideGroup('Departments','team',departments().filter(d=>!hidden42().includes(d)).map(d=>'<button class="navitem '+(openDept===d?'picked42':'')+'"  style="color:'+depColor(d)+'" data-act="deptSpace:'+E(d)+'">'+E(deptSymbol(d)+' '+d)+'</button>').join('') );const pgear=s?.querySelector('[data-side="Projects"]');if(pgear)pgear.insertAdjacentHTML('beforebegin','<button class="visibility43" aria-label="Choose projects" title="Choose projects" data-act="qsProjects46">⚙</button>');const gear=s?.querySelector('[data-side="Departments"]');if(gear)gear.insertAdjacentHTML('beforebegin','<button class="visibility43" title="Choose departments" data-act="qsVisibility42">⚙</button>');
 const headButton=document.querySelector('header>div');if(headButton&&!$('#improve'))headButton.insertAdjacentHTML('afterbegin','<button id="improve" class="tab" data-act="improve">Improve</button>');
 const el=$('#boardCal');if(el){teamCalendar(el,openDept?db.tasks.filter(t=>t.parent&&taskDepts(t).some(d=>d===openDept||boardOverlay.has(d))):focusTasks(tget(selectedProject)),today())}if(selectedProject)bindResources(selectedProject,$('#view'))
 if(page==='Calendar')document.querySelectorAll('.durationBar [title],.durationBar[title],.calrow .agenda[title]').forEach(el=>el.removeAttribute('title'))
}
async function panelAction(a,v){
 if(await deskRevisionAction(a,v))return true;
 if(a==='superLayout'){superLayout=v;peopleGrouping=v==='Projects'?'Projects':'People';render();return true}
 if(a==='workspaceProject'||a==='projectPlan'){indexMode='Projects';openDept='';page='Projects';return false}
 if(a==='directoryMode'){page='Projects';openDept=selectedProject='';indexMode=v;render()}
 else if(a==='deptSpace'){page='Projects';selectedProject='';openDept=v;indexMode='Departments';render()}
 else if(a==='miniCal')openMiniCal(v);
 else if(a==='fullCal'){document.querySelector('.deskPop')?.remove();if(tget(v))taskCalendar(v);else await action('nav:Calendar')}
 else if(a==='improve')feedbackStart();
 else if(a==='pickFeedback')pickFeedback();
 else if(a==='channel'&&page==='Projects'){page='Team feed';return false}
 else return false;return true
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-picker]');if(b){e.stopPropagation();filterPopup(b)}});
document.addEventListener('change',async e=>{
 const el=e.target,id=el.dataset.projectColor||el.dataset.projectCover,t=id&&tget(id);if(!t||!canPlan(t))return;
 if(el.dataset.projectColor){const color=el.value;await save(()=>{t.color=color})}
 else if(el.files?.[0]){try{const file=await uploadMedia(el.files[0]);await save(()=>{t.profilePhoto=file})}catch(err){note(err.message)}}
});
function feedbackStart(){
 modal('Improve',btn('Select something on screen','pickFeedback','primary')+((db.improvements||[]).filter(f=>actor===boss||f.by===actor||f.to===actor).slice(-20).reverse().map(f=>'<article class="feedbackItem"><strong>'+E(f.by)+'</strong><small>'+E(f.page)+' · '+E(stamp(f.time))+'</small><p>'+E(f.text)+'</p>'+(f.image?'<img src="'+E(f.image.url)+'" alt="Selected area">':'')+(f.audio?'<audio controls src="'+E(f.audio.url)+'"></audio>':'')+'</article>').join('')));
}
async function regionSnapshot(target){
 const r=target.getBoundingClientRect(),canvas=document.createElement('canvas'),scale=Math.min(1.6,960/Math.max(1,r.width),900/Math.max(1,r.height));canvas.width=Math.max(1,Math.ceil(r.width*scale));canvas.height=Math.max(1,Math.ceil(r.height*scale));const ctx=canvas.getContext('2d');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(scale,scale);ctx.translate(-r.left,-r.top);
 async function paint(el){
  const rect=el.getBoundingClientRect(),s=getComputedStyle(el);if(!rect.width||!rect.height||s.visibility==='hidden'||s.display==='none')return;
  ctx.save();ctx.beginPath();ctx.roundRect(rect.x,rect.y,rect.width,rect.height,Math.max(0,parseFloat(s.borderTopLeftRadius)||0));ctx.fillStyle=s.backgroundColor;ctx.fill();if(s.overflow==='hidden')ctx.clip();
  if(el instanceof HTMLImageElement&&el.complete&&el.naturalWidth&&el.src.startsWith(location.origin+'/'))ctx.drawImage(el,rect.x,rect.y,rect.width,rect.height);
  else if(el instanceof SVGSVGElement){const img=new Image(),copy=el.cloneNode(true);copy.setAttribute('xmlns','http://www.w3.org/2000/svg');copy.setAttribute('stroke',s.stroke==='currentcolor'?s.color:s.stroke);copy.setAttribute('fill',s.fill);img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));try{await img.decode();ctx.drawImage(img,rect.x,rect.y,rect.width,rect.height)}catch{}}
  else for(const node of el.childNodes){if(node.nodeType===1){await paint(node);continue}if(node.nodeType!==3||!node.textContent.trim())continue;ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;ctx.textBaseline='middle';ctx.fillStyle=s.color;const range=document.createRange();for(const m of node.textContent.matchAll(/\S+/g)){range.setStart(node,m.index);range.setEnd(node,m.index+m[0].length);const b=range.getBoundingClientRect();if(b.width)ctx.fillText(m[0],b.left,b.top+b.height/2)}}
  ctx.restore()
 }
 await paint(target);return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
}
function pickFeedback(){
 close();note('Tap the area you want to comment on');const pick=async e=>{
  e.preventDefault();e.stopImmediatePropagation();window.removeEventListener('click',pick,true);
  const target=e.target.closest('.minimalRow,.durationBar,.activityRow,.projectTile,.boardModule>summary,.group,button,h1,h2,section')||e.target,locationName=page;
  let blob;try{blob=await regionSnapshot(target)}catch{}
  const url=blob?URL.createObjectURL(blob):'';modal('Leave feedback','<form id="improveForm" class="form">'+(url?'<img class="feedbackSnap" alt="Selected area" src="'+url+'">':'')+'<label>Send to<select name="recipient">'+db.people.map(n=>option(n,n,actor===boss?supervisor:boss)).join('')+'</select></label><label>Comment<textarea name="comment" autofocus></textarea></label><input type="hidden" name="photo"><span class="photoPreview" hidden></span><button type="button" data-record>Record voice memo</button><small id="mediaStatus"></small><button type="submit" class="primary">Send feedback</button></form>');
  const f=$('#improveForm');bindRecorder(f);f.onsubmit=async ev=>{ev.preventDefault();const text=f.comment.value.trim();if(!text&&!f.voiceClip)return note('Write a comment or record a voice memo');f.querySelector('[type=submit]').disabled=true;try{const image=blob?await uploadMedia(blob):null,audio=f.voiceClip?await uploadMedia(f.voiceClip):null;if(await save(()=>{(db.improvements||=[]).push({id:uid(),page:locationName,by:actor,time:new Date().toISOString(),text,image,audio,to:f.recipient.value});const target=f.recipient.value;db.messages.push({...msg('',text||'Voice feedback','Feedback',audio||image),direct:[actor,target],to:target,...(audio&&image?{photos:[image,audio]}:{})})})){close();note('Feedback saved')}}catch(err){note(err.message)}finally{f.querySelector('[type=submit]').disabled=false}};
  if(url)dialogBox.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
 };setTimeout(()=>window.addEventListener('click',pick,true),0)
}
let superLayout='Projects';
function supervisorSwitcher(){return '<div class="tabs">'+['Projects','Mine','Team'].map(k=>btn(k,'superLayout:'+k,'tab '+(superLayout===k?'sel':''))).join('')+'</div>'}
document.addEventListener('change',async e=>{
 const f=e.target.closest('.inlineProduction');if(!f)return;const t=tget(f.dataset.id);if(!t)return;
 const el=e.target,admin=canPlan(t);
 if(el.matches('[data-stage-name],[data-stage-color]')){
  if(!admin||!t.stage)return;const name=f.querySelector('[data-stage-name]').value.trim(),color=f.querySelector('[data-stage-color]').value;if(!name)return note('Enter a stage name');
  if(await save(()=>{(db.stageLabels||={})[t.stage]={name,color}}))note('Stage updated');return
 }
 if(el.closest('.episodeFields')&&admin){await save(()=>Object.assign(t,episodeValues(f)));return}
 if(el.name==='calendarId'){if(admin)await save(()=>{t.calendarId=el.value});return}
 if(['stageName','stageColor'].includes(el.name)&&!el.dataset.confirmed)return;if(el.name==='stageMode'&&el.value||f.elements.stageKey.value==='+'&&!['stageName','stageColor','footage','picture'].includes(el.name))return;
 try{
  if(el.name==='footage'||el.name==='picture'){if(!admin)return;const values={};if(el.name==='footage')values.seconds=footageValue(el.value);else await attachProfilePicture(f,values);await save(()=>Object.assign(t,values));return}
  const {values,custom}=productionValues(f,admin);if(t.status==='Complete')return note('This delivery is finalized');
  if(await save(()=>{rememberStage(custom);if(directStage(t)){setStage(t,values.stage,actor);t.taskType=values.taskType;makeSteps(t)}else{t.stageRequests=(t.stageRequests||[]).filter(r=>r.state!=='Pending'||r.by!==actor);t.stageRequests.push({id:uid(),by:actor,from:t.stage||'',stage:values.stage,state:'Pending'})}db.messages.push(msg(t.id,directStage(t)?'Stage updated':'Requested a stage change','Stage'))})){detail(t.id,'Overview');const d=dialogBox.querySelector('.productionMore');if(d)d.open=true;note(directStage(t)?'Stage updated':'Request sent to supervisor')}
 }catch(err){note(err.message)}
});
const boardFoldStates=new Map();
document.addEventListener('toggle',e=>{
 const d=e.target;if(!d.matches?.('.boardModule')||!d.isConnected)return;
 boardFoldStates.set((openDept?'department:'+openDept:'project:'+selectedProject)+'|'+(d.dataset.pjKey||d.querySelector('summary').firstChild.textContent),d.open)
},true);


function focusTasks(p){
 if(!p)return []
 const key=sessionStorage['focus/'+p.id]||'',jobs=projectTasks(p)
 if(!key||['assets','team','docs','departments'].includes(key))return jobs
 if(key.startsWith('d:'))return scope51(p).tasks.filter(t=>taskDepts(t).includes(key.slice(2))||t.origin?.category===key.slice(2))
 if(key.startsWith('pt:'))return jobs.filter(t=>assigned(t).some(n=>p.projectTeams?.[+key.slice(3)]?.members.includes(n)))
 if(key.startsWith('t:'))return jobs.filter(t=>t.subteamId===key.slice(2))
 if(key.startsWith('i:'))return jobs.filter(t=>t.origin?.id===key.slice(2)||t.relatedItems?.includes(deskKey('p/'+p.id,db.itemIndex?.['p/'+p.id]?.find(i=>i.id===key.slice(2))||{id:key.slice(2)})))
 return jobs.filter(t=>t.folderId===key.slice(2)||db.resources42?.['p/'+p.id]?.some(r=>r.dir===key&&r.task===t.id))
}
const cache51=new WeakMap()
function scope51(p){
 if(cache51.has(p))return cache51.get(p)
 const visible=visibleProjects()
 const direct=[p,...visible.filter(t=>!t.standalone&&!t.archived&&deskAncestors(t).includes(p.id))]
 const ids=new Set(direct.map(t=>t.id)),byId=new Map(db.tasks.map(t=>[t.id,t]))
 const tasks=db.tasks.filter(t=>{
  if(!t.parent)return false
  const seen=new Set()
  while(t?.parent&&!seen.has(t.id)){seen.add(t.id);t=byId.get(t.parent)}
  return t&&ids.has(t.id)
 })
 const inherited=deskAncestors(p).map(id=>byId.get(id)).filter(t=>t&&visible.includes(t))
 const dept=[...new Set([...direct,...inherited].flatMap(t=>[...(t.divisions||[]),...(t.departments||[]),t.team]).concat(tasks.flatMap(taskDepts)))].filter(d=>d&&!db.deleted49?.includes(d))
 const value={tasks,dept,projects:direct}
 cache51.set(p,value);queueMicrotask(()=>cache51.delete(p))
 return value
}
function matches51(t,mode){
 return mode==='In progress'?st(t)==='In progress':mode==='Ongoing'?t.status!=='Complete':mode==='Completed'?t.status==='Complete':true
}
function status54(value){
 const tone=({'in progress':'#a7561a','to plan':'#747d7c','complete':'#21734a','completed':'#21734a','review':'#245fba','in review':'#245fba','submitted':'#245fba'})[String(value).toLowerCase()]
 return '<span style="color:'+(tone||'inherit')+'">'+E(value)+'</span>'
}
function teamProgress(items,p){
 const key='metric50/'+actor+'/'+p.id,filter=localStorage[key+'/status']||'All'
 const scope=scope51(p),depts=scope.dept
 if(!sessionStorage['focus/'+p.id])items=scope.tasks
 const ids=new Map(items.map(t=>[t.id,t]))
 const children=new Map()
 for(const t of items){if(!children.has(t.parent))children.set(t.parent,[]);children.get(t.parent).push(t)}
 function expand(ts){
  const found=new Set(ts)
  for(const t of found)for(const child of children.get(t.id)||[])found.add(child)
  return [...found]
 }
 const metric=ts=>{
  const leaves=ts.filter(t=>!children.has(t.id))
  const value=percent49(leaves)
  return '<progress max="100" value="'+parseInt(value)+'"></progress><span>'+(!ts.length?'No tasks':localStorage[key]==='Tasks'?leaves.filter(t=>t.status==='Complete').length+' / '+leaves.length:value)+'</span>'
 }
 function branch(id,name,ts,body,c='#567e77'){
  const label='<span class="metric50"><b>'+name+'</b>'+metric(ts)+'</span>'
  const k=key+'/'+id
  return body?'<details data-tree51="'+E(k)+'" '+(sessionStorage[k]==='1'?'open':'')+' style="--tone:'+c+'"><summary>'+label+'</summary><div>'+body+'</div></details>':label
 }
 function tree(ts,path){
  const shown=new Set(ts.filter(t=>matches51(t,filter))),available=new Set(ts)
  for(const t of shown){const parent=ids.get(t.parent);if(parent&&available.has(parent))shown.add(parent)}
  function row(t){
   const body=(children.get(t.id)||[]).filter(v=>shown.has(v)).map(row).join('')
   return branch(path+'/'+t.id,btn(E(t.title),'open:'+t.id,'textbtn')+' <small>'+status54(st(t))+'</small>',expand([t]),body)
  }
  return [...shown].filter(t=>!shown.has(ids.get(t.parent))).map(row).join('')
 }
 function team(t,ts,id){
  const body=tree(ts,id)
  return branch(id,E(t.name),ts,body||'<small>No matching tasks</small>')
 }
 const rows=depts.map(d=>{
  const tasks=expand(items.filter(t=>taskDepts(t).includes(d))),teams=(db.subteams||[]).filter(t=>t.dept===d&&(scope.projects.some(pr=>pr.teamIds52?.includes(t.id)||pr.roster?.includes('Team/'+t.id))||tasks.some(j=>j.subteamId===t.id)))
  const inTeam=new Set()
  const groups=teams.map(t=>{
   const jobs=expand(tasks.filter(j=>j.subteamId===t.id))
   jobs.forEach(j=>inTeam.add(j))
   return team(t,jobs,'team/'+t.id)
  }).join('')
  const nested=scope.projects.flatMap(pr=>(pr.projectTeams||[]).filter(t=>t.dept===d).map(t=>{
   const jobs=expand(tasks.filter(j=>!j.subteamId&&root(j).id===pr.id&&assigned(j).some(n=>t.members?.includes(n))))
   jobs.forEach(j=>inTeam.add(j))
   return team(t,jobs,'project/'+pr.id+'/'+t.id)
  })).join('')
  return branch('dept/'+d,E(d),tasks,groups+nested+tree(tasks.filter(j=>!inTeam.has(j)),d),depColor(d))
 }).join('')
 const projectTeams=scope.projects.flatMap(pr=>(pr.projectTeams||[]).filter(t=>!depts.includes(t.dept)).map((t,i)=>{
  const jobs=expand(items.filter(j=>root(j).id===pr.id&&assigned(j).some(n=>t.members?.includes(n))))
  return team(t,jobs,'project/'+pr.id+'/'+i)
 })).join('')
 return '<section class="tree50"><div class="panelFilter"><select aria-label="Show progress as" data-pick49="'+E(key)+'">'+opts(['Percentage','Tasks'],localStorage[key]||'Percentage')+'</select><select title="Filter visible tasks. Totals include all work." aria-label="Show tasks" data-pick49="'+E(key+'/status')+'">'+opts(['All','Ongoing','In progress','Completed'],filter)+'</select><button data-fold50="open">Expand all</button><button data-fold50="close">Collapse all</button></div>'+(rows||'No departments yet')+(projectTeams?branch('teams','Project teams',items,projectTeams):'')+'</section>'
}
const hiddenP46=()=>JSON.parse(localStorage['hiddenP46/'+actor]||'[]')
function projects46(){
 const ps=visibleProjects()
 officeForm('Sidebar projects',archiveSelect()+ps.map((p,i)=>'<label><input type="checkbox" name="p'+i+'" '+(hiddenP46().includes(p.id)?'':'checked')+'> '+E(p.title)+'</label>').join(''),async x=>{localStorage['hiddenP46/'+actor]=JSON.stringify(ps.filter((p,i)=>!x['p'+i]).map(t=>t.id));close();render()})
}
const hidden42=()=>JSON.parse(localStorage['hidden42/'+actor]||'[]')
function visible42(){
 const f=officeForm('Visible departments',departments().map((d,i)=>'<label><input type="checkbox" name="dept'+i+'" '+(hidden42().includes(d)?'':'checked')+'> '+E(d)+'</label>').join(''),async x=>{localStorage['hidden42/'+actor]=JSON.stringify(departments().filter((d,i)=>!x['dept'+i]));close();render()})
}

function toolIcon49(i){
 const paths=['M2 6V4h8l2 3h10v13H2V6M8 13h8m-4-4v8','M4 15v5h16v-5M12 16V3m-6 6 6-6 6 6','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17.5h7m-3.5-3.5v7']
 return '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[i]+'"/></svg>'
}
function type49(p){return /^adventures in mayapur$/i.test(p.title)?'Series':p.structureType||'Project'}
function percent49(tasks){
 const parents=new Set(tasks.map(t=>t.parent)),leaves=tasks.filter(t=>!parents.has(t.id))
 return leaves.length?Math.round(leaves.reduce((n,t)=>n+(t.status==='Complete'?100:Math.min(100,Math.max(0,Number(t.workPercent)||0))),0)/leaves.length)+'%':'0%'
}
function deptChat49(d){
 const recent=db.messages.filter(m=>!m.direct&&messageInChannel(m,d)&&humanMessage(m)).at(-1)
 return '<button class="chat49" data-chat49="'+E(d)+'">'+I('chat')+' Chats '+(recent?threadDot([recent])+'<small>'+E(recent.text||'Attachment')+'</small>':'')+'</button>'
}
function chatSide49(d){
 const history=()=>chatHistory(db.messages.filter(m=>!m.direct&&messageInChannel(m,d)&&humanMessage(m)),false)
 modal('#'+d,'<section class="dashSide35 thread49"><div class="messageLog" id="history49">'+history()+'</div>'+composer('send49','Message #'+d,true)+'</section>')
 const el=$('#history49');scrollEnd(el)
 bindComposer($('#send49'),()=>({channel:d}),true,()=>{el.innerHTML=history();scrollEnd(el)})
}
function overview49(p,items){
 const kind=type49(p),series=['Series','Season'].includes(kind),scope='p/'+p.id
 const projects=series?visibleProjects().filter(t=>!t.archived&&!t.standalone):[]
 const grouped=new Map()
 if(series){
  const allowed=new Set(projects.map(t=>t.id)),byId=new Map(db.tasks.map(t=>[t.id,t]))
  for(const job of db.tasks){
   if(!job.parent)continue
   let project=job
   const visited=new Set()
   while(project?.parent&&!visited.has(project.id)){visited.add(project.id);project=byId.get(project.parent)}
   if(!project||!allowed.has(project.id))continue
   for(const id of [project.id,...deskAncestors(project)]){
    if(!grouped.has(id))grouped.set(id,[])
    grouped.get(id).push(job)
   }
  }
 }
 const group=t=>grouped.get(t.id)||[]
 const overall=series?group(p):items
 let html='<div class="over49"><b>'+E(kind)+'</b> · '+E(p.projectType||'Production')+(p.runtime49?' · '+Number(p.runtime49)+' min'+(kind==='Series'?' per episode':''):'')+' · '+(overall.length?percent49(overall)+' complete':'No tasks')+'</div>'
 if(series){
  const children=t=>projects.filter(x=>x.projectParent===t.id).sort((a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true}))
  const seasons=children(p).filter(t=>type49(t)==='Season')
  const eps=children(p).filter(t=>type49(t)==='Episode')
  const key='tracker49/'+actor+'/'+p.id,detail=localStorage[key]||'Medium',phase=localStorage[key+'/phase']||''
  const tasks=t=>group(t).filter(j=>!phase||j.stage===phase||taskDepts(j).includes(phase))
  const stages49=[...new Set(overall.flatMap(j=>[j.stage,...taskDepts(j)]))].filter(Boolean)
  const names=stages().map(x=>[x.key,x.name])
  const summary=ts=>ts.length?percent49(ts):'No tasks'
  function episode(t){
   const jobs=tasks(t),all=group(t),active=all.find(j=>j.status!=='Complete'&&j.stage)
   const stage=t.phase49||names.find(([k])=>k===active?.stage)?.[1]||active?.stage||''
   const credits=[...new Set(all.flatMap(assigned))].filter(Boolean)
   const scope='p/'+t.id,img=t.profilePhoto?.url||coverPhoto(t)?.url
   return '<section class="ep49">'+(img&&detail!=='Simple'?'<img src="'+E(safeResource(img))+'">':'')+'<div>'+(detail==='Full'&&canPlan(t)?'<input aria-label="Episode title" class="title51" data-title51="'+E(t.id)+'" value="'+E(t.title)+'" maxlength="180">'+btn('Open folder','workspaceProject:'+t.id,'textbtn'):btn(E(t.title),'workspaceProject:'+t.id,'textbtn'))+'<small>'+[E(stage),t.status49||t.status?status54(t.status49||t.status):'',t.runtime49?E(t.runtime49+' min'):'',E(summary(jobs))].filter(Boolean).join(' · ')+'</small>'+(detail!=='Simple'?'<div>'+E(t.caption||'')+'</div>':'')+(detail==='Full'?'<small>'+all.filter(j=>j.status==='Complete').length+' of '+all.length+' tasks complete · '+all.filter(j=>matches51(j,'In progress')).length+' in progress</small><small>Animators · '+E([...new Set(all.filter(j=>taskDepts(j).some(n=>/anim/i.test(n))).flatMap(assigned))].join(', ')||'None assigned')+'</small><small>Credits · '+E([credits.join(', '),t.credits49].filter(Boolean).join(' · '))+'</small>':'')+''+(qOn(scope,'flow')?'<div class="scenes64" data-progress62="'+E(scope)+'"></div>':'')+'<div class="epTools49">'+qLaunch(scope,'writer')+qLaunch(scope,'flow')+(qOn(scope,'flow')?'<button data-play49="'+E(scope)+'">▷ Preview</button>':'')+(canPlan(t)?'<button data-episode49="'+E(t.id)+'">Edit</button>':'')+'</div></div></section>'
  }
  const add=t=>canPlan(t)?'<button class="tab" data-child49="'+E(t.id)+'">+ '+(type49(t)==='Season'?'Episode':'Season')+'</button>':''
  html+='<div class="panelFilter"><label class="eye51" title="Episode detail">'+('<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>')+detail+'<select aria-label="Episode detail" data-pick49="'+E(key)+'">'+opts(['Simple','Medium','Full'],detail)+'</select></label><select title="Average progress of matching tasks without subtasks" data-pick49="'+E(key+'/phase')+'">'+option('','Overall',phase)+stages49.map(n=>option(n,names.find(([k])=>k===n)?.[1]||n,phase)).join('')+'</select>'+add(p)+'</div>'+seasons.map(t=>{
   const rows=children(t).filter(x=>type49(x)==='Episode')
   return '<details class="season49" data-season49="'+E(t.id)+'" '+(sessionStorage['season49/'+t.id]!=='closed'?'open':'')+'><summary>'+E(t.title)+' · '+rows.length+' episodes · '+summary(rows.flatMap(tasks))+'</summary>'+btn('Directory','workspaceProject:'+t.id,'textbtn')+add(t)+rows.map(episode).join('')+'</details>'
  }).join('')+eps.map(episode).join('')
 }
 if(/mayapur/i.test(p.title)&&kind==='Series'){
 const sample=[['Episode 1','Compositing',90],['Episode 2','Animation',58],['Episode 3','Storyboard',25]]
 html+='<details class="season49" '+(!projects.some(t=>t.projectParent===p.id)?'open':'')+'><summary>Sample season · demonstration only</summary>'+sample.map(([name,stage,n])=>'<div class="metric50"><span>'+name+' · '+stage+'</span><progress max="100" value="'+n+'"></progress>'+n+'%</div>').join('')+'</details>'
 }
 return html
}
function bindViews51(host){
 for(const b of host.querySelectorAll('[data-fold50]'))b.onclick=()=>b.closest('.tree50').querySelectorAll('details').forEach(t=>{t.open=b.dataset.fold50==='open';sessionStorage[t.dataset.tree51]=t.open?'1':'0'})
 for(const node of host.querySelectorAll('[data-tree51]'))node.ontoggle=()=>{if(node.isConnected)sessionStorage[node.dataset.tree51]=node.open?'1':'0'}
 for(const node of host.querySelectorAll('[data-season49]'))node.ontoggle=()=>{if(node.isConnected)sessionStorage['season49/'+node.dataset.season49]=node.open?'open':'closed'}
 for(const input of host.querySelectorAll('[data-title51]')){
  const t=tget(input.dataset.title51)
  input.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')input.value=t.title;if(['Enter','Escape'].includes(e.key)){e.preventDefault();input.blur()}}
  input.onchange=async()=>{const name=input.value.trim();if(!name||!canPlan(t)||name===t.title){input.value=t.title;return}
   if(!await save(()=>{t.title=name},()=>{
    input.value=name
    for(const b of document.querySelectorAll('[data-act="workspaceProject:'+CSS.escape(t.id)+'"]')){
     const text=b.querySelector('span:last-child')
     if(text)text.textContent=name
     else if(!b.firstElementChild)b.textContent=name
     const card=b.closest('[data-name42]');if(card){card.dataset.name42=name;card.title=name}
    }
   }))input.value=t.title}
 }
 for(const sel of host.querySelectorAll('[data-pick49]'))sel.onchange=()=>{
  localStorage[sel.dataset.pick49]=sel.value
  const panel=sel.closest('.boardModule'),p=tget(selectedProject)
  if(!p||!panel)return
  const body=panel.lastElementChild,y=body.scrollTop
  const old=sel.getBoundingClientRect().top
  const sample=body.querySelector('.season49:not([data-season49])')?.open
  body.innerHTML=panel.dataset.pjKey==='Overview'?teamProgress(focusTasks(p),p):overview49(p,focusTasks(p))
  const demo=body.querySelector('.season49:not([data-season49])');if(demo&&sample!=null)demo.open=sample
  bindViews51(body);body.querySelectorAll('[data-progress62]').forEach(n=>episode62.observe(n));body.scrollTop=y
  const next=[...body.querySelectorAll('[data-pick49]')].find(el=>el.dataset.pick49===sel.dataset.pick49)
  next?.focus({preventScroll:true})
  if(next){const delta=next.getBoundingClientRect().top-old;if(delta)body.scrollTop+=delta}
 }
}
function bind49(){
 bindViews51(document)
 const stack=$('[data-stack50]')
 if(stack)stack.onclick=()=>{
  const on=localStorage.stack50!=='1'
  localStorage.stack50=on?'1':'0';stack.setAttribute('aria-pressed',String(on))
  $('.moduleGrid').classList.toggle('stack50',on);packBoard()
 }
 for(const panel of document.querySelectorAll('.moduleGrid>.boardModule')){
  const pref='wide54/'+actor+'/'+panel.dataset.space+'/'+panel.dataset.pjKey
  const b=document.createElement('button')
  b.className='wide54';b.type='button'
  function sync(){
   const wide=localStorage[pref]==='1'
   b.textContent=wide?'⇥⇤':'↔';b.title=wide?'Use one column':'Span both columns'
   b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(wide))
   panel.classList.toggle('double54',wide)
  }
  sync();b.onclick=e=>{e.preventDefault();e.stopPropagation();localStorage[pref]=localStorage[pref]==='1'?'0':'1';sync()}
  panel.querySelector('summary').insertBefore(b,panel.querySelector('.pjRemove'))
 }
 const title=$('main>header>span')
 if(title&&!$('#sidebar49')){
  title.insertAdjacentHTML('afterbegin','<button id="sidebar49" aria-label="Toggle sidebar" title="Toggle sidebar">☰</button>')
  $('#sidebar49').onclick=()=>document.body.classList.toggle('navOff49')
 }
 for(const card of document.querySelectorAll('[data-roster] [data-dept-tasks]'))card.ontoggle=()=>sessionStorage['tasks49/'+card.closest('[data-roster]').dataset.roster]=card.open?'1':'0'
 if(page==='Calendar'&&localStorage.pictures49==='yes'){
  const items=calendarTasks()
  for(const cell of document.querySelectorAll('.monthDate,.calrow')){
   const d=cell.dataset.date,urls=[...new Set([...(db.markers||[]).filter(m=>m.date===d&&!hiddenCalendars.has(m.calendarId||'')).map(m=>m.image46),...items.filter(t=>t.due===d).map(t=>t.profilePhoto?.url||coverPhoto(t)?.url||t.origin?.pictures?.[0]?.url)].filter(Boolean))]
   if(urls.length)cell.insertAdjacentHTML('beforeend','<span class="pics49">'+urls.slice(0,3).map(url=>'<img draggable="false" src="'+E(safeResource(url))+'">').join('')+'</span>')
  }
 }
}
function manage49(){
 if(actor!==boss)return
 companySetup()
 const f=$('#companyForm')
 for(const input of f.querySelectorAll('[data-rename]')){
  const d=input.dataset.rename,b=document.createElement('button')
  b.type='button';b.textContent='Delete department';b.className='tab';b.style.color='#ad3939'
  b.onclick=async()=>{
   if(!confirm('Remove '+d+' from the studio directory? Existing tasks, chats and files will be retained.'))return
   if(await save(()=>{db.deleted49=[...new Set([...(db.deleted49||[]),d])];if(openDept===d)openDept=''}))close()
  }
  input.closest('details').append(b)
 }
 for(const d of db.deleted49||[]){const b=document.createElement('button');b.type='button';b.textContent='Restore '+d;b.onclick=async()=>{if(await save(()=>{db.deleted49=db.deleted49.filter(n=>n!==d);(db.leads??={})[d]??=supervisor}))close()};f.append(b)}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-parent49],[data-child49],[data-episode49],[data-play49],[data-chat49],[data-tool49],[data-manage49],[data-images49]')
 if(!b)return
 e.stopPropagation();e.preventDefault()
 const d=b.dataset
 if(d.parent49)return action('open:'+d.parent49)
 if(d.chat49)return chatSide49(d.chat49)
 if(d.tool49)return new42(d.where49,d.tool49)
 if('manage49' in d)return manage49()
 if('images49' in d){localStorage.pictures49=localStorage.pictures49==='yes'?'no':'yes';render();return}
 if(d.child49){deskParent=d.child49;form(null,'',true);return}
 if(d.play49){modal(scopeName(d.play49),'<div id="episode49"></div>');projectReel36($('#episode49'),d.play49).catch(()=>{if($('#episode49'))$('#episode49').textContent='Preview unavailable'});return}
 const t=tget(d.episode49)
 if(!t||!canPlan(t))return
 officeForm('Episode information',['Title','Stage','Status','Minutes','Summary','Credits'].map((label,i)=>'<label>'+label+'<input name="f'+i+'" value="'+E([t.title,t.phase49,t.status49,t.runtime49,t.caption,t.credits49][i])+'" '+(i===0?'required':i===3?'type="number" min="0" step="any"':'')+'></label>').join(''),async v=>{if(await save(()=>Object.assign(t,{title:v.f0,phase49:v.f1,status49:v.f2,runtime49:+v.f3,caption:v.f4,credits49:v.f5})))close()})
},true)
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset?.parent49)e.target.click()})
