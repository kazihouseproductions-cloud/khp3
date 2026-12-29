// Employee dashboards use the original delivery credit and the work calendar.
const dashboardAccess=n=>db.people.includes(n)&&(n===actor||actor===boss||(staffRole(actor)!=='Worker'&&scopeAllowed('people')&&managesPerson(n)));
const deliveryDate=t=>(t.submitted||t.completed||'').slice(0,10);
function monthlyOutput(person,tasks,month){
 const stagesMap=new Map(),levels=new Map(),credits=[];
 for(const t of tasks){
  if(!t.parent||t.status!=='Complete'||!deliveryDate(t).startsWith(month)||!(+t.seconds>0))continue;
  const members=t.deliveryStageOwner?[t.deliveryStageOwner]:t.finalAssignees?.length?t.finalAssignees:assigned(t);
  if(!members.includes(person))continue;
  const seconds=t.seconds/members.length,stage=t.deliveryStage||t.stage||t.taskType||'No stage',level=String(t.deliveryLevel??t.level??'').replace(/^L/i,'');
  const k=/^[1-4]$/.test(level)?'L'+level:'No level';
  stagesMap.set(stage,(stagesMap.get(stage)||0)+seconds);
  levels.set(k,(levels.get(k)||0)+seconds);
  credits.push({t,seconds,stage,level:k})
 }
 return {total:credits.reduce((sum,c)=>sum+c.seconds,0),credits,stagesMap,levels}
}
function dashShifts(person,month){
 const days=new Map();
 for(const [key,s] of Object.entries(db.shifts||{})){
  let ref;try{ref=JSON.parse(key)}catch{continue}
  if(!Array.isArray(ref)||ref[1]!==person||!ref[2]?.startsWith(month))continue;
  const [d,,day]=ref;
  if(!days.has(day))days.set(day,[]);
  days.get(day).push({d,...s})
 }
 return days
}
function dashGraphPoint(ts,label){
 const ids=ts.filter(t=>t.id).map(t=>t.id);
 return (ids.length?' tabindex="0" role="button" data-dash-point="'+E(JSON.stringify(ids))+'" aria-label="'+E(label)+'"':'')+'><title>'+E(label)+'</title>'
}
function dashPointOpen(dot){
 const jobs=JSON.parse(dot.dataset.dashPoint).map(tget).filter(Boolean);
 if(jobs.length===1)return action('open:'+jobs[0].id);
 if(jobs.length)pop(dot,'Deliveries',jobs.map(t=>btn(E(t.title)+' · '+points(t)+'%','open:'+t.id,'navitem')).join(''))
}
const sec35=v=>Number(v.toFixed(2))+' s';
function dashOutput(data){
 const {total,credits,stagesMap,levels}=data;
 function bars(groups){return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>'<div class="ds35bar"><span>'+E(stages().find(s=>s.key===key)?.name||key)+'</span><progress max="'+total+'" value="'+value+'"></progress><b>'+sec35(value)+'</b></div>').join('')}
 return '<h3>Video delivered</h3><strong>'+sec35(total)+'</strong>'+(total>=60?' · '+Number((total/60).toFixed(2))+' min':'')+(credits.length?'<h4>By stage</h4>'+bars(stagesMap)+'<h4>By level</h4>'+bars(levels)+'<details><summary>Credited tasks · '+credits.length+'</summary>'+credits.map(c=>btn(E(c.t.title)+' · '+E(c.level)+' · '+sec35(c.seconds),'open:'+c.t.id,'navitem')).join('')+'</details><small>Shared durations are split equally unless a stage owner is recorded.</small>':'<p>No completed tasks with video duration this month.</p>')
}
function dashboard35(n,month=today().slice(0,7),side=false){
 if(!dashboardAccess(n))return '<p>Only this person and their supervisors can view their dashboard.</p>';
 const info=employeeData(n),jobs=db.tasks.filter(t=>t.parent&&(t.status==='Complete'&&t.finalAssignees?.length?t.finalAssignees:assigned(t)).includes(n));
 const open=jobs.filter(t=>t.status!=='Complete').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')),delivered=jobs.filter(t=>t.status==='Complete'&&deliveryDate(t).startsWith(month)).sort((a,b)=>deliveryDate(b).localeCompare(deliveryDate(a))),rated=delivered.filter(scored);
 const output=monthlyOutput(n,db.tasks,month),shifts=dashShifts(n,month),absent=[...shifts].filter(([,sh])=>sh.some(s=>s.absent)).length;
 const first=month+'-01',days=new Date(+month.slice(0,4),+month.slice(5),0).getDate(),dates=Array.from({length:days},(_,i)=>add(first,i));
 const department=departments().filter(d=>teamMembers(d).includes(n)).join(' · ');
 const tasks=arr=>arr.map(t=>row(t,'My Dashboard')).join('')||'<p>No tasks here.</p>';
 const cal=dates.map((d,i)=>{
  const due=jobs.filter(t=>t.due===d),entries=shifts.get(d)||[],hint=due.map(t=>t.title).concat(entries.map(s=>s.d+' · '+(s.absent?'Absent':shiftLabel(s.start)+' – '+shiftLabel(s.end)))).join('\n');
  return '<button type="button" data-dash-date="'+d+'" title="'+E(hint||fmt(d))+'" '+(!i?'style="grid-column:'+((dt(d).getDay()+6)%7+1)+'"':'')+' class="'+(d===today()?'now ':'')+(due.length?'due ':'')+(entries.some(s=>s.absent)?'absent':entries.length?'shift':'')+'" '+(hint?'':'disabled')+'>'+(i+1)+'</button>'
 }).join('');
 return '<div class="dash35 '+(side?'dashSide35':'')+'" data-dash-name="'+E(n)+'" data-dash-month="'+month+'"><div class="ds35top">'+portrait(n)+'<div><h2>'+E(n)+'</h2><small>'+E([info.position||staffRole(n),department].filter(Boolean).join(' · '))+'</small></div><div class="ds35month">'+btn('‹','dashMove:-1','tab')+'<b>'+fmt(first,{month:'short',year:'numeric'})+'</b>'+btn('›','dashMove:1','tab')+'</div></div>'+
 (info.bio?'<p>'+E(info.bio)+'</p>':'')+'<div class="ds35links">'+btn('Edit profile','personEdit:'+n,'tab')+(n===actor?btn('My score','nav:My score','tab'):btn('Performance','employee:'+n,'tab'))+(actor===boss?btn('Salary','salaryAccess:'+n,'tab'):'')+'</div>'+
 '<div class="ds35grid"><section class="panel pad"><h3>Delivery score</h3><strong>'+average(rated)+'</strong><small>'+delivered.length+' completed · '+rated.length+' scored</small>'+comparisonChart([{name:n,tasks:rated,color:'#49795a'}])+'</section>'+
 '<section class="panel pad">'+dashOutput(output)+'</section>'+
 '<section class="panel pad"><h3>Calendar</h3><div class="ds35cal">'+[...'MTWTFSS'].map(s=>'<b>'+s+'</b>').join('')+cal+'</div><small>• Due dates · Green shifts · Red absences</small><div class="ds35day"></div><h4>Attendance</h4><p>'+(shifts.size?shifts.size+' recorded days · '+absent+' marked absent':'No work calendar entries this month.')+'</p>'+E(info.hours||'')+'</section>'+
 '<section class="panel ds35tasks"><div class="sectionhead"><h3>Tasks</h3>'+viewEye('My Dashboard')+'</div><div class="tabs">'+btn('Open · '+open.length,'dashTasks:open','tab sel')+btn('Delivered · '+delivered.length,'dashTasks:done','tab')+'</div><div data-dash-list="open">'+tasks(open)+'</div><div data-dash-list="done" hidden>'+tasks(delivered)+'</div></section></div></div>'
}
let myDashMonth='';
function staffProfile(n){
 if(!dashboardAccess(n))return note('Only this person and their supervisors can view their dashboard.');
 current='';modal('Profile',dashboard35(n,undefined,true))
}
function dashAction35(a,v){
 const root35=document.querySelector('dialog[open] .dash35')||document.querySelector('#view .dash35');
 if(!root35||!dashboardAccess(root35.dataset.dashName))return;
 if(a==='dashMove'){
  const date=dt(root35.dataset.dashMonth+'-01');date.setMonth(date.getMonth()+Number(v));
  const month=iso(date).slice(0,7),side=root35.classList.contains('dashSide35');
  if(!side)myDashMonth=month;
  root35.outerHTML=dashboard35(root35.dataset.dashName,month,side)
 }else{
  root35.querySelectorAll('[data-dash-list]').forEach(el=>el.hidden=el.dataset.dashList!==v);
  root35.querySelectorAll('[data-act^="dashTasks:"]').forEach(el=>el.classList.toggle('sel',el.dataset.act==='dashTasks:'+v))
 }
}
document.addEventListener('click',e=>{
 const day=e.target.closest('[data-dash-date]');if(!day)return;
 const root35=day.closest('.dash35'),person=root35.dataset.dashName,d=day.dataset.dashDate;
 if(!dashboardAccess(person))return;
 root35.querySelectorAll('[data-dash-date]').forEach(el=>el.classList.toggle('picked',el===day));
 const shifts=dashShifts(person,d.slice(0,7)).get(d)||[];
 root35.querySelector('.ds35day').innerHTML='<h4>'+fmt(d)+'</h4>'+shifts.map(s=>'<p>'+E(s.d)+' · '+(s.absent?'Absent':shiftLabel(s.start)+' – '+shiftLabel(s.end))+'</p>').join('')+db.tasks.filter(t=>t.parent&&t.due===d&&(t.status==='Complete'&&t.finalAssignees?.length?t.finalAssignees:assigned(t)).includes(person)).map(t=>btn(E(t.title),'open:'+t.id,'navitem')).join('')
});
document.addEventListener('keydown',e=>{if(e.target.matches('[data-dash-point]')&&['Enter',' '].includes(e.key)){e.preventDefault();dashPointOpen(e.target)}});
function onlyCalendar35(){
 const visible=filterState('Calendar','Calendars').items.filter(([k])=>!hiddenCalendars.has(k));
 return visible.length===1?visible[0][0]:''
}
function calendarTools35(){return '<div class="cal35">'+scopePicker('Calendar','Calendars')+btn('New calendar','newCalendar','tab','plus')+'</div>'}
