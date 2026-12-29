const effort=t=>db.tasks.filter(x=>desc(x,t.id)).reduce((sum,x)=>sum+(Number(x.hours)||0),0);
const effortLabel=t=>{const h=Number(effort(t).toFixed(2)),days=Number((h/8).toFixed(2));return h?h+(h===1?' hour':' hours')+'\n'+days+(days===1?' person-day':' person-days'):'No estimate'};
const option=(value,label,selected='')=>'<option value="'+E(value)+'" '+(value===selected?'selected':'')+'>'+E(label)+'</option>';
function plannerFields(t={}){
 return '<label>Department'+departmentSelect('department',t.team)+'</label>'+peoplePicker(t)+'<label>Supervisor<select name="reviewer">'+option('','Department supervisor')+db.people.map(p=>option(p,p,t.supervisor)).join('')+'</select></label><div class="two"><label>Working time<input name="estimate" type="number" step="any" min="0" value="'+(Number(t.hours)||'')+'"></label><label>Unit<select name="unit"><option>Hours</option><option>Days</option></select></label></div><div class="two"><label>Start<input type="date" name="begin" value="'+E(t.start)+'"></label><label>Due<input type="date" name="end" value="'+E(t.due)+'"></label></div>';
}
function readPlan(f){
 let start=f.begin.value,due=f.end.value;if(start&&due&&due<start)throw Error('The due date comes before the start date.');
 return {team:routeDepartment(f.department.value),subteamId:routeTeam(f.department.value)?.id||'',assignedDept:f.dataset.assignedDept===f.department.value?f.dataset.assignedDept:'',owner:selectedPeople(f)[0]||'',assignees:selectedPeople(f),supervisor:f.reviewer.value||leadFor(routeDepartment(f.department.value)),hours:(Number(f.estimate.value)||0)*(f.unit.value==='Days'?8:1),start:start||due,due:due||start};
}
function capture(parent='',source){
 const origins=source?.origins,first=origins?.[0]
 const base=tget(parent),roots=listedProjects(),worker=staffRole(actor)==='Worker';
 const dates='<div class="two captureDates">'+[['Start','begin'],['Due','end']].map(([s,k])=>'<label>'+I('calendar')+' '+s+'<span data-date-label></span><input type="date" name="'+k+'" aria-label="'+s+' date"></label>').join('')+'</div>';
 const group='<div class="captureModes"><label><input type="radio" name="structure" value="separate" checked>Separate tasks</label><label><input type="radio" name="structure" value="group">Group under a task</label></div><label id="groupName" hidden>Parent task name<input name="groupTitle" maxlength="160"></label>';
 const assignments='<div class="assignFirst"><div><b>Assign</b><div class="capturePeople">'+'<button type="button" data-act="capturePeople" aria-label="Search people">⌕</button>'+'<div class="initialChoices"></div></div></div><label>Department<select name="department" aria-label="Department">'+option('','Choose')+routingDepartments(base?.team)+'</select></label></div>';
 const project=base?'<small>Inside '+E(base.title)+'</small>':'<label>Project<select name="parentId" aria-label="Project">'+option('','General')+roots.map(t=>option(t.id,t.title,localStorage['project.'+actor])).join('')+'</select></label>';
 modal('New tasks','<form class="form" id="capture">'+'<div id="taskEntries" class="taskEntries"></div><div class="captureActions">'+btn('Dictate','captureVoice','light','mic')+group+'<small id="speechState"></small></div>'+dates+assignments+'<div class="two captureRouting">'+project+'<label>Supervisor<select name="reviewer" aria-label="Supervisor" '+(worker?'disabled':'')+'></select></label></div><textarea name="description" aria-label="Description" placeholder="Description" rows="2"></textarea><details class="productionExtras"><summary>Production details</summary><div class="two"><input name="estimate" aria-label="Working time" placeholder="Working time" type="number" min="0" step="any"><select aria-label="Unit" name="unit"><option>Hours</option><option>Days</option></select></div>'+productionFields({},true)+'</details><button class="primary">Add to list</button></form>');
 const f=$('#capture'),entries=$('#taskEntries'),people=new Set(worker?[actor]:[]);
 f.querySelectorAll('.captureDates input').forEach(el=>el.onchange=()=>{el.previousElementSibling.textContent=el.value?fmt(el.value):'';if(el.name==='begin')f.end.min=el.value});
 const projectTask=()=>base||tget(f.parentId?.value);
 const refreshReviewer=()=>{const fallback=projectTask()?.supervisor||leadFor(routeDepartment(f.department.value)),prior=f.reviewer.value;f.reviewer.innerHTML=option('',fallback)+db.people.map(n=>option(n,n,prior)).join('');f.reviewer.syncLabel?.()};
 const recentNames=JSON.parse(localStorage.getItem('cue.recent.'+actor)||'[]');const fixedNames=[...new Set([...people,...recentNames.filter(n=>db.people.includes(n)),...db.people])].slice(0,6);const paintPeople=()=>{const names=[...new Set([...fixedNames,...people])];f.querySelector('.initialChoices').innerHTML=names.map(n=>'<button type="button" class="initialChoice" data-person="'+E(n)+'" aria-label="'+E(n)+'" aria-pressed="'+people.has(n)+'" '+(worker?'disabled':'')+'>'+initialsBadge(n)+'</button>').join('')+[...people].map(n=>'<input hidden checked type="checkbox" name="assigned" value="'+E(n)+'">').join('')};
 function toggle(n){if(worker)return;people.has(n)?people.delete(n):people.add(n);if(!manualDepartment){f.department.value=departments().find(d=>[...people].some(n=>teamMembers(d).includes(n)))||projectTask()?.team||'';refreshReviewer()}paintPeople();if(origins?.length>1)for(const row of entries.children)if(row.plan){row.plan.owner=[...people][0]||'';row.plan.assignees=[...people];paintDraft(row)}}
 f.querySelector('.initialChoices').onclick=e=>{const b=e.target.closest('[data-person]');if(b)toggle(b.dataset.person)};
 const pick=f.querySelector('[data-act=capturePeople]');pick.hidden=worker;pick.onclick=e=>{e.stopPropagation();const p=pop(pick,'Assign people','<label>Assign department<select data-capture-group>'+option('','People')+routingDepartments(f.dataset.assignedDept||f.department.value)+'</select></label><input class="input" type="search" aria-label="Search people" placeholder="Search people">'+db.people.map(n=>'<button type="button" class="pickRow" data-name="'+E(n)+'" aria-pressed="'+people.has(n)+'">'+initialsBadge(n)+E(n)+'</button>').join(''));p.querySelector('[data-capture-group]').onchange=e=>{const value=e.target.value;f.dataset.assignedDept=value&&!routeTeam(value)?value:'';f.department.value=value;manualDepartment=!!value;refreshReviewer();p.remove();paintPeople()};p.querySelector('input').focus({preventScroll:true});p.querySelector('input').oninput=e=>p.querySelectorAll('[data-name]').forEach(b=>b.hidden=!b.dataset.name.toLowerCase().includes(e.target.value.trim().toLowerCase()));p.onclick=e=>{const b=e.target.closest('[data-name]');if(b){toggle(b.dataset.name);b.setAttribute('aria-pressed',people.has(b.dataset.name))}}};
 let manualDepartment=false;if(worker&&!base?.team)f.department.value=departments().find(d=>teamMembers(d).includes(actor))||'';f.department.onchange=()=>{manualDepartment=!!f.department.value;refreshReviewer();paintPeople()};if(f.parentId)f.parentId.onchange=()=>{if(!manualDepartment)f.department.value=projectTask()?.team||'';refreshReviewer();paintPeople()};
 f.onchange=e=>{if(e.target.name==='structure'){const grouped=f.structure.value==='group';$('#groupName').hidden=!grouped;f.groupTitle.required=grouped}};
 if(!worker&&projectTask()?.team&&!f.department.value)f.department.value=projectTask().team;refreshReviewer();[f.parentId,f.reviewer].filter(Boolean).forEach(searchableRouting);paintPeople();if(origins){
   f.department.value=qTeam(first);refreshReviewer()
   if(!worker&&origins.length===1&&db.people.includes(first.owner)){people.add(first.owner);paintPeople()}
   f.description.value=origins.length===1?first.description||'':''
   if(f.footage&&first.category==='Shots'&&origins.length===1)f.footage.value=Number(first.length||0).toFixed(3)
   if(f.level&&first.level)f.level.value=first.level
   for(const input of [f.begin,f.end]){input.value=origins.length===1?(input===f.begin?first.start:first.due)||'':'';input.onchange()}
   for(const item of origins){
     const row=taskEntry((source.title||item.name).replace(/\n/g,' '));row.origin=item
     entries.append(row)
     if(origins.length>1){row.plan={start:item.start||'',due:item.due||'',assignees:db.people.includes(item.owner)?[item.owner]:[],owner:db.people.includes(item.owner)?item.owner:'',team:qTeam(item),caption:item.description||''};paintDraft(row)}
   }
   f.groupTitle.value=first.name
   if(qRoute==='writer'&&origins.length===1){
     f.structure.value='group'
     const label=f.querySelector('#groupName')
     entries.before(label)
     label.hidden=false
     f.groupTitle.required=true
   }
   f.querySelector('.primary').textContent='Make task'+(origins.length>1?'s':'')
   f.addEventListener('change',()=>queueMicrotask(()=>{if(origins.length>1){let common;try{common=readPlan(f)}catch{return}for(const row of entries.children)if(row.plan){for(const k of ['start','due','team','owner','assignees'])if(common[k]?.length)row.plan[k]=common[k];paintDraft(row)}}}))
 }else for(const v of (source?.text||'').split(/\n/))entries.append(taskEntry(v))
 const linked=!source&&base?.id===portalProjectId&&currentPortalOrigin()
 if(linked)entries.insertAdjacentHTML('afterend','<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" style="width:auto" name="portalOrigin" checked>Link to '+E(linked.name)+' </label>')
 miniCalendar(f,[f.begin,f.end],'begin',true)
 entries.querySelector('input').focus();if(first&&qRoute==='writer')entries.querySelector('input').select();
 f.onsubmit=async e=>{e.preventDefault();const drafts=Array.from(entries.children).flatMap(row=>{const value=row.querySelector('input').value;return (f.dataset.keyboardVoice?spokenTasks(value):[value.trim()]).filter(Boolean).map(title=>({title,depth:Number(row.dataset.depth)||0,plan:row.plan,origin:row.origin}))}),names=drafts.map(d=>d.title),grouped=f.structure.value==='group',groupTitle=f.groupTitle.value.trim();if(!names.length)return note('Enter a task name.');if(grouped&&!groupTitle)return note('Name the parent task.');
 let plan,production;try{plan=readPlan(f);production=productionValues(f,true)}catch(err){return note(err.message)}plan.supervisor=f.reviewer.value||projectTask()?.supervisor||leadFor(plan.team);
 if(origins?.length>1&&drafts.some(d=>!d.plan?.owner&&!plan.owner))return note('Assign every item before creating tasks.')
 if(f.dataset.submitting)return;f.dataset.submitting='1';try{await attachProfilePicture(f,production.values)}catch(err){delete f.dataset.submitting;return note(err.message)}
 localStorage.setItem('cue.recent.'+actor,JSON.stringify([...new Set([...people,...recentNames])].slice(0,12)));let parentId='';if(await save(()=>{rememberStage(production.custom);if(f.parentId)localStorage['project.'+actor]=f.parentId.value;const destination=projectTask()||personalList();parentId=destination.id;
 const create=(title,parent,hours,caption)=>{const t={...plan,id:uid(),title,parent,hours,caption,creator:actor,status:'In progress',priority:destination.priority||2,final:true};const focus=sessionStorage['focus/'+destination.id];if(!qRoute&&page==='Projects'&&focus?.startsWith('f:'))t.folderId=focus.slice(2);db.tasks.push(t);return t};
 const caption=f.description.value.trim(),group=grouped&&!(first&&origins.length===1&&drafts.length===1&&names[0]===groupTitle)?create(groupTitle,parentId,0,caption):null;
 const stack=[],added=drafts.map((d,i)=>{
  const depth=Math.min(d.depth,stack.length),parent=depth?stack[depth-1]:group?.id||(d.plan&&!base&&!origins?(d.plan.project||personalList().id):parentId);
  const t=create(d.title,parent,(Math.round(plan.hours*100*(i+1)/names.length)-Math.round(plan.hours*100*i/names.length))/100,group?'':caption);
  if(d.plan){const {hours,project,production:rowProduction,...fields}=d.plan;if(origins)for(const k of ['owner','assignees','start','due','team','caption'])if(!fields[k]?.length)delete fields[k];Object.assign(t,fields);rememberStage(rowProduction?.custom)}
  Object.assign(t,production.values,d.plan?.production?.values);
  const originItem=d.origin||(!i&&origins?.length===1?first:null)||(f.portalOrigin?.checked?linked:null)
  if(originItem){
    const primary=group&&origins.length===1?group:t
    if(!qFind(originItem)){primary.origin={...originItem,kind:qRoute,scope:qScope};deskEnrich(primary,originItem,destination)}
    else {primary.relatedItems=[deskKey(qScope,originItem)];primary.portalSource={...originItem,kind:qRoute,scope:qScope}}
    if(!primary.caption)primary.caption=originItem.description||''
    if(production.values.level)primary.level=production.values.level
    if(production.values.stage)primary.stage=production.values.stage
  }else if(first)t.relatedItems=[deskKey(qScope,first)]
  for(const ref of deskTags(t.title+' '+t.caption))if(ref.kind==='Cutroom')t.relatedItems=[...new Set([...(t.relatedItems||[]),deskKey(ref.scope,ref)])]
  makeSteps(t);stack.length=depth;stack.push(t.id);assignmentAlerts(t,[]);return t
 });
 if(group&&production.values.profilePhoto)group.profilePhoto=production.values.profilePhoto;
 if(source&&!origins){const original=db.messages.find(m=>m.id===source.id);if(original){const linked=(group?[group]:added).map(t=>t.id);original.linked=[...new Set([...(original.linked||[]),...linked])];db.messages.push({...msg(linked[0],'Created tasks from this message.','Planning'),reply:source.reply||source.id,channel:source.channel||destination.team})}}
 })){close();if(origins){deskFilter='All tasks';deskDetail='';qFocus=first.id;qPanel='Tasks';qSide()}else if(source){page='Team feed';render();openReplies(source.reply||source.id)}else if(base&&base.parent)detail(base.id);else if(!tget(parentId)?.inboxFor){selectedProject=parentId;projectPanel='Tasks';page='Projects';render()}else{page='My tasks';render()}note(grouped?'Task group added':names.length===1?'Task added':names.length+' tasks added')}delete f.dataset.submitting}
}
function spokenTasks(text){
 const ordinals=['one','two','three','four','five','six','seven','eight','nine','ten'];
 return text.split(/\s*\b(?:next task|new task|new line|next)\b\s*|\n/i).flatMap(chunk=>{
 let s=chunk.trim().replace(/^[,;:.\s]+/,'');if(!/^(?:one|1)\b/i.test(s))return [s.replace(/^(?:two|three|four|five|six|seven|eight|nine|ten|[2-9]|10)[.):,;-]\s*/i,'')];
 const parts=[];for(let i=1;i<=ordinals.length;i++){const re=new RegExp('(?:^|[\\s,;.]+)(?:'+ordinals[i-1]+'|'+i+')(?:[.):,;-]\\s*|\\s+|$)','i'),m=s.match(re);if(!m)break;if(i>1)parts.push(s.slice(0,m.index));s=s.slice(m.index+m[0].length)}parts.push(s);return parts
 }).map(s=>s.trim().replace(/^[,;:\s]+|[,;:\s]+$/g,'')).filter(Boolean)
}
let recognition;
function dictate(){
 const f=$('#capture');if(!f)return;const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Speech){f.dataset.keyboardVoice='1';f.querySelector('.entryRow:last-child input').focus();$('#speechState').textContent='Use the microphone on your iPhone keyboard. Say “new line” between tasks.';return}
 if(recognition){recognition.stop();return}const r=new Speech();recognition=r;r.lang=document.documentElement.lang||'en';r.interimResults=false;r.continuous=true;
 r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++){if(!e.results[i].isFinal)continue;for(const line of spokenTasks(e.results[i][0].transcript)){let last=f.querySelector('.entryRow:last-child input');if(last.value)$('#taskEntries').append(taskEntry(line));else last.value=line}}};
 r.onerror=()=>{f.dataset.keyboardVoice='1';if($('#speechState'))$('#speechState').textContent='Use keyboard dictation or type your list.'};r.onend=()=>{recognition=null;let b=$('[data-act="captureVoice"]');if(b)b.innerHTML=I('mic')+'Dictate tasks'};
 try{r.start();$('[data-act="captureVoice"]').textContent='Stop dictation';$('#speechState').textContent='Say “next task” or number the list: one, two, three.'}catch{recognition=null;f.dataset.keyboardVoice='1';f.querySelector('.entryRow:last-child input').focus();$('#speechState').textContent='Use keyboard dictation.'}
}
function planningList(){
 let all=db.tasks.filter(t=>planningNeeded(t)&&canPlan(t)&&(page!=='Calendar'||!hiddenCalendars.has(t.calendarId||'')));
 return all.length?'<section class="panel pad" style="margin-top:18px"><div class="sectionhead"><h3>To plan <span class="count">'+all.length+'</span></h3></div>'+all.map(t=>'<div class="planrow cleanPlan"><span><b>'+E(t.title)+'</b><small class="planProject" style="--project-color:'+col(t)+'">'+E(proj(t))+'</small><small class="needsPlan">'+(!t.owner?assignShortcut(t,'Needs assignee'):'')+(!t.due?'<button type="button" data-inline-date="'+E(t.id)+'">Needs dates</button>':'')+'</small></span>'+'<details class="planDisclosure"><summary>Plan</summary><form class="form inlinePlan" data-id="'+E(t.id)+'">'+plannerFields(t)+'<button class="primary">Save plan</button></form></details>'+'</div>').join('')+'</section>':'';
}
function plan(id){
 let t=tget(id);if(!t||!canPlan(t))return note('Only the task planner can edit this assignment.');
 modal('Plan task','<form class="form" id="planForm"><h3>'+E(t.title)+'</h3>'+plannerFields(t)+'<small>8 estimated work hours = 1 person-day.</small><button class="primary">Save plan</button></form>');
 let f=$('#planForm');miniCalendar(f,[f.begin,f.end],'begin',true);if(!manages(t)){f.reviewer.disabled=true;f.querySelectorAll('[name=assigned]').forEach(i=>i.disabled=true)}f.onsubmit=async e=>{e.preventDefault();let values;try{values=readPlan(f)}catch(err){return note(err.message)}if(await save(()=>{if(values.team!==t.team)t.supervisor=leadFor(values.team);Object.assign(t,values);db.messages.push(msg(id,'Updated the plan'+(t.owner?' · '+t.owner:'')+'.','Planning'))})){detail(id);note('Plan saved')}}
}

function searchableRouting(select){
 const toggle=document.createElement('button');toggle.type='button';toggle.className='routeSelect';toggle.disabled=select.disabled;toggle.setAttribute('aria-label',select.getAttribute('aria-label'));select.hidden=true;select.after(toggle);
 select.syncLabel=()=>toggle.textContent=select.selectedOptions[0]?.textContent||'Select';select.syncLabel();
 toggle.onclick=e=>{e.preventDefault();const p=pop(toggle,select.getAttribute('aria-label'),'<input type="search" class="input" placeholder="Search" aria-label="Search choices">'+Array.from(select.options).map(o=>'<button type="button" class="pickRow" data-route="'+E(o.value)+'" aria-pressed="'+o.selected+'">'+E(o.textContent)+'</button>').join(''));
 const input=p.querySelector('input');input.oninput=()=>p.querySelectorAll('[data-route]').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(input.value.trim().toLowerCase()));p.onclick=e=>{const b=e.target.closest('[data-route]');if(b){select.value=b.dataset.route;select.dispatchEvent(new Event('change',{bubbles:true}));select.syncLabel();p.remove()}}}
}
