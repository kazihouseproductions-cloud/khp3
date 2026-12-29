const palette=['#9d70b5','#4a9d91','#d38658','#647fbb','#c4798c','#aa963b','#5c9770','#9780c6'];
const taskDepts=t=>Array.isArray(t.departments)?t.departments:(t.team?[t.team]:[]);
function depColor(d){if(!d)return '#8c9290';const saved=db.departmentColors?.[d];if(/^#[0-9a-f]{6}$/i.test(saved))return saved;return palette[Math.max(0,departments().indexOf(d))%palette.length]}
function deptChips(t,dots=false){return taskDepts(t).map(d=>'<span class="deptChip" style="color:'+deptInk(d)+'" title="'+E(d)+'">'+E(deptSymbol(d)+' '+d)+'</span>').join('')}
function depChecks(t){return departments().map(d=>'<label class="checkLine"><input type="checkbox" name="dep" value="'+E(d)+'" '+(taskDepts(t).includes(d)?'checked':'')+'><i style="background:'+depColor(d)+'"></i>'+E(d)+'</label>').join('')}
function inlineFact(t,k,value){
 if(k==='Time remaining'||k==='Schedule')return '<b class="'+(k==='Time remaining'&&parseFloat(value)<0?'negativeTime':'')+'">'+E(value)+'</b>';
 const dates=k==='Due date'||k==='Start date',request=dates&&!canPlan(t)&&worksOn(t);
 const editable=canPlan(t);
 let input='';
 if(request)input='<label>Requested due date<input type="date" name="due" required value="'+E(t.dateRequest?.due||t.due||today())+'"></label><label>Reason<input name="reason"></label>';
 else if(dates)input='<label>Start<input type="date" name="start" value="'+E(t.start||'')+'"></label><label>Due<input type="date" name="due" value="'+E(t.due||'')+'"></label>';
 else if(k==='Assigned to')input=peoplePicker(t)+peopleSearch();
 else if(k==='Department')input=depChecks(t);
 else if(k==='Supervisor')input='<fieldset class="peoplePick"><legend>Supervisor</legend>'+db.people.map(n=>'<label><input type="radio" name="value" value="'+E(n)+'" '+(n===t.supervisor?'checked':'')+'><span>'+E(n)+'</span></label>').join('')+'</fieldset>'+peopleSearch();
 else if(k==='Priority')input='<select name="value">'+opts(['High','Normal','Low'],value)+'</select>';
 else if(k==='Estimated work')input='<label>Hours for this item<input type="number" min="0" step="any" name="value" value="'+(Number(t.hours)||0)+'"></label>';
 else if(k==='Description')input='<textarea name="value" rows="3">'+E(t.caption)+'</textarea>';
 else if(k==='Name')input='<input name="value" required maxlength="160" value="'+E(t.title)+'">';
 return '<details class="inlineEdit '+(k==='Estimated work'?'effortDetail':'')+'"><summary>'+(k==='Department'&&taskDepts(t).length?deptChips(t):E(value||'Set '+k.toLowerCase()))+'</summary>'+(editable||request?'<form class="inlineForm" data-edit="'+E(k)+'" data-id="'+E(t.id)+'">'+input+'<button class="primary">'+(request?'Request due date':'Save')+'</button></form>':'<small>You don’t have authority to edit this field.</small>')+'</details>';
}
document.addEventListener('submit',async e=>{
 const f=e.target;if(!f.matches('.inlineForm'))return;e.preventDefault();const t=tget(f.dataset.id),k=f.dataset.edit,can=canPlan(t),date=k==='Due date'||k==='Start date',request=date&&!can&&worksOn(t);
 if(!can&&!request)return note('You don’t have authority to edit this field.');
 const data=new FormData(f),v=String(data.get('value')||'').trim(),due=data.get('due'),start=request?t.start:data.get('start');
 if(date&&due&&start&&due<start)return note('Due date must be on or after the start date.');
 if(request&&due===t.due)return note('Choose a different due date.');
 const previousDates=date&&!request&&page==='Calendar'?{start:t.start,due:t.due}:null;
 if(k==='Name'&&!v)return note('Enter a name.');
 if(await save(()=>{
 if(request){t.dateRequest={by:actor,due,reason:String(data.get('reason')||'').trim()};db.messages.push({...msg(t.id,'Requested '+fmt(due)+(t.dateRequest.reason?' · '+t.dateRequest.reason:''),'Date request'),to:t.supervisor});return}
 if(date){t.start=start||due;t.due=due||start}
 if(k==='Name')t.title=v;if(k==='Description')t.caption=v;if(k==='Priority')t.priority=['High','Normal','Low'].indexOf(v)+1;if(k==='Estimated work')t.hours=Number(v)||0;if(k==='Supervisor')t.supervisor=v;
 if(k==='Assigned to'){t.assignees=selectedPeople(f);t.owner=t.assignees[0]||''}
 if(k==='Department'){const old=t.team;t.departments=data.getAll('dep');t.team=t.departments.includes(old)?old:t.departments[0]||'';if(t.team!==old&&t.supervisor===leadFor(old))t.supervisor=leadFor(t.team)}
 db.messages.push(msg(t.id,'Updated '+k.toLowerCase()+'.','Planning'))
 })){f.closest('.deskPop')?.remove();if(previousDates&&(previousDates.start!==t.start||previousDates.due!==t.due))rememberCalendarMove(t.id,previousDates,{start:t.start,due:t.due});if($('#modal .taskSurface'))detail(current||t.id,detailTab);note(request?'Date request sent':'Saved')}
});
const hiddenDepts={work:new Set(),calendar:new Set(),mine:new Set()};
const matchesDep=(t,area)=>matchesSetDept(t,hiddenDepts[area]);
function deptFilter(area){return '<details class="depFilter"><summary>Dept'+(hiddenDepts[area].size?' · filtered':'')+'</summary><div>'+[...departments(),''].map(d=>'<label class="checkLine"><input type="checkbox" data-filter-dep="'+area+'" value="'+E(d)+'" '+(hiddenDepts[area].has(d)?'':'checked')+'><i style="background:'+depColor(d)+'"></i>'+E(d||'No department')+'</label>').join('')+'</div></details>'}
document.addEventListener('change',e=>{const area=e.target.dataset.filterDep;if(!area)return;const set=hiddenDepts[area];e.target.checked?set.delete(e.target.value):set.add(e.target.value);render();const el=document.querySelector('[data-filter-dep="'+area+'"]');if(el)el.closest('details').open=true});
function workload(){const tasks=db.tasks.filter(t=>t.parent&&t.status!=='Complete'&&matchesDep(t,'work')&&(teamFilter==='All team members'||assigned(t).includes(teamFilter))).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title));
 return '<div class="sectionhead"><h2>Team workload</h2>'+viewEye('Team')+'</div><div class="viewFilters">'+deptFilter('work')+'<select aria-label="Team member" id="teamLoad">'+opts(['All team members',...db.people],teamFilter)+'</select>'+(db.people.includes(teamFilter)&&teamFilter!==actor?btn('Message','dm:'+teamFilter,'tab','chat'):'')+'</div>'+grp('Assignments',tasks,'team')+(tasks.length?'':'<p class="empty">No matching assignments.</p>')}
