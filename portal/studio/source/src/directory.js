const directoryViews=new Map();
const deliveryState=t=>({Submitted:'In review',Approved:'Approved',Complete:'Finalized'})[t.status];
const urgentWork=t=>myReview(t)||myFinal(t)||work(t)&&(t.status==='Returned'||t.start&&t.start<=today()||t.due&&t.due<=add(today(),3));
const calendarTitle=t=>(t.due&&work(t)&&t.due<today()?'! ':'')+t.title+(scope!=='Mine'&&assigned(t).length?' · '+assigned(t).map(initials).join('/'):'');
const employeeData=n=>db.employeeDetails?.[n]||{};
function portrait(n){const photo=employeeData(n).photo;return photo?'<img class="staffPhoto" src="'+E(photo.url)+'" alt="'+E(n)+'">':initialsBadge(n)}
function personEditor(n){
 if(!managesPerson(n)&&n!==actor&&actor!==boss&&!departments().some(d=>ownsDept(d)&&(teamMembers(d).includes(n)||(db.subteams||[]).some(s=>s.dept===d&&s.members.includes(n)))))return note('Your supervisor manages this profile');
 const data=employeeData(n);
 modal(n,'<form class="form" id="personDetails"><label>Position<input name="position" value="'+E(data.position||'')+'"></label><label>Working hours<input name="hours" placeholder="09:00 to 17:00" value="'+E(data.hours)+'"></label><label>About<textarea name="bio">'+E(data.bio)+'</textarea></label><label>Initials color<input type="color" name="color" value="'+E(data.color||'#628670')+'"></label><label>Profile photo<input type="file" name="picture" accept="image/*"></label><button class="primary">Save profile</button></form>');
 const f=$('#personDetails');f.onsubmit=async e=>{e.preventDefault();try{const file=f.picture.files[0],photo=file?await uploadMedia(file):data.photo;if(await save(()=>{(db.employeeDetails||={})[n]={...data,photo,color:f.color.value,bio:f.bio.value,hours:f.hours.value,position:f.position.value.trim()}}))close()}catch(err){note(err.message)}}
}
function departmentCard(d){
 const profile=db.departmentProfiles?.[d]||{},teams=(db.subteams||[]).filter(s=>s.dept===d),jobs=db.tasks.filter(t=>t.parent&&!root(t).archived&&taskDepts(t).includes(d)).sort(allTaskOrder);
 const names=[...new Set([leadFor(d),...teamMembers(d),...teams.flatMap(s=>s.members)])].filter(Boolean),order=profile.peopleOrder||[];
 names.sort((a,b)=>(order.includes(a)?order.indexOf(a):999)-(order.includes(b)?order.indexOf(b):999));
 const people=names.map((n,i)=>'<div draggable="'+ownsDept(d)+'" data-roster-name="'+E(n)+'"><button data-act="staffInfo:'+E(n)+'">'+portrait(n)+'<span><b>'+E(n)+'</b><small>'+E(employeeData(n).position||(n===leadFor(d)?'Department supervisor':'Team member'))+'</small></span></button>'+(ownsDept(d)&&i?'<button data-up aria-label="Move '+E(n)+' up">↑</button>':'')+'</div>').join('');
 const subdivisions=teams.map(s=>'<details class="subgroup"><summary>'+E(teamLabel(s))+' '+s.members.map(initialsBadge).join('')+'</summary>'+E(s.description)+s.members.map(staffSummary).join('')+'</details>').join('');
 return '<article class="deptRoster" data-roster="'+E(d)+'" style="--tag:'+depColor(d)+'"><header>'+btn(E(deptSymbol(d)+' '+d),'deptSpace:'+d,'deptTitle')+teamEditorLink(d)+'</header>'+(profile.description?'<p>'+E(profile.description)+'</p>':'')+'<div class="deptStats"><b>'+jobs.filter(t=>t.status!=='Complete'&&urgentWork(t)).length+' immediate</b><span>'+percent49(jobs)+' complete</span>'+(deptScoreVisible(d)&&jobs.some(scored)?'<span>Delivery score '+average(jobs.filter(scored))+'</span>':'')+'</div><details open data-foldgroup="roster'+E(d)+'"><summary>Members '+names.map(initialsBadge).join('')+'</summary><div class="rosterPeople">'+people+'</div>'+(teams.length?'<h4>Teams</h4>':'')+subdivisions+'</details>'+'<details data-dept-tasks="deptTasks'+E(d)+'" '+(sessionStorage['tasks49/'+d]==='1'?'open':'')+'><summary>Tasks · '+jobs.filter(t=>t.status!=='Complete'&&urgentWork(t)).length+'</summary>'+boardTaskList(jobs,null,d)+'</details>'+deptChat49(d)+'</article>'
}
function bindRosters(){
 for(const card of document.querySelectorAll('[data-roster]')){
  const d=card.dataset.roster;if(!ownsDept(d))continue;
  const wrap=card.querySelector('.rosterPeople');let drag;
  const move=async(n,to)=>{if(!n||!to||n===to)return;const list=[...wrap.children].map(el=>el.dataset.rosterName),index=list.indexOf(to);list.splice(list.indexOf(n),1);list.splice(index,0,n);await save(()=>{((db.departmentProfiles||={})[d]||={}).peopleOrder=list})};
  wrap.ondragstart=e=>{drag=e.target.closest('[data-roster-name]')?.dataset.rosterName;if(drag)e.dataTransfer.setData('text/plain',drag)};
  wrap.ondragover=e=>{if(drag)e.preventDefault()};
  wrap.ondrop=e=>{e.preventDefault();move(drag,e.target.closest('[data-roster-name]')?.dataset.rosterName);drag=null};
  wrap.ondragend=()=>drag=null;
  wrap.onclick=e=>{if(e.target.closest('[data-up]')){const el=e.target.closest('[data-roster-name]');move(el.dataset.rosterName,el.previousElementSibling?.dataset.rosterName)}}
 }
}
function calendarLegend(){
 const labels=new Map();
 for(const t of calendarTasks()){
  const key=colorBy==='Project'?proj(t):colorBy==='Schedule'?timing(t)[0]:(taskDepts(t).find(d=>!hiddenDepts[scope==='Mine'?'mine':'calendar'].has(d))||'Other');labels.set(key,calendarColor(t))
 }
 return '<div class="calendarLegend">'+[...labels].map(([n,c])=>'<span><i style="background:'+c+'"></i>'+E(n)+'</span>').join('')+'</div>'
}
let packingObserver;
function packBoard(){
 packingObserver?.disconnect();const grid=document.querySelector('.moduleGrid');
 if(!grid||grid.classList.contains('stack50')||!matchMedia('(min-width:760px)').matches)return;
 grid.classList.add('packed');
 packingObserver=new ResizeObserver(records=>{for(const {target} of records)target.style.gridRowEnd='span '+Math.ceil(target.getBoundingClientRect().height+12)});
 for(const el of grid.children)packingObserver.observe(el)
}
async function directoryAction(a,v){
 if(await studioExtra(a,v))return true;
 if(a==='extendWeek'){visibleWeeks++;render()}
 else if(a==='rosterView'){const [d,k]=v.split('|');directoryViews.set(decodeURIComponent(d),k);render()}
 else if(a==='starChannel'){const stars=new Set(channelStars());stars.has(feedTeam)?stars.delete(feedTeam):stars.add(feedTeam);localStorage.setItem('desk.starred.'+actor,JSON.stringify([...stars]));render()}
 else if(a==='membersChannel'){pop(document.querySelector('[data-act=membersChannel]'),'Channel members',channelMembers(feedTeam).map(n=>'<div class="pickRow">'+portrait(n)+E(n)+'</div>').join('')||'No members yet')}
 else if(a==='assetKind'||a==='assetSort'){if(a==='assetKind')assetFilter=v;else assetNewest=!assetNewest;render()}
 else if(a==='dismissNotice'){const m=db.messages.find(m=>m.id===v);if(m)markRead([m]);remind()}
 else if(a==='staffInfo')staffProfile(v);
 else if(a==='backBoard'){const b=calendarBoard;if(b){selectedProject=b.id||'';openDept=b.d||'';indexMode=b.d?'Departments':'Projects';calendarBoard=null;page='Projects';render()}}
 else if(a==='resetScope'){
  if(v==='Tasks'){projectScope='Studio';excludedTaskDepts.clear();taskHiddenProjects.clear()}
  else{scope=staffRole(actor)==='Worker'?'Mine':'Studio';calendarBoard=null;for(const s of [calHiddenProjects,hiddenCalendars,hiddenDepts.mine,hiddenDepts.calendar])s.clear()}
  render()
 }else return false;
 return true
}
function assignmentAlerts(t,previous){
 for(const n of assigned(t).filter(n=>n!==actor&&!previous.includes(n)))db.messages.push({...msg(t.id,'Assigned '+t.title+' to '+n,'Assignment'),to:n})
}
function draftDefaults(row){
 const f=row.closest('form'),production=productionValues(f,true);
 return {...readPlan(f),production,supervisor:f.reviewer.value||tget(f.parentId?.value)?.supervisor||leadFor(routeDepartment(f.department.value)),project:f.parentId?.value||'',caption:f.description.value.trim()}
}
function snapshotDraft(row){try{row.plan=row.plan||draftDefaults(row);paintDraft(row);return true}catch(err){note(err.message);return false}}
function paintDraft(row){
 const b=row.querySelector('[data-draft-edit]');if(!b)return;const p=row.plan;
 b.textContent=p?[(p.assignees||[]).map(initials).join('/'),p.start&&fmt(p.start),p.due&&fmt(p.due)].filter(Boolean).join(' · ')||'Assign / dates':'Assign / dates'
}
function editDraft(row){
 let plan;try{plan=row.plan||draftDefaults(row)}catch(err){return note(err.message)}
 const p=pop(row.querySelector('[data-draft-edit]'),'Row assignment and dates','<div class="form"><label>Start<input type="date" name="start" value="'+E(plan.start)+'"></label><label>Due<input type="date" name="due" value="'+E(plan.due)+'"></label><input type="search" placeholder="Search people" aria-label="Search people">'+(staffRole(actor)==='Worker'?[actor]:db.people).map(n=>'<label class="filterItem"><input type="checkbox" value="'+E(n)+'" '+(plan.assignees.includes(n)?'checked':'')+'>'+E(n)+'</label>').join('')+'<button type="button" class="primary">Apply</button></div>');
 p.querySelector('[type=search]').oninput=e=>p.querySelectorAll('.filterItem').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
 p.querySelector('button').onclick=()=>{
  const start=p.querySelector('[name=start]').value,due=p.querySelector('[name=due]').value,names=[...p.querySelectorAll(':checked')].map(el=>el.value);
  if(start&&due&&due<start)return note('Due date must follow the start date');
  row.plan={...plan,start:start||due,due:due||start};
  if(names.join()!==plan.assignees.join())Object.assign(row.plan,{assignees:names,owner:names[0]||'',assignedDept:'',subteamId:''});
  paintDraft(row);p.remove()
 }
 miniCalendar(p,[p.querySelector('[name=start]'),p.querySelector('[name=due]')],'start',true)
}
const channelStars=()=>JSON.parse(localStorage.getItem('desk.starred.'+actor)||'[]');
function channelMembers(c){
 const project=visibleProjects().find(p=>boardChannelName(p)===c),dept=db.channelSettings?.[c]?.dept||c;
 const people=c==='Studio'?db.people:[...(departments().includes(dept)?teamMembers(dept):[]),...(project?[project,...projectTasks(project)].flatMap(t=>[...assigned(t),t.supervisor]):[]),...db.messages.filter(m=>!m.direct&&messageInChannel(m,c)).map(m=>m.by)];
 return [...new Set(people.filter(Boolean))]
}
let assetFilter='All',assetQuery='',assetNewest=true;
function channelAssets(items){
 const words=assetQuery.trim().toLowerCase().split(/\s+/).filter(Boolean),sorted=items.slice().sort((a,b)=>(assetNewest?-1:1)*a.time.localeCompare(b.time));
 const matching=sorted.filter(m=>words.every(w=>[m.text,m.by,...(m.photos||[m.media]).map(f=>f?.filename)].join(' ').toLowerCase().includes(w)));
 const media=['All','Media'].includes(assetFilter)&&galleryFiles(matching).length?channelGallery(matching):'';
 const el=document.createElement('div');el.innerHTML=conversationResources('',words,sorted);
 const rows=[...el.children].filter(n=>assetFilter==='All'||assetFilter==='Links'&&n.classList.contains('sharedResource')||assetFilter==='Files'&&!n.classList.contains('sharedResource')&&!n.matches('[data-act^=commentAt]')).map(n=>n.outerHTML).join('');
 return '<div class="assetResults">'+media+rows+(!media&&!rows?'<p class="empty">No matching items.</p>':'')+'</div>'
}
function assetBrowser(items){return '<section class="assetBrowser"><input type="search" value="'+E(assetQuery)+'" placeholder="Search files, media and links" aria-label="Search channel resources"><div class="tabs">'+['All','Files','Media','Links'].map(n=>btn(n,'assetKind:'+n,'tab '+(assetFilter===n?'sel':''))).join('')+btn(assetNewest?'Newest':'Oldest','assetSort','tab')+'</div>'+channelAssets(items)+'</section>'}
document.addEventListener('input',e=>{if(e.target.matches('.assetBrowser input')){assetQuery=e.target.value;e.target.closest('section').querySelector('.assetResults').outerHTML=channelAssets(db.messages.filter(m=>!m.direct&&messageInChannel(m,feedTeam)))}});
function threadDestinations(t){const p=root(t);return t.postChannels??[...new Set([...(p.inboxFor?[]:[boardChannelName(p)]),...taskDepts(t)])]}
function paintUnreadBadge(n){
 document.title=(n?'('+n+') ':'')+'QBoard · Kazi House';
 let icon=document.querySelector('link[data-desk-badge]');if(!icon){icon=document.createElement('link');icon.rel='icon';icon.dataset.deskBadge='';document.head.append(icon)}
 if(icon.dataset.count===String(n))return;icon.dataset.count=n;
 icon.href='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#466144"/><path d="m6 15 4 4 8-10m-2 14 9-12" fill="none" stroke="white" stroke-width="3"/>'+(n?'<circle cx="26" cy="6" r="5" fill="#d04d55" stroke="white"/>':'')+'</svg>');
 if(n)navigator.setAppBadge?.(n)?.catch(()=>{});else navigator.clearAppBadge?.()?.catch(()=>{})
}
