let projectScope='Mine',scoreMode='Mine';
const detailKey=area=>'cue.detail.'+actor+'.'+area+(area==='My tasks'?layout:'');
const viewLevel=area=>localStorage.getItem(detailKey(area))||(area==='My tasks'?localStorage.getItem('cue.taskView.'+actor):null)||(area==='Projects'||area==='Team'?'Medium':'Simple');
function viewEye(area){return '<button type="button" class="tab eyeButton" data-act="taskView:'+E(area)+'" aria-label="View details" title="View details">'+I('eye')+'</button>'}
function viewMenu(area=page,anchor){
 return displaySettings(area,anchor)
}
function initialsBadge(name){return '<span class="personCode" style="--shade:'+(/^#[a-f0-9]{6}$/i.test(employeeData(name).color)?employeeData(name).color:colors[Math.max(0,db.people.indexOf(name))%colors.length])+'" aria-label="'+E(name)+'" title="'+E(name)+'">'+E(initials(name))+'</span>'}
function taskMetadata(t,area=page){
 const level=viewLevel(area);if(level==='Simple')return '';if(level==='Custom')return customMeta(t,area);
 const done=t.status==='Complete',deliveredBy=done&&(t.submittedBy||db.messages.findLast(m=>m.task===t.id&&m.kind==='Submitted')?.by);
 const people=deliveredBy?[deliveredBy]:done&&t.finalAssignees?.length?t.finalAssignees:assigned(t);
 const hideMe=level==='Medium'&&((area==='My tasks'&&projectScope==='Mine'&&filter!=='Sent'&&worksOn(t))||(area==='Calendar'&&scope==='Mine'));
 const staff=(level==='Medium'?assigned(t):people).map(initialsBadge).join('')||'<span class="unsetValue">Unassigned</span>';
 const supervisor=done?t.finalSupervisor||t.supervisor:t.supervisor;
 const role=(label,body)=>'<span class="rolePair"><span>'+label+'</span>'+body+'</span>';
 const owners=done&&t.finalAssignees?.length?t.finalAssignees:assigned(t);
 const roles=role('Assigned',owners.map(E).join(', ')||'<span class="unsetValue">Unassigned</span>')+(deliveredBy&&(owners.length!==1||owners[0]!==deliveredBy)?role('Delivered',initialsBadge(deliveredBy)):'')+role('Supervisor',supervisor?E(supervisor):'<span class="unsetValue">—</span>');
 if(area==='My tasks'&&level==='Medium')return '<small class="projectCaption medium64">'+staff+'<span style="--tone:'+col(t)+'">'+E(proj(t))+'</span></small>'
 if(area==='Projects'||area==='My tasks'&&filter==='Project'){
  const codes=openDept?'':deptChips(t);
  return '<small class="rowMeta">'+codes+(level==='Full'?roles:'<span class="rolePair" aria-label="'+(done?'Delivered by':'Assigned to')+'">'+staff+'</span>')+'</small>'
 }
 return '<small class="projectCaption"><span style="--tone:'+col(t)+'">'+E(proj(t))+'</span>'+(level==='Medium'?staff:'')+'</small>'+(level==='Full'?'<small class="rowMeta">'+(area==='My tasks'&&filter==='Department'||openDept?'':deptChips(t))+roles+'</small>':'')

}
function scopeTabs(){return '<div class="tabs">'+['Mine','Studio'].map(s=>btn(s,'projectScope:'+s,'tab '+(s===projectScope?'sel':''))).join('')+'</div>'}
function completion(t){const children=db.tasks.filter(c=>c!==t&&desc(c,t.id));return children.length?Math.round(100*children.filter(c=>c.status==='Complete').length/children.length):(t.status==='Complete'?100:Number(t.workPercent)||0)}
function projectTree(t){
 const children=db.tasks.filter(c=>c.parent===t.id);if(!children.length)return '';
 return '<details class="projectTree"><summary>'+children.length+' '+(children.length===1?'task':'tasks')+'</summary>'+children.map(c=>'<div>'+btn(E(c.title)+taskMetadata(c,'Projects'),'open:'+c.id,'treeTask',statusSymbol(c))+projectTree(c)+'</div>').join('')+'</details>'
}
function galleryFiles(messages){return messages.flatMap(m=>(m.photos?.length?m.photos:[m.media]).filter(Boolean).map((f,i)=>({f,m,key:m.id+'|'+i}))).filter(({f})=>/^(image|audio|video)\//.test(f.type)&&/^\/media\/[a-f\d-]{36}$/i.test(f.url))}
function channelGallery(items){
 const files=galleryFiles(items);return files.length?'<div class="galleryWall">'+files.map(({m,f,key})=>'<button type="button" data-act="gallerySlide:'+E(key)+'" aria-label="View '+E(f.filename||'media by '+m.by)+'">'+(f.type.startsWith('image/')?'<img loading="lazy" src="'+E(f.url)+'" alt="'+E(f.filename||m.text||'Studio photo')+'">':f.type.startsWith('video/')?'<video muted playsinline preload="metadata" src="'+E(f.url)+'"></video><small>Video</small>':'<span>'+I('mic')+'</span><small>Voice · '+E(m.by)+'</small>')+'</button>').join('')+'</div>':'<p class="empty">No media shared in this channel yet.</p>'
}
function gallerySlide(key){
 const m=db.messages.find(m=>key.startsWith(m.id+'|'));if(!m||m.direct&&!m.direct.includes(actor))return;
 const thread=document.querySelector('.assetPane[data-thread]')?.dataset.thread;const files=galleryFiles($('.taskSurface')&&m.task?db.messages.filter(x=>!x.direct&&(x.task===m.task||m.artStep&&tget(m.artStep)?.parent===x.task)):thread?threadItems(thread):db.messages.filter(x=>m.direct?x.direct?.includes(actor)&&x.direct.includes(m.direct.find(p=>p!==actor)):!x.direct&&channelOf(x)===channelOf(m)));let at=files.findIndex(x=>x.key===key);if(at<0)return;
 modal('Media gallery','<div class="photoSlides galleryReader">'+files.map(({m,f})=>'<figure>'+(f.type.startsWith('image/')?'<img src="'+E(f.url)+'" alt="'+E(f.filename||m.text||'Studio photo')+'">':f.type.startsWith('video/')?'<video controls playsinline src="'+E(f.url)+'"></video>':'<audio controls src="'+E(f.url)+'"></audio>')+'<figcaption>'+E(m.by)+' · '+E(stamp(m.time))+'</figcaption></figure>').join('')+'</div><div class="slideControls"><button id="prevPic" aria-label="Previous item">‹</button><b id="photoCount"></b><button id="nextPic" aria-label="Next item">›</button></div><div id="photoReactions"></div>');
 const strip=$('.galleryReader');function label(){Array.from(strip.children).forEach((slide,i)=>{if(i!==at)slide.querySelector('video,audio')?.pause()});const item=files[at];$('#photoCount').textContent=(at+1)+' / '+files.length;$('#prevPic').disabled=at===0;$('#nextPic').disabled=at===files.length-1;photoTalk(item)}
 function jump(n){at=n;strip.scrollLeft=strip.children[n].offsetLeft-strip.children[0].offsetLeft;label()}
 strip.onscroll=()=>{const n=Math.round(strip.scrollLeft/Math.max(1,strip.clientWidth));if(files[n]&&n!==at){at=n;label()}};$('#prevPic').onclick=()=>jump(Math.max(0,at-1));$('#nextPic').onclick=()=>jump(Math.min(files.length-1,at+1));jump(at)
}
function attemptScore(date,due){return Math.max(0,date<due?110:100-10*diff(date,due))}
function autoPoints(t){
 const due=t.deliveryDue||t.due;if(!due||!t.submitted)return 0;
 const attempts=(t.deadlineHistory||[]).filter(h=>!h.forgivenBy).map(h=>h.score);
 attempts.push(attemptScore(t.submitted,due));return Math.round(attempts.reduce((a,b)=>a+b,0)/attempts.length)
}
function supervisorSwitch(t){
 let html='';if(actor===boss&&t.status!=='Complete')html+='<button class="tab" role="switch" aria-checked="'+!!t.allowFinalize+'" data-act="delegateFinal:'+t.id+'">'+(t.allowFinalize?'☑':'☐')+' Supervisor can finalize</button>';
 return html
}
function taskAdminTools(t){
 let html='';if(t.status==='Complete'&&(actor===boss||t.supervisor===actor))html+=btn('Adjust score · '+points(t)+'%','adjustScore:'+t.id,'outline','chart');return html
}
function teamMembers(dep){return [...new Set([...(db.teams?.[dep]||[]),...db.tasks.filter(t=>taskDepts(t).includes(dep)).flatMap(assigned)])]}
function managesPerson(name){return actor===boss||name===actor||listedProjects().some(p=>[p.owner,p.supervisor].includes(actor)&&scopePeople('p/'+p.id).includes(name))||db.tasks.some(t=>t.supervisor===actor&&assigned(t).includes(name))||departments().some(d=>leadFor(d)===actor&&staffAt(d).includes(name))}
function scopeAllowed(key){return actor===boss||db.scoreVisibility?.[actor]?.[key]!==false}
function visibleTeams(){return departments().filter(d=>actor===boss||leadFor(d)===actor||teamMembers(d).includes(actor)||db.tasks.some(t=>t.supervisor===actor&&taskDepts(t).includes(d)))}
const scored=t=>t.status==='Complete'&&t.submitted&&(t.deliveryDue||t.due);
const average=items=>items.length?Math.round(items.reduce((s,t)=>s+points(t),0)/items.length)+'%':'—';
function comparisonChart(series){
 const dates=[...new Set(series.flatMap(s=>s.tasks.map(t=>t.submitted)))].sort();if(!dates.length)return '<p class="empty">Completed deliveries will appear here.</p>';
 const start=dates[0],end=dates.at(-1),span=Math.max(1,diff(end,start)),top=Math.max(110,...series.flatMap(s=>s.tasks.map(points)));
 return '<svg viewBox="0 0 360 138" class="comparisonChart" role="img" aria-label="Average delivery score by submission date"><path d="M36 10V110H350" fill="none" stroke="#c7cfc7"/><text x="1" y="16">'+top+'%</text><text x="13" y="110">0</text>'+series.map(s=>{const days=dates.filter(d=>s.tasks.some(t=>t.submitted===d));const pts=days.map(d=>[40+305*diff(d,start)/span,109-95*parseInt(average(s.tasks.filter(t=>t.submitted===d)))/top]);return '<polyline points="'+pts.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+s.color+'" stroke-width="2"/>'+pts.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+s.color+'"'+dashGraphPoint(s.tasks.filter(t=>t.submitted===days[i]),(s.name?s.name+' · ':'')+days[i]+' · '+average(s.tasks.filter(t=>t.submitted===days[i]))+' '+s.tasks.filter(t=>t.submitted===days[i]).map(t=>t.title).filter(Boolean).join(', '))+'</circle>').join('')}).join('')+'<text x="36" y="133">'+fmt(start)+'</text><text x="350" text-anchor="end" y="133">'+fmt(end)+'</text></svg>'
}
const comparisonChoice=new Map(),personChoice=new Map();
function scoresPage(){
 const teams=visibleTeams().filter(deptScoreVisible);if(!scopeAllowed('teams'))scoreMode='Mine';
 const heading=head('My score',btn('Export equations','exportScore:'+scoreMode,'outline'))+'<div class="tabs">'+btn('My score','scores:Mine','tab '+(scoreMode==='Mine'?'sel':''))+(scopeAllowed('teams')?btn('Team score','scores:Team','tab '+(scoreMode==='Team'?'sel':'')):'')+'</div>';if(scoreMode==='Mine')return heading+scoreCard(true)+footageStats(actor)+(staffRole(actor)==='Worker'?'':teamStats(actor));
 const choices=comparisonChoice.get(actor)||new Set(teams);const selected=teams.filter(d=>choices.has(d)),records=db.tasks.filter(t=>t.parent&&selected.some(d=>taskDepts(t).includes(d))),done=records.filter(scored);
 const series=selected.map(d=>({name:d,color:depColor(d),tasks:done.filter(t=>taskDepts(t).includes(d))}));
 const people=[...new Set(records.flatMap(t=>t.finalAssignees||assigned(t)))].filter(managesPerson);
 const chosenPeople=personChoice.get(actor)||new Set(people.filter(n=>done.some(t=>(t.finalAssignees||assigned(t)).includes(n))));
 const canCompare=staffRole(actor)!=='Worker'&&scopeAllowed('people');
 const overlay=canCompare?people.filter(n=>chosenPeople.has(n)).map(n=>({name:n,color:palette[db.people.indexOf(n)%palette.length],tasks:done.filter(t=>(t.finalAssignees||assigned(t)).includes(n))})):[];
 const groups=[...new Set(records.map(root))].filter(t=>!t.inboxFor);
 return heading+'<section class="panel pad"><h3>Team performance</h3><div class="teamFilters">'+teams.map(d=>'<label><input type="checkbox" data-compare="'+E(d)+'" '+(selected.includes(d)?'checked':'')+'><i style="background:'+depColor(d)+'"></i>'+E(d)+'</label>').join('')+'</div>'+comparisonChart(series)+'<strong>'+average(done)+'</strong> average across '+done.length+' completed deliveries</section>'+
 (staffRole(actor)!=='Worker'&&scopeAllowed('people')?'<section class="panel pad"><h3>People</h3>'+comparisonChart(overlay)+people.map(n=>{const ts=done.filter(t=>(t.finalAssignees||assigned(t)).includes(n));return '<div class="personComparison"><label><input type="checkbox" data-line="'+E(n)+'" aria-label="Compare '+E(n)+'" '+(chosenPeople.has(n)?'checked':'')+'><i style="background:'+palette[db.people.indexOf(n)%palette.length]+'"></i></label>'+btn(E(n)+'<small>'+ts.length+' deliveries · '+average(ts)+'</small>','employee:'+n,'scorePerson')+'</div>'}).join('')+'</section>':'')+
 (staffRole(actor)!=='Worker'&&scopeAllowed('projects')?'<section class="panel pad"><h3>Projects</h3>'+groups.map(t=>btn('<span class="projectTitle" style="--tone:'+col(t)+'">'+E(t.title)+'</span>'+completionLine(t)+'<small>'+average(done.filter(x=>root(x)===t))+' delivery</small>','open:'+t.id,'scorePerson')).join('')+'</section>':'')
}
function employeeProfile(n){
 if(!dashboardAccess(n))return;
 const jobs=db.tasks.filter(t=>t.parent&&(t.finalAssignees||assigned(t)).includes(n)),done=jobs.filter(scored);
 modal(n,'<div class="profileCard"><span class="chatAvatar">'+E(initials(n))+'</span><b>'+E(staffRole(n))+'</b><p>'+E(departments().filter(d=>teamMembers(d).includes(n)).join(', '))+'</p></div><div class="teamMetrics"><div><b>'+jobs.filter(work).length+'</b><small>Active tasks</small></div><div><b>'+done.length+'</b><small>Deliveries</small></div><div><b>'+average(done)+'</b><small>Average score</small></div></div>'+comparisonChart([{color:'#648653',tasks:done}])+performanceBlock('person',n)+btn('Export equations','exportScore:person|'+n,'outline')+footageStats(n)+grp('Recent deliveries',done.sort((a,b)=>b.submitted.localeCompare(a.submitted)).slice(0,8),'star'))
}
function visibilitySettings(){
 if(actor!==boss)return;modal('Score & profile visibility','<form id="visibilityForm" class="form">'+db.people.filter(n=>n!==boss).map(n=>'<fieldset><legend>'+E(n)+'</legend>'+[['teams','Team averages'],['people','Supervised employee profiles'],['projects','Project performance']].map(([k,label])=>'<label class="checkLine"><input type="checkbox" data-person="'+E(n)+'" data-rule="'+k+'" '+(db.scoreVisibility?.[n]?.[k]!==false?'checked':'')+'>'+label+'</label>').join('')+'</fieldset>').join('')+'<button class="primary">Save visibility</button></form>');
 const f=$('#visibilityForm');f.onsubmit=async e=>{e.preventDefault();if(actor!==boss)return;if(await save(()=>{db.scoreVisibility||={};for(const input of f.querySelectorAll('[data-rule]'))(db.scoreVisibility[input.dataset.person]||={})[input.dataset.rule]=input.checked})){close();note('Visibility saved')}}
}
function adjustScore(t){
 if(!t||t.status!=='Complete'||actor!==boss&&t.supervisor!==actor)return;
 modal('Adjust delivery score','<form class="form" id="adjustScore"><b>'+E(t.title)+'</b><small>Submitted '+E(fmt(t.submitted))+' · Automatic score '+autoPoints(t)+'%</small><label>Scoring due date<input required type="date" name="due" value="'+E(t.deliveryDue||t.due)+'"></label><label>Manual score (%)<input type="number" name="score" min="0" step="1" placeholder="Use automatic score" value="'+E(t.scoreOverride??'')+'"></label><label>Reason<input required name="reason"></label><button class="primary">Save adjustment</button></form>');
 const f=$('#adjustScore');f.onsubmit=async e=>{e.preventDefault();const reason=f.reason.value.trim();if(!reason)return;if(await save(()=>{const before=points(t);t.deliveryDue=f.due.value;if(f.score.value==='')delete t.scoreOverride;else t.scoreOverride=Number(f.score.value);db.messages.push(msg(t.id,'Score adjusted from '+before+'% to '+points(t)+'%: '+reason,'Score adjustment'))})){detail(t.id);note('Score updated')}}
}
document.addEventListener('change',e=>{const n=e.target.dataset.line;if(n&&managesPerson(n)){const set=new Set(Array.from(document.querySelectorAll('[data-line]:checked'),el=>el.dataset.line));personChoice.set(actor,set);render();return}const d=e.target.dataset.compare;if(!d)return;const set=new Set(comparisonChoice.get(actor)||visibleTeams());e.target.checked?set.add(d):set.delete(d);comparisonChoice.set(actor,set);render()});
async function studioAction(a,v){
 if(await panelAction(a,v))return true;
 switch(a){
 case 'rate':ratePerformance(v);break;
 case 'production':productionEdit(v);break;
 case 'stageYes':case 'stageNo':await resolveStage(v,a==='stageYes');break;
 case 'nudgeDue':await nudgeDue(v);break;
 case 'forgiveMiss':await forgiveMiss(v);break;
 case 'exportScore':exportScore(v);break;
 case 'undoMove':await undoCalendarMove();break;
 case 'dismissPeek':hideNavigator();break;
 case 'threadAlerts':localStorage.setItem('cue.alerts2.'+actor,detailed()?'off':'on');document.querySelector('[data-act=threadAlerts]')?.setAttribute('aria-pressed',detailed());refreshLive();break;
 case 'threadMedia':threadAssets(v,true);break;
 case 'threadResources':threadAssets(v,false);break;
 case 'employee':employeeProfile(v);break;
 case 'directory':modal('Employee profiles',db.people.filter(n=>managesPerson(n)&&(scopeAllowed('people')||n===actor)).map(n=>btn(E(n)+'<small>'+E(staffRole(n))+'</small>','employee:'+n,'scorePerson')).join(''));break;
 case 'visibility':visibilitySettings();break;
 case 'scores':{const top=scrollY;scoreMode=v;render();window.scrollTo(0,top);break}
 case 'taskScope':{
  if(v==='Studio'&&projectScope!==v&&localStorage['default42/'+actor]){const [d,p]=JSON.parse(localStorage['default42/'+actor]);excludedTaskDepts.clear();taskHiddenProjects.clear();d.forEach(n=>excludedTaskDepts.add(n));p.forEach(n=>taskHiddenProjects.add(n))}
  studioExpanded=projectScope===v?!studioExpanded:true;projectScope=v;
  render();break
 }
 case 'taskDept':{const mobile=!!document.querySelector('.deskPop .deptOption');selectDept(excludedTaskDepts,v);document.querySelector('.deskPop')?.remove();render();if(mobile)deptMenu($('[data-act=taskDeptMenu]'));break}
 case 'taskDeptMenu':deptMenu($('[data-act=taskDeptMenu]'));break;
 case 'projectList':{const t=tget(v),anchor=document.querySelector('[data-act="projectList:'+CSS.escape(v)+'"]');pop(anchor,'Project tasks',projectTasks(t).map(c=>btn(E(c.title)+'<small>'+E(statusName(c))+'</small>','open:'+c.id,'pickRow projectPick')).join('')||'<p class="empty">No tasks yet.</p>');break}
 case 'projectPlan':case 'workspaceProject':selectedProject=v;projectPanel=a==='projectPlan'?'To plan':'Tasks';render();window.scrollTo(0,0);break;
 case 'projectIndex':selectedProject='';render();break;
 case 'branch':expandedProjectTasks.has(v)?expandedProjectTasks.delete(v):expandedProjectTasks.add(v);render();document.querySelector('[data-act="branch:'+CSS.escape(v)+'"]')?.focus({preventScroll:true});break;
 case 'workspaceTab':projectPanel=v;render();break;
 case 'projectThread':detail(v,'Thread');break;
 case 'projectGallery':detail(v,'Gallery');break;
 case 'projectAdd':capture(v);break;
 case 'gallerySlide':gallerySlide(v);break;
 case 'adjustScore':adjustScore(tget(v));break;
 case 'delegateFinal':{const t=tget(v);if(actor!==boss||!t||t.status==='Complete')break;if(await save(()=>{t.allowFinalize=!t.allowFinalize;db.messages.push({...msg(v,t.allowFinalize?'Supervisor may finalize':'Studio lead finalization required','Approval policy'),to:t.supervisor})})){detail(v);const section=$('.productionMore');if(section)section.open=true}break}
 default:return false
 }return true
}

function peopleSearch(){return '<input type="search" data-person-search aria-label="Filter names" placeholder="Filter names">'}
function resourceToggle(){return '<button type="button" aria-label="Channel resources" aria-pressed="'+(feedType==='Resources')+'" data-act="feed:'+(feedType==='Resources'?'Updates':'Resources')+'">'+I('link')+'</button>'}
let lastMove=null,calendarPeek='';
function rememberCalendarMove(id,before,after){const h=tget(id)?.deadlineHistory?.at(-1);lastMove={id,before,after,by:actor,attempt:h&&h.from===before.due&&h.to===after.due?h.id:null};render();note('Dates moved')}
async function undoCalendarMove(){
 const m=lastMove;if(m?.marker){const item=(db.markers||[]).find(x=>x.id===m.marker);if(!item||m.by!==actor||!canMoveMarker(item))return;if(item.date!==m.after.start||(item.end||item.date)!==m.after.due)return note('Event dates have changed');if(await save(()=>{item.date=m.before.start;item.end=m.before.due})){lastMove=null;render()}return}
 const t=m&&tget(m.id);if(!t||m.by!==actor||!canPlan(t))return;
 if(t.start!==m.after.start||t.due!==m.after.due){lastMove=null;render();return note('Dates have changed since this move')}
 if(await save(()=>{Object.assign(t,m.before);if(m.attempt)t.deadlineHistory=t.deadlineHistory.filter(h=>h.id!==m.attempt);db.messages.push(msg(t.id,'Calendar move undone','Schedule'))},render,true)){lastMove=null;render();note('Previous dates restored')}
}
function paintPeek(){
 document.querySelector('.calendarPeek')?.remove();if(!peekAnchor?.isConnected){calendarPeek='';return}if(page!=='Calendar'){calendarPeek='';return}const t=tget(calendarPeek);if(!t)return;
 const card=document.createElement('section');card.className='calendarPeek';card.setAttribute('aria-label','Task preview');card.innerHTML='<button data-act="dismissPeek" aria-label="Close preview">×</button><strong>'+E((work(t)&&t.due&&t.due<today()?'! ':'')+t.title)+'</strong><small>'+E(assigned(t).map(initials).join(' · ')||'Unassigned')+'</small>'+(localStorage.peekMode==='mini'?'':'<span class="peekState state'+statusSymbol(t)+'">'+I(statusSymbol(t))+E(statusName(t))+'</span><small style="color:'+col(t)+'">'+E(proj(t))+'</small><div>'+taskDepts(t).map(d=>'<abbr style="--tag:'+depColor(d)+'" aria-label="'+E(d)+'">'+E(deptInitials(d))+'</abbr>').join(' ')+assigned(t).map(initialsBadge).join(' ')+'</div><small>Start '+fmt(t.start)+' · Due '+fmt(t.due)+'</small>'+dueNudges(t)+(canPlan(t)?'':'<small>Your supervisor manages these dates.</small>')+btn('More','open:'+t.id,'tab'));document.body.append(card);positionNavigator(card)
}
function channelPicker(el){
 const p=pop(el,'Choose channel',channelNames().map(n=>'<button class="pickRow" data-channel="'+E(n)+'" aria-pressed="'+(n===feedTeam)+'"># '+E(channelLabel(n))+'</button>').join(''));
 p.onclick=e=>{const b=e.target.closest('[data-channel]');if(!b)return;p.remove();action('channel:'+b.dataset.channel)}
}
function calendarOptions(anchor,kind){
 const list=kind==='Show'?['Duration','Deadlines','Initials','Dots']:kind==='Color'?['Department','Project','Schedule']:['*',...taskDepartments().filter(Boolean),'~'];
 const area=scope==='Mine'?'mine':'calendar';
 const p=pop(anchor,kind,list.map((v,i)=>'<button class="pickRow" data-index="'+i+'" aria-pressed="'+(kind==='Show'?calStyle===v:kind==='Color'?colorBy===v:(v==='*'?!hiddenDepts[area].size:v==='~'?taskDepartments().every(d=>hiddenDepts[area].has(d)):!hiddenDepts[area].has(v)))+'">'+(kind==='Dept'?v==='*'||v==='~'?'':'<i class="depSwatch" style="background:'+depColor(v)+'"></i> ':'')+E(v==='*'?'All':v==='~'?'Clear all':v)+'</button>').join(''));
 p.onclick=e=>{const b=e.target.closest('[data-index]');if(!b)return;const v=list[Number(b.dataset.index)];if(kind==='Show')calStyle=v;else if(kind==='Color')colorBy=v;else{const set=hiddenDepts[area];selectDept(set,v)}p.remove();render();if(kind==='Dept')calendarOptions($('[data-act="calendarOptions:Dept"]'),kind)}
}
function threadAssets(id,media){
 const list=threadItems(id);modal(media?'Thread media':'Thread resources','<div class="assetPane" data-thread="'+E(id)+'">'+(media?channelGallery(list):conversationResources('',[],list)||'<p class="empty">Shared links, documents and pins appear here.</p>')+'</div>');const h=$('#modal .modalhead');h.querySelectorAll('button').forEach(b=>b.remove());h.insertAdjacentHTML('afterbegin',btn('Back','reply:'+id,'tab','left'))
}
function canRatePerson(n){return db.people.includes(n)&&n!==actor&&(actor===boss||staffRole(actor)!=='Worker'&&staffRole(n)==='Worker'&&managesPerson(n))}
function ratingRows(kind,target){return (db.performanceRatings||[]).filter(r=>r.kind===kind&&r.target===target).sort((a,b)=>a.time.localeCompare(b.time))}
function performanceBlock(kind,target){
 const rows=ratingRows(kind,target),last=rows.at(-1),allowed=kind==='project'?actor===boss:canRatePerson(target);
 const chart=rows.length?comparisonChart([{color:'#8b649a',tasks:rows.map(r=>({submitted:iso(new Date(r.time)),scoreOverride:r.value}))}]).replace('Average delivery score by submission date','Performance ratings by date'):'';
 return '<section class="ratingBlock"><div><b>Performance rating</b><strong>'+(last?last.value+'%':'—')+'</strong></div>'+ (last?'<small>'+E(last.by)+' · '+E(stamp(last.time))+'</small>':'')+chart+(allowed?btn(last?'Add rating':'Rate performance','rate:'+kind+'|'+target,'tab'):'')+'</section>'
}
function ratePerformance(key){
 const split=key.indexOf('|'),kind=key.slice(0,split),target=key.slice(split+1);
 if(kind==='project'?actor!==boss||!tget(target):kind!=='person'||!canRatePerson(target))return;
 modal('Performance rating','<form class="form" id="ratingForm"><b>'+E(kind==='project'?tget(target).title:target)+'</b><label>Rating (0–100)<input type="number" name="value" min="0" max="100" step="1" required></label><button class="primary">Save rating</button></form>');
 const form=$('#ratingForm');form.onsubmit=async e=>{e.preventDefault();const value=form.elements.namedItem('value').valueAsNumber;if(!Number.isInteger(value)||value<0||value>100)return;if(await save(()=>{(db.performanceRatings||=[]).push({id:uid(),kind,target,value,by:actor,time:new Date().toISOString()})})){if(kind==='person')employeeProfile(target);else detail(target)}}
}
function completionLine(t){const percent=completion(t);return '<div class="completionLine"><progress max="100" value="'+percent+'" aria-label="Project completion"></progress><b>'+percent+'% complete</b></div>'}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;const [a,v]=b.dataset.act.split(':');
 if(a==='taskView'||a==='chooseChannel'||a==='calendarOptions'){e.stopImmediatePropagation();if(a==='taskView')viewMenu(v,b);else if(a==='chooseChannel')channelPicker(b);else calendarOptions(b,v);return}
 if(page==='Calendar'&&!dialogBox.open&&a==='open'&&(b.matches('.agenda,.durationBar,.rowOpen'))){e.stopImmediatePropagation();hideNavigator();detail(v)}
},true);
let heldTask='',heldUntil=0;
document.addEventListener('pointerdown',e=>{
 const b=e.target.closest('.rowOpen,.treeTask,.project');if(!b||e.button!==0||b.closest('.weeklyTask'))return;const t=tget(b.dataset.act?.slice(5));if(!t)return;
 const x=e.clientX,y=e.clientY,clear=()=>{clearTimeout(timer);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',clear);window.removeEventListener('pointercancel',clear)},move=ev=>{if(Math.hypot(ev.clientX-x,ev.clientY-y)>8)clear()};
 const timer=setTimeout(()=>{clear();heldTask=b.dataset.act;heldUntil=Date.now()+2000;window.addEventListener('pointerup',()=>heldUntil=Date.now()+450,{once:true});pop(b,'Task name','<strong>'+E(t.title)+'</strong>')},500);window.addEventListener('pointermove',move);window.addEventListener('pointerup',clear);window.addEventListener('pointercancel',clear)
});
window.addEventListener('click',e=>{if(heldTask&&heldUntil>Date.now()&&e.target.closest('[data-act]')?.dataset.act===heldTask){e.preventDefault();e.stopImmediatePropagation();heldTask=''}},true);

function trackDeadlineChanges(previous,next){
 const before=new Map(previous.tasks.map(t=>[t.id,t])),date=today();
 for(const t of next.tasks){
  const old=before.get(t.id);
  if(!old||!old.due||old.due===t.due||!work(old)||old.due>=date||(t.due&&t.due<old.due))continue;
  const previousAttempt=old.deadlineHistory?.at(-1);
  if(previousAttempt&&previousAttempt.to===old.due&&previousAttempt.date>old.due)continue;
  (t.deadlineHistory||=[]).push({id:uid(),from:old.due,to:t.due||'',date,by:actor,score:attemptScore(date,old.due)})
 }
}
function dueNudges(t){
 if(!t.due||!manages(t)||!work(t))return '';
 return '<div class="dueNudges"><small>Due date</small>'+btn('−1 day','nudgeDue:'+t.id+'|-1','tab')+btn('+1 day','nudgeDue:'+t.id+'|1','tab')+'</div>'
}
async function nudgeDue(value){
 const [id,step]=value.split('|'),t=tget(id);
 if(!t||!manages(t)||!t.due||!work(t)||!['1','-1'].includes(step))return;
 const before={start:t.start,due:t.due},due=add(t.due,Number(step));
 if(t.start&&due<t.start)return note('Due date must be on or after the start date');
 if(await save(()=>{t.due=due;db.messages.push(msg(id,'Changed due date from '+fmt(before.due)+' to '+fmt(due),'Schedule'))})){
  rememberCalendarMove(id,before,{start:t.start,due});if(dialogBox.open)detail(id)
 }
}
function deadlineDetails(t){
 const history=t.deadlineHistory||[];
 return dueNudges(t)+(history.length?'<details class="deadlineDetails"><summary>Deadline history · '+history.length+'</summary>'+history.map(h=>'<div><b>'+fmt(h.from)+' · '+h.score+'%</b><small>'+E(h.by)+' changed the deadline on '+fmt(h.date)+(h.to?' to '+fmt(h.to):' to unscheduled')+'</small>'+(h.forgivenBy?'<small>Forgiven by '+E(h.forgivenBy)+'</small>':manages(t)?btn('Forgive penalty','forgiveMiss:'+t.id+'|'+h.id,'tab'):'')+'</div>').join('')+(t.submitted?'<p>Delivery '+attemptScore(t.submitted,t.deliveryDue||t.due)+'% · Average with counted attempts '+autoPoints(t)+'%</p>':'')+'</details>':'')
}
async function forgiveMiss(value){
 const [id,key]=value.split('|'),t=tget(id),h=t?.deadlineHistory?.find(a=>a.id===key);
 if(!h||!manages(t)||h.forgivenBy)return;
 if(await save(()=>{h.forgivenBy=actor;h.forgivenOn=today();db.messages.push(msg(id,'Forgave missed deadline of '+fmt(h.from),'Score adjustment'))}))detail(id)
}
function scoresXML(tasks){
 const str=v=>'<Cell><Data ss:Type="String">'+E(v)+'</Data></Cell>';
 const num=(v,formula)=>'<Cell'+(formula?' ss:Formula="'+E(formula)+'"':'')+'><Data ss:Type="Number">'+v+'</Data></Cell>';
 const date=v=>'<Cell ss:StyleID="date"><Data ss:Type="DateTime">'+E(v)+'T00:00:00.000</Data></Cell>';
 const columns=['Task','Assigned to','Attempt','Deadline','Scored on','Attempt score (%)','Counted score (%)','Manual override (%)','Final score (%)'];
 let rows='<Row>'+columns.map(str).join('')+'</Row>';
 for(const t of tasks){
  const attempts=[...(t.deadlineHistory||[]),{from:t.deliveryDue||t.due,date:t.submitted,final:true}];
  for(const [i,h] of attempts.entries()){
   const value=attemptScore(h.date,h.from);
   rows+='<Row>'+str(t.title)+str((t.finalAssignees||assigned(t)).join(', '))+str(h.final?'Delivery':h.forgivenBy?'Forgiven by '+h.forgivenBy:'Missed deadline')+date(h.from)+date(h.date)+num(value,'=IF(RC[-1]<RC[-2],110,MAX(0,100-10*(RC[-1]-RC[-2])))')+(h.forgivenBy?'<Cell/>':num(value,'=RC[-1]'));
   if(h.final)rows+=(t.scoreOverride==null?'<Cell/>':num(t.scoreOverride))+num(points(t),'=IF(ISNUMBER(RC[-1]),RC[-1],ROUND(AVERAGE(R['+(-i)+']C[-2]:RC[-2]),0))');
   rows+='</Row>'
  }
 }
 return '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="date"><NumberFormat ss:Format="yyyy-mm-dd"/></Style></Styles><Worksheet ss:Name="Delivery scores"><Table>'+rows+'</Table></Worksheet></Workbook>'
}
function exportScore(key){
 let tasks=mine();
 if(key==='Team'){
  if(!scopeAllowed('teams'))return;const depts=visibleTeams().filter(d=>!comparisonChoice.has(actor)||comparisonChoice.get(actor).has(d));
  tasks=db.tasks.filter(t=>t.parent&&taskDepts(t).some(d=>depts.includes(d)))
 }else if(key.startsWith('person|')){
  const n=key.slice(7);if(!managesPerson(n)||(n!==actor&&!scopeAllowed('people')))return;
  tasks=db.tasks.filter(t=>t.parent&&(t.finalAssignees||assigned(t)).includes(n))
 }
 const url=URL.createObjectURL(new Blob([scoresXML(tasks.filter(scored))],{type:'application/xml'})),a=document.createElement('a');
 a.href=url;a.download='Studio-Desk-delivery-scores.xml';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function showMarker(date){
 if(page!=='Calendar')return;
 const items=markers(date).filter(m=>!peekAnchor?.dataset.event||peekAnchor.dataset.event===m.id);if(!items.length)return;
 calendarPeek='';document.querySelector('.calendarPeek')?.remove();
 const card=document.createElement('section');card.className='calendarPeek';card.setAttribute('aria-label','Calendar event preview');
 card.innerHTML='<button data-act="dismissPeek" aria-label="Close preview">×</button><small>'+fmt(date,{weekday:'long',month:'short',day:'numeric'})+'</small>'+items.map(m=>'<strong>'+E(m.title)+'</strong><small>'+E(m.kind)+' · '+fmt(m.date)+(m.end&&m.end!==m.date?' – '+fmt(m.end):'')+(m.by?' · '+E(m.by):'')+'</small><small>'+E(canMoveMarker(m)?(m.kind==='Milestone'?'Drag to move this milestone':'Drag to move · pull either end to resize'):'The event creator or a supervisor can move this event.')+'</small>').join('');
 document.body.append(card);positionNavigator(card)
}
document.addEventListener('pointerover',e=>{
 if(page!=='Calendar'||peekPinned||calendarDragging||e.pointerType!=='mouse'||e.buttons||dialogBox.open)return;
 const el=e.target.closest('.durationBar,.agenda[data-task],[data-marker-date]');
 if(!el||el.contains(e.relatedTarget))return;
 peekAnchor=el;if(el.dataset.markerDate)showMarker(el.dataset.markerDate);
 else if(el.dataset.task!==calendarPeek){calendarPeek=el.dataset.task;paintPeek()}
});
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-marker-date]');if(!el||page!=='Calendar')return;
 e.stopImmediatePropagation();peekAnchor=el;peekPinned=true;showMarker(el.dataset.markerDate)
},true);