let calStyle='Duration',colorBy='Department',dayPanel='',cancelDrag=null;
const calScopes=()=>staffRole(actor)==='Worker'?(calendarBoard?.actor===actor?['Mine','Board']:['Mine']):['Mine','Studio'];
function calendarTasks(){if(!calScopes().includes(scope))scope='Mine';return (scope==='Studio'?db.tasks.filter(t=>t.parent):scope==='Board'?db.tasks.filter(t=>t.parent&&(calendarBoard.d?taskDepts(t).includes(calendarBoard.d):root(t).id===calendarBoard.id)):mine()).filter(t=>scope==='Mine'?t.status!=='Complete'&&!hiddenCalendars.has(t.calendarId||''):matchesDep(t,scope==='Mine'?'mine':'calendar')&&!calHiddenProjects.has(root(t).id)&&!hiddenCalendars.has(t.calendarId||''))}
function calendarColor(t){if(colorBy==='Project')return col(t);if(colorBy==='Schedule')return timing(t)[1];return depColor(taskDepts(t).find(d=>!hiddenDepts[scope==='Mine'?'mine':'calendar'].has(d)))}
let mineFiltersOpen=false;document.addEventListener('toggle',e=>{if(e.target.matches?.('.mineFilters')&&e.target.isConnected)mineFiltersOpen=e.target.open},true);
function calendarFilters(){return calendarTools35()+stripFilters()+'<div class="viewFilters">'+btn(localStorage.peekMode==='mini'?'Hover · Person':'Hover · Details','peekMode','tab')+btn(I('eye')+' '+E(calStyle),'calendarOptions:Show','tab')+btn('Color by '+E(colorBy),'calendarOptions:Color','tab')+btn('Reset','resetScope:Calendar','textbtn')+(calendarBoard?btn('Back','backBoard','tab','left'):'')+'</div>'+calendarLegend()}
function calendarBadge(t){return '<i class="calDot" style="background:'+calendarColor(t)+'"></i>'}
function markers(d){return (db.markers||[]).filter(m=>!hiddenCalendars.has(m.calendarId||'')&&m.date<=d&&(m.kind==='Milestone'?m.date:m.end||m.date)>=d)}
function markerLabels(d){return markers(d).map(m=>'<button class="markerLabel" data-event="'+E(m.id)+'" data-marker-date="'+d+'">'+(m.kind==='Holiday'?'☀':'◆')+' '+E(m.title)+'</button>').join('')}
function calendarDayEditor(){return ''}
function bindCalendarTools(){
 const cs=$('#calStyle'),cb=$('#colorBy');if(cs)cs.onchange=()=>{calStyle=cs.value;render()};if(cb)cb.onchange=()=>{colorBy=cb.value;render()};
 const form=$('#markerForm');if(form)form.onsubmit=async e=>{e.preventDefault();const title=form.elements.namedItem('title').value.trim();if(title)await save(()=>{(db.markers||=[]).push({id:uid(),title,kind:form.kind.value,date:dayPanel,by:actor})})};
 document.querySelectorAll('.monthDate,.calrow>strong,.week .day').forEach(el=>{let timer,x,y;
 function end(){clearTimeout(timer)}
 el.onpointerdown=e=>{x=e.clientX;y=e.clientY;timer=setTimeout(()=>{if(!el.isConnected)return;const d=el.dataset.date||el.parentElement.dataset.date||el.dataset.act.split(':')[1];showDay(d)},480)};
 el.onpointermove=e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>8)end()};el.onpointerup=el.onpointercancel=el.onpointerleave=end;el.oncontextmenu=e=>e.preventDefault()})
}
function showDay(d){const el=document.querySelector('.monthDate[data-date="'+d+'"],.calrow[data-date="'+d+'"] strong,[data-act="day:'+d+'"]');chosen=d;quickAdd(el,d)}
window.addEventListener('blur',()=>cancelDrag?.());window.addEventListener('pagehide',()=>cancelDrag?.());document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDrag?.()});
document.addEventListener('click',e=>{
 const anchor=e.target.closest('.minimalRow [data-act^="schedule:"],.inlineEdit>summary,.inlineStatus>summary,.planDisclosure>summary');if(!anchor)return;
 e.preventDefault();e.stopImmediatePropagation();
 let content,label=anchor.textContent.trim();
 if(anchor.matches('[data-act]')){const t=tget(anchor.dataset.act.slice(9)),tmp=document.createElement('div');tmp.innerHTML=inlineFact(t,'Due date',fmt(t.due));content=tmp.querySelector('summary').nextElementSibling.outerHTML;label='Schedule'}
 else content=Array.from(anchor.parentElement.children).slice(1).map(el=>el.outerHTML).join('');
 const panel=pop(anchor,label,content);panel.classList.add('fieldDropdown');
 const search=panel.querySelector('[data-person-search]');if(search)panel.classList.add('peopleDropdown');const fieldForm=panel.querySelector('.inlineForm');if(fieldForm&&['Assigned to','Supervisor','Department'].includes(fieldForm.dataset.edit)){fieldForm.classList.add('instantField');fieldForm.onchange=e=>{if(e.target.matches('input[type=checkbox],input[type=radio]'))fieldForm.requestSubmit()};fieldForm.onclick=e=>{if(e.target.matches('input[type=radio]')&&e.target.defaultChecked)pClose()};function pClose(){panel.remove()}}if(search)search.oninput=()=>panel.querySelectorAll('.peoplePick label').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(search.value.trim().toLowerCase()));
 const dates=panel.querySelectorAll('input[type=date]');if(dates.length)miniCalendar(panel,dates,panel.querySelector('form')?.dataset.edit==='Start date'?'start':'due');
 if(anchor.parentElement.matches('.inlineStatus'))panel.addEventListener('click',e=>{if(e.target.closest('[data-act]'))queueMicrotask(()=>panel.remove())});
},true);
document.addEventListener('submit',async e=>{
 const f=e.target;if(!f.matches('.inlinePlan'))return;e.preventDefault();const t=tget(f.dataset.id);if(!t||!canPlan(t))return;
 let values;try{values=readPlan(f)}catch(err){return note(err.message)}
 if(!canPlan(t)){values.owner=t.owner;values.assignees=assigned(t);values.supervisor=t.supervisor}
 if(values.team!==t.team)values.departments=[values.team,...taskDepts(t).filter(d=>d!==t.team&&d!==values.team)].filter(Boolean);
 if(await save(()=>{Object.assign(t,values);db.messages.push(msg(t.id,'Updated the plan.','Planning'))})){f.closest('.deskPop')?.remove();note('Plan saved')}
});

