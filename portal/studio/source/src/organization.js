let includeArchived=localStorage.getItem('desk.projects')==='all',allOrder='Due date',deptOff=new Set();
const listedProjects=()=>visibleProjects().filter(t=>includeArchived||!t.archived&&t.status!=='Complete');
const archiveSelect=()=>'<label class="smallSelect"><select aria-label="Project visibility" data-archive-view>'+opts(['Active','All'],includeArchived?'All':'Active')+'</select></label>';
const sortSelect=()=>'<select class="smallSelect" data-all-order aria-label="Task order">'+opts(['Due date','Start date','Name'],allOrder)+'</select>';
function allTaskOrder(a,b){const k=allOrder==='Name'?'title':allOrder==='Start date'?'start':'due';return (a[k]||'9999').localeCompare(b[k]||'9999')||a.title.localeCompare(b.title)}
const routeTeam=value=>(db.subteams||[]).find(s=>'team/'+s.id===value);
const routeDepartment=value=>tget(routeTeam(value)?.dept)?.team||routeTeam(value)?.dept||value;
function routingDepartments(selected){
 return (db.subteams||[]).filter(t=>tget(t.dept)&&(t.visible||selected==='team/'+t.id)).map(t=>option('team/'+t.id,teamLabel(t),selected)).join('')+departments().map(d=>option(d,deptSymbol(d)+' '+d,selected)+(db.subteams||[]).filter(s=>s.dept===d&&(s.visible||selected==='team/'+s.id)).map(s=>option('team/'+s.id,teamLabel(s),selected)).join('')).join('')
}
const ownsDept=d=>departments().includes(d)&&(actor===boss||leadFor(d)===actor);
const teamEditorLink=d=>ownsDept(d)?btn('Manage','deptTeams:'+d,'tab','team'):'';
function departmentMaster(){
 return head('Divisions','<button class="tab" data-act="qsVisibility42" aria-label="Choose visible divisions" title="Choose visible divisions">'+I('filter')+' '+(departments().length-hidden42().filter(d=>departments().includes(d)).length)+' / '+departments().length+'</button>'+(actor===boss?'<button class="tab" data-manage49>Manage departments</button>':''))+'<div class="deptDirectory">'+[0,1].map(i=>'<div class="deptColumn">'+departments().filter(d=>!hidden42().includes(d)).filter((_,j)=>j%2===i).map(departmentCard).join('')+'</div>').join('')+'</div>'
}
function teamEditor(d,id=''){
 if(!ownsDept(d)&&!(tget(d)&&canPlan(tget(d))))return;const teams=(db.subteams||[]).filter(t=>t.dept===d),t=teams.find(t=>t.id===id);
 modal((tget(d)?.title||d)+' teams','<div class="orgBar">'+teams.map(x=>btn(E(teamLabel(x)),'teamEdit:'+x.id,'tab')).join('')+btn('New team','deptTeams:'+d,'tab')+'</div><form class="form" id="subteamForm"><div class="teamBasics"><label>Icon<input name="icon" maxlength="8" placeholder="◆" value="'+E(t?.icon)+'"></label><label>Team name<input name="label" required value="'+E(t?.name||'')+'"></label></div><label>Description<input name="description" value="'+E(t?.description)+'"></label><label>Visibility<select name="visible">'+option('own','Own label in team selectors',t?.visible?'own':'inside')+option('inside','Only within this group',t?.visible?'own':'inside')+'</select></label><fieldset><legend>Members</legend><input type="search" placeholder="Find anyone" id="memberFind">'+db.people.map(n=>'<label class="filterItem"><input name="member" type="checkbox" value="'+E(n)+'" '+(t?.members.includes(n)?'checked':'')+'>'+E(n)+'</label>').join('')+'</fieldset><button class="primary">Save team</button></form>');
 const f=$('#subteamForm'),read62=positions62(f,t);$('#memberFind').oninput=e=>f.querySelectorAll('.filterItem').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(e.target.value.toLowerCase()));f.onsubmit=async e=>{e.preventDefault();if(!ownsDept(d)&&!(tget(d)&&canPlan(tget(d))))return;const name=f.label.value.trim(),members=new FormData(f).getAll('member');if(!name||teams.some(x=>x!==t&&x.name.toLowerCase()===name.toLowerCase()))return note('Choose a unique team name');if(await save(()=>{const record=t||{id:uid(),dept:d};Object.assign(record,{name,members,description:f.description.value,...read62(members),icon:f.icon.value.trim(),visible:f.visible.value==='own'});if(!t)(db.subteams||=[]).push(record)})){teamEditor(d);note('Team saved')}}
}
function bindDayCalendar(host,items,date){
 const scope=host.dataset.pjCal||(host.id==='boardCal'?(openDept?'d/'+openDept:'p/'+selectedProject):''),pref='glance46/'+actor+scope
 let week=localStorage[pref+'/week']==='1',mode=localStorage[pref]||'Dots',cal=localStorage[pref+'/cal']||'',open=false,month=date
 const original=items,events=()=> (db.markers||[]).filter(t=>cal?t.calendarId===cal:scope&&t.shoot42===scope)
 const eventList=d=>events().filter(t=>t.date===d)
 const first=()=>add(month,-((dt(month).getDay()+6)%7))
 const mini=()=>week?'<div class="glanceGrid week54">'+Array.from({length:7},(_,i)=>{
  const d=add(first(),i)
  return '<button data-glance="'+d+'" class="'+(d===date?'chosen ':'')+(d===today()?'isToday':'')+'">'+fmt(d,{weekday:'short',day:'numeric'})+'<i></i></button>'
 }).join('')+'</div>':monthGlance(items,month).split('<div class="glanceList">')[0]+'</div>';
 function dayList(d){const extra=eventList(d).map(t=>'<div style="padding:3px">'+E(t.title)+'</div>').join('');const list=items.filter(t=>(t.start||t.due)<=d&&t.due>=d).sort(allTaskOrder);return '<h4>'+fmt(d,{month:'long',day:'numeric'})+'</h4>'+extra+(treeRows(list,'Calendar')||'<small>No tasks scheduled.</small>')}
 function paint(){
 items=cal?original.filter(t=>t.calendarId===cal):original
 const period=week?'week':'month'
 host.innerHTML='<div class="cal54"><select data-cal46 aria-label="Calendar filter">'+option('',scope?scopeName(scope):'Current tasks',cal)+(db.calendars||[]).map(c=>option(c.id,c.name,cal)).join('')+'</select><select aria-label="Calendar period" data-period54>'+option('Month','Month',week?'Week':'Month')+option('Week','Week',week?'Week':'Month')+'</select><select aria-label="Calendar style">'+opts(['Dots','Details','Pictures'],mode)+'</select></div><div class="glanceNav"><b>'+(week?fmt(first())+' – '+fmt(add(first(),6)):fmt(month,{month:'long',year:'numeric'}))+'</b><button data-month="-1" aria-label="Previous '+period+'">‹</button><button data-month="1" aria-label="Next '+period+'">›</button></div>'+mini()+'<div class="dayHover" hidden></div><div class="chosenTasks">'+(open?dayList(date):'')+'</div>';for(const b of host.querySelectorAll('[data-glance]')){const d=b.dataset.glance;const ts=items.filter(t=>mode==='Deadlines'?t.due===d:(t.start||t.due)<=d&&t.due>=d);const calls=eventList(d),photo=calls.find(c=>c.image46)?.image46||ts.find(t=>t.origin?.pictures?.[0]?.url)?.origin.pictures[0].url
 if(week&&mode==='Details'){
 const names=[...calls.map(t=>t.code46||t.title),...ts.map(t=>t.title)]
 b.querySelector('i').innerHTML=names.slice(0,3).map(n=>'<small>'+E(n)+'</small>').join('')+(names.length>3?'<small>+'+(names.length-3)+'</small>':'')
 continue}
 if(mode!=='Dots')b.style.height=week?'96px':'64px'
 b.querySelector('i').innerHTML=mode==='Pictures'&&photo?'<img style="width:100%;height:'+(week?58:30)+'px;object-fit:cover" src="'+E(safeResource(photo))+'">':mode!=='Dots'?'<small style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+E(calls[0]?.code46||ts[0]?.title||calls[0]?.title||'')+'</small>':calls.slice(0,2).map(()=>'<em style="background:#418b86"></em>').join('')+ts.slice(0,3).map(t=>'<em class="'+(mode==='Duration'?'rangeInk':mode==='Deadlines'?'deadlineInk':'')+'" style="background:'+col(t)+'"></em>').join('')}}
 host.onchange=e=>{if(e.target.tagName==='SELECT'){if(e.target.hasAttribute('data-period54')){week=e.target.value==='Week';localStorage[pref+'/week']=week?'1':'0';open=false}else if(e.target.hasAttribute('data-cal46'))localStorage[pref+'/cal']=cal=e.target.value;else localStorage[pref]=mode=e.target.value;paint()}};
 host.onpointerover=e=>{const b=e.target.closest('[data-glance]');if(!b||e.pointerType!=='mouse')return;if(b.contains(e.relatedTarget))return;const pop=host.querySelector('.dayHover');pop.innerHTML=dayList(b.dataset.glance);const rect=b.getBoundingClientRect();pop.style.position='fixed';pop.style.left=Math.max(5,Math.min(innerWidth-300,rect.left))+'px';pop.style.top=Math.max(4,rect.bottom+200>innerHeight?rect.top-194:rect.bottom+3)+'px';pop.hidden=false};
 host.onpointerout=e=>{if(e.target.closest('.glanceGrid')&&!host.querySelector('.glanceGrid').contains(e.relatedTarget)&&!e.relatedTarget?.closest?.('.dayHover'))host.querySelector('.dayHover').hidden=true};
 host.onpointerleave=()=>{host.querySelector('.dayHover').hidden=true};
 host.onclick=e=>{const b=e.target.closest('[data-month],[data-glance]');if(!b)return;if(b.dataset.month){if(week){month=add(month,7*Number(b.dataset.month));open=false;paint();return}const m=dt(month);m.setDate(1);m.setMonth(m.getMonth()+Number(b.dataset.month));month=iso(m);open=false}else{open=b.dataset.glance===date?!open:true;date=month=b.dataset.glance}paint()};paint()
}
function bindModuleDrag(){const parent=$('.moduleGrid');if(!parent)return;const key='cue.modules.'+actor+'.'+(openDept||selectedProject),saved=JSON.parse(localStorage.getItem(key)||'[]'),parts=[...parent.children],name=n=>n.dataset.pjKey||n.firstElementChild.firstChild.textContent;
 parts.sort((a,b)=>(saved.includes(name(a))?saved.indexOf(name(a)):99)-(saved.includes(name(b))?saved.indexOf(name(b)):99));parts.forEach(n=>parent.append(n));
 let drag=null;for(const n of parts){const h=document.createElement('span');h.className='grabModule';h.textContent='⠿';h.draggable=true;n.firstElementChild.append(h);h.ondragstart=e=>{drag=n;e.dataTransfer.setData('text/plain',name(n));n.classList.add('movingModule')};h.ondragend=()=>{drag=null;n.classList.remove('movingModule')};n.ondragover=e=>{if(drag)e.preventDefault()};n.ondrop=e=>{if(!drag||drag===n)return;e.preventDefault();const nodes=[...parent.children];parent.insertBefore(drag,nodes.indexOf(drag)<nodes.indexOf(n)?n.nextSibling:n);localStorage.setItem(key,JSON.stringify([...parent.children].map(name)))}}
}
const alertPref=()=>localStorage.getItem('desk.alertLevel.'+actor)||'All activity';
const notifyAllowed=m=>alertPref()==='All activity'||alertPref()==='Messages'&&humanMessage(m)||alertPref()==='Mentions and DMs'&&(m.direct?.includes(actor)||m.mentions?.some(r=>r===actor||r.kind==='Person'&&r.id===actor));
const notificationLevels=()=>'<label class="smallSelect">Activity <select data-alert-level>'+opts(['All activity','Messages','Mentions and DMs','Off'],alertPref())+'</select></label>';
const channelLabel=c=>db.channelSettings?.[c]?.label||(c.startsWith('Project · ')?c.slice(10):c);
function channelEntry(c){if(db.channelSettings?.[c]?.hidden)return '';return '<div class="channelEntry">'+btn((channelStars().includes(c)?'★ ':'# ')+E(channelLabel(c)),'channel:'+c,'navitem '+(db.messages.some(m=>!m.direct&&messageInChannel(m,c)&&m.by!==actor&&!seen(m))?'unreadChannel ':'')+(feedTeam===c&&!feedPanel&&!feedHome?'sel':''))+btn('⋯','channelSettings:'+c,'channelEdit')+'</div>'}
function manageChannel(c=''){
 const board=visibleProjects().find(t=>boardChannelName(t)===c),allowed=actor===boss||c&&(departments().includes(c)&&leadFor(c)===actor||board&&canPlan(board)||db.channelSettings?.[c]?.owner===actor)||!c&&staffRole(actor)!=='Worker';const cfg=db.channelSettings?.[c]||{};
 modal(c?channelLabel(c):'New channel','<form class="form" id="channelSettings"><label>Name<input name="label" required value="'+E(c?channelLabel(c):'')+'" '+(allowed?'':'readonly')+'></label><label>Linked department<select name="dept" '+(allowed?'':'disabled')+'>'+option('','None',cfg.dept)+departments().map(d=>option(d,d,cfg.dept??(departments().includes(c)?c:''))).join('')+'</select></label><label>Also share with<select name="target" '+(allowed?'':'disabled')+'>'+option('','None')+channelNames().filter(n=>n!==c).map(n=>option(n,channelLabel(n),cfg.target)).join('')+'</select></label><label>When text contains<input name="word" value="'+E(cfg.word||'')+'" '+(allowed?'':'readonly')+'></label>'+(allowed?'<button class="primary">Save channel</button>':'')+'</form>'+(c&&allowed?btn('Remove channel','removeChannel:'+c,'tab'):''));
 const f=$('#channelSettings');f.onsubmit=async e=>{e.preventDefault();if(!allowed)return;const label=f.label.value.trim(),key=c||'channel/'+uid();if(!label||channelNames().some(k=>k!==c&&channelLabel(k).toLowerCase()===label.toLowerCase()))return note('Choose another channel name');if(await save(()=>{(db.channelSettings||={})[key]={...cfg,label,owner:cfg.owner||actor,dept:f.dept.value,target:f.elements.namedItem('target').value,word:f.word.value.trim(),hidden:false}})){close();feedTeam=key;feedHome=false;feedPanel='';page='Team feed';render()}}
}
async function projectDelete(id){const t=tget(id);if(!t||actor!==boss||t.parent)return;
 modal('Delete project','<form class="form" id="confirmProject"><p>Delete '+E(t.title)+' and its '+projectTasks(t).length+' tasks? Type the project name to confirm.</p><input name="title" required><button class="primary">Delete project</button></form>');
 const f=$('#confirmProject');f.onsubmit=async e=>{e.preventDefault();if(f.elements.namedItem('title').value!==t.title)return note('Enter the exact project name');const ids=new Set([id,...projectTasks(t).map(t=>t.id)]),channel=boardChannelName(t);if(await save(()=>{db.tasks=db.tasks.filter(x=>!ids.has(x.id));db.messages=db.messages.filter(m=>!ids.has(m.task)&&m.board!==id);for(const m of db.messages){if(m.linked)m.linked=m.linked.filter(i=>!ids.has(i));if(m.sharedChannels)m.sharedChannels=m.sharedChannels.filter(c=>c!==channel)}db.boardRules=(db.boardRules||[]).filter(r=>r.source!==channel&&r.target!==channel);if(db.channelSettings)delete db.channelSettings[channel]})){selectedProject='';close();render()}}
}
function bindStudioTools(){
 bindRosters();packBoard();
 document.body.classList.toggle('navFold',localStorage.getItem('desk.navFold')==='on');document.body.classList.toggle('msgFold',localStorage.getItem('desk.msgFold')==='on');

 const top=document.querySelector('main>header>span');if(top&&!$('#leftToggle'))top.insertAdjacentHTML('afterbegin','<button class="tab" id="leftToggle" aria-label="Toggle navigation" data-act="toggleNav">☰</button>');
 if(page==='Team feed'&&$('.messagesDesk'))$('.messagesDesk').insertAdjacentHTML('afterbegin','<button class="railRestore tab" data-act="toggleMessages" aria-label="Open channels">☰</button>');
 if(page==='Mood board')bindMood()
}
async function studioToolsAction(a,v){
 if(await directoryAction(a,v))return true;
 if(a==='toggleNav'||a==='toggleMessages'){const k=a==='toggleNav'?'navFold':'msgFold';localStorage.setItem('desk.'+k,document.body.classList.toggle(k)?'on':'off')}
 else if(a==='masterAll'||a==='masterNone'){deptOff.clear();if(a==='masterNone')departments().forEach(d=>deptOff.add(d));render()}
 else if(a==='deptTeams')teamEditor(v);
 else if(a==='teamEdit'){const t=(db.subteams||[]).find(s=>s.id===v);if(t)teamEditor(t.dept,t.id)}
 else if(a==='archiveProject'){const t=tget(v);if(t&&!t.parent&&canPlan(t)&&await save(()=>{t.archived=!t.archived})){selectedProject='';close();render()}}
 else if(a==='deleteProject')await projectDelete(v);
 else if(a==='newChannel'||a==='channelSettings')manageChannel(v);
 else if(a==='removeChannel'){const board=visibleProjects().find(t=>boardChannelName(t)===v);if(actor===boss||departments().includes(v)&&leadFor(v)===actor||board&&canPlan(board)||db.channelSettings?.[v]?.owner===actor){if(await save(()=>{((db.channelSettings||={})[v]||={}).hidden=true})){feedTeam='Studio';close();render()}}}
 else return moodAction(a,v);return true
}
document.addEventListener('change',e=>{const el=e.target;if(el.hasAttribute('data-archive-view')){includeArchived=el.value==='All';localStorage.setItem('desk.projects',includeArchived?'all':'active');render()}else if(el.hasAttribute('data-all-order')){allOrder=el.value;render()}else if(el.dataset.masterDept){el.checked?deptOff.delete(el.dataset.masterDept):deptOff.add(el.dataset.masterDept);render()}else if(el.hasAttribute('data-alert-level')){localStorage.setItem('desk.alertLevel.'+actor,el.value);remind();updateBell()}});

const areas62={writer:{write:'Script',outline:'Scene cards',documents:'Resources',mood:'Moodboard',review:'Review',production:'Departments',departments:'Breakdown',languages:'Languages',reports:'Reports',coverage:'Script coverage'},flow:{story:'Storyboard & animatic',edit:'Edit',upload:'Upload',review:'Feedback',view:'View'}}
const types62={'Use module settings':null,Writer:['writer/write','writer/outline'],'Storyboard artist':['writer/write','writer/outline','writer/coverage','flow/story'],Editor:['flow/edit','flow/upload','flow/review','flow/view'],Reviewer:['writer/review','flow/view','flow/review'],Custom:[]}
function positions62(f,team,project=false){
 const box=document.createElement('section')
 box.className='positions62'
 box.innerHTML='<b>Positions & access</b><p>Choose a member to set a title and workspace tabs. Module settings control viewing and editing. Multiple positions combine their tabs. Leads retain full access. Tab choices simplify the workspace. Anyone with access to an app can still receive its underlying data.</p>'
 const cards=new Map()
 for(const [i,n] of db.people.entries()){
 const r=team?.access62?.[n],a=document.createElement('details'),label=team?.positions?.[n]||''
 a.innerHTML='<summary>'+E(n)+' <small></small></summary><div class="two"><label>Position<input maxlength="70" placeholder="Position title" value="'+E(label)+'"></label><label>Type<select>'+opts(Object.keys(types62),r?.type||'Use module settings')+'</select></label></div><div class="access62">'+Object.entries(areas62).map(([k,values])=>'<fieldset><legend>'+qKinds[k]+'</legend>'+Object.entries(values).map(([v,label])=>'<label><input type="checkbox" value="'+k+'/'+v+'" '+(r?.tabs?.includes(k+'/'+v)?'checked':'')+'>'+label+'</label>').join('')+'</fieldset>').join('')+'</div>'
 const title=a.querySelector('input'),select=a.querySelector('select'),grid=a.querySelector('.access62')
 const refresh=()=>{a.querySelector('small').textContent=title.value||select.value;grid.hidden=!select.selectedIndex}
 select.onchange=()=>{
 const preset=types62[select.value]
 if(!title.value||Object.hasOwn(types62,title.value))title.value=select.selectedIndex&&select.value!=='Custom'?select.value:''
 if(preset&&select.value!=='Custom')for(const c of grid.querySelectorAll('input'))c.checked=preset.includes(c.value)
 refresh()}
 grid.onchange=()=>{select.value='Custom';refresh()};title.oninput=refresh;refresh()
 box.append(a);cards.set(n,{a,select,title,grid})
 }
 f.querySelector('button.primary').before(box)
 function paint(){
 const names=new Set([...f.querySelectorAll('input[name=member]:checked')].map(c=>c.value))
 if(project)names.add(f.elements.lead.value)
 for(const [n,{a}] of cards)a.hidden=!names.has(n)
 }
 paint();f.addEventListener('change',paint)
 return members=>{
 const positions={},access62={}
 for(const n of members){
 const row=cards.get(n);if(!row)continue
 const {title,select,grid}=row
 positions[n]=title.value.trim()
 if(select.selectedIndex)access62[n]={type:select.value,tabs:[...grid.querySelectorAll('input:checked')].map(c=>c.value)}
 }
 return {positions,access62}
 }
}
function projectTeam62(s,idx){
 if(!qLead(s))return
 const project=tget(s.slice(2)),team=project.projectTeams?.[idx]
 const f=officeForm(team?'Edit project team':'Create project team','<label>Team name<input name="teamName" required value="'+E(team?.name||'')+'"></label><label>Department<select name="dept54">'+option('','Project-wide')+projectDepartments52(project).map(d=>option(d,d,team?.dept)).join('')+'</select></label><label>Lead<select name="lead">'+opts(db.people,team?.lead||actor)+'</select></label><div class="dsRoster">'+db.people.map(n=>'<label><input type="checkbox" name="member" value="'+E(n)+'" '+(team?.members.includes(n)?'checked':'')+'>'+E(n)+'</label>').join('')+'</div>',async x=>{
 if(!qLead(s)||!x.teamName.trim())return
 const members=[...new Set([x.lead,...new FormData(f).getAll('member')])]
 if(await save(()=>{
 const record=team||{id:uid()}
 Object.assign(record,{name:x.teamName.trim(),dept:x.dept54,lead:x.lead,members,...read(members)})
 if(!team)(project.projectTeams??=[]).push(record)
 project.projectMembers=[...new Set([...(project.projectMembers||[]),...members])]
 project.roster=[...new Set([...(project.roster||[]),...members.map(n=>'Person/'+n)])]
 }))close()
 },'Save team')
 const read=positions62(f,team,true)
}
