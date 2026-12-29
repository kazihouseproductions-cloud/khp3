let calendarMode='Month';
const monday=d=>add(d,-((dt(d).getDay()+6)%7));
const calendarModes=()=>'<div class="tabs"><button class="tab '+(localStorage.pictures49==='yes'?'sel':'')+'" aria-pressed="'+(localStorage.pictures49==='yes')+'" data-images49>Pictures</button>'+['Month','Week'].map(s=>btn(s,'mode:'+s,'tab '+(s===calendarMode?'sel':''))).join('')+'</div>';
function moveMonth(n){let date=dt(chosen);date.setDate(1);date.setMonth(date.getMonth()+n);chosen=iso(date);week=monday(chosen);render()}
function monthWeeks(chosenDate,items){
 let first=chosenDate.slice(0,8)+'01',last=dt(first);last.setMonth(last.getMonth()+1,0);
 let rows=[];
 for(let from=monday(first);from<=iso(last);from=add(from,7)){
 const end=add(from,6),lanes=[];let blocks=[];
 const tasks=items.filter(t=>t.start&&t.due&&t.start<=end&&t.due>=from).sort((a,b)=>a.start.localeCompare(b.start)||b.due.localeCompare(a.due));
 for(const t of tasks){const s=Math.max(0,diff(calStyle==='Duration'?t.start:t.due,from)),e=Math.min(6,diff(t.due,from));if(calStyle==='Dots'||s>6||e<s)continue;let lane=lanes.findIndex(x=>x<s);if(lane<0)lane=lanes.length;lanes[lane]=e;
 blocks.push('<button data-task="'+E(t.id)+'" data-anchor="'+add(from,s)+'" class="durationBar '+(calStyle==='Deadlines'?'deadlineMark':'')+'" style="grid-column:'+(s+1)+' / span '+(e-s+1)+';grid-row:'+(lane+2)+';--tint:'+calendarColor(t)+'" data-act="open:'+E(t.id)+'" >'+(canPlan(t)&&calStyle==='Duration'&&s===diff(t.start,from)?'<span class="barEdge" data-edge="start" aria-label="Move start date"></span>':'')+'<span>'+E(calStyle==='Initials'&&scope!=='Mine'?assigned(t).map(initials).join(' / ')||'Unassigned':calendarTitle(t))+'</span>'+(canPlan(t)&&e===diff(t.due,from)?'<span class="barEdge" data-edge="due" aria-label="Move due date"></span>':'')+'</button>')}
 if(calStyle==='Deadlines')for(const t of tasks.filter(t=>t.start!==t.due&&t.start>=from&&t.start<=end)){
  const day=diff(t.start,from);let lane=lanes.findIndex(x=>x<day);if(lane<0)lane=lanes.length;lanes[lane]=day;
  blocks.push('<button class="durationBar startMark" data-task="'+E(t.id)+'" data-anchor="'+t.start+'" data-act="open:'+E(t.id)+'" style="grid-column:'+(day+1)+';grid-row:'+(lane+2)+';--tint:'+calendarColor(t)+'">'+(canPlan(t)?'<span class="barEdge" data-edge="start" aria-label="Resize start"></span>':'')+'<span>Start · '+E(t.title)+'</span></button>')
 }
 for(const m of (db.markers||[]).filter(m=>!hiddenCalendars.has(m.calendarId||'')&&m.date<=end&&(m.end||m.date)>=from)){
  const last=m.end||m.date,s=Math.max(0,diff(m.date,from)),e=Math.min(6,diff(last,from));let lane=lanes.findIndex(x=>x<s);if(lane<0)lane=lanes.length;lanes[lane]=e;
  const editable=canMoveMarker(m)&&m.kind!=='Milestone';
  blocks.push('<button class="durationBar markerBar" data-event="'+E(m.id)+'" data-marker-date="'+add(from,s)+'" data-anchor="'+add(from,s)+'" style="grid-column:'+(s+1)+' / span '+(e-s+1)+';grid-row:'+(lane+2)+';--tint:#ad9165">'+(editable&&m.date>=from?'<span class="barEdge" data-edge="start"></span>':'')+'<span>'+E(m.kind==='Milestone'?'◆ ':'☀ ')+E(m.title)+'</span>'+(editable&&last<=end?'<span class="barEdge" data-edge="due"></span>':'')+'</button>')
 }
 let cells=Array.from({length:7},(_,i)=>{let d=add(from,i);return '<button data-date="'+d+'" data-act="pickDay:'+d+'" aria-label="'+fmt(d,{month:'long',day:'numeric'})+'" class="monthDate '+(d.slice(0,7)!==first.slice(0,7)?'other ':'')+(d===chosenDate?'selected ':'')+(d===today()?'today':'')+'" style="grid-column:'+(i+1)+';grid-row:1"><span>'+dt(d).getDate()+'</span><small class="dayDots">'+(calStyle==='Dots'?items.filter(t=>t.due===d).slice(0,5).map(calendarBadge).join(''):'')+'</small></button>'}).join('');
 rows.push('<div class="monthWeek">'+cells+blocks.join('')+'</div>');
 }return rows.join('');
}
function calendar(){if(calendarMode==='Week')return weekCalendar();let tasks=calendarTasks(),day=tasks.filter(t=>t.start&&t.start<=chosen&&t.due>=chosen).sort(order);return head('Calendar',btn('Add task','addAtDate','primary','plus'))+(movingTask?'<div class="moveBanner">Tap the new start date for '+E(tget(movingTask).title)+btn('Cancel','cancelMove','light')+'</div>':'')+'<div class="calTools">'+ '<div class="tabs">'+calScopes().map(s=>btn(s,'scope:'+s,'tab '+(s===scope?'sel':''))).join('')+'</div>'+calendarModes()+'</div>'+calendarFilters()+calendarDayEditor()+'<section class="panel"><div class="monthTitle"><h2>'+fmt(chosen,{month:'long',year:'numeric'})+'</h2><div class="inline">'+btn('Today','today','tab')+btn('','month:-1','icon','left')+btn('','month:1','icon','right')+'</div></div><div class="weekdayNames">'+['M','T','W','T','F','S','S'].map(s=>'<b>'+s+'</b>').join('')+'</div>'+monthWeeks(chosen,tasks)+'</section>'+calendarWeekPanel(calendarTasks(),chosen)+(scope==='Studio'?planningList():'')}
function bindMonth(){document.querySelector('[data-act="month:-1"]').ariaLabel='Previous month';document.querySelector('[data-act="month:1"]').ariaLabel='Next month';bindBarDrag()}
let calendarDragging=false;
function bindBarDrag(){
 const dom=document.querySelector('#view'),bars=dom.querySelectorAll('.durationBar,.calrow .agenda[data-task],.calrow [data-event]');
 for(const bar of bars){
 const marker=bar.dataset.event?(db.markers||[]).find(m=>m.id===bar.dataset.event):null;
 const t=marker?{start:marker.date,due:marker.end||marker.date,title:marker.title}:tget(bar.dataset.task);
 if(!t||!(marker?canMoveMarker(marker):canPlan(t))||!t.start||!t.due)continue;bar.addEventListener('touchmove',e=>{if(calendarDragging&&e.cancelable)e.preventDefault()},{passive:false});bar.draggable=false;bar.classList.add('movableBar');
 bar.onpointerdown=e=>{
 if(e.button!==0||!e.isPrimary||bar.matches?.('.weeklyTask')&&e.target.closest('button:not(.rowOpen)'))return;cancelDrag?.();
 const pointer=e.pointerId,x0=e.clientX,y0=e.clientY,r=bar.getBoundingClientRect(),edge=e.target.closest('[data-edge]')?.dataset.edge;
 let floating,date='',proposed,frame=0,x=x0,y=y0,dragging=false;
 function at(x,y){const el=document.elementFromPoint(x,y),week=el?.closest('.monthWeek');if(!week)return el?.closest('.calrow')?.dataset.date||'';const rect=week.getBoundingClientRect();return week.querySelectorAll('[data-date]')[Math.max(0,Math.min(6,Math.floor(7*(x-rect.left)/rect.width)))].dataset.date}
 const anchor=at(x,y)||bar.dataset.anchor;
 function cleanup(){clearTimeout(hold);cancelAnimationFrame(frame);bar.onpointermove=bar.onpointerup=bar.onpointercancel=bar.onlostpointercapture=null;clearPreview();floating?.remove();bar.classList.remove('held');calendarDragging=false;cancelDrag=null}
 cancelDrag=cleanup;bar.onlostpointercapture=cleanup;bar.setPointerCapture(pointer);
 function clearPreview(){dom.querySelectorAll('.rangePreview').forEach(n=>n.remove());dom.querySelectorAll('.dropDay').forEach(n=>n.classList.remove('dropDay'))}
 function draw(){frame=0;floating.style.transform='translate3d('+(r.left+x-x0)+'px,'+(r.top+y-y0-7)+'px,0)';const next=at(x,y);if(next===date)return;date=next;clearPreview();proposed=null;if(!date)return;
 const days=diff(date,anchor),start=edge==='start'?date:edge==='due'?t.start:add(t.start,days),due=edge==='due'?date:edge==='start'?t.due:add(t.due,days);if(due<start)return;proposed={start,due};
 floating.lastChild.textContent=fmt(start)+' – '+fmt(due);
 dom.querySelectorAll('.monthWeek').forEach(w=>{const first=w.querySelector('[data-date]').dataset.date;if(start>add(first,6)||due<first)return;const a=Math.max(0,diff(start,first)),b=Math.min(6,diff(due,first));const range=document.createElement('span');range.className='rangePreview';range.style.left=a*100/7+'%';range.style.width=(b-a+1)*100/7+'%';w.append(range)});
 dom.querySelector('[data-date="'+date+'"]')?.classList.add('dropDay')}
 function lift(){if(dragging)return;hideNavigator();calendarDragging=dragging=true;bar.classList.add('held');floating=document.createElement('div');floating.className='floatingTask';floating.style.width=Math.max(108,r.width)+'px';floating.style.borderColor=marker?'#ad9165':calendarColor(t);floating.innerHTML='<b>'+E(t.title)+'</b><small></small>';document.body.append(floating);draw()}
 const hold=setTimeout(lift,600);bar.oncontextmenu=ev=>ev.preventDefault();
 function move(ev){if(ev.pointerId!==pointer)return;x=ev.clientX;y=ev.clientY;if(!dragging){if(Math.hypot(x-x0,y-y0)<5)return;if(!edge&&ev.pointerType!=='mouse'){cleanup();return}lift()}if(!frame)frame=requestAnimationFrame(draw)}
 async function finish(ev){if(ev.pointerId!==pointer)return;if(ev.type==='pointercancel'||!dragging){cleanup();return}cancelAnimationFrame(frame);x=ev.clientX;y=ev.clientY;draw();cleanup();const suppress=event=>{event.preventDefault();event.stopImmediatePropagation()};dom.addEventListener('click',suppress,{capture:true,once:true});setTimeout(()=>dom.removeEventListener('click',suppress,true),100);
 if(ev.type==='pointercancel'||!proposed||proposed.start===t.start&&proposed.due===t.due)return;
 const before={start:t.start,due:t.due};
 if(marker){if(await save(()=>{marker.date=proposed.start;marker.end=proposed.due})){lastMove={marker:marker.id,by:actor,before,after:proposed};render();note('Event dates moved')}return}
 if(await save(()=>{Object.assign(t,proposed);db.messages.push(msg(t.id,'Scheduled '+fmt(t.start)+' – '+fmt(t.due),'Schedule'));render()}))rememberCalendarMove(t.id,before,proposed);else render()}
 bar.onpointermove=move;bar.onpointerup=bar.onpointercancel=finish;
 }}
}