function miniCalendar(panel,dates,field,compact=false){
 let expanded=!compact
 const first=dates[0],last=dates[dates.length-1],pair=first!==last;
 let selected=pair&&last.name===field?last:first;
 let month=(selected.value||first.value||last.value||today()).slice(0,7)+'-01';
 const grid=document.createElement('div');grid.className='rangePicker'+(compact?' compact64':'');
 first.closest('label').before(grid);
 for(const input of dates){input.closest('label').hidden=true;input.type='hidden'}
 const floating=compact&&panel?.id==='capture'
 let popup,anchor,cleanup
 if(floating){
  anchor=document.createElement('div');anchor.className='rangeEndpoints'
  popup=document.createElement('div');popup.className='datePopup65';popup.hidden=true
  if(popup.showPopover)popup.popover='manual'
  grid.append(anchor,popup)
 }
 function place(){
  if(!grid.isConnected){cleanup?.();return}
  const rect=anchor.getBoundingClientRect(),above=rect.top-14,below=innerHeight-rect.bottom-14
  const height=popup.scrollHeight+2,up=below<height&&above>below
  popup.style.maxHeight=Math.max(0,up?above:below)+'px'
  popup.style.top=(up?rect.top-popup.offsetHeight-6:rect.bottom+6)+'px'
  popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-popup.offsetWidth-8))+'px'
 }
 function closeDates(restore){
  expanded=false;draw()
  if(restore)anchor.querySelector('[data-endpoint="'+selected.name+'"]')?.focus({preventScroll:true})
 }
 function renderFloating(chips,calendar){
  anchor.innerHTML=chips
  if(!expanded){cleanup?.();return}
  popup.innerHTML=calendar
  if(popup.hidden){
   popup.hidden=false;popup.showPopover?.()
   const controller=new AbortController(),options={capture:true,signal:controller.signal}
   const outside=e=>{if(!grid.contains(e.target))closeDates(false)}
   document.addEventListener('pointerdown',outside,options)
   document.addEventListener('focusin',outside,options)
   document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeDates(true)}
   },options)
   window.addEventListener('resize',place,options)
   document.addEventListener('scroll',place,options)
   const observer=new MutationObserver(()=>{if(!grid.isConnected)cleanup?.()})
   observer.observe(document.body,{childList:true,subtree:true})
   cleanup=()=>{
    controller.abort();observer.disconnect()
    if(popup.isConnected)popup.hidePopover?.()
    popup.hidden=true;cleanup=null
   }
  }
  place()
 }
 function draw(){
  grid.classList.toggle('closed64',!expanded)
  const chips=(pair?[first,last]:[last]).map(input=>'<button type="button" data-endpoint="'+input.name+'" aria-pressed="'+(expanded&&input===selected)+'"><small>'+(pair&&input===first?'Start':'Due')+'</small><b>'+E(input.value?fmt(input.value):'Choose date')+'</b></button>').join('');
  const current=dt(month),count=new Date(current.getFullYear(),current.getMonth()+1,0).getDate();
  const days=Array.from({length:count},(_,i)=>{const d=add(month,i),edge=d===first.value||d===last.value,t=d===today();return '<button type="button" data-day="'+d+'" class="'+(edge?'endpoint '+(pair&&first.value&&last.value&&first.value!==last.value?(d===first.value?'start64 ':'end64 '):''):pair&&first.value&&d>first.value&&d<last.value?'between ':'')+(t?'isToday':'')+'" aria-label="'+E(fmt(d,{month:'long',day:'numeric',year:'numeric'})+(t?', today':''))+'" '+(t?'aria-current="date"':'')+'>'+String(i+1)+'</button>'}).join('');
  const calendar='<div class="rangeMonth"><button type="button" data-step="-1" aria-label="Previous month">‹</button><b>'+E(fmt(month,{month:'long',year:'numeric'}))+'</b><button type="button" data-today>Today</button><button type="button" data-step="1" aria-label="Next month">›</button></div><div class="rangeDays">'+['S','M','T','W','T','F','S'].map(d=>'<small>'+d+'</small>').join('')+'<i></i>'.repeat(current.getDay())+days+'</div>'+(compact?'<div class="dateActions64"><button type="button" data-clear64>Clear dates</button><button type="button" data-done64>Done</button></div>':'')
  if(floating)renderFloating(chips,calendar)
  else grid.innerHTML='<div class="rangeEndpoints">'+chips+'</div>'+calendar
 }
 function notify64(input){if(compact)input.dispatchEvent(new Event('change',{bubbles:true}))}
 let drag=null, ignoreClickUntil=0;
 grid.onpointerdown=e=>{
  const edge=e.target.closest('.rangeDays .endpoint');if(!edge||!pair||e.button!==0)return;
  const input=first.value===last.value?selected:edge.dataset.day===first.value?first:last;
  drag={input,x:e.clientX,y:e.clientY,old:input.value,moved:false,id:e.pointerId}
 };
 grid.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
  grid.setPointerCapture(e.pointerId);drag.moved=true;
  const day=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-day]')?.dataset.day;
  if(day&&(drag.input===first?(!last.value||day<=last.value):(!first.value||day>=first.value))){drag.input.value=day;selected=drag.input;draw()}
 };
 grid.onpointercancel=e=>{if(drag){drag.input.value=drag.old;drag=null;draw()}};
 grid.onpointerup=e=>{if(drag?.moved){ignoreClickUntil=Date.now()+400;notify64(drag.input)}drag=null};
 grid.onclick=e=>{if(Date.now()<ignoreClickUntil)return;const b=e.target.closest('button');if(!b)return;
  if(floating&&b.hasAttribute('data-done64'))return closeDates(true)
  if(b.hasAttribute('data-done64'))expanded=false
  else if(b.hasAttribute('data-clear64')){first.value=last.value='';notify64(first);notify64(last);selected=first}
  else if(b.dataset.endpoint){const next=Array.from(dates).find(el=>el.name===b.dataset.endpoint);expanded=true;selected=next;month=(selected.value||first.value||last.value||today()).slice(0,7)+'-01'}
  else if(b.hasAttribute('data-today'))month=today().slice(0,7)+'-01';
  else if(b.dataset.step){const d=dt(month);d.setMonth(d.getMonth()+Number(b.dataset.step));month=iso(d)}
  else if(b.dataset.day){const day=b.dataset.day;if(!pair){last.value=day}else if(selected===first){first.value=day;if((!compact&&!last.value)||(last.value&&last.value<day))last.value=day;selected=last}else{last.value=day;if((!compact&&!first.value)||(first.value&&day<first.value))first.value=day;selected=first}
   notify64(first);notify64(last)}
  draw()
 };draw();return draw
}
document.addEventListener('toggle',e=>{
 const f=e.target.open&&e.target.querySelector?.('form.inlinePlan')
 if(f&&!f.querySelector('.rangePicker'))miniCalendar(f,[f.begin,f.end],'begin',true)
},true)
